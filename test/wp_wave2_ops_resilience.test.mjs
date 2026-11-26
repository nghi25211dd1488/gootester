import assert from "node:assert/strict";
import test from "node:test";

import { createMigratedD1 } from "./helpers/local_d1.mjs";
import { hashPasswordV12, sha256Hex } from "../src/lib/crypto_utils.js";
import { issueAdminStepUpToken } from "../src/lib/auth_security.js";
import {
  adminApproveSettledDiscrepancy,
  createDodoCheckoutOrder,
  reconcileDodoPayment,
} from "../src/lib/payments_dodo.js";
import {
  createPurchaseCheckoutV122,
  createPurchaseIntentV122,
} from "../src/lib/commerce_v122.js";
import {
  getCampaignTesterBrief,
  launchCampaignV12,
  runPreflightCheck,
  upsertCampaignTesterBrief,
} from "../src/lib/evidence_qa.js";
import {
  computeHumanSummaryDTO,
  computeServiceClockDTO,
  evaluateAllActiveServiceWindows,
  generateReportVersionSnapshot,
  getPlanAvailability,
} from "../src/lib/human_testers_v12a.js";
import {
  adminCorrectCampaignPackage,
  handleAdminSupport,
  handleAdminTesters,
  handleCustomerGoogleDecision,
  handleCustomerSupport,
} from "../src/lib/v12b_routes.js";
import { runQueueWatchdog } from "../src/lib/hardware_queue.js";
import { createV12cQaJob } from "../src/lib/hardware_v12c.js";
import {
  agentReportPlayTrackSynced,
  autoSyncPlayTrackEphemeral,
  syncPlayClosedTestingTrack,
} from "../src/lib/play_console_sync_v12f.js";
import { createCustomerWebhook } from "../src/lib/webhooks_v12f.js";

const TEST_VAULT_MASTER_KEY = "synthetic_wave2_ops_vault_master_key_32bytes_ok";

async function seedAdminWithStepUp(d1, env, { id = "adm_ops_1", email = "admin.ops@example.test" } = {}) {
  const password = "AdminWave2Ops!2026";
  const hashed = await hashPasswordV12(password);
  const storedHash = typeof hashed === "string" ? hashed : hashed.encoded || hashed.hash;
  await d1
    .prepare(
      `INSERT INTO users (id, email, name, role, email_verified, password_hash)
       VALUES (?, ?, 'Ops Admin', 'admin', 1, ?)`
    )
    .bind(id, email, storedHash)
    .run();
  const adminUser = await d1.prepare("SELECT * FROM users WHERE id = ? LIMIT 1").bind(id).first();
  const makeStepUpReq = async (url = "https://admin.gootester.com/api/admin/ops") => {
    const su = await issueAdminStepUpToken(env, adminUser, {
      password,
      clientIp: "127.0.0.1",
      requestId: `req_su_${Math.random().toString(36).slice(2, 8)}`,
    });
    assert.equal(su.ok, true, `step-up issuance failed: ${JSON.stringify(su)}`);
    return new Request(url, {
      method: "POST",
      headers: { "X-Admin-StepUp-Token": su.stepup_token },
    });
  };
  return { adminUser, makeStepUpReq };
}

async function generateEphemeralTestServiceAccountPem() {
  const keyPair = await crypto.subtle.generateKey(
    {
      name: "RSASSA-PKCS1-v1_5",
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: "SHA-256",
    },
    true,
    ["sign", "verify"]
  );
  const pkcs8 = new Uint8Array(await crypto.subtle.exportKey("pkcs8", keyPair.privateKey));
  let bin = "";
  for (let i = 0; i < pkcs8.length; i++) bin += String.fromCharCode(pkcs8[i]);
  const b64 = btoa(bin);
  const wrapped = b64.match(/.{1,64}/g).join("\n");
  const hdr = ["-----BEGIN", "PRIVATE KEY-----"].join(" ");
  const ftr = ["-----END", "PRIVATE KEY-----"].join(" ");
  return {
    type: "service_account",
    project_id: "wave2-test-project",
    client_email: "play-sync-bot@example.test",
    private_key: `${hdr}\n${wrapped}\n${ftr}`,
    token_uri: "https://oauth2.googleapis.com/token",
  };
}

// ============================================================================
// 1. Outbound fetchFn Timeouts (AbortSignal.timeout)
// ============================================================================

