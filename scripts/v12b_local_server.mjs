#!/usr/bin/env node
/**
 * GOOtester V12-B Local Isolated Runtime Server for Playwright E2E & Screenshot Capture
 * ------------------------------------------------------------------------------------
 * Serves the REAL compiled V12-B Vite bundle (`dist/`) through the REAL Cloudflare
 * Worker router (`src/worker.js`) backed by an isolated in-memory `LocalD1` database
 * migrated through 0001 + 0002 + (0003 if present) + 0004 and seeded strictly with
 * 100% synthetic labeled demo fixtures (ZERO real PII, ZERO real serials, ZERO live calls).
 */
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

import worker from "../src/worker.js";
import { createMigratedD1 } from "../test/helpers/local_d1.mjs";
import { bootstrapInitialAdmin, registerEmailUser, verifyEmailToken } from "../src/lib/auth_security.js";
import { registerDevice } from "../src/lib/hardware_queue.js";
import { createInMemoryR2Bucket } from "../src/lib/r2_storage_v12d.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const PORT = Number(process.env.PORT || process.env.V12B_PORT || 8788);
const HOST = "127.0.0.1";
const ORIGIN = `http://${HOST}:${PORT}`;
const DIST_DIR = path.join(REPO_ROOT, "dist");

// Fallback valid 1x1 PNG (lime pixel) used only if landing studio PNG is absent
const FALLBACK_VALID_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64"
);

function mimeType(rel) {
  if (rel.endsWith(".html")) return "text/html; charset=utf-8";
  if (rel.endsWith(".css")) return "text/css; charset=utf-8";
  if (rel.endsWith(".js") || rel.endsWith(".mjs")) return "application/javascript; charset=utf-8";
  if (rel.endsWith(".svg")) return "image/svg+xml";
  if (rel.endsWith(".png")) return "image/png";
  if (rel.endsWith(".webp")) return "image/webp";
  if (rel.endsWith(".webmanifest")) return "application/manifest+json; charset=utf-8";
  if (rel.endsWith(".xml")) return "application/xml; charset=utf-8";
  if (rel.endsWith(".md")) return "text/markdown; charset=utf-8";
  if (rel.endsWith(".txt")) return "text/plain; charset=utf-8";
  if (rel.endsWith(".json")) return "application/json; charset=utf-8";
  if (rel.endsWith(".ico")) return "image/x-icon";
  return "application/octet-stream";
}

