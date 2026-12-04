/**
 * test/wp_v18_autonomous_lifecycle.test.mjs
 * ----------------------------------------------------------------------------
 * End-to-End Verification Suite for Wave V18 Autonomous Lifecycle Fixes (BP-01 -> BP-12):
 * - V18-01: Full Dodo Subscription Lifecycle (active, bind, on_hold, renewed, cancelled, expired) & authoritative lookup
 * - V18-02: Zero-touch launchCampaignV12 auto-opens service_windows & propagates R2 APK to Day-1 QA job
 * - V18-03: Honest anonymous_smoke scoring (succeeded + smoke_passed), started_at <= completed_at, daily rollup & milestone report
 * - V18-04: Customer self-serve encrypted QA pool & config endpoints + watchdog honors ui_credential_form (zero hardcode)
 * - V18-05: Honest device_online=false on USB disconnect, offline backlog coalescing (zero missed-day starvation) & final completion report
 */

import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";

import worker from "../src/worker.js";
import { createMigratedD1 } from "./helpers/local_d1.mjs";
import {
  getDodoWebhookDiagnostics,
  handleDodoWebhook,
  reconcileOrphanOrders,
} from "../src/lib/payments_dodo.js";
import { launchCampaignV12, sha256Hex } from "../src/lib/evidence_qa.js";
import {
  handleWorkerRequest,
  registerDevice,
  runQueueWatchdog,
  signWorkerV2Request,
} from "../src/lib/hardware_queue.js";
import { getCampaignLiveStatusV14 } from "../src/lib/testing_orchestrator.js";
import { evaluateAllActiveServiceWindows } from "../src/lib/human_testers_v12a.js";
import { hashPasswordV12 } from "../src/lib/crypto_utils.js";

const ORIGIN = "https://dashboard.gootester.com";
const DEV_ID = "dev_p780_v18_01";
const DEV_SECRET = "synthetic_v18_device_secret_2026_01";
const WEBHOOK_SECRET = "whsec_" + Buffer.from("synthetic_v18_dodo_whsec_32bytes").toString("base64");

function signDodoWebhook(rawBody, msgId, tsSec) {
  const keyBytes = Buffer.from(WEBHOOK_SECRET.slice("whsec_".length), "base64");
  const digest = createHmac("sha256", keyBytes).update(`${msgId}.${tsSec}.${rawBody}`).digest("base64");
  return `v1,${digest}`;
}

async function createSessionCookie(db, userId, rawToken) {
  const sessionHash = await sha256Hex(rawToken);
  await db
    .prepare(
      `INSERT INTO sessions (token, session_hash, user_id, ip_address, user_agent, expires_at, idle_expires_at, auth_version)
       VALUES (?, ?, ?, '198.51.100.18', 'V18Test/1.0', datetime('now', '+2 days'), datetime('now', '+12 hours'), 1)`
    )
    .bind(`sess_${sessionHash.slice(0, 16)}`, sessionHash, userId)
    .run();
  return `gootester_session=${rawToken}`;
}

async function createSeededEnv() {
  const db = createMigratedD1();
  const env = {
    DB: db,
    APP_ENV: "test",
    ALLOWED_ORIGINS: ORIGIN,
    DODO_PAYMENTS_API_KEY: "dodo_test_key_v18",
    DODO_PAYMENTS_WEBHOOK_KEY: WEBHOOK_SECRET,
    QA_VAULT_MASTER_KEY: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
    WORKER_DEVICE_KEYS_JSON: JSON.stringify({ [DEV_ID]: DEV_SECRET }),
  };

  const passHash = await hashPasswordV12("StrongPass!V18Test");
  await db
    .prepare(
      `INSERT INTO users (id, email, name, auth_provider, email_verified, password_hash, role, auth_version)
       VALUES ('usr_v18_alice', 'alice.v18@example.test', 'Alice V18', 'email', 1, ?, 'customer', 1),
              ('usr_v18_bob', 'bob.v18@example.test', 'Bob V18', 'email', 1, ?, 'customer', 1),
              ('usr_v18_admin', 'admin.v18@example.test', 'Admin V18', 'email', 1, ?, 'admin', 1)`
    )
    .bind(passHash, passHash, passHash)
    .run();

  await db
    .prepare(
      `INSERT OR REPLACE INTO system_settings (key, value)
       VALUES ('dodo_mode', 'live'),
              ('dodo_product_basic', 'pdt_v18_basic'),
              ('dodo_product_standard', 'pdt_v18_standard'),
              ('dodo_product_premium', 'pdt_v18_premium')`
    )
    .run();

  await registerDevice(env, {
    device_id: DEV_ID,
    label: "TINNO P780 V18 Unit",
    secret: DEV_SECRET,
    owner_approved: 1,
  });

  await db
    .prepare(`UPDATE registered_devices SET last_heartbeat_at = ?, capabilities_json = ? WHERE device_id = ?`)
    .bind(new Date().toISOString(), JSON.stringify({ adb_state: "ready", v12c_capable: true }), DEV_ID)
    .run();

  const alice = await db.prepare("SELECT * FROM users WHERE id = 'usr_v18_alice'").first();
  const aliceCookie = await createSessionCookie(db, "usr_v18_alice", "tok_v18_alice_00001");
  const bobCookie = await createSessionCookie(db, "usr_v18_bob", "tok_v18_bob_00002");

  return { db, env, alice, aliceCookie, bobCookie };
}

async function sendSignedSubWebhook(env, eventType, data, msgId) {
  const rawBody = JSON.stringify({ type: eventType, data });
  const tsSec = String(Math.floor(Date.now() / 1000));
  const req = new Request("https://gootester.com/api/webhooks/dodopayments", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "webhook-id": msgId,
      "webhook-timestamp": tsSec,
      "webhook-signature": signDodoWebhook(rawBody, msgId, tsSec),
    },
    body: rawBody,
  });
  return handleDodoWebhook(env, req, { clientIp: "203.0.113.10", requestId: `req_${msgId}` });
}

