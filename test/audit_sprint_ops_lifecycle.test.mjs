/**
 * test/audit_sprint_ops_lifecycle.test.mjs
 * ----------------------------------------------------------------------------
 * Targeted verification suite for Sprint 1-4 backend ops & lifecycle fixes:
 * - P0-5: Setup Submit 400 fix (group_saved_attested / optional countries), dynamic default_google_group, campaign_setup_reviews sync
 * - P0-6 / P0-7: Canonical state transitions (active/completed), service_entitlements sync, evaluateAllActiveServiceWindows,
 *                syncCampaignProgressCounters, accurate observed_days & service_end_at/buffer_end_at, per-campaign google_group preservation
 * - P0-8: Admin UI action contracts (register, assign, withdraw_consent, record_human_enrollment, moderate_feedback)
 * - P0-9: production_composer_v12e accurate DTO mapping (14d counts), dynamic group, real device model, google_play_decisions merge
 * - P1-3 / P0-2 / P1-6: V12.2 verified live cash revenue in getAdminAnalyticsV12B (with julianday & tester_registry fallback),
 *                       live vs test separation in getAdminOrdersV12B, $0 refund guard in handleCustomerRetestRefund,
 *                       service_entitlements hold_state sync in reviewRetestOrRefund
 * - P1-9: play_console_sync_v12f draft/400 changesNotSentForReview retry, no beta/prod/internal fallback + edit DELETE cleanup,
 *         PKCS#1/malformed PEM -> 422, service_entitlements hold_state check, campaign_setup_reviews sync, launch error surfacing
 * - P1-10: isVerifiedSourceEvent 'operator_observed' alignment & computeTesterContinuityIntervals Day 0 self-report + 14d verified source
 * - P1-15 / P2-4: webhooks_v12f campaign-scope delete block on account-wide hooks, gtwhk_ token format, 503 VAULT_KEY_UNCONFIGURED,
 *                 AbortSignal timeout + circuit breaker (10 failures -> disabled), SSRF self-origin/port/IPv6 hardening,
 *                 events-feed real device model + tester_optin_events milestones + aged-out cursor -> []
 */
import test from "node:test";
import assert from "node:assert/strict";

import { createMigratedD1 } from "./helpers/local_d1.mjs";
import { hashPasswordV12 } from "../src/lib/crypto_utils.js";
import { bootstrapInitialAdmin, issueAdminStepUpToken } from "../src/lib/auth_security.js";
import {
  DEFAULT_GOOGLE_GROUP_FALLBACK,
  buildHonestEvidenceReport,
  createOrUpdateCampaignDraft,
  launchCampaignV12,
  resolveDefaultGoogleGroup
} from "../src/lib/evidence_qa.js";
import {
  MS_PER_DAY,
  assignConsentedTesters,
  computeHumanSummaryDTO,
  computeTesterContinuityIntervals,
  evaluateAllActiveServiceWindows,
  recordTesterObservation,
  registerConsentedTester,
  requestRetestOrRefund,
  reviewCampaignSetup,
  reviewRetestOrRefund,
  saveSetupAttestation,
  startServiceWindow,
  syncCampaignProgressCounters
} from "../src/lib/human_testers_v12a.js";
import {
  deriveCampaignDimensions,
  getAdminAnalyticsV12B,
  getAdminOrdersV12B,
  getCampaignDetailInternal,
  handleAdminActivity,
  handleAdminSetupQueue,
  handleAdminTesters,
  handleCustomerRetestRefund
} from "../src/lib/v12b_routes.js";
import {
  ephemeralWebPlayAutoSync,
  recordPlayTrackSyncAndLaunch,
  syncPlayClosedTestingTrack
} from "../src/lib/play_console_sync_v12f.js";
import {
  createCustomerWebhook,
  deleteCustomerWebhook,
  dispatchWebhookEvent,
  getCampaignUnifiedEventsFeed,
  validateWebhookTargetUrl
} from "../src/lib/webhooks_v12f.js";
import { composeProductionAccessAnswers } from "../src/lib/production_composer_v12e.js";

const VAULT_KEY = "v12_audit_sprint_master_vault_key_2026_secret";

async function seedUser(d1, { id, email, name = "Test User", role = "customer" }) {
  await d1
    .prepare(
      `INSERT INTO users (id, email, name, auth_provider, email_verified, role)
       VALUES (?, ?, ?, 'email', 1, ?)`
    )
    .bind(id, email, name, role)
    .run();
  return { id, email, name, email_verified: 1, role };
}

const ADMIN_PASS = "AuditAdminStrong!2026";

async function seedAdminWithStepUp(env, id = "usr_ops_admin", email = "ops@example.test") {
  const pwHash = await hashPasswordV12(ADMIN_PASS);
  await env.DB
    .prepare(
      `INSERT INTO users (id, email, name, auth_provider, email_verified, password_hash, role)
       VALUES (?, ?, 'Ops Admin', 'email', 1, ?, 'customer')`
    )
    .bind(id, email, pwHash)
    .run();
  const boot = await bootstrapInitialAdmin(env, { userId: id, approvalRef: "AUDIT-SPRINT-TEST" });
  assert.equal(boot.ok, true);
  return { id, email, name: "Ops Admin", email_verified: 1, role: "admin", step_up_verified: true };
}

async function makeStepUpRequest(env, admin) {
  const issued = await issueAdminStepUpToken(env, admin, { password: ADMIN_PASS });
  assert.equal(issued.ok, true, `issueAdminStepUpToken failed: ${JSON.stringify(issued)}`);
  return new Request("https://example.test/api/admin/action", {
    method: "POST",
    headers: { "X-Admin-StepUp-Token": issued.stepup_token }
  });
}

const PEM_PKCS8_BEGIN = ["-----BEGIN", "PRIVATE KEY-----"].join(" ");
const PEM_PKCS8_END = ["-----END", "PRIVATE KEY-----"].join(" ");
const PEM_PKCS1_BEGIN = ["-----BEGIN", "RSA PRIVATE KEY-----"].join(" ");
const PEM_PKCS1_END = ["-----END", "RSA PRIVATE KEY-----"].join(" ");

async function generateTestServiceAccount() {
  const kp = await crypto.subtle.generateKey(
    {
      name: "RSASSA-PKCS1-v1_5",
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: "SHA-256"
    },
    true,
    ["sign", "verify"]
  );
  const pkcs8 = new Uint8Array(await crypto.subtle.exportKey("pkcs8", kp.privateKey));
  const b64 = Buffer.from(pkcs8).toString("base64");
  const lines = b64.match(/.{1,64}/g).join("\n");
  return {
    type: "service_account",
    project_id: "gootester-audit-test",
    client_email: "play-sync@example.test",
    private_key: `${PEM_PKCS8_BEGIN}\n${lines}\n${PEM_PKCS8_END}\n`,
    token_uri: "https://oauth2.googleapis.com/token"
  };
}