test("WAVE2-OPS-01: Outbound fetchFn calls attach AbortSignal timeout across preflight, Dodo & Play Sync", async () => {
  const d1 = createMigratedD1();
  const env = {
    DB: d1,
    APP_ENV: "test",
    DODO_ENVIRONMENT: "test",
    DODO_PAYMENTS_TEST_API_KEY: "test_dodo_api_key_wave2_ops",
    DODO_PRODUCT_STANDARD: "pdt_test_std_wave2",
  };
  try {
    await d1
      .prepare(
        `INSERT INTO users (id, email, name, role, email_verified)
         VALUES ('usr_t1', 'timeout.dev@example.test', 'Timeout Dev', 'customer', 1)`
      )
      .run();
    await d1
      .prepare(
        `INSERT INTO campaigns (id, user_id, app_package, app_name, version_name, version_code, plan_tier, payment_status, status)
         VALUES ('camp_t1', 'usr_t1', 'com.wave2.timeout', 'Timeout App', '1.0.0', 1, 'standard', 'unpaid', 'draft')`
      )
      .run();
    await d1
      .prepare(
        `INSERT OR REPLACE INTO system_settings (key, value) VALUES ('sales_recruitment_mode', 'managed_on_demand')`
      )
      .run();

    const observedSignals = [];
    const preflightFetch = async (_url, init) => {
      observedSignals.push({ caller: "preflight", hasSignal: init?.signal instanceof AbortSignal });
      return new Response("<html><title>Timeout App - Apps on Google Play</title></html>", { status: 200 });
    };
    const user = await d1.prepare("SELECT * FROM users WHERE id = 'usr_t1'").first();
    const pf = await runPreflightCheck(
      env,
      user,
      { campaign_id: "camp_t1", app_package: "com.wave2.timeout" },
      preflightFetch
    );
    assert.equal(pf.ok, true);
    assert.equal(observedSignals[0].hasSignal, true, "runPreflightCheck must attach AbortSignal");

    const dodoFetch = async (_url, init) => {
      observedSignals.push({ caller: "dodo_checkout", hasSignal: init?.signal instanceof AbortSignal });
      return new Response(
        JSON.stringify({
          session_id: "cks_wave2_timeout_1",
          checkout_url: "https://test.checkout.dodopayments.com/session/cks_wave2_timeout_1",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    };
    const coRes = await createDodoCheckoutOrder(
      env,
      user,
      { campaign_id: "camp_t1", plan_tier: "standard", idempotency_key: "idem_wave2_t1_001" },
      { origin: "https://dashboard.gootester.com", fetchFn: dodoFetch }
    );
    assert.equal(coRes.ok, true, JSON.stringify(coRes));
    assert.equal(observedSignals[1].hasSignal, true, "createDodoCheckoutOrder must attach AbortSignal");

    // Play Console Sync outbound calls must also attach AbortSignal
    const sa = await generateEphemeralTestServiceAccountPem();
    const playSignals = [];
    const playFetch = async (url, init) => {
      playSignals.push({ url: String(url), hasSignal: init?.signal instanceof AbortSignal });
      if (String(url).includes("oauth2.googleapis.com/token")) {
        return new Response(JSON.stringify({ access_token: "ya29.test_token", expires_in: 3600 }), { status: 200 });
      }
      if (String(url).endsWith("/edits")) {
        return new Response(JSON.stringify({ id: "edit_w2_1" }), { status: 200 });
      }
      if (String(url).includes("/tracks")) {
        return new Response(
          JSON.stringify({ tracks: [{ track: "alpha", releases: [{ status: "completed", versionCodes: ["5"] }] }] }),
          { status: 200 }
        );
      }
      if (String(url).includes("/testers/alpha") && init.method === "GET") {
        return new Response(JSON.stringify({ googleGroups: [] }), { status: 200 });
      }
      if (String(url).includes("/testers/alpha") && init.method === "PUT") {
        return new Response(JSON.stringify({ googleGroups: ["gootester-community@googlegroups.com"] }), { status: 200 });
      }
      if (String(url).includes(":commit")) {
        return new Response(JSON.stringify({ id: "edit_w2_1" }), { status: 200 });
      }
      return new Response("{}", { status: 404 });
    };

    const syncRes = await syncPlayClosedTestingTrack({
      serviceAccount: sa,
      packageName: "com.wave2.timeout",
      googleGroup: "gootester-community@googlegroups.com",
      fetchFn: playFetch,
    });
    assert.equal(syncRes.ok, true, JSON.stringify(syncRes));
    assert.ok(playSignals.length >= 5);
    for (const s of playSignals) {
      assert.equal(s.hasSignal, true, `Expected AbortSignal on ${s.url}`);
    }
  } finally {
    d1.close();
  }
});

// ============================================================================
// 2. Non-Blocking Webhooks + changesNotSentForReview Metadata + Milestone/Completion Events
// ============================================================================

test("WAVE2-OPS-02: changesNotSentForReview sets manual publish warning & Play Sync uses ctx.waitUntil non-blocking webhooks", async () => {
  const d1 = createMigratedD1();
  const env = {
    DB: d1,
    APP_ENV: "test",
    QA_VAULT_MASTER_KEY: TEST_VAULT_MASTER_KEY,
  };
  try {
    await d1
      .prepare(
        `INSERT INTO users (id, email, name, role, email_verified)
         VALUES ('usr_ps1', 'playsync@example.test', 'Play Dev', 'customer', 1)`
      )
      .run();
    await d1
      .prepare(
        `INSERT INTO campaigns (id, user_id, app_package, app_name, version_name, version_code, plan_tier, payment_status, status)
         VALUES ('camp_ps1', 'usr_ps1', 'com.wave2.playsync', 'PlaySync App', '1.0.0', 1, 'standard', 'paid', 'onboarding')`
      )
      .run();
    await d1
      .prepare(
        `INSERT INTO campaign_entitlements (id, campaign_id, user_id, source_type, plan_tier, status)
         VALUES ('ent_ps1', 'camp_ps1', 'usr_ps1', 'dodo_paid', 'standard', 'active')`
      )
      .run();

    const user = await d1.prepare("SELECT * FROM users WHERE id = 'usr_ps1'").first();
    const whRes = await createCustomerWebhook(env, user, {
      campaign_id: "camp_ps1",
      label: "CI Hook",
      target_url: "https://hooks.example.test/wave2",
      events: ["setup.play_track.synced", "testing.daily_milestone", "campaign.production_packet.ready"],
    });
    assert.equal(whRes.ok, true, JSON.stringify(whRes));

    const sa = await generateEphemeralTestServiceAccountPem();
    let webhookDelivered = false;
    let resolveSlowWebhook = null;
    const slowWebhookGate = new Promise((r) => {
      resolveSlowWebhook = r;
    });

    const mockFetch = async (url, init) => {
      const u = String(url);
      if (u.startsWith("https://hooks.example.test/")) {
        await slowWebhookGate;
        webhookDelivered = true;
        return new Response("ok", { status: 200 });
      }
      if (u.includes("oauth2.googleapis.com/token")) {
        return new Response(JSON.stringify({ access_token: "ya29.ephemeral", expires_in: 3600 }), { status: 200 });
      }
      if (u.endsWith("/edits")) {
        return new Response(JSON.stringify({ id: "edit_draft_1" }), { status: 200 });
      }
      if (u.includes("/tracks")) {
        return new Response(
          JSON.stringify({ tracks: [{ track: "alpha", releases: [{ status: "completed", versionCodes: ["2"] }] }] }),
          { status: 200 }
        );
      }
      if (u.includes("/testers/alpha") && init.method === "GET") {
        return new Response(JSON.stringify({ googleGroups: [] }), { status: 200 });
      }
      if (u.includes("/testers/alpha") && init.method === "PUT") {
        return new Response(JSON.stringify({ googleGroups: ["gootester-community@googlegroups.com"] }), { status: 200 });
      }
      if (u.includes(":commit") && !u.includes("changesNotSentForReview=true")) {
        return new Response(JSON.stringify({ error: { message: "Changes cannot be sent for review automatically." } }), {
          status: 400,
        });
      }
      if (u.includes(":commit?changesNotSentForReview=true")) {
        return new Response(JSON.stringify({ id: "edit_draft_1" }), { status: 200 });
      }
      return new Response("{}", { status: 404 });
    };

    const waitUntilPromises = [];
    const fakeCtx = {
      waitUntil(p) {
        waitUntilPromises.push(p);
      },
    };

    // Ephemeral auto-sync returns IMMEDIATELY without waiting for slow webhook because ctx.waitUntil is provided!
    const res = await autoSyncPlayTrackEphemeral(
      env,
      user,
      "camp_ps1",
      { service_account_json: sa },
      { fetchFn: mockFetch, ctx: fakeCtx }
    );
    assert.equal(res.ok, true, JSON.stringify(res));
    assert.equal(res.changes_not_sent_for_review, true);
    assert.equal(res.requires_manual_publish_overview_submit, true);
    assert.equal(
      res.play_review_notice,
      "Changes were saved to Play Console with changesNotSentForReview=true. Open Play Console -> Publishing overview -> click 'Send changes for review' so Google activates your Closed Testing track."
    );
    assert.equal(waitUntilPromises.length, 1, "Webhook dispatch must be offloaded to ctx.waitUntil");
    assert.equal(webhookDelivered, false, "Response must return before slow webhook resolves");

    // Unblock webhook and await waitUntil promise
    resolveSlowWebhook();
    await Promise.all(waitUntilPromises);
    assert.equal(webhookDelivered, true);

    // Verify agentReportPlayTrackSynced also honors waitUntil + changes_not_sent_for_review warning
    const agentWaitUntil = [];
    const agentRes = await agentReportPlayTrackSynced(
      env,
      { user_id: "usr_ps1", scopes: ["agent:campaign:write"], campaign_id: "camp_ps1" },
      "camp_ps1",
      { track: "alpha", edit_committed: true, changes_not_sent_for_review: true },
      {
        fetchFn: async () => new Response("ok", { status: 200 }),
        waitUntil: (p) => agentWaitUntil.push(p),
      }
    );
    assert.equal(agentRes.ok, true);
    assert.equal(agentRes.requires_manual_publish_overview_submit, true);
    assert.ok(agentRes.play_review_notice.includes("Publishing overview"));
    assert.equal(agentWaitUntil.length, 1);
    await Promise.all(agentWaitUntil);
  } finally {
    d1.close();
  }
});

test("WAVE2-OPS-03: evaluateAllActiveServiceWindows emits testing.daily_milestone (1,7,14) & campaign.production_packet.ready on completion", async () => {
  const d1 = createMigratedD1();
  const env = {
    DB: d1,
    APP_ENV: "test",
    QA_VAULT_MASTER_KEY: TEST_VAULT_MASTER_KEY,
  };
  try {
    await d1
      .prepare(
        `INSERT INTO users (id, email, name, role, email_verified)
         VALUES ('usr_ms1', 'milestones@example.test', 'Milestone Dev', 'customer', 1)`
      )
      .run();
    const t0Ms = Date.parse("2026-11-01T00:00:00.000Z");
    const t0Iso = new Date(t0Ms).toISOString();
    const endIso = new Date(t0Ms + 14 * 86_400_000).toISOString();

    await d1
      .prepare(
        `INSERT INTO campaigns (id, user_id, app_package, app_name, version_name, version_code, plan_tier, payment_status, status, delivery_state, current_day, target_days)
         VALUES ('camp_ms1', 'usr_ms1', 'com.wave2.milestones', 'Milestone App', '1.0.0', 1, 'basic', 'paid', 'active', 'ongoing', 0, 14)`
      )
      .run();
    await d1
      .prepare(
        `INSERT INTO campaign_entitlements (id, campaign_id, user_id, source_type, plan_tier, testers_target, duration_days, status)
         VALUES ('ent_ms1', 'camp_ms1', 'usr_ms1', 'dodo_paid', 'basic', 1, 14, 'active')`
      )
      .run();
    await d1
      .prepare(
        `INSERT INTO service_windows (id, campaign_id, attempt_no, plan_tier, service_days, buffer_days, status, setup_ready_at, recruitment_started_at, started_at, service_end_at, created_at, updated_at)
         VALUES ('sw_ms1', 'camp_ms1', 1, 'basic', 14, 0, 'active', ?, ?, ?, ?, ?, ?)`
      )
      .bind(t0Iso, t0Iso, t0Iso, endIso, t0Iso, t0Iso)
      .run();

    // Seed 1 verified tester with continuous unbroken observations so Day-14 completes cleanly!
    await d1
      .prepare(
        `INSERT INTO testers (id, pseudonym_alias, status, consent_state, consent_version, consented_at, identity_verified, regions_json, capacity_limit, provenance)
         VALUES ('tst_ms1', 'AlphaHuman', 'active', 'consented', 'v12-2026-11-25', ?, 1, '["US"]', 3, 'operator_verified')`
      )
      .bind(t0Iso)
      .run();
    await d1
      .prepare(
        `INSERT INTO tester_assignments (id, campaign_id, service_window_id, attempt_no, tester_id, pseudonym_alias, state, assigned_at, updated_at)
         VALUES ('asg_ms1', 'camp_ms1', 'sw_ms1', 1, 'tst_ms1', 'AlphaHuman', 'active_observed', ?, ?)`
      )
      .bind(t0Iso, t0Iso)
      .run();
    for (let day = 0; day <= 14; day += 1) {
      const obsIso = new Date(t0Ms + day * 86_400_000).toISOString();
      await d1
        .prepare(
          `INSERT INTO tester_optin_events (id, campaign_id, assignment_id, tester_id, event_type, observed_at, source, verification_state, provenance, evidence_ref)
           VALUES (?, 'camp_ms1', 'asg_ms1', 'tst_ms1', ?, ?, 'operator_observed', 'verified_source', 'operator_verified', 'ev_ms_ok')`
        )
        .bind(`tev_ms_${day}`, day === 0 ? "opt_in" : "participation", obsIso)
        .run();
    }

    const user = await d1.prepare("SELECT * FROM users WHERE id = 'usr_ms1'").first();
    await createCustomerWebhook(env, user, {
      campaign_id: "camp_ms1",
      label: "Milestone Listener",
      target_url: "https://hooks.example.test/milestones",
      events: ["testing.daily_milestone", "campaign.production_packet.ready"],
    });

    const receivedEvents = [];
    const hookFetch = async (_url, init) => {
      const body = JSON.parse(init.body);
      receivedEvents.push({ type: body.event_type, data: body.data });
      return new Response("ok", { status: 200 });
    };

    // Day 1 -> emits testing.daily_milestone (milestone_day = 1)
    await evaluateAllActiveServiceWindows(env, { nowMs: t0Ms + 1 * 86_400_000, fetchFn: hookFetch });
    // Day 7 -> emits testing.daily_milestone (milestone_day = 7)
    await evaluateAllActiveServiceWindows(env, { nowMs: t0Ms + 7 * 86_400_000, fetchFn: hookFetch });
    // Day 14 -> emits testing.daily_milestone (milestone_day = 14) + campaign.production_packet.ready
    await evaluateAllActiveServiceWindows(env, { nowMs: t0Ms + 14 * 86_400_000, fetchFn: hookFetch });

    const milestoneDays = receivedEvents
      .filter((e) => e.type === "testing.daily_milestone")
      .map((e) => e.data.milestone_day);
    assert.deepEqual(milestoneDays, [1, 7, 14]);

    const readyEvents = receivedEvents.filter((e) => e.type === "campaign.production_packet.ready");
    assert.equal(readyEvents.length, 1, "Must emit campaign.production_packet.ready on Day-14 clean completion");
    assert.equal(readyEvents[0].data.campaign_status, "completed");
  } finally {
    d1.close();
  }
});

// ============================================================================
// 3. Eliminate N+1 Support Queries (Batched IN (...) + 80-ID Chunking)
// ============================================================================

test("WAVE2-OPS-04: Support desk batches message reads cleanly (eliminates N+1, chunks >80 tickets, hides internal notes from customers)", async () => {
  const d1 = createMigratedD1();
  const env = { DB: d1, APP_ENV: "test" };
  try {
    await d1
      .prepare(
        `INSERT INTO users (id, email, name, role, email_verified)
         VALUES ('usr_sup1', 'support.cust@example.test', 'Support Cust', 'customer', 1)`
      )
      .run();
    await d1
      .prepare(
        `INSERT INTO users (id, email, name, role, email_verified)
         VALUES ('adm_sup1', 'support.adm@example.test', 'Support Ops', 'admin', 1)`
      )
      .run();

    // Seed 95 tickets so admin GET exercises >80 chunking (chunk 1: 80 IDs, chunk 2: 15 IDs)
    const stmts = [];
    for (let i = 1; i <= 95; i += 1) {
      const tid = `tkt_batch_${String(i).padStart(3, "0")}`;
      stmts.push(
        d1
          .prepare(
            `INSERT INTO v12b_support_tickets (id, user_id, category, priority, subject, state)
             VALUES (?, 'usr_sup1', 'setup', 'normal', ?, 'open')`
          )
          .bind(tid, `Ticket Subject #${i}`)
      );
      stmts.push(
        d1
          .prepare(
            `INSERT INTO v12b_support_messages (id, ticket_id, author_user_id, author_role, author_alias, visibility, body)
             VALUES (?, ?, 'usr_sup1', 'customer', 'Support Cust', 'customer_visible', ?)`
          )
          .bind(`msg_pub_${i}`, tid, `Customer message for ticket ${i}`)
      );
      stmts.push(
        d1
          .prepare(
            `INSERT INTO v12b_support_messages (id, ticket_id, author_user_id, author_role, author_alias, visibility, body)
             VALUES (?, ?, 'adm_sup1', 'admin', 'Ops', 'internal_only', ?)`
          )
          .bind(`msg_int_${i}`, tid, `Internal note for ticket ${i}`)
      );
    }
    await d1.batch(stmts);

    // Wrap prepare() to count SQL queries against v12b_support_messages
    let msgQueryCount = 0;
    const origPrepare = d1.prepare.bind(d1);
    d1.prepare = (sql) => {
      if (String(sql).includes("FROM v12b_support_messages")) {
        msgQueryCount += 1;
      }
      return origPrepare(sql);
    };

    // Customer GET (50 tickets max) -> strictly 1 batched message query, ZERO internal_only leakage!
    msgQueryCount = 0;
    const custRes = await handleCustomerSupport(env, { id: "usr_sup1", role: "customer" }, "GET", null, {
      clientIp: "127.0.0.1",
      requestId: "req_sup_c",
    });
    assert.equal(custRes.ok, true);
    assert.equal(custRes.items.length, 50);
    assert.equal(msgQueryCount, 1, `Expected 1 batched message query for customer, got ${msgQueryCount}`);
    for (const t of custRes.items) {
      assert.equal(t.messages.length, 1);
      assert.equal(t.messages[0].visibility, "customer_visible");
    }

    // Admin GET (95 tickets) -> strictly 2 chunked batched queries (80 + 15), returns both public + internal messages!
    msgQueryCount = 0;
    const adminRes = await handleAdminSupport(env, { id: "adm_sup1", role: "admin" }, "GET", null, {
      stateFilter: "",
      clientIp: "127.0.0.1",
      requestId: "req_sup_a",
    });
    assert.equal(adminRes.ok, true);
    assert.equal(adminRes.items.length, 95);
    assert.equal(msgQueryCount, 2, `Expected 2 chunked message queries for 95 admin tickets, got ${msgQueryCount}`);
    for (const t of adminRes.items) {
      assert.equal(t.messages.length, 2, `Ticket ${t.id} should include both customer_visible & internal_only messages`);
    }
  } finally {
    d1.close();
  }
});

// ============================================================================
// 4. Unified Split-Brain Mirrors (testers, tester_optin_events, google_outcomes)
// ============================================================================

test("WAVE2-OPS-05: Split-brain mirrors stay unified across upsert_profile (ISO-2 regions), record_enrollment_status & Google decisions", async () => {
  const d1 = createMigratedD1();
  const env = { DB: d1, APP_ENV: "test" };
  try {
    const { adminUser, makeStepUpReq } = await seedAdminWithStepUp(d1, env);
    await d1
      .prepare(
        `INSERT INTO users (id, email, name, role, email_verified)
         VALUES ('usr_mir1', 'mirror@example.test', 'Mirror Dev', 'customer', 1)`
      )
      .run();
    await d1
      .prepare(
        `INSERT INTO campaigns (id, user_id, app_package, app_name, version_name, version_code, plan_tier, payment_status, status)
         VALUES ('camp_mir1', 'usr_mir1', 'com.wave2.mirror', 'Mirror App', '1.0.0', 1, 'basic', 'paid', 'active')`
      )
      .run();

    // 4a. Reject invalid ISO-2 country code
    const badIso = await handleAdminTesters(
      env,
      adminUser,
      await makeStepUpReq(),
      "POST",
      {
        action: "upsert_profile",
        participant_ref: "part_bad_iso",
        display_alias: "BadIsoTester",
        consent_status: "consented",
        availability_status: "available",
        regions: ["USA"],
      },
      { clientIp: "127.0.0.1", requestId: "req_mir_bad" }
    );
    assert.equal(badIso.ok, false);
    assert.equal(badIso.status, 422);
    assert.equal(badIso.code, "INVALID_COUNTRY_CODE");

    // 4b. upsert_profile with real ISO-2 country codes mirrors into Rev 2 `testers` & counts toward checkout capacity!
    const upRes = await handleAdminTesters(
      env,
      adminUser,
      await makeStepUpReq(),
      "POST",
      {
        action: "upsert_profile",
        participant_ref: "part_kr_01",
        display_alias: "SeoulTester01",
        consent_status: "consented",
        availability_status: "available",
        countries: ["kr", "jp"],
      },
      { clientIp: "127.0.0.1", requestId: "req_mir_up" }
    );
    assert.equal(upRes.ok, true, JSON.stringify(upRes));
    assert.deepEqual(upRes.regions, ["JP", "KR"]);

    const rev2Row = await d1.prepare("SELECT * FROM testers WHERE id = ? LIMIT 1").bind(upRes.tester_id).first();
    assert.ok(rev2Row, "upsert_profile MUST mirror into canonical Rev 2 `testers` table");
    assert.deepEqual(JSON.parse(rev2Row.regions_json), ["JP", "KR"]);
    assert.equal(rev2Row.consent_state, "consented");

    const krAvail = await getPlanAvailability(env, { target_countries: ["KR"] });
    assert.equal(krAvail.roster_summary.available_humans, 1, "Tester added via upsert_profile must count toward KR capacity");

    // 4c. Assign + record_enrollment_status ('opted_in' shorthand) mirrors into tester_assignments + tester_optin_events!
    const assignRes = await handleAdminTesters(
      env,
      adminUser,
      await makeStepUpReq(),
      "POST",
      {
        action: "assign_to_campaign",
        campaign_id: "camp_mir1",
        participant_ref: "part_kr_01",
        reason: "Assigning verified KR tester",
      },
      { clientIp: "127.0.0.1", requestId: "req_mir_asg" }
    );
    assert.equal(assignRes.ok, true, JSON.stringify(assignRes));

    const enrollUpd = await handleAdminTesters(
      env,
      adminUser,
      await makeStepUpReq(),
      "POST",
      {
        action: "record_enrollment_status",
        enrollment_id: assignRes.enrollment_id,
        status: "opted_in",
        reason: "Verified opt-in on Play Console",
        evidence_ref: "ev_kr_optin_1",
      },
      { clientIp: "127.0.0.1", requestId: "req_mir_opt" }
    );
    assert.equal(enrollUpd.ok, true, JSON.stringify(enrollUpd));
    assert.equal(enrollUpd.enrollment_status, "opted_in_verified");
    assert.ok(enrollUpd.optin_event_id, "record_enrollment_status must mirror into tester_optin_events");

    const optEvent = await d1
      .prepare("SELECT source, verification_state, event_type FROM tester_optin_events WHERE id = ?")
      .bind(enrollUpd.optin_event_id)
      .first();
    assert.equal(optEvent.source, "operator_observed");
    assert.equal(optEvent.verification_state, "verified_source");
    assert.equal(optEvent.event_type, "opt_in");

    const humanSummary = await computeHumanSummaryDTO(env, "camp_mir1");
    assert.equal(humanSummary.ok, true);
    assert.equal(humanSummary.verified_source_count, 1, "computeHumanSummaryDTO must see mirrored verified opt-in");

    // 4d. Customer Google Play decision mirrors into Rev 2 `google_outcomes` -> computeServiceClockDTO & report snapshot!
    const custUser = await d1.prepare("SELECT * FROM users WHERE id = 'usr_mir1'").first();
    const gDecRes = await handleCustomerGoogleDecision(
      env,
      custUser,
      "camp_mir1",
      {
        decision_state: "reported_approved",
        google_reported_consecutive_days: 14,
        notes: "Google Play approved production access!",
        evidence_ref: "play_approval_email_1",
      },
      { clientIp: "127.0.0.1", requestId: "req_mir_gdec" }
    );
    assert.equal(gDecRes.ok, true, JSON.stringify(gDecRes));

    const outcomeRow = await d1
      .prepare("SELECT * FROM google_outcomes WHERE campaign_id = 'camp_mir1' ORDER BY observed_at DESC LIMIT 1")
      .first();
    assert.ok(outcomeRow, "handleCustomerGoogleDecision must mirror into google_outcomes");
    assert.equal(outcomeRow.state, "reported_approved");
    assert.equal(outcomeRow.reported_consecutive_days, 14);

    const clockDto = await computeServiceClockDTO(env, "camp_mir1");
    assert.equal(clockDto.ok, true);
    assert.equal(clockDto.google_clock.state, "reported_approved");
    assert.equal(clockDto.google_clock.reported_consecutive_days, 14);

    const reportSnap = await generateReportVersionSnapshot(env, custUser, "camp_mir1", {}, { requestId: "req_mir_rep" });
    assert.equal(reportSnap.ok, true);
    assert.equal(reportSnap.report.sections.google_outcome.state, "reported_approved");
  } finally {
    d1.close();
  }
});

// ============================================================================
// 5. Admin Package Correction (Pre-Day-1 Allowed, 409 Once Active/Opted-In)
// ============================================================================

test("WAVE2-OPS-06: adminCorrectCampaignPackage succeeds pre-Day-1 and blocks 409 CAMPAIGN_ALREADY_IN_SERVICE once active/opted-in", async () => {
  const d1 = createMigratedD1();
  const env = { DB: d1, APP_ENV: "test" };
  try {
    const { adminUser, makeStepUpReq } = await seedAdminWithStepUp(d1, env);
    await d1
      .prepare(
        `INSERT INTO users (id, email, name, role, email_verified)
         VALUES ('usr_pkg1', 'pkgfix@example.test', 'Pkg Dev', 'customer', 1)`
      )
      .run();
    await d1
      .prepare(
        `INSERT INTO applications (id, user_id, package_id, display_name)
         VALUES ('app_pkg1', 'usr_pkg1', 'com.typo.oldpkg', 'Typo App')`
      )
      .run();
    await d1
      .prepare(
        `INSERT INTO campaigns (id, user_id, application_id, app_package, app_name, version_name, version_code, plan_tier, payment_status, play_optin_url, preflight_status, setup_state, group_confirmed, status, testers_opted_in)
         VALUES ('camp_pkg1', 'usr_pkg1', 'app_pkg1', 'com.typo.oldpkg', 'Typo App', '1.0.0', 1, 'standard', 'paid', 'https://play.google.com/apps/testing/com.typo.oldpkg', 'unknown', 'attested', 1, 'onboarding', 0)`
      )
      .run();
    await d1
      .prepare(
        `INSERT INTO app_releases (id, campaign_id, app_package, version_name, version_code)
         VALUES ('rel_pkg1', 'camp_pkg1', 'com.typo.oldpkg', '1.0.0', 1)`
      )
      .run();
    await d1
      .prepare(
        `INSERT INTO campaign_setup_reviews (id, campaign_id, group_saved_attested, countries_saved_attested, admin_review_state)
         VALUES ('srw_pkg1', 'camp_pkg1', 1, 1, 'accepted')`
      )
      .run();

    // Missing step-up rejected
    const noSu = await adminCorrectCampaignPackage(
      env,
      adminUser,
      new Request("https://admin.gootester.com/api/admin/campaigns/camp_pkg1/correct-package", { method: "POST" }),
      "camp_pkg1",
      { new_app_package: "com.fixed.realpkg", reason: "Customer submitted wrong package ID" },
      { clientIp: "127.0.0.1", requestId: "req_pkg_0" }
    );
    assert.equal(noSu.ok, false);
    assert.equal(noSu.status, 403);

    // Valid pre-Day-1 correction succeeds atomically
    const fixRes = await adminCorrectCampaignPackage(
      env,
      adminUser,
      await makeStepUpReq(),
      "camp_pkg1",
      { new_app_package: "com.fixed.realpkg", reason: "Customer submitted typoed package ID prior to Day 1" },
      { clientIp: "127.0.0.1", requestId: "req_pkg_1" }
    );
    assert.equal(fixRes.ok, true, JSON.stringify(fixRes));
    assert.equal(fixRes.old_app_package, "com.typo.oldpkg");
    assert.equal(fixRes.new_app_package, "com.fixed.realpkg");
    assert.equal(fixRes.application_updated, true);

    const campAfter = await d1.prepare("SELECT * FROM campaigns WHERE id = 'camp_pkg1'").first();
    const appAfter = await d1.prepare("SELECT * FROM applications WHERE id = 'app_pkg1'").first();
    const relAfter = await d1.prepare("SELECT * FROM app_releases WHERE id = 'rel_pkg1'").first();
    const revAfter = await d1.prepare("SELECT * FROM campaign_setup_reviews WHERE campaign_id = 'camp_pkg1'").first();

    assert.equal(campAfter.app_package, "com.fixed.realpkg");
    assert.equal(campAfter.play_optin_url, null);
    assert.equal(campAfter.preflight_status, "unverified");
    assert.equal(campAfter.setup_state, "missing");
    assert.equal(campAfter.group_confirmed, 0);
    assert.equal(appAfter.package_id, "com.fixed.realpkg");
    assert.equal(relAfter.app_package, "com.fixed.realpkg");
    assert.equal(revAfter.admin_review_state, "pending");

    // Block with 409 CAMPAIGN_ALREADY_IN_SERVICE once testers_opted_in > 0
    await d1.prepare("UPDATE campaigns SET testers_opted_in = 1 WHERE id = 'camp_pkg1'").run();
    const blockedOpted = await adminCorrectCampaignPackage(
      env,
      adminUser,
      await makeStepUpReq(),
      "camp_pkg1",
      { new_app_package: "com.later.change", reason: "Late package change attempt" },
      { clientIp: "127.0.0.1", requestId: "req_pkg_2" }
    );
    assert.equal(blockedOpted.ok, false);
    assert.equal(blockedOpted.status, 409);
    assert.equal(blockedOpted.code, "CAMPAIGN_ALREADY_IN_SERVICE");

    // Also block with 409 CAMPAIGN_ALREADY_IN_SERVICE when service_windows is active (even if testers_opted_in == 0)
    await d1.prepare("UPDATE campaigns SET testers_opted_in = 0 WHERE id = 'camp_pkg1'").run();
    const nowIso = new Date().toISOString();
    await d1
      .prepare(
        `INSERT INTO service_windows (id, campaign_id, attempt_no, plan_tier, service_days, buffer_days, status, setup_ready_at, recruitment_started_at, started_at)
         VALUES ('sw_pkg_active', 'camp_pkg1', 1, 'standard', 14, 2, 'active', ?, ?, ?)`
      )
      .bind(nowIso, nowIso, nowIso)
      .run();
    const blockedActive = await adminCorrectCampaignPackage(
      env,
      adminUser,
      await makeStepUpReq(),
      "camp_pkg1",
      { new_app_package: "com.later.change2", reason: "Attempt during active window" },
      { clientIp: "127.0.0.1", requestId: "req_pkg_3" }
    );
    assert.equal(blockedActive.ok, false);
    assert.equal(blockedActive.status, 409);
    assert.equal(blockedActive.code, "CAMPAIGN_ALREADY_IN_SERVICE");
  } finally {
    d1.close();
  }
});

// ============================================================================
// 6. Admin Discrepancy Override (Grants Settled AMOUNT_MISMATCH, Blocks Unpaid)
// ============================================================================

test("WAVE2-OPS-07: adminApproveSettledDiscrepancy grants verified settled AMOUNT_MISMATCH with step-up and strictly blocks unpaid orders", async () => {
  const d1 = createMigratedD1();
  const env = {
    DB: d1,
    APP_ENV: "test",
    DODO_ENVIRONMENT: "test",
    DODO_PAYMENTS_TEST_API_KEY: "test_dodo_api_key_override",
    DODO_PRODUCT_STANDARD: "pdt_test_std_ovr",
  };
  try {
    const { adminUser, makeStepUpReq } = await seedAdminWithStepUp(d1, env);
    await d1
      .prepare(
        `INSERT INTO users (id, email, name, role, email_verified)
         VALUES ('usr_ovr1', 'buyer.ovr@example.test', 'Buyer Ovr', 'customer', 1)`
      )
      .run();
    await d1
      .prepare(
        `INSERT INTO campaigns (id, user_id, app_package, app_name, version_name, version_code, plan_tier, payment_status, status)
         VALUES ('camp_ovr1', 'usr_ovr1', 'com.wave2.ovr', 'Ovr App', '1.0.0', 1, 'standard', 'unpaid', 'draft')`
      )
      .run();
    await d1
      .prepare(
        `INSERT INTO payment_orders (
           id, user_id, user_email, campaign_id, plan_tier, amount_usd, amount_cents, currency, quantity,
           provider, environment, dodo_session_id, dodo_payment_id, dodo_product_id, status, lifecycle_state,
           review_reason, order_flow
         ) VALUES (
           'ord_ovr_settled', 'usr_ovr1', 'buyer.ovr@example.test', 'camp_ovr1', 'standard', 12, 1200, 'USD', 1,
           'dodopayments', 'test', 'cks_ovr_1', 'pay_ovr_settled_1', 'pdt_test_std_ovr', 'review_required', 'review_required',
           'AMOUNT_MISMATCH', 'legacy_campaign'
         )`
      )
      .run();
    await d1
      .prepare(
        `INSERT INTO payment_orders (
           id, user_id, user_email, campaign_id, plan_tier, amount_usd, amount_cents, currency, quantity,
           provider, environment, dodo_session_id, dodo_payment_id, dodo_product_id, status, lifecycle_state,
           review_reason, order_flow
         ) VALUES (
           'ord_ovr_unpaid', 'usr_ovr1', 'buyer.ovr@example.test', 'camp_ovr1', 'standard', 12, 1200, 'USD', 1,
           'dodopayments', 'test', 'cks_ovr_unpaid', 'pay_ovr_failed_1', 'pdt_test_std_ovr', 'review_required', 'review_required',
           'AMOUNT_MISMATCH', 'legacy_campaign'
         )`
      )
      .run();

    // 1. Unpaid / failed payment MUST be blocked (409 PAYMENT_NOT_SETTLED) even with valid admin step-up!
    const unpaidFetch = async (url) => {
      if (String(url).includes("/checkouts/")) {
        return new Response(JSON.stringify({ payment_id: "pay_ovr_failed_1" }), { status: 200 });
      }
      return new Response(
        JSON.stringify({
          payment_id: "pay_ovr_failed_1",
          status: "failed",
          total_amount: 1350,
          currency: "USD",
          product_cart: [{ product_id: "pdt_test_std_ovr", quantity: 1 }],
          metadata: { order_id: "ord_ovr_unpaid", user_id: "usr_ovr1", campaign_id: "camp_ovr1", environment: "test" },
        }),
        { status: 200 }
      );
    };

    const unpaidRes = await adminApproveSettledDiscrepancy(
      env,
      adminUser,
      await makeStepUpReq(),
      "ord_ovr_unpaid",
      { reason: "Attempting override on failed order must fail closed" },
      { fetchFn: unpaidFetch, clientIp: "127.0.0.1", requestId: "req_ovr_unpaid" }
    );
    assert.equal(unpaidRes.ok, false);
    assert.equal(unpaidRes.status, 409);
    assert.equal(unpaidRes.code, "PAYMENT_NOT_SETTLED");

    const noEntYet = await d1
      .prepare("SELECT id FROM campaign_entitlements WHERE campaign_id = 'camp_ovr1'")
      .first();
    assert.equal(noEntYet, null, "Unpaid order MUST NEVER receive an entitlement");

    // 2. Authoritatively settled payment with AMOUNT_MISMATCH (1350 cents vs 1200 expected) succeeds with step-up!
    const settledFetch = async (url) => {
      if (String(url).includes("/checkouts/")) {
        return new Response(JSON.stringify({ payment_id: "pay_ovr_settled_1" }), { status: 200 });
      }
      return new Response(
        JSON.stringify({
          payment_id: "pay_ovr_settled_1",
          status: "succeeded",
          total_amount: 1350,
          currency: "USD",
          product_cart: [{ product_id: "pdt_test_std_ovr", quantity: 1 }],
          metadata: {
            order_id: "ord_ovr_settled",
            user_id: "usr_ovr1",
            campaign_id: "camp_ovr1",
            environment: "test",
          },
        }),
        { status: 200 }
      );
    };

    const okRes = await adminApproveSettledDiscrepancy(
      env,
      adminUser,
      await makeStepUpReq(),
      "ord_ovr_settled",
      { reason: "Verified Dodo dashboard settlement with FX surcharge; approved grant" },
      { fetchFn: settledFetch, clientIp: "127.0.0.1", requestId: "req_ovr_ok" }
    );
    assert.equal(okRes.ok, true, JSON.stringify(okRes));
    assert.equal(okRes.approved_override, true);
    assert.equal(okRes.lifecycle_state, "paid");
    assert.equal(okRes.review_reason, "APPROVED_DISCREPANCY_OVERRIDE");

    const updatedOrder = await d1.prepare("SELECT * FROM payment_orders WHERE id = 'ord_ovr_settled'").first();
    assert.equal(updatedOrder.lifecycle_state, "paid");
    assert.equal(updatedOrder.review_reason, "APPROVED_DISCREPANCY_OVERRIDE");

    const grantedEnt = await d1
      .prepare("SELECT * FROM campaign_entitlements WHERE campaign_id = 'camp_ovr1'")
      .first();
    assert.ok(grantedEnt, "Settled discrepancy override must grant campaign entitlement");
    assert.equal(grantedEnt.status, "active");

    const audit = await d1
      .prepare("SELECT * FROM audit_logs WHERE event_type = 'admin.settled_discrepancy_approved' AND target_id = 'ord_ovr_settled'")
      .first();
    assert.ok(audit, "Must record admin.settled_discrepancy_approved audit log");

    // 3. Also verify purchase_first_v1 order settled discrepancy override grants service_entitlements cleanly
    await d1
      .prepare(
        `INSERT INTO payment_orders (
           id, user_id, user_email, campaign_id, plan_tier, amount_usd, amount_cents, currency, quantity,
           provider, environment, dodo_session_id, dodo_payment_id, dodo_product_id, status, lifecycle_state,
           review_reason, order_flow, target_testers_snapshot, service_days_snapshot, buffer_days_snapshot, terms_version
         ) VALUES (
           'ord_pf_ovr_1', 'usr_ovr1', 'buyer.ovr@example.test', NULL, 'standard', 12, 1200, 'USD', 1,
           'dodopayments', 'test', 'cks_pf_ovr_1', 'pay_pf_ovr_1', 'pdt_test_std_ovr', 'review_required', 'review_required',
           'AMOUNT_MISMATCH', 'purchase_first_v1', 15, 14, 2, 'v12-2026-11-25'
         )`
      )
      .run();
    const pfFetch = async (url) => {
      if (String(url).includes("/checkouts/")) {
        return new Response(JSON.stringify({ payment_id: "pay_pf_ovr_1" }), { status: 200 });
      }
      return new Response(
        JSON.stringify({
          payment_id: "pay_pf_ovr_1",
          status: "succeeded",
          total_amount: 1299,
          currency: "USD",
          product_cart: [{ product_id: "pdt_test_std_ovr", quantity: 1 }],
          metadata: {
            order_id: "ord_pf_ovr_1",
            user_id: "usr_ovr1",
            order_flow: "purchase_first_v1",
            environment: "test",
          },
        }),
        { status: 200 }
      );
    };
    const pfOvrRes = await adminApproveSettledDiscrepancy(
      env,
      adminUser,
      await makeStepUpReq(),
      "ord_pf_ovr_1",
      { reason: "Verified purchase-first FX surcharge settlement in Dodo" },
      { fetchFn: pfFetch, clientIp: "127.0.0.1", requestId: "req_pf_ovr" }
    );
    assert.equal(pfOvrRes.ok, true, JSON.stringify(pfOvrRes));
    assert.equal(pfOvrRes.review_reason, "APPROVED_DISCREPANCY_OVERRIDE");
    const pfEnt = await d1.prepare("SELECT * FROM service_entitlements WHERE order_id = 'ord_pf_ovr_1'").first();
    assert.ok(pfEnt, "Purchase-first discrepancy override must grant service_entitlements");
    assert.equal(pfEnt.state, "available");
  } finally {
    d1.close();
  }
});

// ============================================================================
// 7. Tester Access Brief (AES-256-GCM Vault + Tenant Isolation) & Geo Targeting
// ============================================================================

test("WAVE2-OPS-08: Tester Brief encrypts at rest, enforces tenant isolation, and launch/commerce forward target_countries", async () => {
  const d1 = createMigratedD1();
  const env = {
    DB: d1,
    APP_ENV: "test",
    QA_VAULT_MASTER_KEY: TEST_VAULT_MASTER_KEY,
    DODO_ENVIRONMENT: "test",
    DODO_PAYMENTS_TEST_API_KEY: "test_dodo_geo_key",
    DODO_PRODUCT_BASIC: "pdt_test_basic_geo",
  };
  try {
    await d1
      .prepare(
        `INSERT INTO users (id, email, name, role, email_verified)
         VALUES ('usr_br1', 'owner.brief@example.test', 'Owner Brief', 'customer', 1)`
      )
      .run();
    await d1
      .prepare(
        `INSERT INTO users (id, email, name, role, email_verified)
         VALUES ('usr_br2', 'other.tenant@example.test', 'Other Tenant', 'customer', 1)`
      )
      .run();
    await d1
      .prepare(
        `INSERT INTO campaigns (id, user_id, app_package, app_name, version_name, version_code, plan_tier, payment_status, status)
         VALUES ('camp_br1', 'usr_br1', 'com.wave2.brief', 'Brief App', '1.0.0', 1, 'basic', 'paid', 'onboarding')`
      )
      .run();
    await d1
      .prepare(
        `INSERT INTO campaign_entitlements (id, campaign_id, user_id, source_type, plan_tier, status)
         VALUES ('ent_br1', 'camp_br1', 'usr_br1', 'dodo_paid', 'basic', 'active')`
      )
      .run();

    const owner = await d1.prepare("SELECT * FROM users WHERE id = 'usr_br1'").first();
    const other = await d1.prepare("SELECT * FROM users WHERE id = 'usr_br2'").first();

    // Upsert encrypted tester brief
    const secretNote = "Login with demo-user-99 / passcode=SuperSecretWave2Pin!99";
    const secretCodes = ["PROMO-ALPHA-01", "PROMO-BETA-02", "PROMO-GAMMA-03"];
    const saveRes = await upsertCampaignTesterBrief(env, owner, "camp_br1", {
      app_pricing_type: "paid",
      login_type: "email_password",
      access_notes: secretNote,
      promo_codes: secretCodes,
      release_notes_for_testers: "Please test onboarding and dark mode checkout flow.",
    });
    assert.equal(saveRes.ok, true, JSON.stringify(saveRes));
    assert.equal(saveRes.tester_brief.promo_codes_count, 3);
    assert.equal(saveRes.tester_brief.access_notes_encrypted, true);
    assert.equal(saveRes.tester_brief.promo_codes_encrypted, true);
    assert.equal(saveRes.tester_brief.access_notes, secretNote);
    assert.deepEqual(saveRes.tester_brief.promo_codes, secretCodes);

    // Verify ZERO plaintext secret stored in D1!
    const rawRow = await d1.prepare("SELECT * FROM campaign_tester_briefs WHERE campaign_id = 'camp_br1'").first();
    assert.ok(rawRow.access_notes_cipher_b64 && rawRow.access_notes_iv_b64);
    assert.ok(rawRow.promo_codes_cipher_b64 && rawRow.promo_codes_iv_b64);
    assert.equal(rawRow.promo_codes_count, 3);
    const serializedRaw = JSON.stringify(rawRow);
    assert.equal(serializedRaw.includes("SuperSecretWave2Pin"), false, "Plaintext access_notes must NEVER exist in D1");
    assert.equal(serializedRaw.includes("PROMO-ALPHA-01"), false, "Plaintext promo_codes must NEVER exist in D1");

    // Owner read decrypts cleanly
    const readOwn = await getCampaignTesterBrief(env, owner, "camp_br1");
    assert.equal(readOwn.ok, true);
    assert.equal(readOwn.tester_brief.access_notes, secretNote);
    assert.deepEqual(readOwn.tester_brief.promo_codes, secretCodes);

    // Other tenant STRICTLY blocked (403 FORBIDDEN)
    const readOther = await getCampaignTesterBrief(env, other, "camp_br1");
    assert.equal(readOther.ok, false);
    assert.equal(readOther.status, 403);
    const writeOther = await upsertCampaignTesterBrief(env, other, "camp_br1", {
      app_pricing_type: "free",
    });
    assert.equal(writeOther.ok, false);
    assert.equal(writeOther.status, 403);

    // Launch with target_countries + play_changes_sent_for_review + inline tester_brief
    const launchRes = await launchCampaignV12(env, owner, {
      campaign_id: "camp_br1",
      group_saved_attested: true,
      target_countries: ["kr", "us"],
      play_changes_sent_for_review: false,
      tester_brief: {
        app_pricing: "freemium_paywall",
        login_method: "phone_sms_otp",
        release_notes: "Updated paywall brief via launch",
      },
    });
    assert.equal(launchRes.ok, true, JSON.stringify(launchRes));
    assert.equal(launchRes.countries_confirmed, 1);
    assert.deepEqual(launchRes.target_countries, ["KR", "US"]);
    assert.equal(launchRes.play_changes_sent_for_review, false);
    assert.ok(launchRes.play_review_notice);

    const campGeo = await d1.prepare("SELECT target_countries_json, countries_confirmed FROM campaigns WHERE id = 'camp_br1'").first();
    assert.deepEqual(JSON.parse(campGeo.target_countries_json), ["KR", "US"]);
    assert.equal(campGeo.countries_confirmed, 1);

    const briefAfterLaunch = await getCampaignTesterBrief(env, owner, "camp_br1");
    assert.equal(briefAfterLaunch.tester_brief.app_pricing_type, "freemium_paywall");
    assert.equal(briefAfterLaunch.tester_brief.login_type, "phone_otp");

    // Minimal fixture without vault master key falls back safely to redacted preview (zero plaintext secrets in D1)
    const noKeyEnv = { DB: d1, APP_ENV: "test" };
    const noKeyRes = await upsertCampaignTesterBrief(noKeyEnv, owner, "camp_br1", {
      app_pricing_type: "paid",
      login_type: "email_password",
      access_notes: "Use demo@example.test with password=TopSecretNoKey123",
      promo_codes: ["NOKEY-CODE-1", "NOKEY-CODE-2"],
    });
    assert.equal(noKeyRes.ok, true, JSON.stringify(noKeyRes));
    assert.equal(noKeyRes.tester_brief.promo_codes_count, 2);
    const noKeyRow = await d1.prepare("SELECT * FROM campaign_tester_briefs WHERE campaign_id = 'camp_br1'").first();
    assert.equal(noKeyRow.access_notes_cipher_b64, null);
    assert.equal(noKeyRow.promo_codes_cipher_b64, null);
    assert.equal(JSON.stringify(noKeyRow).includes("TopSecretNoKey123"), false);
    assert.equal(JSON.stringify(noKeyRow).includes("NOKEY-CODE-1"), false);

    // V12.2 Purchase Intent + Checkout forward target_countries into capacity_reservations!
    await d1
      .prepare(`INSERT OR REPLACE INTO system_settings (key, value) VALUES ('sales_recruitment_mode', 'managed_on_demand')`)
      .run();
    const intentRes = await createPurchaseIntentV122(env, owner, {
      tier: "basic",
      target_countries: ["KR", "US"],
    });
    assert.equal(intentRes.ok, true, JSON.stringify(intentRes));
    assert.deepEqual(intentRes.intent.target_countries, ["KR", "US"]);

    const chkRes = await createPurchaseCheckoutV122(
      env,
      owner,
      {
        intent_id: intentRes.intent.id,
        accepted_terms: true,
        terms_version: intentRes.intent.quote.terms_version,
        target_countries: ["KR", "US"],
      },
      {
        origin: "https://dashboard.gootester.com",
        fetchFn: async () =>
          new Response(
            JSON.stringify({
              session_id: "cks_geo_1",
              checkout_url: "https://test.checkout.dodopayments.com/session/cks_geo_1",
            }),
            { status: 200 }
          ),
      }
    );
    assert.equal(chkRes.ok, true, JSON.stringify(chkRes));
    const capRow = await d1
      .prepare("SELECT target_regions_json FROM capacity_reservations WHERE order_id = ? LIMIT 1")
      .bind(chkRes.order_id)
      .first();
    assert.ok(capRow);
    assert.deepEqual(JSON.parse(capRow.target_regions_json), ["KR", "US"]);
  } finally {
    d1.close();
  }
});

// ============================================================================
// 8. Default P780 anonymous_guest_flow on Launch/Daily/Smoke Jobs When Pool Empty
// ============================================================================

test("WAVE2-OPS-09: Empty qa_account_pool defaults allow_anonymous_smoke = 1 on launch, daily watchdog, and smoke createV12cQaJob", async () => {
  const d1 = createMigratedD1();
  const env = { DB: d1, APP_ENV: "test" };
  try {
    const devHash = await sha256Hex("synthetic_p780_secret_wave2");
    await d1
      .prepare(
        `INSERT INTO registered_devices (device_id, label, status, owner_approved, secret_hash, last_heartbeat_at)
         VALUES ('dev_p780_w2', 'TINNO P780', 'active', 1, ?, datetime('now'))`
      )
      .bind(devHash)
      .run();
    await d1
      .prepare(
        `INSERT INTO users (id, email, name, role, email_verified)
         VALUES ('usr_anon1', 'anon.smoke@example.test', 'Anon Dev', 'customer', 1)`
      )
      .run();
    await d1
      .prepare(
        `INSERT INTO users (id, email, name, role, email_verified)
         VALUES ('adm_anon1', 'anon.adm@example.test', 'Anon Admin', 'admin', 1)`
      )
      .run();
    await d1
      .prepare(
        `INSERT INTO campaigns (id, user_id, app_package, app_name, version_name, version_code, plan_tier, payment_status, status)
         VALUES ('camp_anon1', 'usr_anon1', 'com.wave2.anonsmoke', 'Anon Smoke App', '1.0.0', 1, 'standard', 'paid', 'onboarding')`
      )
      .run();
    await d1
      .prepare(
        `INSERT INTO campaign_entitlements (id, campaign_id, user_id, source_type, plan_tier, status)
         VALUES ('ent_anon1', 'camp_anon1', 'usr_anon1', 'dodo_paid', 'standard', 'active')`
      )
      .run();

    const owner = await d1.prepare("SELECT * FROM users WHERE id = 'usr_anon1'").first();
    const admin = await d1.prepare("SELECT * FROM users WHERE id = 'adm_anon1'").first();

    // 1. launchCampaignV12 with 0 qa_account_pool rows -> allow_anonymous_smoke = 1, requested_identities_json = NULL
    const launchRes = await launchCampaignV12(env, owner, {
      campaign_id: "camp_anon1",
      group_confirmed: true,
    });
    assert.equal(launchRes.ok, true, JSON.stringify(launchRes));
    assert.equal(launchRes.allow_anonymous_smoke, true);

    const launchJob = await d1.prepare("SELECT * FROM qa_jobs WHERE id = ?").bind(launchRes.job_id).first();
    assert.equal(launchJob.operation_type, "launch_smoke_tour");
    assert.equal(launchJob.allow_anonymous_smoke, 1);
    assert.equal(launchJob.requested_identities_json, null);
    assert.equal(launchJob.login_recipe_mode, "anonymous_guest_flow");

    // Verify human tester count is strictly untouched (C-025)
    const campCheck = await d1.prepare("SELECT testers_opted_in FROM campaigns WHERE id = 'camp_anon1'").first();
    assert.equal(Number(campCheck.testers_opted_in || 0), 0);

    // 2. runQueueWatchdog(scheduleDaily: true) with 0 qa_account_pool rows -> daily_patrol with allow_anonymous_smoke = 1
    const wdRes = await runQueueWatchdog(env, { scheduleDaily: true });
    assert.equal(wdRes.ok, true);
    assert.equal(wdRes.scheduled_count, 1);
    const dailyJob = await d1
      .prepare("SELECT * FROM qa_jobs WHERE campaign_id = 'camp_anon1' AND operation_type = 'daily_patrol' LIMIT 1")
      .first();
    assert.ok(dailyJob);
    assert.equal(dailyJob.allow_anonymous_smoke, 1);
    assert.equal(dailyJob.requested_identities_json, null);
    assert.equal(dailyJob.login_recipe_mode, "anonymous_guest_flow");

    // 3. createV12cQaJob for smoke_qa with 0 pool rows & 0 approved identities -> defaults allow_anonymous_smoke = 1 and queues cleanly!
    const smokeJobRes = await createV12cQaJob(env, admin, {
      campaign_id: "camp_anon1",
      operation_type: "smoke_qa",
    });
    assert.equal(smokeJobRes.ok, true, JSON.stringify(smokeJobRes));
    assert.equal(smokeJobRes.blocked, false);
    assert.equal(smokeJobRes.job.allow_anonymous_smoke, true);
    const smokeRow = await d1.prepare("SELECT * FROM qa_jobs WHERE id = ?").bind(smokeJobRes.job.id).first();
    assert.equal(smokeRow.status, "queued");
    assert.equal(smokeRow.allow_anonymous_smoke, 1);
    assert.equal(smokeRow.requested_identities_json, null);
    assert.equal(smokeRow.login_recipe_mode, "anonymous_guest_flow");

    // 4. Explicit allow_anonymous_smoke: false still blocks with EMPTY_IDENTITY_INVENTORY!
    const explicitBlockRes = await createV12cQaJob(env, admin, {
      campaign_id: "camp_anon1",
      operation_type: "smoke_qa",
      allow_anonymous_smoke: false,
    });
    assert.equal(explicitBlockRes.ok, true);
    assert.equal(explicitBlockRes.blocked, true);
    assert.equal(explicitBlockRes.code, "EMPTY_IDENTITY_INVENTORY");
  } finally {
    d1.close();
  }
});