test("V18-01 (BP-01): Dodo subscription lifecycle (active -> on_hold -> renewed -> expired) & checkout subscription_id reconcile", async () => {
  const { db, env } = await createSeededEnv();
  try {
    // 1. Direct subscription.active webhook without pre-existing order resolves customer by email + product_id
    const actPayload = {
      subscription_id: "sub_live_v18_001",
      product_id: "pdt_v18_standard",
      status: "active",
      currency: "USD",
      recurring_pre_tax_amount: 1200,
      customer: { customer_id: "cus_v18_1", email: "alice.v18@example.test" },
      previous_billing_date: "2026-12-01T00:00:00.000Z",
      next_billing_date: "2027-01-01T00:00:00.000Z",
    };
    const actRes = await sendSignedSubWebhook(env, "subscription.active", actPayload, "msg_sub_act_01");
    assert.equal(actRes.ok, true);
    assert.equal(actRes.is_subscription, true);
    assert.equal(actRes.subscription_status, "active");
    assert.ok(actRes.entitlement_id, "subscription.active MUST grant a service_entitlement");
    assert.ok(actRes.order_id, "subscription.active MUST persist a paid order");

    const subRow = await db.prepare("SELECT * FROM dodo_subscriptions WHERE id = 'sub_live_v18_001'").first();
    assert.equal(subRow.status, "active");
    assert.equal(subRow.plan_tier, "standard");
    assert.equal(subRow.user_id, "usr_v18_alice");
    assert.equal(subRow.renewal_count, 0);

    const entRow = await db.prepare("SELECT * FROM service_entitlements WHERE id = ?").bind(actRes.entitlement_id).first();
    assert.equal(entRow.state, "available");
    assert.equal(entRow.hold_state, "none");

    // 2. Replay same webhook ID + identical payload -> idempotent duplicate, zero double grants
    const replayRes = await sendSignedSubWebhook(env, "subscription.active", actPayload, "msg_sub_act_01");
    assert.equal(replayRes.ok, true);
    assert.equal(replayRes.deduplicated, true);

    // 3. Link campaign and trigger subscription.on_hold -> places hold_state='review_required'
    await db
      .prepare(
        `INSERT INTO campaigns (id, user_id, app_name, app_package, plan_tier, status, group_confirmed, setup_state, created_at)
         VALUES ('camp_sub_01', 'usr_v18_alice', 'SubApp', 'com.v18.subapp', 'standard', 'active', 1, 'attested', datetime('now'))`
      )
      .run();
    await db.prepare("UPDATE dodo_subscriptions SET campaign_id = 'camp_sub_01' WHERE id = 'sub_live_v18_001'").run();

    const holdRes = await sendSignedSubWebhook(
      env,
      "subscription.on_hold",
      {
        subscription_id: "sub_live_v18_001",
        product_id: "pdt_v18_standard",
        status: "on_hold",
        customer: { email: "alice.v18@example.test" },
      },
      "msg_sub_hold_01"
    );
    assert.equal(holdRes.ok, true);
    assert.equal(holdRes.subscription_status, "on_hold");
    const entHeld = await db.prepare("SELECT hold_state, hold_reason FROM service_entitlements WHERE id = ?").bind(actRes.entitlement_id).first();
    assert.equal(entHeld.hold_state, "review_required");
    assert.equal(entHeld.hold_reason, "SUBSCRIPTION_ON_HOLD");

    // 4. subscription.renewed -> clears hold, increments renewal_count, opens renewed service_windows
    const renewRes = await sendSignedSubWebhook(
      env,
      "subscription.renewed",
      {
        subscription_id: "sub_live_v18_001",
        product_id: "pdt_v18_standard",
        status: "active",
        recurring_pre_tax_amount: 1200,
        currency: "USD",
        customer: { email: "alice.v18@example.test" },
        previous_billing_date: "2027-01-01T00:00:00.000Z",
        next_billing_date: "2027-02-01T00:00:00.000Z",
      },
      "msg_sub_renew_01"
    );
    assert.equal(renewRes.ok, true);
    assert.equal(renewRes.renewal_count, 1);
    assert.ok(renewRes.renewed_window_id, "subscription.renewed MUST open/extend service_windows");

    const entRecovered = await db.prepare("SELECT hold_state FROM service_entitlements WHERE id = ?").bind(actRes.entitlement_id).first();
    assert.equal(entRecovered.hold_state, "none");

    // 5. subscription.expired -> marks subscription & entitlement expired
    const expRes = await sendSignedSubWebhook(
      env,
      "subscription.expired",
      {
        subscription_id: "sub_live_v18_001",
        product_id: "pdt_v18_standard",
        status: "expired",
        customer: { email: "alice.v18@example.test" },
      },
      "msg_sub_exp_01"
    );
    assert.equal(expRes.ok, true);
    assert.equal(expRes.subscription_status, "expired");
    const entExp = await db.prepare("SELECT state FROM service_entitlements WHERE id = ?").bind(actRes.entitlement_id).first();
    assert.equal(entExp.state, "expired");

    // 6. Diagnostics reports supported subscription events & live stats
    const diag = await getDodoWebhookDiagnostics(env, "https://gootester.com");
    assert.equal(diag.ok, true);
    assert.ok(diag.supported_events.includes("subscription.active"));
    assert.ok(diag.supported_events.includes("subscription.renewed"));

    // 7. Orphan reconciliation resolves checkout session returning subscription_id without payment_id
    await db
      .prepare(
        `INSERT INTO payment_orders (
           id, user_id, user_email, plan_tier, amount_usd, provider, dodo_session_id, dodo_product_id,
           status, lifecycle_state, fulfillment_state, environment, amount_cents, currency, quantity,
           terms_version, target_testers_snapshot, service_days_snapshot, buffer_days_snapshot,
           order_flow, created_at
         ) VALUES (
           'ord_sub_orphan_1', 'usr_v18_alice', 'alice.v18@example.test', 'standard', 12,
           'dodopayments', 'cks_sub_only_01', 'pdt_v18_standard',
           'pending', 'awaiting_payment', 'pending', 'test', 1200, 'USD', 1,
           'v12-2026-11-25', 15, 14, 2, 'purchase_first_v1', datetime('now', '-3 hours')
         )`
      )
      .run();

    const mockFetch = async (url) => {
      const s = String(url);
      if (s.includes("/checkouts/cks_sub_only_01")) {
        return new Response(JSON.stringify({ session_id: "cks_sub_only_01", subscription_id: "sub_orphan_999" }), { status: 200 });
      }
      if (s.includes("/subscriptions/sub_orphan_999")) {
        return new Response(
          JSON.stringify({
            subscription_id: "sub_orphan_999",
            status: "active",
            recurring_pre_tax_amount: 1200,
            currency: "USD",
            product_id: "pdt_v18_standard",
            metadata: {
              order_id: "ord_sub_orphan_1",
              user_id: "usr_v18_alice",
              order_flow: "purchase_first_v1",
              environment: "test",
            },
          }),
          { status: 200 }
        );
      }
      return new Response("not found", { status: 404 });
    };

    const recOut = await reconcileOrphanOrders(env, { fetchFn: mockFetch });
    assert.equal(recOut.ok, true);
    assert.equal(recOut.settled, 1, "Subscription checkout MUST settle via /subscriptions/:id instead of expiring!");
    assert.equal(recOut.expired, 0);
    const orphanSub = await db.prepare("SELECT * FROM dodo_subscriptions WHERE id = 'sub_orphan_999'").first();
    assert.ok(orphanSub, "Reconciled subscription checkout MUST also persist dodo_subscriptions row");
    assert.equal(orphanSub.status, "active");
  } finally {
    db.close();
  }
});