test("Audit-1 (P0-5 & P1-10): Setup Submit with group_saved_attested (optional countries), dynamic default_google_group & operator_observed verified source", async () => {
  const d1 = createMigratedD1();
  const env = { DB: d1, APP_ENV: "test" };
  try {
    // 1. Default group fallback when system_settings unset, then dynamic override from system_settings
    assert.equal(await resolveDefaultGoogleGroup(env), DEFAULT_GOOGLE_GROUP_FALLBACK);
    assert.equal(DEFAULT_GOOGLE_GROUP_FALLBACK, "gootester-community@googlegroups.com");
    await d1
      .prepare("INSERT OR REPLACE INTO system_settings (key, value) VALUES ('default_google_group', 'custom-testers@googlegroups.com')")
      .run();
    assert.equal(await resolveDefaultGoogleGroup(env), "custom-testers@googlegroups.com");

    const dev = await seedUser(d1, { id: "usr_p05", email: "p05@example.test" });
    const draft = await createOrUpdateCampaignDraft(env, dev, {
      app_package: "com.audit.setuptest",
      app_name: "Setup Audit App",
      version_name: "1.0.0",
      version_code: 1,
      plan_tier: "basic"
    });
    assert.equal(draft.ok, true);

    const campRowBefore = await d1.prepare("SELECT google_group FROM campaigns WHERE id = ?").bind(draft.campaign_id).first();
    assert.equal(campRowBefore.google_group, "custom-testers@googlegroups.com");

    // Grant active paid entitlement
    await d1
      .prepare(
        `INSERT INTO campaign_entitlements (id, campaign_id, user_id, source_type, plan_tier, testers_target, duration_days, status)
         VALUES ('ent_p05', ?, ?, 'dodo_paid', 'basic', 12, 14, 'active')`
      )
      .bind(draft.campaign_id, dev.id)
      .run();

    // Backward-compat: explicit countries_confirmed === false still returns 400 SETUP_INCOMPLETE
    const legacyReject = await launchCampaignV12(env, dev, {
      campaign_id: draft.campaign_id,
      group_confirmed: true,
      countries_confirmed: false
    });
    assert.equal(legacyReject.status, 400);
    assert.equal(legacyReject.code, "SETUP_INCOMPLETE");

    // CustomerSetupPage payload: group_saved_attested: true, countries_saved_attested: false -> MUST SUCCEED!
    const setupOk = await launchCampaignV12(env, dev, {
      campaign_id: draft.campaign_id,
      play_optin_url: "https://play.google.com/apps/testing/com.audit.setuptest",
      group_saved_attested: true,
      countries_saved_attested: false
    });
    assert.equal(setupOk.ok, true);
    assert.equal(setupOk.status, 200);

    // Verify campaign_setup_reviews was synced automatically
    const reviewRow = await d1
      .prepare("SELECT * FROM campaign_setup_reviews WHERE campaign_id = ?")
      .bind(draft.campaign_id)
      .first();
    assert.ok(reviewRow, "launchCampaignV12 must upsert campaign_setup_reviews");
    assert.equal(reviewRow.group_saved_attested, 1);
    assert.equal(reviewRow.countries_saved_attested, 0);
    assert.equal(reviewRow.admin_review_state, "pending");

    // P1-10: Verify operator_observed + verified_source counts in getCampaignHonestReport (evidence_qa.js)
    const admin = await seedAdminWithStepUp(env, "usr_p05_admin", "p05admin@example.test");
    const tReg = await registerConsentedTester(env, admin, {
      id: "tes_p05_1",
      pseudonym_alias: "Operator Verified Tester 1",
      consent_state: "consented",
      consent_version: "v12-2026-11-25",
      consented_at: "2026-11-01T00:00:00.000Z",
      identity_verified: true,
      regions: ["US"],
      provenance: "operator_verified"
    });
    assert.equal(tReg.ok, true);
    const asg = await assignConsentedTesters(env, admin, draft.campaign_id, {
      tester_ids: ["tes_p05_1"],
      nowMs: Date.parse("2026-11-01T00:00:00.000Z")
    });
    assert.equal(asg.ok, true);
    const obs = await recordTesterObservation(env, admin, {
      assignment_id: asg.assignments[0].id,
      event_type: "opt_in",
      observed_at: "2026-11-01T01:00:00.000Z",
      source: "operator_observed",
      verification_state: "verified_source",
      evidence_ref: "ops_verify_1",
      nowMs: Date.parse("2026-11-01T01:00:00.000Z")
    });
    assert.equal(obs.ok, true);

    const report = await buildHonestEvidenceReport(env, draft.campaign_id);
    assert.equal(report.ok, true);
    assert.equal(report.human_testing.verified_human_testers, 1);
    assert.equal(report.human_testing.reported_human_testers, 0);
    assert.equal(report.human_testing_summary.verified_human_testers, 1);
  } finally {
    d1.close();
  }
});