function createDistAssetsBinding() {
  return {
    async fetch(req) {
      const u = new URL(req.url);
      const rel = u.pathname === "/" ? "/index.html" : u.pathname;
      const safeRel = path.normalize(rel).replace(/^(\.\.[/\\])+/, "");
      const abs = path.join(DIST_DIR, safeRel);
      if (!abs.startsWith(DIST_DIR) || !fs.existsSync(abs) || fs.statSync(abs).isDirectory()) {
        return new Response("Not Found", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
      }
      return new Response(fs.readFileSync(abs), {
        status: 200,
        headers: { "Content-Type": mimeType(safeRel) }
      });
    }
  };
}

async function seedSyntheticFixtures(db, env) {
  const delivered = [];
  env.EMAIL_DELIVERY_HOOK = async (msg) => delivered.push(msg);

  // 1. Seed verified customer accounts (Tenant A + Tenant B) and verified Admin account
  const makeUser = async (email, password, name) => {
    const reg = await registerEmailUser(env, { email, password, name }, { ipAddress: "127.0.0.1", requestId: "req_seed" });
    if (!reg.ok) throw new Error(`Seed register failed for ${email}: ${reg.code}`);
    const deliveryTok =
      reg.verification_token_for_delivery ||
      [...delivered].reverse().find((m) => m.purpose === "verify_email" && m.email === email.toLowerCase())?.token;
    const ver = await verifyEmailToken(env, deliveryTok, { ipAddress: "127.0.0.1", requestId: "req_seed" });
    if (!ver.ok) throw new Error(`Seed verify failed for ${email}: ${ver.code}`);
    const row = await db.prepare("SELECT id, email, name FROM users WHERE email = ? LIMIT 1").bind(email).first();
    return row;
  };

  const devA = await makeUser("dev_demo@example.test", "DemoPass!123", "Demo Indie Dev");
  const devB = await makeUser("dev_other@example.test", "DemoPass!123", "Other Indie Dev");
  await makeUser("dev_fresh@example.test", "DemoPass!123", "Fresh Indie Dev");
  const admin = await makeUser("ops_demo@example.test", "AdminPass!123", "Ops Lead");
  await bootstrapInitialAdmin(env, { userId: admin.id, approvalRef: "LOCAL-SYNTHETIC-DEMO" });

  // 2. Seed 16 consented available human testers in canonical Rev 2 `testers` table (and `tester_registry`)
  //    so Basic (12) & Standard (15) have verified capacity (purchasable: true) while Premium (25) truthfully shows capacity-blocked!
  for (let i = 1; i <= 16; i += 1) {
    const num = String(i).padStart(2, "0");
    await db
      .prepare(
        `INSERT OR IGNORE INTO testers (
          id, pseudonym_alias, status, consent_state, consent_version, consented_at,
          identity_verified, identity_fingerprint_hash, regions_json, device_class,
          capacity_limit, provenance
        ) VALUES (?, ?, 'active', 'consented', 'consent-v12a-r2', '2026-11-10T09:00:00Z', 1, ?, '["US","GB"]', 'android_phone', 3, 'synthetic_local_test')`
      )
      .bind(`human_ref_${num}`, `Tester #${num}`, `fp_demo_synth_${num}`)
      .run();
    await db
      .prepare(
        `INSERT OR IGNORE INTO tester_registry (
          id, participant_ref, display_alias, consent_status, consent_recorded_at,
          availability_status, max_concurrent_assignments, android_version_observed, device_class_label
        ) VALUES (?, ?, ?, 'consented', '2026-11-10T09:00:00Z', 'available', 3, 'Android 14', 'Phone')`
      )
      .bind(`hst_demo_${num}`, `human_ref_${num}`, `Tester #${num}`)
      .run();
  }
  await db
    .prepare(
      `INSERT OR IGNORE INTO testers (
        id, pseudonym_alias, status, consent_state, consent_version, consented_at,
        identity_verified, identity_fingerprint_hash, regions_json, device_class,
        capacity_limit, provenance
      ) VALUES ('human_ref_withdrawn', 'Tester #99 (Withdrawn)', 'suspended', 'revoked', 'consent-v12a-r2', '2026-11-01T09:00:00Z', 1, 'fp_demo_synth_99', '["US"]', 'android_phone', 1, 'synthetic_local_test')`
    )
    .run();
  await db
    .prepare(
      `INSERT OR IGNORE INTO tester_registry (
        id, participant_ref, display_alias, consent_status, consent_recorded_at,
        availability_status, max_concurrent_assignments, android_version_observed, device_class_label
      ) VALUES ('hst_demo_withdrawn', 'human_ref_withdrawn', 'Tester #99 (Withdrawn)', 'withdrawn', '2026-11-01T09:00:00Z', 'inactive', 1, 'Android 13', 'Phone')`
    )
    .run();

  // 3. Seed Campaigns for Dev A covering key states:
  //    - cmp_active_01: Paid Standard, active testing, human enrollments, feedback, verified QA runs (with null & measured vitals) + XSS-safe test string
  //    - cmp_setup_02: Paid Basic, setup incomplete (HTTP 404 reachability observation)
  //    - cmp_draft_03: Unpaid draft ready for plan & checkout
  //    - cmp_rejected_04: Completed window, customer-reported Google rejection + retest request
  const campaigns = [
    {
      id: "cmp_active_01",
      user_id: devA.id,
      app_package: "com.example.pockethabit",
      app_name: "PocketHabit [DEMO]",
      version_name: "1.4.2",
      version_code: 14,
      plan_tier: "standard",
      play_optin_url: "https://play.google.com/apps/testing/com.example.pockethabit",
      payment_status: "paid",
      status: "active",
      provenance: "v12_verified"
    },
    {
      id: "cmp_setup_02",
      user_id: devA.id,
      app_package: "com.example.focustimer",
      app_name: "FocusTimer [DEMO]",
      version_name: "1.0.0",
      version_code: 1,
      plan_tier: "basic",
      play_optin_url: "https://play.google.com/apps/testing/com.example.focustimer",
      payment_status: "paid",
      status: "draft",
      provenance: "v12_verified"
    },
    {
      id: "cmp_draft_03",
      user_id: devA.id,
      app_package: "com.example.budgetlite",
      app_name: "BudgetLite [DEMO]",
      version_name: "0.9.0",
      version_code: 9,
      plan_tier: "standard",
      play_optin_url: null,
      payment_status: "unpaid",
      status: "draft",
      provenance: "v12_verified"
    },
    {
      id: "cmp_rejected_04",
      user_id: devA.id,
      app_package: "com.example.quickscan",
      app_name: "QuickScan [DEMO]",
      version_name: "2.1.0",
      version_code: 21,
      plan_tier: "basic",
      play_optin_url: "https://play.google.com/apps/testing/com.example.quickscan",
      payment_status: "paid",
      status: "completed",
      provenance: "legacy_unverified"
    },
    {
      id: "cmp_tenant_b_01",
      user_id: devB.id,
      app_package: "com.example.othersecret",
      app_name: "OtherTenant Private App",
      version_name: "1.0.0",
      version_code: 1,
      plan_tier: "basic",
      play_optin_url: null,
      payment_status: "unpaid",
      status: "draft",
      provenance: "v12_verified"
    }
  ];

  for (const c of campaigns) {
    await db
      .prepare(
        `INSERT INTO campaigns (
          id, user_id, app_package, app_name, version_name, version_code, plan_tier,
          play_optin_url, payment_status, status, provenance, current_day, target_days,
          setup_state, delivery_state, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '2026-11-12T10:00:00Z')`
      )
      .bind(
        c.id,
        c.user_id,
        c.app_package,
        c.app_name,
        c.version_name,
        c.version_code,
        c.plan_tier,
        c.play_optin_url,
        c.payment_status,
        c.status,
        c.provenance,
        c.id === "cmp_active_01" ? 6 : c.id === "cmp_rejected_04" ? 14 : 0,
        14,
        c.id === "cmp_active_01" || c.id === "cmp_rejected_04" ? "ready_for_recruitment" : "missing",
        c.id === "cmp_active_01" ? "ongoing" : c.id === "cmp_rejected_04" ? "completed" : "draft"
      )
      .run();
  }

  // Releases
  await db
    .prepare(
      `INSERT INTO app_releases (id, campaign_id, app_package, version_name, version_code, source_origin, created_by)
       VALUES
         ('rel_active_14', 'cmp_active_01', 'com.example.pockethabit', '1.4.2', 14, 'web_console', ?),
         ('rel_setup_01', 'cmp_setup_02', 'com.example.focustimer', '1.0.0', 1, 'web_console', ?),
         ('rel_rej_21', 'cmp_rejected_04', 'com.example.quickscan', '2.1.0', 21, 'ci_bridge', ?)`
    )
    .bind(devA.id, devA.id, devA.id)
    .run();

  // Orders, Fulfillments, Entitlements + 1 Review Required discrepancy order
  await db
    .prepare(
      `INSERT INTO payment_orders (
        id, user_id, user_email, campaign_id, plan_tier, amount_usd, amount_cents, currency,
        environment, provider, dodo_session_id, dodo_payment_id, status, lifecycle_state, review_reason, created_at, paid_at
      ) VALUES
        ('ord_demo_01', ?, 'dev_demo@example.test', 'cmp_active_01', 'standard', 24, 2400, 'USD', 'test', 'dodopayments', 'ses_demo_01', 'pay_demo_01', 'paid', 'paid', NULL, '2026-11-12T10:05:00Z', '2026-11-12T10:06:00Z'),
        ('ord_demo_02', ?, 'dev_demo@example.test', 'cmp_setup_02', 'basic', 14, 1400, 'USD', 'test', 'dodopayments', 'ses_demo_02', 'pay_demo_02', 'paid', 'paid', NULL, '2026-11-18T11:00:00Z', '2026-11-18T11:01:00Z'),
        ('ord_demo_03', ?, 'dev_demo@example.test', 'cmp_draft_03', 'standard', 24, 2400, 'USD', 'test', 'dodopayments', 'ses_demo_03', NULL, 'pending', 'awaiting_payment', NULL, '2026-11-23T09:00:00Z', NULL),
        ('ord_demo_04', ?, 'dev_demo@example.test', 'cmp_rejected_04', 'basic', 14, 1400, 'USD', 'test', 'dodopayments', 'ses_demo_04', 'pay_demo_04', 'paid', 'paid', NULL, '2026-11-01T08:00:00Z', '2026-11-01T08:02:00Z'),
        ('ord_demo_review', ?, 'dev_demo@example.test', 'cmp_active_01', 'standard', 24, 2400, 'USD', 'test', 'dodopayments', 'ses_demo_rev', 'pay_demo_rev', 'review_required', 'review_required', 'Second distinct payment on fulfilled order', '2026-11-12T10:07:00Z', NULL)`
    )
    .bind(devA.id, devA.id, devA.id, devA.id, devA.id)
    .run();

  await db
    .prepare(
      `INSERT INTO payment_fulfillments (id, order_id, provider, environment, dodo_payment_id, campaign_id, user_id, plan_tier, amount_cents, currency, fulfilled_at)
       VALUES
         ('ful_demo_01', 'ord_demo_01', 'dodopayments', 'test', 'pay_demo_01', 'cmp_active_01', ?, 'standard', 2400, 'USD', '2026-11-12T10:06:00Z'),
         ('ful_demo_02', 'ord_demo_02', 'dodopayments', 'test', 'pay_demo_02', 'cmp_setup_02', ?, 'basic', 1400, 'USD', '2026-11-18T11:01:00Z'),
         ('ful_demo_04', 'ord_demo_04', 'dodopayments', 'test', 'pay_demo_04', 'cmp_rejected_04', ?, 'basic', 1400, 'USD', '2026-11-01T08:02:00Z')`
    )
    .bind(devA.id, devA.id, devA.id)
    .run();

  await db
    .prepare(
      `INSERT INTO campaign_entitlements (id, campaign_id, user_id, source_type, order_id, plan_tier, testers_target, duration_days, status)
       VALUES
         ('ent_demo_01', 'cmp_active_01', ?, 'dodo_paid', 'ord_demo_01', 'standard', 15, 14, 'active'),
         ('ent_demo_02', 'cmp_setup_02', ?, 'dodo_paid', 'ord_demo_02', 'basic', 12, 14, 'active'),
         ('ent_demo_04', 'cmp_rejected_04', ?, 'dodo_paid', 'ord_demo_04', 'basic', 12, 14, 'active')`
    )
    .bind(devA.id, devA.id, devA.id)
    .run();

  // Setup review rows (accepted vs HTTP 404 reachability unknown)
  await db
    .prepare(
      `INSERT INTO campaign_setup_reviews (id, campaign_id, group_saved_attested, countries_saved_attested, preflight_http_status, preflight_checked_at, preflight_note, admin_review_state, admin_review_note, reviewed_by_user_id, reviewed_at)
       VALUES
         ('srw_demo_01', 'cmp_active_01', 1, 1, 200, '2026-11-12T11:00:00Z', 'URL syntax valid; group access confirmed by ops', 'accepted', 'Confirmed closed testing opt-in link', ?, '2026-11-12T11:30:00Z'),
         ('srw_demo_02', 'cmp_setup_02', 1, 0, 404, '2026-11-18T12:00:00Z', 'HTTP 404 — reachability unknown (not verified)', 'pending', NULL, NULL, NULL)`
    )
    .bind(admin.id)
    .run();

  // Human enrollments for cmp_active_01 (separate Assigned vs Confirmed Opt-In vs Dropped)
  const enrollRows = [
    ["hte_01", "human_ref_01", "opted_in_verified", "2026-11-13T09:00:00Z"],
    ["hte_02", "human_ref_02", "opted_in_verified", "2026-11-14T09:00:00Z"],
    ["hte_03", "human_ref_03", "opted_in_verified", "2026-11-15T09:00:00Z"],
    ["hte_04", "human_ref_04", "opted_in_reported", "2026-11-16T09:00:00Z"],
    ["hte_05", "human_ref_05", "assigned", "2026-11-17T09:00:00Z"],
    ["hte_06", "human_ref_06", "dropped", "2026-11-18T09:00:00Z"]
  ];
  for (const [id, ref, st, rec] of enrollRows) {
    await db
      .prepare(
        `INSERT INTO human_tester_enrollments (id, campaign_id, participant_ref, consent_recorded_at, enrollment_status, provenance, feedback_summary, recorded_at)
         VALUES (?, 'cmp_active_01', ?, '2026-11-10T09:00:00Z', ?, 'human_attested', ?, ?)`
      )
      .bind(id, ref, st, st === "opted_in_verified" ? "Verified closed-track opt-in on Android 14." : null, rec)
      .run();
  }

  // Attributable Tester Feedback (including inert XSS test string!)
  await db
    .prepare(
      `INSERT INTO v12b_tester_feedback (id, campaign_id, release_id, participant_alias, severity, category, body, provenance, status, observed_at)
       VALUES
         ('tfb_demo_01', 'cmp_active_01', 'rel_active_14', 'Tester #01', 'minor', 'usability', 'Onboarding checklist was clear, though dark button text on the reminder dialog could use slightly more spacing.', 'human_attested', 'open', '2026-11-15T14:20:00Z'),
         ('tfb_demo_02', 'cmp_active_01', 'rel_active_14', 'Tester #02', 'major', 'bug', 'Tapping export CSV with <img src=x onerror=alert(1)> in habit title displays safely without crashing.', 'ops_verified', 'acknowledged', '2026-11-16T16:10:00Z')`
    )
    .run();

  // Registered Hardware Devices & QA Jobs + QA Runs (measured + null not_measured!)
  await registerDevice(env, {
    device_id: "dev_sim_001",
    label: "Synthetic Lab Pixel-Class #1",
    secret: "synthetic_local_device_secret_001",
    owner_approved: 1,
    status: "active"
  });
  await db
    .prepare("UPDATE registered_devices SET observed_model = 'Synthetic Pixel Class', observed_android_ver = '14', last_heartbeat_at = ? WHERE device_id = 'dev_sim_001'")
    .bind(new Date().toISOString())
    .run();

  await registerDevice(env, {
    device_id: "dev_sim_002",
    label: "Synthetic Lab Backup #2",
    secret: "synthetic_local_device_secret_002",
    owner_approved: 1,
    status: "active"
  });
  await db
    .prepare("UPDATE registered_devices SET observed_model = 'Synthetic Midrange Class', observed_android_ver = '13', last_heartbeat_at = '2026-11-20T00:00:00Z' WHERE device_id = 'dev_sim_002'")
    .run();

  await db
    .prepare(
      `INSERT INTO qa_jobs (id, campaign_id, release_id, app_package, operation_type, idempotency_key, status, assigned_device_id, attempt_no, max_attempts, last_error_code, last_error_message)
       VALUES
         ('job_demo_01', 'cmp_active_01', 'rel_active_14', 'com.example.pockethabit', 'smoke_qa', 'idem_job_01', 'succeeded', 'dev_sim_001', 1, 3, NULL, NULL),
         ('job_demo_02', 'cmp_active_01', 'rel_active_14', 'com.example.pockethabit', 'smoke_qa', 'idem_job_02', 'dead_letter', 'dev_sim_002', 3, 3, 'ADB_TIMEOUT', 'Synthetic timeout during cold launch')`
    )
    .run();

  await db
    .prepare(
      `INSERT INTO qa_runs (
        id, job_id, attempt_no, campaign_id, release_id, device_id, observed_package, observed_version_code, observed_version_name,
        outcome, evidence_status, ram_pss_mb, ram_status, jank_pct, jank_status, crash_count, crash_status, anr_count, anr_status, manifest_sha256, started_at, completed_at
      ) VALUES
        ('run_demo_01', 'job_demo_01', 1, 'cmp_active_01', 'rel_active_14', 'dev_sim_001', 'com.example.pockethabit', 14, '1.4.2', 'passed', 'verified', 74.5, 'measured', NULL, 'not_measured', 0, 'measured', 0, 'measured', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', '2026-11-15T12:00:00Z', '2026-11-15T12:04:00Z'),
        ('run_demo_02', 'job_demo_02', 3, 'cmp_active_01', 'rel_active_14', 'dev_sim_002', 'com.example.pockethabit', 14, '1.4.2', 'inconclusive', 'not_measured', NULL, 'timeout', NULL, 'not_measured', NULL, 'not_measured', NULL, 'not_measured', NULL, '2026-11-16T12:00:00Z', '2026-11-16T12:05:00Z')`
    )
    .run();

  // Legacy unverified record on cmp_rejected_04
  await db
    .prepare(
      `INSERT INTO daily_checkins (campaign_id, date_str, day_number, status, original_status, provenance)
       VALUES ('cmp_rejected_04', '2026-11-02', 1, 'legacy_unverified', 'verified', 'legacy_unverified')`
    )
    .run();

  // Google Play decision + Retest request on cmp_rejected_04
  await db
    .prepare(
      `INSERT INTO google_play_decisions (id, campaign_id, decision_state, google_reported_consecutive_days, source, notes, reported_by_user_id, reported_by_role, recorded_at)
       VALUES ('gpd_demo_01', 'cmp_rejected_04', 'reported_rejected', 14, 'customer_reported', 'Play Console asked for additional testing feedback before re-applying.', ?, 'customer', '2026-11-20T09:00:00Z')`
    )
    .bind(devA.id)
    .run();

  await db
    .prepare(
      `INSERT INTO retest_refund_requests (id, campaign_id, order_id, user_id, request_type, state, reason, google_rejection_reason, policy_version, eligibility_note)
       VALUES ('rrq_demo_01', 'cmp_rejected_04', 'ord_demo_04', ?, 'retest', 'requested', 'Google Play requested more tester engagement before production approval.', 'More engagement needed', 'v12-draft-pending-owner-approval', 'Pending manual operations review')`
    )
    .bind(devA.id)
    .run();

  // Support ticket with customer-visible reply AND internal_only admin note (privacy boundary test!)
  await db
    .prepare(
      `INSERT INTO v12b_support_tickets (id, user_id, campaign_id, category, priority, subject, state)
       VALUES ('tkt_demo_01', ?, 'cmp_active_01', 'setup', 'normal', 'Confirming Play Console closed testing group', 'open')`
    )
    .bind(devA.id)
    .run();
  await db
    .prepare(
      `INSERT INTO v12b_support_messages (id, ticket_id, author_user_id, author_role, author_alias, visibility, body)
       VALUES
         ('smsg_01', 'tkt_demo_01', ?, 'customer', 'Demo Indie Dev', 'customer_visible', 'I added testers@gootester.com to my closed track. Could you confirm our setup looks ready?'),
         ('smsg_02', 'tkt_demo_01', ?, 'admin', 'Ops Lead', 'internal_only', 'INTERNAL_OPS_ONLY_NOTE_PRIVATE_DO_NOT_EXPOSE_TO_CUSTOMER'),
         ('smsg_03', 'tkt_demo_01', ?, 'admin', 'Ops Lead', 'customer_visible', 'Confirmed! Your closed testing group is saved and recruitment has started.')`
    )
    .bind(devA.id, admin.id, admin.id)
    .run();

  // Authorized operating cost entry
  await db
    .prepare(
      `INSERT INTO operating_costs (id, category, description, amount_minor, currency, incurred_date, source, recorded_by)
       VALUES ('cst_demo_01', 'cloud_infra', 'Cloudflare Workers + D1 staging plan [DEMO]', 500, 'USD', '2026-11-15', 'manual_authorized', 'ops_demo@example.test')`
    )
    .run();

  // Audit log entry with XSS payload to verify inert rendering in A17
  await db
    .prepare(
      `INSERT INTO audit_logs (user_id, actor_type, event_type, target_id, ip_address, request_id, outcome, metadata_json)
       VALUES (?, 'admin', 'admin.setup_reviewed', 'cmp_active_01', '127.0.0.1', 'req_seed_audit_01', 'success', '{"note":"<script>window.__xss=1</script>"}')`
    )
    .bind(admin.id)
    .run();

  // V12.2 Purchase-First system settings so local preview supports $6/$12/$20 checkout & FREE100 100% promo redeem
  const demoSettings = [
    ["v122_purchase_first_enabled", "true"],
    ["capacity_policy_approved", "true"],
    ["sales_capacity_enabled", "true"],
    ["sales_recruitment_mode", "managed_on_demand"],
    ["managed_backlog_max", "100"],
    ["default_google_group", "testers@gootester.com"],
    ["terms_version_current", "v12-2026-11-25"],
    ["policy_terms_version", "v12-2026-11-25"],
    ["policy_privacy_version", "v12-2026-11-25"],
    ["policy_refund_version", "v12-2026-11-25"]
  ];
  for (const [k, v] of demoSettings) {
    await db
      .prepare(
        `INSERT INTO system_settings (key, value, updated_at)
         VALUES (?, ?, datetime('now'))
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
      )
      .bind(k, v)
      .run();
  }

  // Working 100% promo code (`FREE100`) stored strictly as SHA-256 hash + masked hint (zero plaintext at rest)
  const free100Hash = crypto.createHash("sha256").update("FREE100").digest("hex");
  await db
    .prepare(
      `INSERT OR IGNORE INTO promo_codes (
        id, code_hash, code_hint, discount_pct, allowed_tiers_json,
        max_redemptions, redeemed_count, status, expires_at, note, created_by
      ) VALUES (
        'prm_demo_free100', ?, 'FRE***00', 100, '["basic","standard","premium"]',
        100, 0, 'active', NULL, 'Local synthetic preview 100% promo code', ?
      )`
    )
    .bind(free100Hash, admin.id)
    .run();

  // Valid PNG screenshot artifact stored in mock R2 bucket attached to PocketHabit [DEMO] (`cmp_active_01` / `run_demo_01`)
  const samplePngCandidates = [
    path.join(DIST_DIR, "assets", "landing", "pillar-physical-adb-qa.png"),
    path.join(REPO_ROOT, "frontend", "public", "assets", "landing", "pillar-physical-adb-qa.png")
  ];
  let pngBytes = new Uint8Array(FALLBACK_VALID_PNG);
  for (const candidate of samplePngCandidates) {
    if (fs.existsSync(candidate)) {
      pngBytes = new Uint8Array(fs.readFileSync(candidate));
      break;
    }
  }
  const pngSha256 = crypto.createHash("sha256").update(pngBytes).digest("hex");
  const r2Key = "job_demo_01/1/art_p780_demo_01.png";
  if (env.QA_ARTIFACTS_BUCKET && typeof env.QA_ARTIFACTS_BUCKET.put === "function") {
    await env.QA_ARTIFACTS_BUCKET.put(r2Key, pngBytes, {
      httpMetadata: { contentType: "image/png" },
      customMetadata: {
        campaign_id: "cmp_active_01",
        run_id: "run_demo_01",
        case_id: "launch_home",
        opaque_id: "p780_demo_acct_01"
      }
    });
  }
  await db
    .prepare(
      `INSERT OR IGNORE INTO qa_artifacts (
        id, run_id, kind, storage_ref, sha256, byte_size, redacted,
        artifact_status, case_id, opaque_id, retention_days, source,
        r2_object_key, content_type, storage_backend, created_at
      ) VALUES (
        'art_p780_demo_01', 'run_demo_01', 'screenshot', ?, ?, ?, 1,
        'present', 'launch_home', 'p780_demo_acct_01', 30, 'adb_screencap',
        ?, 'image/png', 'r2_object', '2026-11-15T12:03:00Z'
      )`
    )
    .bind(`r2://gootester-evidence/${r2Key}`, pngSha256, pngBytes.byteLength, r2Key)
    .run();
}

async function main() {
  if (!fs.existsSync(path.join(DIST_DIR, "v12b-app.html"))) {
    console.error("ERROR: dist/v12b-app.html missing. Run `npm run build` first.");
    process.exit(1);
  }

  const db = createMigratedD1();
  const mockR2Bucket = createInMemoryR2Bucket();
  const env = {
    DB: db,
    ASSETS: createDistAssetsBinding(),
    QA_ARTIFACTS_BUCKET: mockR2Bucket,
    APP_ENV: "test",
    DODO_ENV: "test",
    DODO_ENVIRONMENT: "test",
    V13_WORKSPACE_ENABLED: process.env.V13_WORKSPACE_ENABLED ?? "true",
    ALLOWED_ORIGINS: `${ORIGIN},http://localhost:${PORT}`,
    QA_VAULT_MASTER_KEY: "local_synthetic_v12d_vault_key_not_for_production_0123456789abcdef",
    WORKER_HMAC_SECRET: "local_synthetic_worker_hmac_secret_not_for_prod_0123456789abcdef",
    DODO_PAYMENTS_TEST_API_KEY: "dodo_test_local_synthetic_key",
    DODO_PAYMENTS_TEST_WEBHOOK_KEY: "whsec_" + Buffer.from("synthetic_local_webhook_key").toString("base64"),
    DODO_PRODUCT_BASIC: "pdt_test_basic",
    DODO_PRODUCT_STANDARD: "pdt_test_standard",
    DODO_PRODUCT_PREMIUM: "pdt_test_premium",
    GOOGLE_CLIENT_ID: "synthetic-google-id",
    GOOGLE_CLIENT_SECRET: "synthetic-google-secret",
    GITHUB_CLIENT_ID: "synthetic-github-id",
    GITHUB_CLIENT_SECRET: "synthetic-github-secret",
    __TEST_FETCH: async (inputUrl) => {
      const u = String(inputUrl);
      if (u.includes("play.google.com/store/apps/details")) {
        return new Response("Not Found", { status: 404 });
      }
      if (u.includes("dodopayments.com")) {
        return new Response(
          JSON.stringify({
            session_id: "ses_demo_new",
            checkout_url: "https://test.checkout.dodopayments.com/session/ses_demo_new"
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
  };

  await seedSyntheticFixtures(db, env);

  const server = http.createServer(async (req, res) => {
    try {
      const reqHost = String(req.headers.host || "").trim().toLowerCase();
      const baseOrigin =
        reqHost === `localhost:${PORT}` || reqHost === `127.0.0.1:${PORT}` ? `http://${reqHost}` : ORIGIN;
      const fullUrl = new URL(req.url || "/", baseOrigin);
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const bodyBuf = chunks.length > 0 ? Buffer.concat(chunks) : undefined;

      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) {
        if (v !== undefined) headers.set(k, Array.isArray(v) ? v.join(", ") : v);
      }
      // Rewrite Secure cookies on local http://127.0.0.1 test harness ONLY so headless Chromium stores session cookie over loopback HTTP
      const workerReq = new Request(fullUrl.toString(), {
        method: req.method,
        headers,
        body: req.method === "GET" || req.method === "HEAD" ? undefined : bodyBuf
      });

      const workerResp = await worker.fetch(workerReq, env);
      const outHeaders = {};
      const setCookies =
        typeof workerResp.headers.getSetCookie === "function" ? workerResp.headers.getSetCookie() : [];

      for (const [k, v] of workerResp.headers.entries()) {
        if (k.toLowerCase() === "set-cookie") continue;
        outHeaders[k] = v;
      }
      if (setCookies.length > 0) {
        outHeaders["set-cookie"] = setCookies.map((sc) => sc.replace(/;\s*Secure\b/gi, ""));
      }

      res.writeHead(workerResp.status, outHeaders);
      const arrBuf = await workerResp.arrayBuffer();
      res.end(Buffer.from(arrBuf));
    } catch (err) {
      res.writeHead(500, { "Content-Type": "text/plain" });
      res.end(`Local server error: ${err?.message || err}`);
    }
  });

  server.listen(PORT, HOST, () => {
    console.log(
      JSON.stringify({
        ok: true,
        listening: ORIGIN,
        fixture_mode: "synthetic_local_only",
        demo_customer: "dev_demo@example.test / DemoPass!123",
        demo_admin: "ops_demo@example.test / AdminPass!123",
        demo_promo_code: "FREE100",
        demo_screenshot_artifact: "art_p780_demo_01 (cmp_active_01 PocketHabit [DEMO])"
      })
    );
  });

  const shutdown = () => {
    server.close(() => {
      db.close();
      process.exit(0);
    });
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