test("V18-02 & V18-03 (BP-02/03/05/07/10): Zero-touch launch opens service_windows, preserves APK, scores clean guest smoke as succeeded, fixes started_at<=completed_at, rolls up daily report & milestone v1", async () => {
  const { db, env, alice } = await createSeededEnv();
  try {
    await db
      .prepare(
        `INSERT INTO campaigns (id, user_id, app_name, app_package, plan_tier, status, group_confirmed, setup_state, created_at)
         VALUES ('camp_v18_auto', 'usr_v18_alice', 'AutoApp', 'com.v18.autoapp', 'standard', 'draft', 0, 'missing', datetime('now'))`
      )
      .run();
    await db
      .prepare(
        `INSERT INTO campaign_entitlements (id, campaign_id, user_id, source_type, status, plan_tier, testers_target, duration_days, buffer_days, created_at)
         VALUES ('ent_v18_auto', 'camp_v18_auto', 'usr_v18_alice', 'dodo_paid', 'active', 'standard', 15, 14, 2, datetime('now'))`
      )
      .run();

    // Simulate APK uploaded during SetupPage before launch
    const apkSha = "b".repeat(64);
    await db
      .prepare(
        `INSERT INTO app_releases (id, campaign_id, app_package, version_name, version_code, apk_r2_key, apk_sha256, apk_size_bytes, source_origin, idempotency_key, payload_sha256, created_by, created_at)
         VALUES ('rel_v18_apk', 'camp_v18_auto', 'com.v18.autoapp', '1.0.0', 1, 'apks/camp_v18_auto/v1.apk', ?, 1234567, 'console_upload', 'up_v18_1', ?, 'usr_v18_alice', datetime('now'))`
      )
      .bind(apkSha, "c".repeat(64))
      .run();

    const launchRes = await launchCampaignV12(
      env,
      alice,
      {
        campaign_id: "camp_v18_auto",
        play_optin_url: "https://play.google.com/apps/testing/com.v18.autoapp",
        group_confirmed: true,
        group_saved_attested: true,
        version_name: "1.0.0",
        version_code: 1,
      },
      { clientIp: "198.51.100.18", requestId: "req_launch_v18" }
    );
    assert.equal(launchRes.ok, true);
    assert.ok(launchRes.service_window?.id, "launchCampaignV12 MUST auto-open service_windows immediately");
    assert.equal(launchRes.service_window.status, "active");

    const queuedJob = await db.prepare("SELECT * FROM qa_jobs WHERE campaign_id = 'camp_v18_auto'").first();
    assert.equal(queuedJob.apk_r2_key, "apks/camp_v18_auto/v1.apk", "APK R2 key MUST propagate to queued QA job");
    assert.equal(queuedJob.allow_anonymous_smoke, 1);
    assert.equal(queuedJob.login_recipe_mode, "anonymous_guest_flow");

    // Poll job on P780
    const pollBody = JSON.stringify({ device_id: DEV_ID });
    const pollSigned = await signWorkerV2Request({
      deviceId: DEV_ID,
      secret: DEV_SECRET,
      method: "POST",
      urlOrPath: "/api/worker/v2/poll",
      rawBody: pollBody,
    });
    const pollRes = await handleWorkerRequest(
      new Request("https://gootester.com/api/worker/v2/poll", {
        method: "POST",
        headers: { ...pollSigned.headers },
        body: pollBody,
      }),
      env
    );
    assert.equal(pollRes.ok, true);
    assert.equal(pollRes.job.id, queuedJob.id);
    assert.equal(pollRes.job.apk_r2_key, "apks/camp_v18_auto/v1.apk");

    // Simulate placeholder qa_runs created late during R2 upload (repro for BP-10 started_at > completed_at)
    const realStartedAt = new Date(Date.now() - 25_000).toISOString();
    const realCompletedAt = new Date(Date.now() - 3_000).toISOString();
    const latePlaceholderAt = new Date(Date.now() - 500).toISOString();
    await db
      .prepare(
        `INSERT INTO qa_runs (id, job_id, attempt_no, campaign_id, release_id, device_id, outcome, evidence_status, started_at)
         VALUES ('run_placeholder_1', ?, ?, 'camp_v18_auto', 'rel_v18_apk', ?, 'running', 'pending', ?)`
      )
      .bind(queuedJob.id, pollRes.job.attempt_no, DEV_ID, latePlaceholderAt)
      .run();

    // Send checkpoint for qa_smoke_01 (anonymous_smoke=true, 2/2 passed cases)
    const cpBody = JSON.stringify({
      job_id: queuedJob.id,
      attempt_no: pollRes.job.attempt_no,
      fencing_token: pollRes.job.fencing_token,
      lease_token: pollRes.job.lease_token,
      opaque_id: "qa_smoke_01",
      sequence_no: 1,
      lifecycle_state: "completed",
      session_verified: false,
      anonymous_smoke: true,
      cases: [
        { case_id: "case_launch_and_foreground", severity: "critical", outcome: "passed", expected_summary: "ok", actual_summary: "fg=com.v18.autoapp", duration_ms: 900 },
        { case_id: "case_vitals_snapshot", severity: "high", outcome: "passed", expected_summary: "ok", actual_summary: "vitals measured", duration_ms: 700 },
      ],
    });
    const cpSigned = await signWorkerV2Request({
      deviceId: DEV_ID,
      secret: DEV_SECRET,
      method: "POST",
      urlOrPath: "/api/worker/v2/checkpoint",
      rawBody: cpBody,
    });
    const cpRes = await handleWorkerRequest(
      new Request("https://gootester.com/api/worker/v2/checkpoint", {
        method: "POST",
        headers: { ...cpSigned.headers },
        body: cpBody,
      }),
      env
    );
    assert.equal(cpRes.ok, true);

    // Complete job
    const compBody = JSON.stringify({
      job_id: queuedJob.id,
      device_id: DEV_ID,
      campaign_id: "camp_v18_auto",
      release_id: "rel_v18_apk",
      attempt_no: pollRes.job.attempt_no,
      fencing_token: pollRes.job.fencing_token,
      lease_token: pollRes.job.lease_token,
      outcome: "passed",
      aggregate_outcome: "complete",
      reason_code: "OK",
      observed_package: "com.v18.autoapp",
      observed_version_code: 1,
      observed_version_name: "1.0.0",
      anonymous_smoke: true,
      updates_human_tester_count: false,
      metrics: {
        ram_pss_mb: 91.4,
        ram_status: "measured",
        jank_pct: 5.4,
        jank_status: "measured",
        crash_count: 0,
        crash_status: "measured",
        anr_count: 0,
        anr_status: "measured",
      },
      steps: [{ case_id: "qa_smoke_01:launch", action: "v12c_case", passed: true, actual: "ok" }],
      artifacts: [],
      manifest_sha256: "d".repeat(64),
      started_at: realStartedAt,
      completed_at: realCompletedAt,
    });
    const compSigned = await signWorkerV2Request({
      deviceId: DEV_ID,
      secret: DEV_SECRET,
      method: "POST",
      urlOrPath: "/api/worker/v2/complete",
      rawBody: compBody,
    });
    const compRes = await handleWorkerRequest(
      new Request("https://gootester.com/api/worker/v2/complete", {
        method: "POST",
        headers: { ...compSigned.headers },
        body: compBody,
      }),
      env
    );
    assert.equal(compRes.ok, true);
    assert.equal(compRes.job_status, "succeeded", "Clean explicit anonymous_smoke MUST NOT report inconclusive/BLOCKED!");
    assert.equal(compRes.aggregate_outcome, "complete");
    assert.equal(compRes.daily_rollup?.outcome, "smoke_passed");
    assert.equal(compRes.daily_rollup?.day_number, 1);

    // Verify started_at <= completed_at (BP-10 fixed!)
    const runRow = await db.prepare("SELECT started_at, completed_at, outcome FROM qa_runs WHERE job_id = ?").bind(queuedJob.id).first();
    assert.ok(runRow.started_at <= runRow.completed_at, `Expected started_at (${runRow.started_at}) <= completed_at (${runRow.completed_at})`);

    // Verify campaigns live vitals + last_patrol_date updated & report_versions auto-created on Day 1
    const campAfter = await db.prepare("SELECT status, last_patrol_date, avg_ram_mb, avg_jank_pct FROM campaigns WHERE id = 'camp_v18_auto'").first();
    assert.equal(campAfter.status, "active");
    assert.equal(campAfter.last_patrol_date, realCompletedAt.slice(0, 10));
    assert.equal(campAfter.avg_ram_mb, 91.4);

    const rollupRow = await db.prepare("SELECT * FROM campaign_qa_daily_rollups WHERE campaign_id = 'camp_v18_auto'").first();
    assert.equal(rollupRow.outcome, "smoke_passed");
    assert.equal(rollupRow.session_mode, "anonymous_smoke");

    const repRow = await db.prepare("SELECT * FROM report_versions WHERE campaign_id = 'camp_v18_auto'").first();
    assert.ok(repRow, "Day 1 milestone MUST auto-generate report_versions v1");
    assert.equal(repRow.version, 1);
  } finally {
    db.close();
  }
});