test("Audit-2 (P0-6 & P0-7): Admin Setup Accept -> status='active' & non-setup_incomplete; startServiceWindow -> Day advancement -> Day 14 completion & entitlement sync", async () => {
  const d1 = createMigratedD1();
  const env = { DB: d1, APP_ENV: "test" };
  const day0 = Date.parse("2026-11-01T00:00:00.000Z");
  const day = (n) => new Date(day0 + n * MS_PER_DAY).toISOString();

  try {
    const dev = await seedUser(d1, { id: "usr_lc", email: "lc@example.test" });
    const admin = await seedAdminWithStepUp(env, "usr_lc_admin", "lcadmin@example.test");

    // Seed campaign with custom per-campaign google_group + V12.2 entitlement binding
    await d1
      .prepare(
        `INSERT INTO campaigns (
           id, user_id, app_package, app_name, version_name, version_code, plan_tier,
           payment_status, google_group, play_optin_url, group_confirmed, status,
           setup_state, delivery_state, target_days, provenance
         ) VALUES (
           'camp_lc', ?, 'com.audit.lifecycle', 'Lifecycle App', '1.0.0', 1, 'basic',
           'paid', 'per-camp-custom@googlegroups.com', 'https://play.google.com/apps/testing/com.audit.lifecycle',
           1, 'awaiting_device_capacity', 'attested', 'draft', 14, 'v12_verified'
         )`
      )
      .bind(dev.id)
      .run();

    await d1
      .prepare(
        `INSERT INTO payment_orders (id, user_id, campaign_id, plan_tier, amount_usd, amount_cents, currency, environment, lifecycle_state, status)
         VALUES ('ord_lc', ?, 'camp_lc', 'basic', 6, 600, 'USD', 'live', 'paid', 'paid')`
      )
      .bind(dev.id)
      .run();

    await d1
      .prepare(
        `INSERT INTO campaign_entitlements (id, campaign_id, user_id, source_type, order_id, plan_tier, testers_target, duration_days, status)
         VALUES ('ent_lc', 'camp_lc', ?, 'dodo_paid', 'ord_lc', 'basic', 12, 14, 'active')`
      )
      .bind(dev.id)
      .run();

    await d1
      .prepare(
        `INSERT INTO service_entitlements (id, order_id, user_id, source_type, plan_tier, amount_cents, currency, target_testers, service_days, buffer_days, terms_version, state, hold_state)
         VALUES ('sent_lc', 'ord_lc', ?, 'dodo_paid', 'basic', 600, 'USD', 12, 14, 0, 'v12-2026-11-25', 'bound', 'none')`
      )
      .bind(dev.id)
      .run();

    await d1
      .prepare(
        `INSERT INTO entitlement_bindings (id, entitlement_id, order_id, campaign_id, user_id)
         VALUES ('eb_lc', 'sent_lc', 'ord_lc', 'camp_lc', ?)`
      )
      .bind(dev.id)
      .run();

    // Admin accepts setup via V12-B handleAdminSetupQueue
    const reqAccept = await makeStepUpRequest(env, admin);
    const acceptRes = await handleAdminSetupQueue(
      env,
      admin,
      reqAccept,
      "POST",
      { campaign_id: "camp_lc", decision: "accepted", note: "Verified Play Console group access." },
      {}
    );
    assert.equal(acceptRes.ok, true);

    const campAfterAccept = await d1.prepare("SELECT status, setup_state, delivery_state FROM campaigns WHERE id = 'camp_lc'").first();
    assert.equal(campAfterAccept.status, "active");
    assert.equal(campAfterAccept.setup_state, "ready_for_recruitment");
    assert.equal(campAfterAccept.delivery_state, "recruiting");

    // Campaign detail MUST NOT fall back to setup_incomplete and MUST preserve per-campaign google_group
    const detailAfterAccept = await getCampaignDetailInternal(env, "camp_lc", {
      requestingUser: dev,
      defaultGoogleGroup: "fallback-other@googlegroups.com"
    });
    assert.equal(detailAfterAccept.ok, true);
    assert.notEqual(detailAfterAccept.campaign.service_state, "setup_incomplete");
    assert.equal(detailAfterAccept.campaign.service_state, "recruiting");
    assert.equal(detailAfterAccept.campaign.google_group, "per-camp-custom@googlegroups.com");
    assert.equal(detailAfterAccept.setup.google_group, "per-camp-custom@googlegroups.com");

    // Seed 12 consented testers, assign, start service window
    for (let i = 1; i <= 12; i += 1) {
      const reg = await registerConsentedTester(env, admin, {
        id: `tes_lc_${i}`,
        pseudonym_alias: `LC Tester ${i}`,
        consent_state: "consented",
        consent_version: "v12-2026-11-25",
        consented_at: day(0),
        identity_verified: true,
        regions: ["US"],
        provenance: "operator_verified"
      });
      assert.equal(reg.ok, true);
    }

    const assignRes = await assignConsentedTesters(env, admin, "camp_lc", { count: 12, nowMs: day0 });
    assert.equal(assignRes.ok, true);
    assert.equal(
      (await d1.prepare("SELECT testers_assigned FROM campaigns WHERE id = 'camp_lc'").first()).testers_assigned,
      12
    );

    const winStart = await startServiceWindow(env, admin, "camp_lc", {
      recruitment_started_at: day(0),
      nowMs: day0
    });
    assert.equal(winStart.ok, true);

    const campAtStart = await d1.prepare("SELECT status, current_day FROM campaigns WHERE id = 'camp_lc'").first();
    assert.equal(campAtStart.status, "active");
    assert.equal(campAtStart.current_day, 1);

    const sentAtStart = await d1.prepare("SELECT state FROM service_entitlements WHERE id = 'sent_lc'").first();
    assert.equal(sentAtStart.state, "in_service");

    // Record daily verified_source observations Day 0..14 for all 12 testers
    for (const a of assignRes.assignments) {
      for (let d = 0; d <= 14; d += 1) {
        const oRes = await recordTesterObservation(env, admin, {
          assignment_id: a.id,
          event_type: "opt_in",
          observed_at: day(d),
          source: "operator_observed",
          verification_state: "verified_source",
          evidence_ref: `lc_d${d}`,
          nowMs: day0 + d * MS_PER_DAY
        });
        assert.equal(oRes.ok, true);
      }
    }

    const campAfterOptIn = await d1.prepare("SELECT testers_opted_in FROM campaigns WHERE id = 'camp_lc'").first();
    assert.equal(campAfterOptIn.testers_opted_in, 12);

    // Evaluate active service windows at Day 6 -> current_day advances to 6 (not yet expired)
    const evalDay6 = await evaluateAllActiveServiceWindows(env, { nowMs: day0 + 6 * MS_PER_DAY });
    assert.equal(evalDay6.ok, true);
    assert.equal(evalDay6.evaluated, 1);
    assert.equal(evalDay6.transitioned, 0);
    assert.equal(
      (await d1.prepare("SELECT current_day, status FROM campaigns WHERE id = 'camp_lc'").first()).current_day,
      6
    );

    // Check getCampaignDetailInternal exposes real service_end_at, buffer_end_at & observed_days > 1
    const detailMid = await getCampaignDetailInternal(env, "camp_lc", { requestingUser: dev });
    assert.equal(detailMid.ok, true);
    assert.equal(detailMid.campaign.service_state, "active_testing");
    assert.ok(detailMid.human_testing.service_clock.service_end_at, "service_end_at must be populated");
    assert.ok(detailMid.human_testing.service_clock.buffer_end_at, "buffer_end_at must be populated");
    assert.ok(detailMid.human_testing.observed_days >= 6, `Expected observed_days >= 6, got ${detailMid.human_testing.observed_days}`);

    // Evaluate active service windows at Day 14 + 1 min -> transitions to completed!
    const evalDay14 = await evaluateAllActiveServiceWindows(env, { nowMs: day0 + 14 * MS_PER_DAY + 60_000 });
    assert.equal(evalDay14.ok, true);
    assert.equal(evalDay14.evaluated, 1);
    assert.equal(evalDay14.transitioned, 1);
    assert.equal(evalDay14.completed, 1);

    const campDone = await d1.prepare("SELECT status, delivery_state, current_day FROM campaigns WHERE id = 'camp_lc'").first();
    assert.equal(campDone.status, "completed");
    assert.equal(campDone.delivery_state, "service_window_ended");
    assert.equal(campDone.current_day, 14);

    const sentDone = await d1.prepare("SELECT state FROM service_entitlements WHERE id = 'sent_lc'").first();
    assert.equal(sentDone.state, "completed");

    // Verify deriveCampaignDimensions direct unit guard: accepted setup without status='active' never returns setup_incomplete
    const dim = deriveCampaignDimensions(
      {
        id: "camp_dim",
        app_package: "com.dim.app",
        status: "onboarding",
        setup_state: "ready_for_recruitment",
        play_optin_url: "https://play.google.com/apps/testing/com.dim.app"
      },
      { entitlement: { status: "active", source_type: "dodo_paid" } }
    );
    assert.notEqual(dim.service_state, "setup_incomplete");
    assert.equal(dim.service_state, "recruiting");
  } finally {
    d1.close();
  }
});

