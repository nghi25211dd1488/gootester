import assert from "node:assert/strict";
import test from "node:test";

import { createMigratedD1 } from "./helpers/local_d1.mjs";
import { createInMemoryR2Bucket } from "../src/lib/r2_storage_v12d.js";
import { validatePlayOptInUrl, launchCampaignV12 } from "../src/lib/evidence_qa.js";
import { customerUploadReleaseBinary } from "../src/lib/agent_api_v12e.js";
import { handleAdminAlerts, handleAdminRetestRefund } from "../src/lib/v12b_routes.js";
import { handleWorkerRequest, signWorkerV2Request } from "../src/lib/hardware_queue.js";
import { sha256Hex, hashPasswordV12 } from "../src/lib/crypto_utils.js";
import { sanitizeNextPath, issueAdminStepUpToken } from "../src/lib/auth_security.js";

test("WAVE2-1: Binary upload rejects .aab with 422 AAB_REQUIRES_UNIVERSAL_APK & non-ZIP with INVALID_APK_BINARY before locking version_code", async () => {
  const d1 = createMigratedD1();
  const env = { DB: d1, APP_ENV: "test", QA_ARTIFACTS_BUCKET: createInMemoryR2Bucket() };
  try {
    await d1.prepare(
      `INSERT INTO users (id, email, name, role, email_verified) VALUES ('usr_w2_1', 'dev1@example.test', 'Dev1', 'customer', 1)`
    ).run();
    await d1.prepare(
      `INSERT INTO campaigns (id, user_id, app_package, app_name, version_name, version_code, plan_tier, payment_status, status)
       VALUES ('camp_w2_1', 'usr_w2_1', 'com.w2.demo', 'W2 Demo', '1.0.0', 1, 'standard', 'paid', 'active')`
    ).run();

    const aabFake = new TextEncoder().encode("PK\x03\x04dummy...base/manifest/AndroidManifest.xml...BundleConfig.pb");
    const aabReq = new Request(
      "https://dashboard.gootester.com/api/app/campaigns/camp_w2_1/releases/upload-binary?version_code=1&version_name=1.0.0",
      { method: "PUT", body: aabFake }
    );
    const aabRes = await customerUploadReleaseBinary(env, { id: "usr_w2_1", role: "customer" }, "camp_w2_1", aabReq);
    assert.equal(aabRes.ok, false);
    assert.equal(aabRes.status, 422);
    assert.equal(aabRes.code, "AAB_REQUIRES_UNIVERSAL_APK");

    const badBytes = new TextEncoder().encode("NOT_A_ZIP_ARCHIVE_PAYLOAD");
    const badReq = new Request(
      "https://dashboard.gootester.com/api/app/campaigns/camp_w2_1/releases/upload-binary?version_code=1&version_name=1.0.0",
      { method: "PUT", body: badBytes }
    );
    const badRes = await customerUploadReleaseBinary(env, { id: "usr_w2_1", role: "customer" }, "camp_w2_1", badReq);
    assert.equal(badRes.ok, false);
    assert.equal(badRes.status, 422);
    assert.equal(badRes.code, "INVALID_APK_BINARY");

    const rel = await d1.prepare("SELECT * FROM app_releases WHERE campaign_id = 'camp_w2_1'").first();
    assert.equal(rel, null);
  } finally {
    d1.close();
  }
});