test("V18-04 & V18-05 (BP-04/06/08/09b): Self-serve encrypted QA pool honors ui_credential_form, honest device_online=false on disconnect, offline backlog coalescing & final completion report", async () => {
  const { db, env, alice, aliceCookie, bobCookie } = await createSeededEnv();
  try {
    await db
      .prepare(
        `INSERT INTO campaigns (id, user_id, app_name, app_package, plan_tier, status, group_confirmed, setup_state, created_at)
         VALUES ('camp_v18_pool', 'usr_v18_alice', 'PoolApp', 'com.v18.poolapp', 'standard', 'active', 1, 'attested', datetime('now'))`
      )
      .run();
    await db
      .prepare(
        `INSERT INTO campaign_entitlements (id, campaign_id, user_id, source_type, status, plan_tier, testers_target, duration_days, buffer_days, created_at)
         VALUES ('ent_v18_pool', 'camp_v18_pool', 'usr_v18_alice', 'dodo_paid', 'active', 'standard', 15, 14, 2, datetime('now'))`
      )
      .run();
    await db
      .prepare(
        `INSERT INTO app_releases (id, campaign_id, app_package, version_name, version_code, apk_r2_key, apk_sha256, source_origin, idempotency_key, payload_sha256, created_by, created_at)
         VALUES ('rel_v18_pool', 'camp_v18_pool', 'com.v18.poolapp', '2.0.0', 2, 'apks/camp_v18_pool/v2.apk', ?, 'console_upload', 'up_pool_1', ?, 'usr_v18_alice', datetime('now'))`
      )
      .bind("e".repeat(64), "f".repeat(64))
      .run();

    // 1. Bob cannot access Alice's QA pool (strict tenant isolation)
    const bobResp = await worker.fetch(
      new Request(`${ORIGIN}/api/app/campaigns/camp_v18_pool/qa-pool`, {
        method: "GET",
        headers: { Cookie: bobCookie },
      }),
      env
    );
    assert.equal(bobResp.status, 403);

    // 2. Alice provisions 3 encrypted ui_credential_form accounts in batch
    const provResp = await worker.fetch(
      new Request(`${ORIGIN}/api/app/campaigns/camp_v18_pool/qa-pool`, {
        method: "POST",
        headers: {
          Cookie: aliceCookie,
          Origin: ORIGIN,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          accounts: [
            { opaque_id: "pool_u01", login_recipe_mode: "ui_credential_form", credentials: { username: "u01@example.test", password: "SecretPassword!01" } },
            { opaque_id: "pool_u02", login_recipe_mode: "ui_credential_form", credentials: { username: "u02@example.test", password: "SecretPassword!02" } },
            { opaque_id: "pool_u03", login_recipe_mode: "ui_credential_form", credentials: { username: "u03@example.test", password: "SecretPassword!03" } },
          ],
        }),
      }),
      env
    );
    assert.equal(provResp.status, 201);
    const provJson = await provResp.json();
    assert.equal(provJson.data.provisioned_count, 3);
    assert.ok(!JSON.stringify(provJson).includes("SecretPassword!01"), "Plaintext passwords MUST NEVER appear in API responses");

    // 2b. GET /qa-pool MUST list all 3 encrypted accounts with zero plaintext leak
    const listPoolResp = await worker.fetch(
      new Request(`${ORIGIN}/api/app/campaigns/camp_v18_pool/qa-pool`, {
        method: "GET",
        headers: { Cookie: aliceCookie },
      }),
      env
    );
    assert.equal(listPoolResp.status, 200);
    const listPoolJson = await listPoolResp.json();
    assert.equal(listPoolJson.data.accounts.length, 3, "GET /qa-pool MUST return all provisioned accounts");
    assert.ok(!JSON.stringify(listPoolJson).includes("SecretPassword!01"));

    // 3. Configure Android Secondary User 10 + target 15/day via PUT /qa-config
    const cfgResp = await worker.fetch(
      new Request(`${ORIGIN}/api/app/campaigns/camp_v18_pool/qa-config`, {
        method: "PUT",
        headers: { Cookie: aliceCookie, Origin: ORIGIN, "Content-Type": "application/json" },
        body: JSON.stringify({ login_recipe_mode: "auto", target_accounts_per_day: 15, android_user_id: 10 }),
      }),
      env
    );
    assert.equal(cfgResp.status, 200);

    // 4. Watchdog schedules daily patrol honoring `ui_credential_form` (NOT hardcoded `intent_qa_fixture`!)
    const day1Ms = Date.UTC(2026, 11, 10, 1, 0, 0);
    await runQueueWatchdog(env, { nowMs: day1Ms, scheduleDaily: true });
    const day1Job = await db.prepare("SELECT * FROM qa_jobs WHERE campaign_id = 'camp_v18_pool' ORDER BY created_at DESC LIMIT 1").first();
    assert.equal(day1Job.allow_anonymous_smoke, 0);
    assert.equal(day1Job.login_recipe_mode, "ui_credential_form", "Watchdog MUST use real pool login_recipe_mode!");
    assert.equal(day1Job.apk_r2_key, "apks/camp_v18_pool/v2.apk");

    // 5. Simulate 5 consecutive offline days -> stale prior-day jobs coalesce to MISSED_DAY_DEVICE_OFFLINE so Day 5 STILL schedules!
    for (let d = 2; d <= 5; d++) {
      await runQueueWatchdog(env, { nowMs: Date.UTC(2026, 11, 9 + d, 1, 0, 0), scheduleDaily: true });
    }
    const activeQueuedAfter5Days = await db
      .prepare("SELECT id, idempotency_key FROM qa_jobs WHERE campaign_id = 'camp_v18_pool' AND status = 'queued'")
      .all();
    assert.equal(activeQueuedAfter5Days.results.length, 1, "Only today's fresh job should stay queued (zero 3-day burst!)");
    assert.ok(activeQueuedAfter5Days.results[0].idempotency_key.endsWith("2026-12-14"));

    const missedRollups = await db
      .prepare("SELECT patrol_date, outcome FROM campaign_qa_daily_rollups WHERE campaign_id = 'camp_v18_pool' AND outcome = 'missed_offline'")
      .all();
    assert.equal(missedRollups.results.length, 4, "All 4 offline days MUST be recorded honestly as missed_offline");

    // 6. Heartbeat with adb_state='disconnected' opens offline_alert_transition & reports device_online = false!
    const hbBody = JSON.stringify({
      device_id: DEV_ID,
      observed_model: "P780",
      observed_android_ver: "Android 11",
      capabilities: { adb_state: "disconnected", v12c_capable: true },
      device_health: { connection_state: "disconnected" },
    });
    const hbSigned = await signWorkerV2Request({
      deviceId: DEV_ID,
      secret: DEV_SECRET,
      method: "POST",
      urlOrPath: "/api/worker/v2/heartbeat",
      rawBody: hbBody,
    });
    const hbRes = await handleWorkerRequest(
      new Request("https://gootester.com/api/worker/v2/heartbeat", {
        method: "POST",
        headers: { ...hbSigned.headers },
        body: hbBody,
      }),
      env
    );
    assert.equal(hbRes.ok, true);
    assert.equal(hbRes.offline_alert_transition?.opened, true);

    const liveStatus = await getCampaignLiveStatusV14(env, alice, "camp_v18_pool");
    assert.equal(liveStatus.health_summary.device_online, false, "USB-disconnected P780 MUST report device_online = false!");
    assert.equal(liveStatus.health_summary.device_adb_state, "disconnected");

    // 7. Contract completion automatically generates Final Evidence Report in report_versions
    await db
      .prepare(
        `INSERT INTO service_windows (
           id, campaign_id, attempt_no, plan_tier, service_days, buffer_days, status,
           setup_ready_at, recruitment_started_at, started_at, service_end_at, buffer_end_at, created_at, updated_at
         ) VALUES (
           'swin_v18_end', 'camp_v18_pool', 1, 'standard', 14, 2, 'active',
           '2026-11-01T00:00:00.000Z', '2026-11-01T00:00:00.000Z', '2026-11-01T00:00:00.000Z',
           '2026-11-15T00:00:00.000Z', '2026-11-17T00:00:00.000Z', datetime('now'), datetime('now')
         )`
      )
      .run();
    // Seed 15 verified human testers so clean completion triggers
    for (let i = 1; i <= 15; i++) {
      const tid = `tst_v18_${String(i).padStart(2, "0")}`;
      await db
        .prepare(
          `INSERT INTO testers (id, pseudonym_alias, consent_state, consent_version, consented_at, identity_verified, regions_json, status, provenance)
           VALUES (?, ?, 'consented', 'v12-2026-11-25', '2026-10-15T00:00:00.000Z', 1, '["US"]', 'active', 'operator_verified')`
        )
        .bind(tid, `Tester ${i}`)
        .run();
      await db
        .prepare(
          `INSERT INTO tester_assignments (id, campaign_id, service_window_id, attempt_no, tester_id, pseudonym_alias, state, assigned_at, updated_at)
           VALUES (?, 'camp_v18_pool', 'swin_v18_end', 1, ?, ?, 'active_observed', '2026-11-01T00:00:00.000Z', '2026-11-01T00:00:00.000Z')`
        )
        .bind(`asg_v18_${i}`, tid, `Tester ${i}`)
        .run();
      await db
        .prepare(
          `INSERT INTO tester_optin_events (id, assignment_id, campaign_id, tester_id, event_type, source, verification_state, provenance, observed_at)
           VALUES (?, ?, 'camp_v18_pool', ?, 'opt_in', 'operator_observed', 'verified_source', 'operator_verified', '2026-11-01T00:00:00.000Z')`
        )
        .bind(`evt_v18_${i}_d0`, `asg_v18_${i}`, tid)
        .run();
      for (let d = 1; d <= 15; d++) {
        const obsIso = new Date(Date.UTC(2026, 10, 1 + d, 0, 0, 0)).toISOString();
        await db
          .prepare(
            `INSERT INTO tester_optin_events (id, assignment_id, campaign_id, tester_id, event_type, source, verification_state, provenance, observed_at)
             VALUES (?, ?, 'camp_v18_pool', ?, 'participation', 'operator_observed', 'verified_source', 'operator_verified', ?)`
          )
          .bind(`evt_v18_${i}_d${d}`, `asg_v18_${i}`, tid, obsIso)
          .run();
      }
    }

    const evalRes = await evaluateAllActiveServiceWindows(env, { nowMs: Date.UTC(2026, 10, 16, 6, 0, 0) });
    assert.equal(evalRes.completed, 1);
    const finalRep = await db.prepare("SELECT * FROM report_versions WHERE campaign_id = 'camp_v18_pool' ORDER BY version DESC LIMIT 1").first();
    assert.ok(finalRep, "Contract completion MUST automatically persist Final Evidence Report in report_versions");
  } finally {
    db.close();
  }
});