test("Audit-3 (P1-10 & P0-9): Day-0 self-report + 14d verified source continuity & production_composer_v12e accurate DTO, group, device model & google_play_decisions", async () => {
  const d1 = createMigratedD1();
  const env = { DB: d1, APP_ENV: "test" };
  const day0 = Date.parse("2026-11-01T00:00:00.000Z");
  const day = (n, extraMs = 0) => new Date(day0 + n * MS_PER_DAY + extraMs).toISOString();

  try {
    // 1. Pure unit test on computeTesterContinuityIntervals:
    // Day 0 self-report followed by Day 0..14 daily play_console_export/operator_observed -> continuous_verified_days === 14!
    const eventsSameDay = [
      { id: "e_self_0", event_type: "opt_in", observed_at: day(0), source: "tester_self_report", verification_state: "reported", provenance: "tester_attested" }
    ];
    for (let d = 0; d <= 14; d += 1) {
      eventsSameDay.push({
        id: `e_ver_${d}`,
        event_type: d === 0 ? "opt_in" : "participation",
        observed_at: day(d, 3600_000),
        source: d % 2 === 0 ? "play_console_export" : "operator_observed",
        verification_state: "verified_source",
        provenance: d % 2 === 0 ? "play_console_export" : "operator_verified"
      });
    }
    const cSame = computeTesterContinuityIntervals(eventsSameDay, day0 + 14 * MS_PER_DAY + 3600_000);
    assert.equal(cSame.currently_opted_in, true);
    assert.equal(cSame.currently_verified_source, true);
    assert.equal(cSame.evidence_gap_detected, false);
    assert.equal(cSame.continuous_verified_days, 14);
    assert.equal(cSame.continuity_state, "verified_interval_observed");

    // Day 0 self-report followed by Day 1..15 verified -> continuous_verified_days === 14 (Day 0 unverified is NOT counted!)
    const eventsNextDay = [
      { id: "e_self_0", event_type: "opt_in", observed_at: day(0), source: "tester_self_report", verification_state: "reported", provenance: "tester_attested" }
    ];
    for (let d = 1; d <= 15; d += 1) {
      eventsNextDay.push({
        id: `e_ver_${d}`,
        event_type: "opt_in",
        observed_at: day(d),
        source: "operator_observed",
        verification_state: "verified_source",
        provenance: "operator_verified"
      });
    }
    const cNext = computeTesterContinuityIntervals(eventsNextDay, day0 + 15 * MS_PER_DAY);
    assert.equal(cNext.continuous_verified_days, 14);
    assert.equal(cNext.currently_verified_source, true);

    // 2. production_composer_v12e end-to-end verification
    await d1
      .prepare("INSERT OR REPLACE INTO system_settings (key, value) VALUES ('default_google_group', 'dynamic-group@googlegroups.com')")
      .run();
    const dev = await seedUser(d1, { id: "usr_comp", email: "comp@example.test" });
    const admin = await seedAdminWithStepUp(env, "usr_comp_admin", "compadmin@example.test");

    await d1
      .prepare(
        `INSERT INTO campaigns (
           id, user_id, app_package, app_name, version_name, version_code, plan_tier,
           payment_status, google_group, status, setup_state, delivery_state, target_days, provenance
         ) VALUES (
           'camp_comp', ?, 'com.audit.composer', 'Composer App', '2.0.0', 20, 'basic',
           'paid', NULL, 'active', 'ready_for_recruitment', 'ongoing', 14, 'v12_verified'
         )`
      )
      .bind(dev.id)
      .run();
    await d1
      .prepare(
        `INSERT INTO campaign_entitlements (id, campaign_id, user_id, source_type, plan_tier, testers_target, duration_days, status)
         VALUES ('ent_comp', 'camp_comp', ?, 'dodo_paid', 'basic', 12, 14, 'active')`
      )
      .bind(dev.id)
      .run();

    // Seed 12 testers with Day 0 self-report + Day 0..14 verified observations (relative to Date.now() so composer sees live continuity!)
    const nowMs = Date.now();
    const startMs = nowMs - 14 * MS_PER_DAY;
    for (let i = 1; i <= 12; i += 1) {
      await registerConsentedTester(env, admin, {
        id: `tes_comp_${i}`,
        pseudonym_alias: `Comp Tester ${i}`,
        consent_state: "consented",
        consent_version: "v12-2026-11-25",
        consented_at: new Date(startMs).toISOString(),
        identity_verified: true,
        regions: ["US"],
        provenance: "operator_verified"
      });
    }
    const asgComp = await assignConsentedTesters(env, admin, "camp_comp", { count: 12, nowMs: startMs });
    assert.equal(asgComp.ok, true);
    await startServiceWindow(env, admin, "camp_comp", {
      recruitment_started_at: new Date(startMs).toISOString(),
      nowMs: startMs
    });
    for (const a of asgComp.assignments) {
      await recordTesterObservation(env, admin, {
        assignment_id: a.id,
        event_type: "opt_in",
        observed_at: new Date(startMs).toISOString(),
        source: "tester_self_report",
        verification_state: "reported",
        nowMs: startMs
      });
      for (let d = 0; d <= 14; d += 1) {
        const tMs = Math.min(nowMs, startMs + d * MS_PER_DAY + 60_000);
        await recordTesterObservation(env, admin, {
          assignment_id: a.id,
          event_type: "opt_in",
          observed_at: new Date(tMs).toISOString(),
          source: "operator_observed",
          verification_state: "verified_source",
          evidence_ref: `comp_d${d}`,
          nowMs: tMs
        });
      }
    }

    // Seed real registered device with custom model (NOT TINNO P780) + verified QA run
    await d1
      .prepare(
        `INSERT INTO registered_devices (device_id, label, secret_hash, status, owner_approved, observed_model, observed_android_ver)
         VALUES ('dev_px8a', 'Pixel 8a Unit', 'hash_px8a', 'active', 1, 'Google Pixel 8a', 'Android 14')`
      )
      .run();
    await d1
      .prepare(
        `INSERT INTO app_releases (id, campaign_id, app_package, version_name, version_code)
         VALUES ('rel_comp', 'camp_comp', 'com.audit.composer', '2.0.0', 20)`
      )
      .run();
    await d1
      .prepare(
        `INSERT INTO qa_jobs (id, campaign_id, release_id, app_package, status)
         VALUES ('job_comp', 'camp_comp', 'rel_comp', 'com.audit.composer', 'succeeded')`
      )
      .run();
    await d1
      .prepare(
        `INSERT INTO qa_runs (id, job_id, attempt_no, campaign_id, release_id, device_id, outcome, evidence_status, ram_pss_mb, ram_status, jank_pct, jank_status, crash_count, crash_status, anr_count, anr_status)
         VALUES ('run_comp', 'job_comp', 1, 'camp_comp', 'rel_comp', 'dev_px8a', 'passed', 'verified', 94.5, 'measured', 0.8, 'measured', 0, 'measured', 0, 'measured')`
      )
      .run();

    // Record a V12-B google_play_decisions row (no google_outcomes row)
    await d1
      .prepare(
        `INSERT INTO google_play_decisions (id, campaign_id, decision_state, google_reported_consecutive_days, source, notes, reported_by_user_id, reported_by_role)
         VALUES ('gpd_comp', 'camp_comp', 'reported_submitted', 14, 'customer_reported', 'Applied for production', ?, 'customer')`
      )
      .bind(dev.id)
      .run();

    const composed = await composeProductionAccessAnswers(env, "camp_comp");
    assert.equal(composed.ok, true);
    assert.equal(composed.human_testers_summary.target_testers, 12);
    assert.equal(composed.human_testers_summary.verified_source_count, 12);
    assert.equal(composed.human_testers_summary.reported_opt_in_count, 12);
    assert.equal(composed.human_testers_summary.completed_14d_count, 12, "Must count all 12 testers with >= 14 continuous_verified_days");
    assert.equal(composed.sections[0].facts_used.google_group, "dynamic-group@googlegroups.com");
    assert.ok(composed.answers.recruitment_and_tester_profile.includes("dynamic-group@googlegroups.com"));
    assert.ok(composed.answers.engagement_and_testing_methodology.includes("Google Pixel 8a"));
    assert.ok(!composed.answers.engagement_and_testing_methodology.includes("TINNO P780"));
    assert.ok(composed.answers.production_readiness_and_hardware_stability.includes("Google Pixel 8a"));
    assert.ok(!composed.answers.production_readiness_and_hardware_stability.includes("TINNO P780"));
    assert.equal(composed.human_testers_summary.google_clock.state, "reported_submitted");
    assert.equal(composed.human_testers_summary.google_clock.reported_consecutive_days, 14);
    assert.equal(composed.human_testers_summary.latest_google_play_decision.id, "gpd_comp");
  } finally {
    d1.close();
  }
});

