/**
 * GOOtester V12-B API Contract, Tenant Isolation, Privacy & Truthfulness Tests
 * Exercises migrations/0003_v12b_ops_support_feedback.sql + src/lib/v12b_routes.js + src/worker.js
 * against real LocalD1 SQLite with zero live calls and zero real PII.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import worker from "../src/worker.js";
import { createMigratedD1 } from "./helpers/local_d1.mjs";
import { bootstrapInitialAdmin } from "../src/lib/auth_security.js";

const ORIGIN = "https://totentung.tech";
const PUBLIC_DIR = path.join(process.cwd(), "public");

function createAssetsBinding(dir = PUBLIC_DIR) {
  return {
    async fetch(req) {
      const u = new URL(req.url);
      const rel = u.pathname === "/" ? "/index.html" : u.pathname;
      const safeRel = path.normalize(rel).replace(/^(\.\.[/\\])+/, "");
      const abs = path.join(dir, safeRel);
      if (!abs.startsWith(dir) || !fs.existsSync(abs) || fs.statSync(abs).isDirectory()) {
        return new Response("Not Found", { status: 404 });
      }
      return new Response(fs.readFileSync(abs), {
        status: 200,
        headers: { "Content-Type": safeRel.endsWith(".html") ? "text/html; charset=utf-8" : "text/plain" }
      });
    }
  };
}

function buildEnv(db) {
  const delivered = [];
  return {
    DB: db,
    ASSETS: createAssetsBinding(),
    APP_ENV: "test",
    DODO_ENV: "test",
    ALLOWED_ORIGINS: ORIGIN,
    EMAIL_DELIVERY_HOOK: async (m) => delivered.push(m),
    __delivered: delivered
  };
}

function getCookie(resp, name) {
  const list = typeof resp.headers.getSetCookie === "function" ? resp.headers.getSetCookie() : [resp.headers.get("Set-Cookie") || ""];
  for (const sc of list) {
    if (sc && sc.startsWith(`${name}=`)) return sc.split(";")[0];
  }
  return "";
}

async function reqApi(env, method, pathname, { body, cookie, headers = {} } = {}) {
  const h = new Headers(headers);
  h.set("Origin", ORIGIN);
  if (cookie) h.set("Cookie", cookie);
  let raw;
  if (body !== undefined) {
    h.set("Content-Type", "application/json");
    raw = JSON.stringify(body);
  }
  const resp = await worker.fetch(new Request(`${ORIGIN}${pathname}`, { method, headers: h, body: raw }), env);
  const text = await resp.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {}
  return { resp, status: resp.status, text, json };
}

async function createVerifiedUser(env, email, password, name) {
  const reg = await reqApi(env, "POST", "/api/auth/register", { body: { email, password, name } });
  assert.equal(reg.status, 202);
  const tok = [...env.__delivered].reverse().find((d) => d.email === email.toLowerCase())?.token;
  assert.ok(tok);
  const ver = await reqApi(env, "POST", "/api/auth/verify-email", { body: { token: tok } });
  assert.equal(ver.status, 200);
  const login = await reqApi(env, "POST", "/api/auth/login", { body: { email, password } });
  assert.equal(login.status, 200);
  return { user: login.json.user, cookie: getCookie(login.resp, "gootester_session") };
}

async function createAdminUser(env, email, password, name) {
  const base = await createVerifiedUser(env, email, password, name);
  const boot = await bootstrapInitialAdmin(env, { userId: base.user.id, approvalRef: "OWNER-V12B-TEST" });
  assert.equal(boot.ok, true);
  const login = await reqApi(env, "POST", "/api/auth/login", { body: { email, password } });
  assert.equal(login.status, 200);
  return { user: login.json.user, cookie: getCookie(login.resp, "gootester_session") };
}

test("V12B-API-1: Customer campaign detail, feedback, Google decision provenance, retest/refund idempotency & cross-tenant IDOR protection", async () => {
  const db = createMigratedD1();
  const env = buildEnv(db);
  try {
    const devA = await createVerifiedUser(env, "dev_a@example.test", "StrongPass!123", "Dev A");
    const devB = await createVerifiedUser(env, "dev_b@example.test", "StrongPass!123", "Dev B");
    const admin = await createAdminUser(env, "ops_admin@example.test", "AdminStrong!123", "Ops Admin");
    const adminCookie = admin.cookie;

    // Dev A creates campaign draft
    const createRes = await reqApi(env, "POST", "/api/app/campaigns", {
      cookie: devA.cookie,
      body: { app_package: "com.example.indieapp", app_name: "Indie App", version_name: "1.0.0", version_code: 1, plan_tier: "standard" }
    });
    assert.equal(createRes.status, 201);
    const campId = createRes.json.campaign_id;

    // Detail returns honest nulls (NOT 0), separate state dimensions & pending calendar before service clock starts
    const detail = await reqApi(env, "GET", `/api/app/campaigns/${campId}/detail`, { cookie: devA.cookie });
    assert.equal(detail.status, 200);
    assert.equal(detail.json.campaign.payment_state, "not_started");
    assert.equal(detail.json.human_testing.observed_days, null);
    assert.equal(detail.json.human_testing.google_reported_consecutive_days, null);
    assert.equal(detail.json.human_testing.service_clock.started_at, null);
    assert.ok(detail.json.day_calendar.every((d) => d.state === "pending"), "Unstarted service clock must keep all day_calendar tiles pending");
    assert.equal(detail.json.qa_summary.measured_ram_mb, null);
    assert.equal(detail.json.qa_summary.ram_status, "not_measured");

    // Cross-tenant IDOR blocked (403) for Dev B AND Admin on /api/app/*
    const idorB = await reqApi(env, "GET", `/api/app/campaigns/${campId}/detail`, { cookie: devB.cookie });
    assert.equal(idorB.status, 403);
    const idorAdminOnCustomerEndpoint = await reqApi(env, "GET", `/api/app/campaigns/${campId}/detail`, { cookie: adminCookie });
    assert.equal(idorAdminOnCustomerEndpoint.status, 403);

    // Customer cannot self-verify Google Play outcome ('verified_outcome' rejected)
    const badDecision = await reqApi(env, "POST", `/api/app/campaigns/${campId}/production-status`, {
      cookie: devA.cookie,
      body: { decision_state: "verified_outcome", google_reported_consecutive_days: 14 }
    });
    assert.equal(badDecision.status, 400);

    // Customer can report Google Play submission truthfully with provenance = 'customer_reported'
    const goodDecision = await reqApi(env, "POST", `/api/app/campaigns/${campId}/production-status`, {
      cookie: devA.cookie,
      body: { decision_state: "reported_submitted", google_reported_consecutive_days: 14, notes: "Submitted in Play Console." }
    });
    assert.equal(goodDecision.status, 201);
    assert.equal(goodDecision.json.decision.source, "customer_reported");

    // Retest request requires entitlement (409 when unpaid)
    const unpaidRetest = await reqApi(env, "POST", `/api/app/campaigns/${campId}/retest-refund`, {
      cookie: devA.cookie,
      body: { request_type: "retest", reason: "Testing retest flow before entitlement exists." }
    });
    assert.equal(unpaidRetest.status, 409);

    // Admin grants audited waiver with step-up, then customer submits idempotent retest request
    const stepUp1 = await reqApi(env, "POST", "/api/admin/stepup", {
      cookie: adminCookie,
      body: { password: "AdminStrong!123" }
    });
    const waiver = await reqApi(env, "POST", "/api/admin/campaigns/action", {
      cookie: adminCookie,
      headers: { "X-Admin-StepUp-Token": stepUp1.json.stepup_token },
      body: { action: "waive_payment", campaign_id: campId, reason: "QA test fixture entitlement" }
    });
    assert.equal(waiver.status, 201);

    const retest1 = await reqApi(env, "POST", `/api/app/campaigns/${campId}/retest-refund`, {
      cookie: devA.cookie,
      headers: { "Idempotency-Key": "idem-retest-01" },
      body: { request_type: "retest", reason: "Google requested additional testing engagement.", google_rejection_reason: "More engagement needed" }
    });
    assert.equal(retest1.status, 201);
    const retestReplay = await reqApi(env, "POST", `/api/app/campaigns/${campId}/retest-refund`, {
      cookie: devA.cookie,
      headers: { "Idempotency-Key": "idem-retest-01" },
      body: { request_type: "retest", reason: "Google requested additional testing engagement." }
    });
    assert.equal(retestReplay.status, 200);
    assert.equal(retestReplay.json.request.id, retest1.json.request.id);

    // Distinct open request on same campaign rejected 409
    const retestDup = await reqApi(env, "POST", `/api/app/campaigns/${campId}/retest-refund`, {
      cookie: devA.cookie,
      body: { request_type: "refund", reason: "Trying to open a second concurrent request." }
    });
    assert.equal(retestDup.status, 409);
  } finally {
    db.close();
  }
});

test("V12B-API-2: Support Desk strictly isolates internal admin notes from customers and blocks cross-tenant replies", async () => {
  const db = createMigratedD1();
  const env = buildEnv(db);
  try {
    const devA = await createVerifiedUser(env, "dev_sup_a@example.test", "StrongPass!123", "Dev Sup A");
    const devB = await createVerifiedUser(env, "dev_sup_b@example.test", "StrongPass!123", "Dev Sup B");
    const admin = await createAdminUser(env, "ops_sup@example.test", "AdminStrong!123", "Ops Sup");
    const adminCookie = admin.cookie;

    // Dev A creates ticket
    const created = await reqApi(env, "POST", "/api/app/support", {
      cookie: devA.cookie,
      body: { action: "create", category: "setup", subject: "Closed track URL help", message: "Where do I paste my closed testing opt-in URL?" }
    });
    assert.equal(created.status, 201);
    const ticketId = created.json.ticket.id;

    // Admin adds BOTH an internal_only note AND a customer_visible reply
    const internalRes = await reqApi(env, "POST", "/api/admin/support", {
      cookie: adminCookie,
      body: { ticket_id: ticketId, action: "internal_note", message: "INTERNAL_SECRET_OPS_NOTE_DO_NOT_LEAK" }
    });
    assert.equal(internalRes.status, 200);

    const replyRes = await reqApi(env, "POST", "/api/admin/support", {
      cookie: adminCookie,
      body: { ticket_id: ticketId, action: "reply_customer", message: "Please copy the link from Play Console > Closed testing." }
    });
    assert.equal(replyRes.status, 200);

    // Admin sees all 3 messages (customer + internal + admin reply)
    const adminList = await reqApi(env, "GET", "/api/admin/support", { cookie: adminCookie });
    assert.equal(adminList.status, 200);
    assert.equal(adminList.json.items[0].messages.length, 3);

    // Customer sees ONLY 2 customer_visible messages — internal note MUST NOT appear!
    const custList = await reqApi(env, "GET", "/api/app/support", { cookie: devA.cookie });
    assert.equal(custList.status, 200);
    assert.equal(custList.json.items.length, 1);
    assert.equal(custList.json.items[0].messages.length, 2);
    assert.equal(custList.text.includes("INTERNAL_SECRET_OPS_NOTE_DO_NOT_LEAK"), false);

    // Dev B sees 0 tickets and cannot reply to Dev A's ticket (403)
    const devBList = await reqApi(env, "GET", "/api/app/support", { cookie: devB.cookie });
    assert.equal(devBList.json.items.length, 0);
    const devBReply = await reqApi(env, "POST", "/api/app/support", {
      cookie: devB.cookie,
      body: { action: "reply", ticket_id: ticketId, message: "Cross tenant reply attempt" }
    });
    assert.equal(devBReply.status, 403);
  } finally {
    db.close();
  }
});

test("V12B-API-3: Admin Ops endpoints enforce RBAC, Step-Up, consented tester capacity, truthful analytics nulls & honest unconfigured cost feed", async () => {
  const db = createMigratedD1();
  const env = buildEnv(db);
  try {
    const devA = await createVerifiedUser(env, "dev_ops@example.test", "StrongPass!123", "Dev Ops");
    const admin = await createAdminUser(env, "ops_lead@example.test", "AdminStrong!123", "Ops Lead");
    const adminCookie = admin.cookie;

    // Non-admin denied 403 on all new /api/admin/* endpoints
    for (const p of [
      "/api/admin/pipeline",
      "/api/admin/orders",
      "/api/admin/setup-queue",
      "/api/admin/testers",
      "/api/admin/activity",
      "/api/admin/alerts",
      "/api/admin/retest-refund",
      "/api/admin/support",
      "/api/admin/costs",
      "/api/admin/analytics"
    ]) {
      const denied = await reqApi(env, "GET", p, { cookie: devA.cookie });
      assert.equal(denied.status, 403, `Customer must receive 403 on ${p}`);
    }

    // Analytics on empty DB returns null rates (NEVER 100% or fabricated numbers)
    const analytics = await reqApi(env, "GET", "/api/admin/analytics?days=30", { cookie: adminCookie });
    assert.equal(analytics.status, 200);
    assert.equal(analytics.json.kpis.completion_rate_pct, null);
    assert.equal(analytics.json.kpis.approval_rate_pct, null);
    assert.equal(analytics.json.kpis.paid_orders_count, 0);

    // Costs view transparently reports external billing feed unconfigured
    const costs = await reqApi(env, "GET", "/api/admin/costs", { cookie: adminCookie });
    assert.equal(costs.status, 200);
    assert.equal(costs.json.external_billing_feed_configured, false);
    assert.equal(costs.json.items.length, 0);

    // Mutating costs without step-up fails 403 ADMIN_STEPUP_REQUIRED
    const costNoStepUp = await reqApi(env, "POST", "/api/admin/costs", {
      cookie: adminCookie,
      body: { category: "cloud_infra", description: "Staging worker plan", amount_minor: 500, currency: "USD", incurred_date: "2026-11-24" }
    });
    assert.equal(costNoStepUp.status, 403);
    assert.equal(costNoStepUp.json.error.code, "ADMIN_STEPUP_REQUIRED");

    // With step-up, adding cost succeeds and records audit trail
    const stepUp = await reqApi(env, "POST", "/api/admin/stepup", {
      cookie: adminCookie,
      body: { password: "AdminStrong!123" }
    });
    const costOk = await reqApi(env, "POST", "/api/admin/costs", {
      cookie: adminCookie,
      headers: { "X-Admin-StepUp-Token": stepUp.json.stepup_token },
      body: { category: "cloud_infra", description: "Staging worker plan", amount_minor: 500, currency: "USD", incurred_date: "2026-11-24" }
    });
    assert.equal(costOk.status, 201);

    // Consented tester registry enforces consent_status === 'consented' before assignment
    const stepUp2 = await reqApi(env, "POST", "/api/admin/stepup", {
      cookie: adminCookie,
      body: { password: "AdminStrong!123" }
    });
    const upsertPending = await reqApi(env, "POST", "/api/admin/testers", {
      cookie: adminCookie,
      headers: { "X-Admin-StepUp-Token": stepUp2.json.stepup_token },
      body: { action: "upsert_profile", participant_ref: "human_001", display_alias: "Tester Alpha", consent_status: "pending" }
    });
    assert.equal(upsertPending.status, 200);

    const campRes = await reqApi(env, "POST", "/api/app/campaigns", {
      cookie: devA.cookie,
      body: { app_package: "com.example.testercheck", app_name: "Tester Check", plan_tier: "basic" }
    });
    const stepUp3 = await reqApi(env, "POST", "/api/admin/stepup", {
      cookie: adminCookie,
      body: { password: "AdminStrong!123" }
    });
    const assignBlocked = await reqApi(env, "POST", "/api/admin/testers", {
      cookie: adminCookie,
      headers: { "X-Admin-StepUp-Token": stepUp3.json.stepup_token },
      body: { action: "assign_to_campaign", campaign_id: campRes.json.campaign_id, participant_ref: "human_001", reason: "Assigning tester" }
    });
    assert.equal(assignBlocked.status, 409);
    assert.equal(assignBlocked.json.error.code, "CONSENT_REQUIRED");

    // Pipeline, real analytics daily_series campaigns_created, X-Robots-Tag noindex & unknown routes
    const pipe = await reqApi(env, "GET", "/api/admin/pipeline", { cookie: adminCookie });
    assert.equal(pipe.status, 200);
    assert.ok(pipe.json.page.total >= 1);

    const analyticsAfterCamp = await reqApi(env, "GET", "/api/admin/analytics?days=30", { cookie: adminCookie });
    assert.equal(analyticsAfterCamp.status, 200);
    const totalCreatedSeries = (analyticsAfterCamp.json.daily_series || []).reduce((s, r) => s + Number(r.campaigns_created || 0), 0);
    assert.ok(totalCreatedSeries >= 1, "daily_series.campaigns_created must query real D1 campaigns instead of hardcoding 0");

    const pubHome = await worker.fetch(new Request(`${ORIGIN}/`), env);
    assert.equal(pubHome.status, 200);
    assert.equal(pubHome.headers.get("X-Robots-Tag"), null, "Public landing page must remain indexable");

    const loginPage = await worker.fetch(new Request(`${ORIGIN}/login`), env);
    assert.equal(loginPage.headers.get("X-Robots-Tag"), "noindex, nofollow");

    const unknownPage = await worker.fetch(new Request(`${ORIGIN}/nonexistent-v12b-page`), env);
    assert.equal(unknownPage.status, 404);
    assert.equal(unknownPage.headers.get("X-Robots-Tag"), "noindex, nofollow");
    const unknownApi = await reqApi(env, "GET", "/api/nonexistent-v12b-api");
    assert.equal(unknownApi.status, 404);
    assert.equal(unknownApi.json.error.code, "API_ROUTE_NOT_FOUND");
  } finally {
    db.close();
  }
});