test("V18-06: Native R2 chunked multipart APK upload bypasses Cloudflare 100 MB edge limit cleanly", async () => {
  const { db, env, aliceCookie } = await createSeededEnv();
  const { createInMemoryR2Bucket } = await import("../src/lib/r2_storage_v12d.js");
  const { createHash } = await import("node:crypto");
  env.QA_ARTIFACTS_BUCKET = createInMemoryR2Bucket({ multipart: true });
  try {
    await db
      .prepare(
        `INSERT INTO campaigns (id, user_id, app_name, app_package, plan_tier, status, group_confirmed, setup_state, created_at)
         VALUES ('camp_v18_mp', 'usr_v18_alice', 'TakolioLarge', 'app.takolio.mobile', 'standard', 'active', 1, 'attested', datetime('now'))`
      )
      .run();

    // Synthesize a valid minimal ZIP/APK payload split across 2 multipart chunks
    const part1 = new Uint8Array(64 * 1024);
    part1[0] = 0x50;
    part1[1] = 0x4b;
    part1[2] = 0x03;
    part1[3] = 0x04;
    const manifestMarker = new TextEncoder().encode("AndroidManifest.xmlclasses.dex");
    part1.set(manifestMarker, 30);
    const part2 = new Uint8Array(48 * 1024);
    part2.fill(0x41);
    const merged = new Uint8Array(part1.byteLength + part2.byteLength);
    merged.set(part1, 0);
    merged.set(part2, part1.byteLength);
    const expectedSha = createHash("sha256").update(merged).digest("hex");

    const initResp = await worker.fetch(
      new Request(`${ORIGIN}/api/app/campaigns/camp_v18_mp/releases/upload-multipart/init`, {
        method: "POST",
        headers: { Cookie: aliceCookie, Origin: ORIGIN, "Content-Type": "application/json" },
        body: JSON.stringify({
          version_code: 7,
          version_name: "1.0.0",
          total_size_bytes: merged.byteLength,
        }),
      }),
      env
    );
    assert.equal(initResp.status, 201);
    const initJson = await initResp.json();
    const uploadId = initJson.upload_id || initJson.data?.upload_id;
    const objectKey = initJson.object_key || initJson.data?.object_key;
    assert.ok(uploadId && objectKey);

    const p1Resp = await worker.fetch(
      new Request(
        `${ORIGIN}/api/app/campaigns/camp_v18_mp/releases/upload-multipart/part?upload_id=${encodeURIComponent(uploadId)}&object_key=${encodeURIComponent(objectKey)}&part_number=1`,
        {
          method: "PUT",
          headers: { Cookie: aliceCookie, Origin: ORIGIN, "Content-Type": "application/octet-stream", "Content-Length": String(part1.byteLength) },
          body: part1,
        }
      ),
      env
    );
    assert.equal(p1Resp.status, 200);
    const p1Json = await p1Resp.json();

    const p2Resp = await worker.fetch(
      new Request(
        `${ORIGIN}/api/app/campaigns/camp_v18_mp/releases/upload-multipart/part?upload_id=${encodeURIComponent(uploadId)}&object_key=${encodeURIComponent(objectKey)}&part_number=2`,
        {
          method: "PUT",
          headers: { Cookie: aliceCookie, Origin: ORIGIN, "Content-Type": "application/octet-stream", "Content-Length": String(part2.byteLength) },
          body: part2,
        }
      ),
      env
    );
    assert.equal(p2Resp.status, 200);
    const p2Json = await p2Resp.json();

    const compResp = await worker.fetch(
      new Request(`${ORIGIN}/api/app/campaigns/camp_v18_mp/releases/upload-multipart/complete`, {
        method: "POST",
        headers: { Cookie: aliceCookie, Origin: ORIGIN, "Content-Type": "application/json" },
        body: JSON.stringify({
          upload_id: uploadId,
          object_key: objectKey,
          parts: [
            { part_number: 1, etag: p1Json.etag || p1Json.data?.etag },
            { part_number: 2, etag: p2Json.etag || p2Json.data?.etag },
          ],
          version_code: 7,
          version_name: "1.0.0",
          apk_sha256: expectedSha,
        }),
      }),
      env
    );
    assert.equal(compResp.status, 201);
    const relRow = await db.prepare("SELECT * FROM app_releases WHERE campaign_id = 'camp_v18_mp'").first();
    assert.equal(relRow.apk_sha256, expectedSha);
    assert.equal(relRow.apk_size_bytes, merged.byteLength);
    assert.equal(relRow.apk_r2_key, objectKey);
  } finally {
    db.close();
  }
});