test("Audit-4 (P0-8, P0-2, P1-3, P1-6): Admin UI actions (register/assign/withdraw_consent/record_human_enrollment), $0 refund block, refund hold sync, V12.2 live revenue analytics & live/test orders", async () => {
  const d1 = createMigratedD1();
  const env = { DB: d1, APP_ENV: "test" };
  try {
    const dev = await seedUser(d1, { id: "usr_ops_dev", email: "opsdev@example.test" });
    const admin = await seedAdminWithStepUp(env, "usr_ops_lead", "opslead@example.test");

    await d1
      .prepare(
        `INSERT INTO campaigns (id, user_id, app_package, app_name, version_name, version_code, plan_tier, payment_status, status, provenance)
         VALUES ('camp_ops1', ?, 'com.audit.ops1', 'Ops App 1', '1.0.0', 1, 'standard', 'paid', 'active', 'v12_verified'),
                ('camp_zero', ?, 'com.audit.zero', 'Zero Promo App', '1.0.0', 1, 'basic', 'paid', 'active', 'v12_verified')`
      )
      .bind(dev.id, dev.id)
      .run();

    // 1. Admin UI action: register -> creates row in BOTH tester_registry and testers
    const regRes = await handleAdminTesters(
      env,
      admin,
      await makeStepUpRequest(env, admin),
      "POST",
      {
        action: "register",
        participant_ref: "pt_ui_001",
        display_alias: "UI Tester 01",
        consent_status: "consented",
        max_concurrent_assignments: 3,
        device_class_label: "Pixel 7",
        android_version_observed: "14",
        reason: "Verified signed consent form"
      },
      {}
    );
    assert.equal(regRes.ok, true);
    assert.ok(await d1.prepare("SELECT id FROM tester_registry WHERE participant_ref = 'pt_ui_001'").first());
    assert.ok(await d1.prepare("SELECT id FROM testers WHERE id = ?").bind(regRes.tester_id).first());

    // 2. Admin UI action: assign (with tester_id) -> assigns & syncs campaigns.testers_assigned
    const assignUiRes = await handleAdminTesters(
      env,
      admin,
      await makeStepUpRequest(env, admin),
      "POST",
      {
        action: "assign",
        tester_id: regRes.tester_id,
        campaign_id: "camp_ops1",
        reason: "Filling cohort slot"
      },
      {}
    );
    assert.equal(assignUiRes.ok, true);
    assert.equal(
      (await d1.prepare("SELECT testers_assigned FROM campaigns WHERE id = 'camp_ops1'").first()).testers_assigned,
      1
    );

    // 3. Admin UI action: record_human_enrollment -> writes human_tester_enrollments + tester_optin_events + syncs testers_opted_in!
    const enrollRes = await handleAdminActivity(
      env,
      admin,
      await makeStepUpRequest(env, admin),
      "POST",
      {
        action: "record_human_enrollment",
        campaign_id: "camp_ops1",
        participant_ref: "pt_ui_001",
        enrollment_status: "opted_in_verified",
        evidence_ref: "play_export_2026_11_26",
        provenance: "play_console_export",
        consent_confirmed: true,
        reason: "Verified in Play Console export"
      },
      {}
    );
    assert.equal(enrollRes.ok, true);
    assert.ok(enrollRes.optin_event_id, "Must mirror verified opt-in into tester_optin_events");
    assert.equal(
      (await d1.prepare("SELECT testers_opted_in FROM campaigns WHERE id = 'camp_ops1'").first()).testers_opted_in,
      1
    );

    // 4. Admin UI action: withdraw_consent -> revokes consent in both tester_registry & testers
    const withdrawRes = await handleAdminTesters(
      env,
      admin,
      await makeStepUpRequest(env, admin),
      "POST",
      { action: "withdraw_consent", tester_id: regRes.tester_id, reason: "Tester requested removal" },
      {}
    );
    assert.equal(withdrawRes.ok, true);
    assert.equal(
      (await d1.prepare("SELECT consent_status FROM tester_registry WHERE participant_ref = 'pt_ui_001'").first()).consent_status,
      "withdrawn"
    );
    assert.equal(
      (await d1.prepare("SELECT consent_state FROM testers WHERE id = ?").bind(regRes.tester_id).first()).consent_state,
      "revoked"
    );

    // 5. $0 promo_100 order blocks cash refund (400 NON_REFUNDABLE_ZERO_ORDER) while preserving retest!
    await d1
      .prepare(
        `INSERT INTO payment_orders (id, user_id, campaign_id, plan_tier, amount_usd, amount_cents, currency, provider, environment, lifecycle_state, status)
         VALUES ('ord_zero', ?, 'camp_zero', 'basic', 0, 0, 'USD', 'promo_100', 'live', 'paid', 'paid')`
      )
      .bind(dev.id)
      .run();
    await d1
      .prepare(
        `INSERT INTO campaign_entitlements (id, campaign_id, user_id, source_type, order_id, plan_tier, status)
         VALUES ('ent_zero', 'camp_zero', ?, 'dodo_paid', 'ord_zero', 'basic', 'active')`
      )
      .bind(dev.id)
      .run();

    const blockedZeroRefund = await handleCustomerRetestRefund(
      env,
      dev,
      "camp_zero",
      "POST",
      { request_type: "refund", reason: "Requesting cash refund on 100% promo order" },
      {}
    );
    assert.equal(blockedZeroRefund.ok, false);
    assert.equal(blockedZeroRefund.status, 400);
    assert.equal(blockedZeroRefund.code, "NON_REFUNDABLE_ZERO_ORDER");

    const allowedZeroRetest = await handleCustomerRetestRefund(
      env,
      dev,
      "camp_zero",
      "POST",
      { request_type: "retest", reason: "Google requested more closed testing engagement" },
      {}
    );
    assert.equal(allowedZeroRetest.ok, true);
    assert.equal(allowedZeroRetest.status, 201);

    // 6. reviewRetestOrRefund syncs payment_orders.refund_hold_state & service_entitlements.hold_state = 'refund_pending' on full refund approval
    await d1
      .prepare(
        `INSERT INTO payment_orders (id, user_id, campaign_id, plan_tier, amount_usd, amount_cents, currency, provider, environment, lifecycle_state, status)
         VALUES ('ord_paid_live', ?, 'camp_ops1', 'standard', 12, 1200, 'USD', 'dodopayments', 'live', 'paid', 'paid')`
      )
      .bind(dev.id)
      .run();
    await d1
      .prepare(
        `INSERT INTO campaign_entitlements (id, campaign_id, user_id, source_type, order_id, plan_tier, status)
         VALUES ('ent_paid_live', 'camp_ops1', ?, 'dodo_paid', 'ord_paid_live', 'standard', 'active')`
      )
      .bind(dev.id)
      .run();
    await d1
      .prepare(
        `INSERT INTO service_entitlements (id, order_id, user_id, source_type, plan_tier, amount_cents, currency, target_testers, service_days, buffer_days, terms_version, state, hold_state)
         VALUES ('sent_paid_live', 'ord_paid_live', ?, 'dodo_paid', 'standard', 1200, 'USD', 15, 14, 2, 'v12-2026-11-25', 'bound', 'none')`
      )
      .bind(dev.id)
      .run();
    await d1
      .prepare(
        `INSERT INTO entitlement_bindings (id, entitlement_id, order_id, campaign_id, user_id)
         VALUES ('eb_paid_live', 'sent_paid_live', 'ord_paid_live', 'camp_ops1', ?)`
      )
      .bind(dev.id)
      .run();

    const refReq = await requestRetestOrRefund(env, dev, {
      order_id: "ord_paid_live",
      campaign_id: "camp_ops1",
      case_type: "refund",
      reason: "Customer requested full refund before service start",
      requested_amount_minor: 1200
    });
    assert.equal(refReq.ok, true);
    const refApproved = await reviewRetestOrRefund(env, admin, refReq.case.id, {
      action: "approve",
      approved_amount_minor: 1200,
      decision_note: "Approved full refund"
    });
    assert.equal(refApproved.ok, true);

    const ordAfterApprove = await d1.prepare("SELECT refund_hold_state FROM payment_orders WHERE id = 'ord_paid_live'").first();
    const sentAfterApprove = await d1.prepare("SELECT hold_state FROM service_entitlements WHERE id = 'sent_paid_live'").first();
    assert.equal(ordAfterApprove.refund_hold_state, "refund_pending");
    assert.equal(sentAfterApprove.hold_state, "refund_pending");

    // 7. V12.2 Revenue Analytics & Live vs Test Orders Separation
    // Seed:
    //   - ord_v122_live: V12.2 purchase_first_v1 live paid $20 (in order_settlement_receipts ONLY, using SQLite datetime('now') format!)
    //   - ord_v122_test: V12.2 test paid $12 (MUST be excluded from live revenue KPI & cash_paid_minor!)
    //   - ord_v122_ref:  V12.2 live refunded $6 (MUST be excluded from live revenue KPI!)
    //   - ord_leg_live:  Legacy payment_fulfillments live paid $6 (no order_settlement_receipts row -> MUST be unioned!)
    //   - ord_v122_promo: $0 promo_100 receipt (MUST be excluded from cash revenue!)
    await d1
      .prepare(
        `INSERT INTO payment_orders (id, user_id, campaign_id, plan_tier, amount_usd, amount_cents, currency, provider, environment, order_flow, lifecycle_state, status)
         VALUES ('ord_v122_live', ?, NULL, 'premium', 20, 2000, 'USD', 'dodopayments', 'live', 'purchase_first_v1', 'paid', 'paid'),
                ('ord_v122_test', ?, NULL, 'standard', 12, 1200, 'USD', 'dodopayments', 'test', 'purchase_first_v1', 'paid', 'paid'),
                ('ord_v122_ref',  ?, NULL, 'basic', 6, 600, 'USD', 'dodopayments', 'live', 'purchase_first_v1', 'refunded', 'refunded'),
                ('ord_leg_live',  ?, 'camp_ops1', 'basic', 6, 600, 'USD', 'dodopayments', 'live', 'legacy_campaign', 'paid', 'paid'),
                ('ord_v122_promo',?, NULL, 'basic', 0, 0, 'USD', 'promo_100', 'live', 'purchase_first_v1', 'paid', 'paid')`
      )
      .bind(dev.id, dev.id, dev.id, dev.id, dev.id)
      .run();

    await d1
      .prepare(
        `INSERT INTO order_settlement_receipts (id, order_id, user_id, order_flow, source_type, provider, environment, provider_payment_id, amount_cents, currency, settled_at)
         VALUES ('rcpt_live',  'ord_v122_live',  ?, 'purchase_first_v1', 'dodo_paid', 'dodopayments', 'live', 'pay_live_1', 2000, 'USD', datetime('now')),
                ('rcpt_test',  'ord_v122_test',  ?, 'purchase_first_v1', 'dodo_paid', 'dodopayments', 'test', 'pay_test_1', 1200, 'USD', datetime('now')),
                ('rcpt_ref',   'ord_v122_ref',   ?, 'purchase_first_v1', 'dodo_paid', 'dodopayments', 'live', 'pay_ref_1',  600,  'USD', datetime('now')),
                ('rcpt_promo', 'ord_v122_promo', ?, 'purchase_first_v1', 'promo_100', 'promo_100',    'live', NULL,         0,    'USD', datetime('now'))`
      )
      .bind(dev.id, dev.id, dev.id, dev.id)
      .run();

    await d1
      .prepare(
        `INSERT INTO payment_fulfillments (id, order_id, provider, environment, dodo_payment_id, campaign_id, user_id, plan_tier, amount_cents, currency, fulfilled_at)
         VALUES ('pf_leg_live', 'ord_leg_live', 'dodopayments', 'live', 'pay_leg_1', 'camp_ops1', ?, 'basic', 600, 'USD', datetime('now'))`
      )
      .bind(dev.id)
      .run();

    await d1
      .prepare(
        `INSERT INTO order_refund_requests (id, order_id, user_id, status, requested_amount_cents, currency, policy_version, reason)
         VALUES ('orr_1', 'ord_v122_live', ?, 'requested', 2000, 'USD', 'v12-2026-11-25', 'Customer testing refund request visibility')`
      )
      .bind(dev.id)
      .run();

    // Also add 1 consented tester in tester_registry ONLY (while testers has 0 active consented testers since pt_ui_001 withdrew)
    await d1
      .prepare(
        `INSERT INTO tester_registry (id, participant_ref, display_alias, consent_status, availability_status)
         VALUES ('hst_fallback_1', 'pt_fb_1', 'Fallback Tester', 'consented', 'available')`
      )
      .run();

    const analytics = await getAdminAnalyticsV12B(env, { days: 30 });
    assert.equal(analytics.ok, true);
    // Live verified cash revenue = $20 (ord_v122_live) + $6 (ord_leg_live) = $26 (2600 cents), paid_orders_count = 2
    assert.equal(analytics.kpis.paid_orders_count, 2);
    const usdRev = analytics.kpis.verified_revenue_by_currency.find((r) => r.currency === "USD");
    assert.equal(usdRev?.amount_minor, 2600);
    // Same-day SQLite datetime('now') rows must NOT be dropped by julianday filter
    const dailyRevSum = analytics.daily_series.reduce((s, r) => s + Number(r.revenue_usd_minor || 0), 0);
    assert.equal(dailyRevSum, 2600);
    // Tester fallback: since active consented testers in `testers` is 0, must fall back to `tester_registry` (1)
    assert.equal(analytics.kpis.consented_available_testers_count, 1);

    // Orders summary separates live vs test cash_paid_minor & surfaces order_refund_requests cleanly
    const ordersRes = await getAdminOrdersV12B(env, {});
    assert.equal(ordersRes.ok, true);
    // Live paid orders in payment_orders: ord_paid_live (1200) + ord_v122_live (2000) + ord_leg_live (600) = 3800
    assert.equal(ordersRes.backlog_summary.cash_paid_minor, 3800);
    assert.equal(ordersRes.backlog_summary.live_cash_paid_minor, 3800);
    assert.equal(ordersRes.backlog_summary.test_cash_paid_minor, 1200);
    assert.equal(ordersRes.backlog_summary.open_refund_requests_count, 1);
    const liveOrdDto = ordersRes.page.items.find((o) => o.id === "ord_v122_live");
    assert.equal(liveOrdDto.refund_request_id, "orr_1");
    assert.equal(liveOrdDto.refund_request_status, "requested");
    assert.equal(liveOrdDto.order_refund_request.requested_amount_cents, 2000);
  } finally {
    d1.close();
  }
});