test("WAVE2-2: Monitoring ISO-8601 blackout fixed, resolved ops_alerts reopen on outage #2, and offline P780 heartbeat does NOT resolve device alerts", async () => {
  const d1 = createMigratedD1();
  const devSecret = "synthetic_wave2_dev_secret_0123456789abcdef";
  const devHash = await sha256Hex(devSecret);
  const env = {
    DB: d1,
    APP_ENV: "test",
    WORKER_DEVICE_KEYS_JSON: JSON.stringify({ dev_w2_p780: devSecret }),
    QA_ARTIFACTS_BUCKET: createInMemoryR2Bucket()
  };
  try {
    const twoHoursAgoIso = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();

    await d1.prepare(
      `INSERT INTO registered_devices (device_id, label, status, owner_approved, secret_hash, last_heartbeat_at)
       VALUES ('dev_w2_p780', 'TINNO P780 W2', 'active', 1, ?, ?)`
    )
      .bind(devHash, twoHoursAgoIso)
      .run();

    // Seed a previously RESOLVED alert for the same dedup_key (outage #1)
    await d1.prepare(
      `INSERT INTO ops_alerts (id, dedup_key, severity, category, title, detail, related_entity_type, related_entity_id, href, state)
       VALUES ('alt_w2_prev', 'device_stale:dev_w2_p780', 'warning', 'device_offline', 'Old', 'Old', 'device', 'dev_w2_p780', '/admin/devices', 'resolved')`
    ).run();

    const alerts1 = await handleAdminAlerts(env, { id: "adm_1", role: "admin" }, null, "GET", null, {
      stateFilter: "open"
    });
    assert.equal(alerts1.ok, true);
    const staleAlert = alerts1.items.find((a) => a.dedup_key === "device_stale:dev_w2_p780");
    assert.ok(staleAlert, "Expected stale device alert to reopen on outage #2 with same-day ISO-8601 timestamp");
    assert.equal(staleAlert.state, "open");

    const nowMs = Date.now();
    const offlineBody = JSON.stringify({
      device_id: "dev_w2_p780",
      model: "P780",
      android_ver: "11",
      health: { connection_state: "offline", battery_pct: 70 }
    });
    const offlineSigned = await signWorkerV2Request({
      deviceId: "dev_w2_p780",
      secret: devSecret,
      method: "POST",
      urlOrPath: "/api/worker/v2/heartbeat",
      rawBody: offlineBody,
      timestampSec: Math.floor(nowMs / 1000),
      nonce: "nc_w2_off_1"
    });
    const hbOffline = await handleWorkerRequest(
      new Request("https://audit.example.test/api/worker/v2/heartbeat", {
        method: "POST",
        headers: offlineSigned.headers,
        body: offlineBody
      }),
      env,
      { nowMs }
    );
    assert.equal(hbOffline.ok, true);

    const stillOpenStale = await d1.prepare("SELECT state FROM ops_alerts WHERE dedup_key = 'device_stale:dev_w2_p780'").first();
    assert.equal(stillOpenStale.state, "open");
    const offlineAlert = await d1.prepare("SELECT state, severity FROM ops_alerts WHERE dedup_key = 'device_offline:dev_w2_p780'").first();
    assert.equal(offlineAlert.state, "open");
    assert.equal(offlineAlert.severity, "critical");

    const readyBody = JSON.stringify({
      device_id: "dev_w2_p780",
      model: "P780",
      android_ver: "11",
      health: { connection_state: "ready", battery_pct: 72 }
    });
    const readySigned = await signWorkerV2Request({
      deviceId: "dev_w2_p780",
      secret: devSecret,
      method: "POST",
      urlOrPath: "/api/worker/v2/heartbeat",
      rawBody: readyBody,
      timestampSec: Math.floor(nowMs / 1000) + 1,
      nonce: "nc_w2_rdy_2"
    });
    const hbReady = await handleWorkerRequest(
      new Request("https://audit.example.test/api/worker/v2/heartbeat", {
        method: "POST",
        headers: readySigned.headers,
        body: readyBody
      }),
      env,
      { nowMs: nowMs + 1000 }
    );
    assert.equal(hbReady.ok, true);

    const resolvedAlerts = await d1.prepare(
      "SELECT dedup_key, state FROM ops_alerts WHERE dedup_key IN ('device_stale:dev_w2_p780', 'device_offline:dev_w2_p780')"
    ).all();
    assert.equal(resolvedAlerts.results.length, 2);
    for (const row of resolvedAlerts.results) {
      assert.equal(row.state, "resolved");
    }
  } finally {
    d1.close();
  }
});

test("WAVE2-3: Retest decision='scheduled' creates Attempt #2 service_windows + reopens campaign", async () => {
  const d1 = createMigratedD1();
  const env = { DB: d1, APP_ENV: "test" };
  try {
    const adminPass = "AdminStepUp!2026";
    const hashed = await hashPasswordV12(adminPass);
    await d1.prepare(
      `INSERT INTO users (id, email, name, role, email_verified, password_hash)
       VALUES ('adm_w2', 'admin@example.test', 'Admin', 'admin', 1, ?)`
    )
      .bind(typeof hashed === "string" ? hashed : hashed.encoded || hashed.hash)
      .run();
    await d1.prepare(
      `INSERT INTO users (id, email, name, role, email_verified) VALUES ('usr_w2_2', 'cust@example.test', 'Cust', 'customer', 1)`
    ).run();
    await d1.prepare(
      `INSERT INTO campaigns (id, user_id, app_package, app_name, version_name, version_code, plan_tier, payment_status, status, delivery_state)
       VALUES ('camp_w2_2', 'usr_w2_2', 'com.w2.retest', 'Retest App', '1.0.0', 1, 'standard', 'paid', 'completed', 'service_window_ended')`
    ).run();
    await d1.prepare(
      `INSERT INTO service_windows (id, campaign_id, attempt_no, plan_tier, service_days, buffer_days, terms_version, status, extensions_json, created_at, updated_at)
       VALUES ('sw_w2_1', 'camp_w2_2', 1, 'standard', 14, 2, 'v12-2026-11-25', 'completed', '[]', datetime('now', '-15 days'), datetime('now'))`
    ).run();
    await d1.prepare(
      `INSERT INTO retest_refund_requests (id, campaign_id, user_id, request_type, state, reason, idempotency_key)
       VALUES ('rr_w2_1', 'camp_w2_2', 'usr_w2_2', 'retest', 'requested', 'Google requested more testing after day 14', 'idem_rr_w2_1')`
    ).run();

    const adminUser = await d1.prepare("SELECT * FROM users WHERE id = 'adm_w2'").first();
    const stepUpTokenRes = await issueAdminStepUpToken(env, adminUser, {
      password: adminPass,
      clientIp: "127.0.0.1",
      requestId: "req_w2_su"
    });
    assert.equal(stepUpTokenRes.ok, true);
    const stepUpReq = new Request("https://admin.gootester.com/api/admin/retest-refund", {
      method: "POST",
      headers: { "X-Admin-StepUp-Token": stepUpTokenRes.stepup_token }
    });
    const res = await handleAdminRetestRefund(
      env,
      adminUser,
      stepUpReq,
      "POST",
      { request_id: "rr_w2_1", decision: "scheduled", reason: "Approved free retest attempt #2" },
      { clientIp: "127.0.0.1", requestId: "req_w2_retest" }
    );
    assert.equal(res.ok, true);
    assert.ok(res.service_window, "Expected Attempt #2 service_windows row to be created");
    assert.equal(res.service_window.attempt_no, 2);
    assert.equal(res.service_window.status, "pending_start");

    const reopened = await d1.prepare("SELECT status, delivery_state FROM campaigns WHERE id = 'camp_w2_2'").first();
    assert.equal(reopened.status, "active");
    assert.equal(reopened.delivery_state, "recruiting");
  } finally {
    d1.close();
  }
});