test("V18-07: Smart Pre-Poll Keyguard Gate (`ready_locked`) & Physical-First 24/7 Cloud Android Parallel Failover", async () => {
  const { db, env, alice } = await createSeededEnv();
  const CLOUD_ID = "dev_cloud_android_v18_01";
  const CLOUD_SECRET = "synthetic_v18_cloud_secret_2026_02";
  env.WORKER_DEVICE_KEYS_JSON = JSON.stringify({
    [DEV_ID]: DEV_SECRET,
    [CLOUD_ID]: CLOUD_SECRET,
  });
  try {
    await registerDevice(env, {
      device_id: CLOUD_ID,
      label: "Cloud Android ARM64 Runner #1",
      secret: CLOUD_SECRET,
      owner_approved: 1,
    });
    const nowIso = new Date().toISOString();
    await db
      .prepare("UPDATE registered_devices SET last_heartbeat_at = ?, capabilities_json = ? WHERE device_id = ?")
      .bind(nowIso, JSON.stringify({ adb_state: "ready", device_class: "cloud_android_container", v12c_capable: true }), CLOUD_ID)
      .run();

    await db
      .prepare(
        `INSERT INTO campaigns (id, user_id, app_name, app_package, plan_tier, status, group_confirmed, setup_state, created_at)
         VALUES ('camp_v18_247', 'usr_v18_alice', 'AlwaysOnApp', 'com.v18.alwayson', 'standard', 'active', 1, 'attested', datetime('now'))`
      )
      .run();
    await db
      .prepare(
        `INSERT INTO campaign_entitlements (id, campaign_id, user_id, source_type, status, plan_tier, testers_target, duration_days, buffer_days, created_at)
         VALUES ('ent_v18_247', 'camp_v18_247', 'usr_v18_alice', 'dodo_paid', 'active', 'standard', 15, 14, 2, datetime('now'))`
      )
      .run();
    await db
      .prepare(
        `INSERT INTO app_releases (id, campaign_id, app_package, version_name, version_code, source_origin, idempotency_key, payload_sha256, created_by, created_at)
         VALUES ('rel_v18_247', 'camp_v18_247', 'com.v18.alwayson', '1.0.0', 1, 'console_upload', 'up_247_1', ?, 'usr_v18_alice', datetime('now'))`
      )
      .bind("a".repeat(64))
      .run();
    await db
      .prepare(
        `INSERT INTO qa_jobs (id, campaign_id, release_id, app_package, operation_type, idempotency_key, status, attempt_no, max_attempts, allow_anonymous_smoke, login_recipe_mode, created_at, updated_at)
         VALUES ('job_v18_247_1', 'camp_v18_247', 'rel_v18_247', 'com.v18.alwayson', 'daily_patrol', 'idem_247_1', 'queued', 0, 3, 1, 'anonymous_guest_flow', ?, ?)`
      )
      .bind(nowIso, nowIso)
      .run();

    // 1. While P780 is UNLOCKED & IDLE, Cloud Android defers fresh jobs (<45s) to P780 first!
    const cloudPoll1Body = JSON.stringify({ device_id: CLOUD_ID, device_class: "cloud_android_container" });
    const cloudPoll1Signed = await signWorkerV2Request({
      deviceId: CLOUD_ID,
      secret: CLOUD_SECRET,
      method: "POST",
      urlOrPath: "/api/worker/v2/poll",
      rawBody: cloudPoll1Body,
    });
    const cloudPoll1 = await handleWorkerRequest(
      new Request("https://gootester.com/api/worker/v2/poll", {
        method: "POST",
        headers: { ...cloudPoll1Signed.headers },
        body: cloudPoll1Body,
      }),
      env
    );
    assert.equal(cloudPoll1.ok, true);
    assert.equal(cloudPoll1.job, null);
    assert.equal(cloudPoll1.reason, "deferring_to_physical_handset");

    // 2. P780 locks its screen -> sends `adb_state='ready_locked'`, `keyguard_locked=true`
    //    MUST NOT open a critical `device_offline` alert!
    const lockHbBody = JSON.stringify({
      device_id: DEV_ID,
      observed_model: "P780",
      observed_android_ver: "Android 11",
      capabilities: { adb_state: "ready_locked", keyguard_locked: true, device_class: "physical_handset", v12c_capable: true },
    });
    const lockHbSigned = await signWorkerV2Request({
      deviceId: DEV_ID,
      secret: DEV_SECRET,
      method: "POST",
      urlOrPath: "/api/worker/v2/heartbeat",
      rawBody: lockHbBody,
    });
    const lockHbRes = await handleWorkerRequest(
      new Request("https://gootester.com/api/worker/v2/heartbeat", {
        method: "POST",
        headers: { ...lockHbSigned.headers },
        body: lockHbBody,
      }),
      env
    );
    assert.equal(lockHbRes.ok, true);
    assert.equal(lockHbRes.offline_alert_transition, null, "ready_locked MUST NOT trigger critical device_offline alert!");

    // 3. Defense-in-depth: even if locked P780 calls /poll, server refuses with `device_keyguard_locked`
    const lockedPollBody = JSON.stringify({ device_id: DEV_ID });
    const lockedPollSigned = await signWorkerV2Request({
      deviceId: DEV_ID,
      secret: DEV_SECRET,
      method: "POST",
      urlOrPath: "/api/worker/v2/poll",
      rawBody: lockedPollBody,
    });
    const lockedPollRes = await handleWorkerRequest(
      new Request("https://gootester.com/api/worker/v2/poll", {
        method: "POST",
        headers: { ...lockedPollSigned.headers },
        body: lockedPollBody,
      }),
      env
    );
    assert.equal(lockedPollRes.job, null);
    assert.equal(lockedPollRes.reason, "device_keyguard_locked");

    // 4. Now Cloud Android immediately claims the fresh job with ZERO delay!
    const cloudPoll2Body = JSON.stringify({ device_id: CLOUD_ID, device_class: "cloud_android_container" });
    const cloudPoll2Signed = await signWorkerV2Request({
      deviceId: CLOUD_ID,
      secret: CLOUD_SECRET,
      method: "POST",
      urlOrPath: "/api/worker/v2/poll",
      rawBody: cloudPoll2Body,
    });
    const cloudPoll2 = await handleWorkerRequest(
      new Request("https://gootester.com/api/worker/v2/poll", {
        method: "POST",
        headers: { ...cloudPoll2Signed.headers },
        body: cloudPoll2Body,
      }),
      env
    );
    assert.equal(cloudPoll2.ok, true);
    assert.equal(cloudPoll2.job?.id, "job_v18_247_1", "Cloud Android MUST immediately claim job when P780 is locked!");

    // 5. Customer live-status honestly reports `device_online = true` via Cloud Android worker!
    const liveStatus = await getCampaignLiveStatusV14(env, alice, "camp_v18_247");
    assert.equal(liveStatus.health_summary.device_online, true);
    assert.equal(liveStatus.health_summary.device_class, "cloud_android_container");
    assert.equal(liveStatus.health_summary.active_workers_count, 1);
  } finally {
    db.close();
  }
});