test("Audit-5 (P1-9): play_console_sync_v12f draft/400 changesNotSentForReview, no beta fallback + edit DELETE cleanup, PKCS#1 -> 422, hold_state block & launch error surfacing", async () => {
  const d1 = createMigratedD1();
  const env = { DB: d1, APP_ENV: "test", QA_VAULT_MASTER_KEY: VAULT_KEY };
  try {
    const sa = await generateTestServiceAccount();
    await d1
      .prepare("INSERT OR REPLACE INTO system_settings (key, value) VALUES ('default_google_group', 'sys-play-group@googlegroups.com')")
      .run();

    // 1. PKCS#1 RSA PRIVATE KEY & corrupt PKCS#8 return clean 422 INVALID_SERVICE_ACCOUNT_KEY (NOT uncaught 500)
    const pkcs1Res = await syncPlayClosedTestingTrack({
      serviceAccount: {
        ...sa,
        private_key: `${PEM_PKCS1_BEGIN}\nMIIEowIBAAKCAQEA\n${PEM_PKCS1_END}`
      },
      packageName: "com.audit.playsync"
    });
    assert.equal(pkcs1Res.ok, false);
    assert.equal(pkcs1Res.status, 422);
    assert.equal(pkcs1Res.code, "INVALID_SERVICE_ACCOUNT_KEY");

    const corruptPemRes = await syncPlayClosedTestingTrack({
      serviceAccount: {
        ...sa,
        private_key: `${PEM_PKCS8_BEGIN}\nYWJjZGVmZ2g=\n${PEM_PKCS8_END}`
      },
      packageName: "com.audit.playsync"
    });
    assert.equal(corruptPemRes.ok, false);
    assert.equal(corruptPemRes.status, 422);
    assert.equal(corruptPemRes.code, "INVALID_SERVICE_ACCOUNT_KEY");

    // 2. When only production/internal/beta exist -> MUST NOT fall back to beta! Returns 422 CLOSED_TRACK_NOT_FOUND & DELETEs edit!
    const deletedEdits = [];
    const noClosedFetch = async (url, init = {}) => {
      const u = String(url);
      const m = (init.method || "GET").toUpperCase();
      if (u === "https://oauth2.googleapis.com/token") {
        return new Response(JSON.stringify({ access_token: "ya29.test_tok", expires_in: 3600 }), { status: 200 });
      }
      if (u.endsWith("/edits") && m === "POST") {
        return new Response(JSON.stringify({ id: "edit_cleanup_1" }), { status: 200 });
      }
      if (u.endsWith("/edits/edit_cleanup_1/tracks") && m === "GET") {
        return new Response(
          JSON.stringify({
            tracks: [
              { track: "production", releases: [{ status: "completed", versionCodes: ["1"] }] },
              { track: "internal", releases: [{ status: "completed", versionCodes: ["2"] }] },
              { track: "beta", releases: [{ status: "completed", versionCodes: ["3"] }] }
            ]
          }),
          { status: 200 }
        );
      }
      if (u.endsWith("/edits/edit_cleanup_1") && m === "DELETE") {
        deletedEdits.push(u);
        return new Response("", { status: 204 });
      }
      return new Response(JSON.stringify({ error: { message: `Unexpected ${m} ${u}` } }), { status: 500 });
    };

    const noClosedRes = await syncPlayClosedTestingTrack({
      serviceAccount: sa,
      packageName: "com.audit.playsync",
      fetchFn: noClosedFetch
    });
    assert.equal(noClosedRes.ok, false);
    assert.equal(noClosedRes.status, 422);
    assert.equal(noClosedRes.code, "CLOSED_TRACK_NOT_FOUND");
    assert.equal(deletedEdits.length, 1, "Must call best-effort DELETE .../edits/{editId} on mid-flow failure");

    // 3. Managed Publishing / unpublished HTTP 400 on :commit automatically retries with ?changesNotSentForReview=true!
    const commitUrls = [];
    const retryCommitFetch = async (url, init = {}) => {
      const u = String(url);
      const m = (init.method || "GET").toUpperCase();
      if (u === "https://oauth2.googleapis.com/token") {
        return new Response(JSON.stringify({ access_token: "ya29.test_tok2", expires_in: 3600 }), { status: 200 });
      }
      if (u.endsWith("/edits") && m === "POST") {
        return new Response(JSON.stringify({ id: "edit_retry_1" }), { status: 200 });
      }
      if (u.endsWith("/edits/edit_retry_1/tracks") && m === "GET") {
        return new Response(
          JSON.stringify({
            tracks: [{ track: "alpha", releases: [{ name: "1.0.0", status: "completed", versionCodes: ["10"] }] }]
          }),
          { status: 200 }
        );
      }
      if (u.endsWith("/edits/edit_retry_1/testers/alpha") && m === "GET") {
        return new Response(JSON.stringify({ googleGroups: [] }), { status: 200 });
      }
      if (u.endsWith("/edits/edit_retry_1/testers/alpha") && m === "PUT") {
        return new Response(init.body, { status: 200 });
      }
      if (u.includes("/edits/edit_retry_1:commit") && m === "POST") {
        commitUrls.push(u);
        if (!u.includes("changesNotSentForReview=true")) {
          return new Response(
            JSON.stringify({ error: { message: "Changes cannot be sent for review automatically. Set changesNotSentForReview=true." } }),
            { status: 400 }
          );
        }
        return new Response(JSON.stringify({ id: "edit_retry_1" }), { status: 200 });
      }
      return new Response("Not Found", { status: 404 });
    };

    const dev = await seedUser(d1, { id: "usr_ps", email: "ps@example.test" });
    await d1
      .prepare(
        `INSERT INTO campaigns (id, user_id, app_package, app_name, version_name, version_code, plan_tier, payment_status, google_group, status, provenance)
         VALUES ('camp_ps_held', ?, 'com.audit.playsync', 'PlaySync App', '1.0.0', 1, 'basic', 'paid', NULL, 'awaiting_setup', 'v12_verified')`
      )
      .bind(dev.id)
      .run();
    await d1
      .prepare(
        `INSERT INTO payment_orders (id, user_id, campaign_id, plan_tier, amount_usd, amount_cents, currency, environment, lifecycle_state, status)
         VALUES ('ord_ps_held', ?, 'camp_ps_held', 'basic', 6, 600, 'USD', 'live', 'paid', 'paid')`
      )
      .bind(dev.id)
      .run();
    await d1
      .prepare(
        `INSERT INTO campaign_entitlements (id, campaign_id, user_id, source_type, order_id, plan_tier, status)
         VALUES ('ent_ps_held', 'camp_ps_held', ?, 'dodo_paid', 'ord_ps_held', 'basic', 'active')`
      )
      .bind(dev.id)
      .run();
    await d1
      .prepare(
        `INSERT INTO service_entitlements (id, order_id, user_id, source_type, plan_tier, amount_cents, currency, target_testers, service_days, buffer_days, terms_version, state, hold_state, hold_reason)
         VALUES ('sent_ps_held', 'ord_ps_held', ?, 'dodo_paid', 'basic', 600, 'USD', 12, 14, 0, 'v12-2026-11-25', 'bound', 'refund_pending', 'Open refund review')`
      )
      .bind(dev.id)
      .run();
    await d1
      .prepare(
        `INSERT INTO entitlement_bindings (id, entitlement_id, order_id, campaign_id, user_id)
         VALUES ('eb_ps_held', 'sent_ps_held', 'ord_ps_held', 'camp_ps_held', ?)`
      )
      .bind(dev.id)
      .run();

    // Ephemeral web auto-sync: resolves system_settings default_google_group, retries commit with changesNotSentForReview=true,
    // persists campaign_setup_reviews, BLOCKS launch on refund_pending hold_state, and SURFACES launch_error_code!
    const webRes = await ephemeralWebPlayAutoSync(
      env,
      dev,
      "camp_ps_held",
      { service_account_json: JSON.stringify(sa), auto_launch: true },
      { fetchFn: retryCommitFetch }
    );
    assert.equal(webRes.ok, true);
    assert.equal(webRes.google_group, "sys-play-group@googlegroups.com");
    assert.equal(commitUrls.length, 2);
    assert.ok(commitUrls[1].includes("changesNotSentForReview=true"));
    assert.equal(webRes.launched, false);
    assert.equal(webRes.launch_error_code, "ENTITLEMENT_HELD_OR_REVOKED");
    assert.ok(webRes.launch_error && webRes.launch_error.length > 5);

    const setupReviewRow = await d1
      .prepare("SELECT * FROM campaign_setup_reviews WHERE campaign_id = 'camp_ps_held'")
      .first();
    assert.ok(setupReviewRow, "recordPlayTrackSyncAndLaunch must persist campaign_setup_reviews");
    assert.equal(setupReviewRow.group_saved_attested, 1);
    assert.equal(setupReviewRow.admin_review_state, "pending");

    // Also verify recordPlayTrackSyncAndLaunch direct call surfaces ENTITLEMENT_REQUIRED when unpaid
    await d1
      .prepare(
        `INSERT INTO campaigns (id, user_id, app_package, app_name, version_name, version_code, plan_tier, payment_status, status, provenance)
         VALUES ('camp_ps_unpaid', ?, 'com.audit.unpaidps', 'Unpaid PS', '1.0.0', 1, 'basic', 'unpaid', 'awaiting_payment', 'v12_verified')`
      )
      .bind(dev.id)
      .run();
    const unpaidSync = await recordPlayTrackSyncAndLaunch(
      env,
      dev,
      "camp_ps_unpaid",
      { track: "alpha", edit_committed: true },
      { autoLaunch: true }
    );
    assert.equal(unpaidSync.ok, true);
    assert.equal(unpaidSync.launched, false);
    assert.equal(unpaidSync.launch_error_code, "ENTITLEMENT_REQUIRED");
  } finally {
    d1.close();
  }
});