test("WAVE2-4: Internal Testing URL gives clear INTERNAL_TESTING_URL_NOT_ELIGIBLE error, long checkout return next path (<=512) survives sanitizeNextPath, and post-approval URL change resets review", async () => {
  const internalCheck = validatePlayOptInUrl("https://play.google.com/apps/internaltest/4701234567890", "com.demo.app");
  assert.equal(internalCheck.ok, false);
  assert.equal(internalCheck.code, "INTERNAL_TESTING_URL_NOT_ELIGIBLE");

  const longReturn =
    "/app/checkout/return?order_id=ord_1234567890abcdef1234567890&payment_id=pay_0Nsfb2JkDFBssMGBJASHd00001&session_id=cks_0Nsfb2NyO29NQmkz3Bk4O99999&status=succeeded&plan=standard&intent_id=pi_abcdefghijklmnopqrstuvwxyz0123456789";
  assert.ok(longReturn.length > 200);
  assert.equal(sanitizeNextPath(longReturn), longReturn);

  const d1 = createMigratedD1();
  const env = { DB: d1, APP_ENV: "test" };
  try {
    await d1.prepare(
      `INSERT INTO users (id, email, name, role, email_verified) VALUES ('usr_w2_3', 'setup@example.test', 'SetupDev', 'customer', 1)`
    ).run();
    await d1.prepare(
      `INSERT INTO campaigns (id, user_id, app_package, app_name, version_name, version_code, plan_tier, payment_status, status, setup_state, play_optin_url)
       VALUES ('camp_w2_3', 'usr_w2_3', 'com.w2.setup', 'Setup App', '1.0.0', 1, 'standard', 'paid', 'active', 'ready_for_recruitment', 'https://play.google.com/apps/testing/com.w2.old')`
    ).run();
    await d1.prepare(
      `INSERT INTO campaign_entitlements (id, campaign_id, user_id, plan_tier, source_type, status)
       VALUES ('ent_w2_3', 'camp_w2_3', 'usr_w2_3', 'standard', 'dodo_paid', 'active')`
    ).run();
    await d1.prepare(
      `INSERT INTO campaign_setup_reviews (id, campaign_id, group_saved_attested, countries_saved_attested, admin_review_state)
       VALUES ('srw_w2_3', 'camp_w2_3', 1, 1, 'accepted')`
    ).run();

    const launchRes = await launchCampaignV12(env, { id: "usr_w2_3", role: "customer", email_verified: 1 }, {
      campaign_id: "camp_w2_3",
      group_saved_attested: true,
      play_optin_url: "https://play.google.com/apps/testing/com.w2.setup"
    });
    assert.equal(launchRes.ok, true, JSON.stringify(launchRes));
    const campAfter = await d1.prepare("SELECT setup_state FROM campaigns WHERE id = 'camp_w2_3'").first();
    const revAfter = await d1.prepare("SELECT admin_review_state FROM campaign_setup_reviews WHERE campaign_id = 'camp_w2_3'").first();
    assert.equal(campAfter.setup_state, "attested");
    assert.equal(revAfter.admin_review_state, "pending");
  } finally {
    d1.close();
  }
});