test("Audit-6 (P1-15 & P2-4): webhooks_v12f campaign-scope delete block, gtwhk_ format, 503 vault error, SSRF hardening, timeout + circuit breaker, events-feed milestones & aged cursor", async () => {
  const d1 = createMigratedD1();
  const env = { DB: d1, APP_ENV: "test", QA_VAULT_MASTER_KEY: VAULT_KEY };
  try {
    const dev = await seedUser(d1, { id: "usr_wh", email: "wh@example.test" });
    const admin = await seedAdminWithStepUp(env, "usr_wh_admin", "whadmin@example.test");

    await d1
      .prepare(
        `INSERT INTO campaigns (id, user_id, app_package, app_name, version_name, version_code, plan_tier, payment_status, status, setup_state, delivery_state, provenance)
         VALUES ('camp_wh_1', ?, 'com.audit.wh1', 'WH App 1', '1.0.0', 1, 'basic', 'paid', 'active', 'ready_for_recruitment', 'ongoing', 'v12_verified')`
      )
      .bind(dev.id)
      .run();

    // 1. SSRF hardening: self-origin, non-443 ports, NAT64, 6to4, multicast, discard, IPv4-compat, expanded IPv4-mapped
    const ssrfBlocked = [
      "https://gootester.com/api/webhook",
      "https://api.gootester.com/hook",
      "https://totentung.tech/hook",
      "https://app.totentung.tech/hook",
      "https://hooks.example.com:8443/hook",
      "https://hooks.example.com:80/hook",
      "https://[64:ff9b::127.0.0.1]/hook",
      "https://[64:ff9b:1::10.0.0.1]/hook",
      "https://[2002:7f00:1::1]/hook",
      "https://[ff02::1]/hook",
      "https://[100::1]/hook",
      "https://[::127.0.0.1]/hook",
      "https://[0:0:0:0:0:ffff:127.0.0.1]/hook",
      "https://[::ffff:169.254.169.254]/hook"
    ];
    for (const u of ssrfBlocked) {
      const check = validateWebhookTargetUrl(u);
      assert.equal(check.ok, false, `SSRF validator MUST block ${u}`);
      assert.equal(check.code, "WEBHOOK_SSRF_BLOCKED", `Expected WEBHOOK_SSRF_BLOCKED for ${u}, got ${check.code}`);
    }
    assert.equal(validateWebhookTargetUrl("https://hooks.example.com:443/ok").ok, true);
    assert.equal(validateWebhookTargetUrl("https://hooks.example.com/ok").ok, true);

    // 2. Missing vault key returns clean 503 VAULT_KEY_UNCONFIGURED (NOT uncaught 500)
    const noVaultRes = await createCustomerWebhook(
      { DB: d1, APP_ENV: "test" },
      dev,
      { label: "No Vault Hook", target_url: "https://hooks.example.com/no-vault" }
    );
    assert.equal(noVaultRes.ok, false);
    assert.equal(noVaultRes.status, 503);
    assert.equal(noVaultRes.code, "VAULT_KEY_UNCONFIGURED");

    // 3. Account-wide webhook creation produces proper gtwhk_<48 hex> secret (NOT gtwhk_24...)
    const acctWh = await createCustomerWebhook(env, dev, {
      label: "Account Wide Hook",
      target_url: "https://hooks.example.com/acct-wide"
    });
    assert.equal(acctWh.ok, true);
    assert.match(acctWh.signing_secret, /^gtwhk_[0-9a-f]{48}$/, `Unexpected signing_secret format: ${acctWh.signing_secret}`);

    // 4. Campaign-scoped API key CANNOT delete an account-wide (campaign_id IS NULL) webhook!
    const scopedDeleteBlocked = await deleteCustomerWebhook(env, dev, acctWh.webhook.id, {
      scopedCampaignId: "camp_wh_1"
    });
    assert.equal(scopedDeleteBlocked.ok, false);
    assert.equal(scopedDeleteBlocked.status, 403);
    assert.equal(scopedDeleteBlocked.code, "CAMPAIGN_SCOPE_MISMATCH");

    // 5. Campaign-scoped webhook CAN be deleted by matching campaign-scoped API key
    const campWh = await createCustomerWebhook(env, dev, {
      label: "Scoped Hook",
      campaign_id: "camp_wh_1",
      target_url: "https://hooks.example.com/camp-scoped"
    });
    assert.equal(campWh.ok, true);
    const scopedDeleteOk = await deleteCustomerWebhook(env, dev, campWh.webhook.id, {
      scopedCampaignId: "camp_wh_1"
    });
    assert.equal(scopedDeleteOk.ok, true);

    // 6. Dispatch passes AbortSignal timeout & triggers auto-disable circuit breaker at 10 consecutive failures!
    let sawSignal = false;
    const failingFetch = async (_url, init = {}) => {
      if (init.signal) sawSignal = true;
      return new Response("Internal Server Error", { status: 500 });
    };
    for (let i = 1; i <= 10; i += 1) {
      const dRes = await dispatchWebhookEvent(env, {
        userId: dev.id,
        campaignId: "camp_wh_1",
        eventType: "setup.play_track.synced",
        payload: { attempt: i },
        fetchFn: failingFetch
      });
      assert.equal(dRes.dispatched, 1);
      assert.equal(dRes.deliveries[0].status, "failed");
    }
    assert.equal(sawSignal, true, "Outbound webhook fetch must pass AbortSignal.timeout(5000)");
    const whAfter10 = await d1
      .prepare("SELECT status, consecutive_failures FROM customer_webhooks WHERE id = ?")
      .bind(acctWh.webhook.id)
      .first();
    assert.equal(whAfter10.consecutive_failures, 10);
    assert.equal(whAfter10.status, "disabled", "Circuit breaker must disable webhook after 10 consecutive failures");

    // 11th dispatch skips disabled webhook cleanly (0 deliveries)
    const d11 = await dispatchWebhookEvent(env, {
      userId: dev.id,
      campaignId: "camp_wh_1",
      eventType: "setup.play_track.synced",
      payload: { attempt: 11 },
      fetchFn: failingFetch
    });
    assert.equal(d11.dispatched, 0);

    // 7. Unified Events Feed: real device model, tester_optin_events milestones, and aged-out cursor returns []!
    await d1
      .prepare(
        `INSERT INTO registered_devices (device_id, label, secret_hash, status, owner_approved, observed_model, observed_android_ver)
         VALUES ('dev_s24', 'Galaxy S24 Unit', 'hash_s24', 'active', 1, 'Samsung Galaxy S24', 'Android 14')`
      )
      .run();
    await d1
      .prepare(
        `INSERT INTO app_releases (id, campaign_id, app_package, version_name, version_code)
         VALUES ('rel_wh1', 'camp_wh_1', 'com.audit.wh1', '1.0.0', 1)`
      )
      .run();
    await d1
      .prepare(
        `INSERT INTO qa_jobs (id, campaign_id, release_id, app_package, status)
         VALUES ('job_wh1', 'camp_wh_1', 'rel_wh1', 'com.audit.wh1', 'succeeded')`
      )
      .run();
    await d1
      .prepare(
        `INSERT INTO qa_runs (id, job_id, attempt_no, campaign_id, release_id, device_id, outcome, evidence_status, started_at, completed_at)
         VALUES ('run_wh1', 'job_wh1', 1, 'camp_wh_1', 'rel_wh1', 'dev_s24', 'passed', 'verified', '2026-11-20T10:00:00.000Z', '2026-11-20T10:05:00.000Z')`
      )
      .run();

    await d1
      .prepare(
        `INSERT INTO campaign_entitlements (id, campaign_id, user_id, source_type, plan_tier, status)
         VALUES ('ent_wh1', 'camp_wh_1', ?, 'dodo_paid', 'basic', 'active')`
      )
      .bind(dev.id)
      .run();
    const regWh = await registerConsentedTester(env, admin, {
      id: "tes_wh_1",
      pseudonym_alias: "WH Tester 1",
      consent_state: "consented",
      consent_version: "v12-2026-11-25",
      consented_at: "2026-11-20T00:00:00.000Z",
      identity_verified: true,
      regions: ["US"],
      provenance: "operator_verified"
    });
    assert.equal(regWh.ok, true);
    const asgWh = await assignConsentedTesters(env, admin, "camp_wh_1", {
      tester_ids: ["tes_wh_1"],
      nowMs: Date.parse("2026-11-20T00:00:00.000Z")
    });
    assert.equal(asgWh.ok, true);
    await startServiceWindow(env, admin, "camp_wh_1", {
      recruitment_started_at: "2026-11-20T00:00:00.000Z",
      nowMs: Date.parse("2026-11-20T00:00:00.000Z")
    });
    await recordTesterObservation(env, admin, {
      assignment_id: asgWh.assignments[0].id,
      event_type: "opt_in",
      observed_at: "2026-11-20T08:00:00.000Z",
      source: "operator_observed",
      verification_state: "verified_source",
      evidence_ref: "wh_d1",
      nowMs: Date.parse("2026-11-20T08:00:00.000Z")
    });
    await recordTesterObservation(env, admin, {
      assignment_id: asgWh.assignments[0].id,
      event_type: "participation",
      observed_at: "2026-11-21T08:00:00.000Z",
      source: "operator_observed",
      verification_state: "verified_source",
      evidence_ref: "wh_d2",
      nowMs: Date.parse("2026-11-21T08:00:00.000Z")
    });

    const feed = await getCampaignUnifiedEventsFeed(env, dev, "camp_wh_1");
    assert.equal(feed.ok, true);
    const qaEv = feed.events.find((e) => e.event_type === "qa.p780_run.completed");
    assert.ok(qaEv);
    assert.ok(qaEv.summary.includes("Samsung Galaxy S24"), `Expected actual model in summary, got: ${qaEv.summary}`);
    assert.ok(!qaEv.summary.includes("P780"));
    assert.equal(qaEv.data.device_model, "Samsung Galaxy S24");

    const milestones = feed.events.filter((e) => e.event_type === "testing.daily_milestone");
    assert.equal(milestones.length, 2, "Must emit testing.daily_milestone from tester_optin_events");
    assert.equal(milestones[0].data.day_number, 1);
    assert.equal(milestones[1].data.day_number, 2);

    // Aged-out / unknown cursor MUST return [] rather than replaying all historical events!
    const agedFeed = await getCampaignUnifiedEventsFeed(env, dev, "camp_wh_1", {
      cursor: "evt_aged_out_nonexistent_999"
    });
    assert.equal(agedFeed.ok, true);
    assert.deepEqual(agedFeed.events, []);
    assert.equal(agedFeed.total_events, 0);
    assert.equal(agedFeed.next_cursor, "evt_aged_out_nonexistent_999");
  } finally {
    d1.close();
  }
});
