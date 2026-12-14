/**
 * GOOtester V12 — WP2 Auth/Security & WP3 Dodo Payment Integrity Acceptance Suite
 *
 * Covers acceptance matrix rows:
 *   A01–A06, S01–S03, P01–P10, B01–B03, B06
 *
 * Uses strictly synthetic @example.test accounts, isolated LocalD1Database (with FKs ON),
 * and deterministic injected fetchFn mocks. Zero live calls, zero real PII/secrets.
 */

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { createMigratedD1 } from "./helpers/local_d1.mjs";
import {
  bytesToBase64,
  bytesToBase64Url,
  bytesToHex,
  errorEnvelope,
  generateRequestId,
  hashPasswordV12,
  hmacSha256Hex,
  logStructured,
  redactString,
  redactValue,
  sha256Base64Url,
  sha256Hex,
  signStandardWebhookRaw,
  timingSafeEqualStr,
  verifyPasswordV12,
  verifyStandardWebhookRaw
} from "../src/lib/crypto_utils.js";
import {
  assertTenantCampaignAccess,
  authenticateApiKeyV12,
  bootstrapInitialAdmin,
  buildCorsHeaders,
  completeOAuthCallback,
  confirmIdentityLink,
  confirmPasswordReset,
  createScopedApiKey,
  createSessionForUserV12,
  enforceRateLimit,
  getAuthenticatedUserV12,
  isAdminRoutePath,
  isCustomerRoutePath,
  issueAdminStepUpToken,
  loginEmailUser,
  logoutAllSessions,
  logoutCurrentSession,
  readValidatedJson,
  registerEmailUser,
  requestEmailVerificationResend,
  requestPasswordReset,
  requireVerifiedCustomer,
  revokeApiKeyV12,
  rotateApiKeyV12,
  startOAuthFlow,
  unlinkUserIdentity,
  updateUserRoleV12,
  verifyAdminStepUp,
  verifyCsrf,
  verifyEmailToken,
  writeRedactedAuditLog
} from "../src/lib/auth_security.js";
import worker from "../src/worker.js";
import {
  PRICING_PLANS_V12,
  TERMS_VERSION_V12,
  createDodoCheckoutOrder,
  getPaymentDiscrepancyReport,
  grantAdminWaiver,
  handleDodoWebhook,
  reconcileDodoPayment,
  reconcileOrphanOrders,
  resolveDodoEnvironment,
  verifyDodoCheckoutReturn
} from "../src/lib/payments_dodo.js";

const TEST_ORIGIN = "https://totentung.tech";
const TEST_WEBHOOK_SECRET = ["whsec_", btoa("synthetic-dodo-webhook-secret-32b")].join("");
const TEST_DODO_API_KEY = ["dodo_test_key_", "synthetic_001"].join("");

function makeEnv(db, overrides = {}) {
  return {
    DB: db,
    APP_ENV: "test",
    DODO_ENV: "test",
    PUBLIC_ORIGIN: TEST_ORIGIN,
    GOOGLE_CLIENT_ID: "google-client-synthetic.apps.googleusercontent.com",
    GOOGLE_CLIENT_SECRET: "google-secret-synthetic",
    GITHUB_CLIENT_ID: "github-client-synthetic",
    GITHUB_CLIENT_SECRET: "github-secret-synthetic",
    DODO_PAYMENTS_API_KEY: TEST_DODO_API_KEY,
    DODO_PAYMENTS_WEBHOOK_KEY: TEST_WEBHOOK_SECRET,
    DODO_PRODUCT_BASIC: "pdt_test_basic",
    DODO_PRODUCT_STANDARD: "pdt_test_standard",
    DODO_PRODUCT_PREMIUM: "pdt_test_premium",
    ...overrides
  };
}

function cookieValueFromSetCookie(setCookieHeader, cookieName) {
  const regex = new RegExp(`^${cookieName}=([^;]+)`);
  const match = String(setCookieHeader || "").match(regex);
  return match ? match[1] : "";
}

function makeRequest(urlPath, { method = "GET", headers = {}, body = undefined } = {}) {
  const url = urlPath.startsWith("http") ? urlPath : `${TEST_ORIGIN}${urlPath}`;
  return new Request(url, { method, headers, body });
}

async function seedVerifiedUser(db, { id, email, name = "Synthetic Dev", password = "StrongPassword123!", role = "customer" }) {
  const passHash = await hashPasswordV12(password);
  await db.batch([
    db.prepare(`
      INSERT INTO users (id, email, name, avatar_url, auth_provider, email_verified, password_hash, password_salt, credits, role)
      VALUES (?, ?, ?, NULL, 'email', 1, ?, NULL, 0, ?)
    `).bind(id, email, name, passHash, role),
    db.prepare(`
      INSERT INTO user_identities (id, user_id, provider, provider_subject, provider_email, email_verified)
      VALUES (?, ?, 'email', ?, ?, 1)
    `).bind(`idn_${id}`, id, email, email)
  ]);
  return { id, email, name, role, email_verified: 1 };
}

async function seedCampaign(db, { id, userId, appPackage = "com.example.synthapp", planTier = "standard" }) {
  const plan = PRICING_PLANS_V12[planTier] || PRICING_PLANS_V12.standard;
  await db.prepare(`
    INSERT INTO campaigns (
      id, user_id, app_package, app_name, version_name, version_code, plan_tier, price_usd,
      payment_status, status, onboarding_step, target_days, buffer_days
    ) VALUES (?, ?, ?, 'Synth App', '1.0.0', 1, ?, ?, 'unpaid', 'draft', 2, ?, ?)
  `).bind(id, userId, appPackage, plan.tier, plan.price_usd, plan.duration_days, plan.buffer_days).run();
}

async function seedConsentedTesters(db, count = 30, { provenance = "synthetic_local_test", capacityLimit = 5, regions = ["US", "GB", "DE", "JP"] } = {}) {
  const stmts = [];
  for (let i = 1; i <= count; i++) {
    const id = `tst_pay_${provenance}_${i}`;
    stmts.push(
      db.prepare(`
        INSERT OR IGNORE INTO testers (
          id, pseudonym_alias, status, consent_state, consent_version, consented_at,
          identity_verified, identity_fingerprint_hash, regions_json, device_class,
          capacity_limit, provenance
        ) VALUES (?, ?, 'active', 'consented', 'consent-v12a-r2', datetime('now'), 1, ?, ?, 'android_phone', ?, ?)
      `).bind(id, `Tester-${String(i).padStart(3, "0")}`, `fp_hash_${provenance}_${i}`, JSON.stringify(regions), capacityLimit, provenance)
    );
  }
  await db.batch(stmts);
}

async function createSignedWebhookRequest(payloadObj, { secret = TEST_WEBHOOK_SECRET, webhookId = "msg_test_001", timestampSec = Math.floor(Date.now() / 1000), rawBodyOverride = null, extraSignaturePrefix = "" } = {}) {
  const rawStr = rawBodyOverride !== null ? rawBodyOverride : JSON.stringify(payloadObj);
  const rawBytes = new TextEncoder().encode(rawStr);
  const sig = await signStandardWebhookRaw(secret, webhookId, timestampSec, rawBytes);
  return new Request(`${TEST_ORIGIN}/api/webhooks/dodopayments`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "webhook-id": webhookId,
      "webhook-timestamp": String(timestampSec),
      "webhook-signature": extraSignaturePrefix ? `${extraSignaturePrefix} ${sig}` : sig
    },
    body: rawBytes
  });
}

// ============================================================================
// WP2: A01 — Unverified Email Registration Blocked from Protected Access
// ============================================================================

test("A01: Unverified email account cannot login or access protected customer operations until verified", async () => {
  const db = createMigratedD1();
  const env = makeEnv(db);

  const reg = await registerEmailUser(env, {
    email: "  NewDev@Example.Test ",
    password: "ValidPassword123!",
    name: "New Developer"
  });
  assert.equal(reg.ok, true);
  assert.equal(reg.verification_required, true);
  assert.equal(reg.user.role, "customer");
  assert.equal(reg.user.email_verified, 0);
  assert.ok(reg.verification_token_for_delivery);

  // Confirm DB stores normalized email, email_verified=0, user_identities row, and hashed token (NOT raw)
  const dbUser = await db.prepare("SELECT * FROM users WHERE id = ?").bind(reg.user.id).first();
  assert.equal(dbUser.email, "newdev@example.test");
  assert.equal(dbUser.email_verified, 0);
  assert.equal(dbUser.role, "customer");
  assert.equal(dbUser.avatar_url, null);
  assert.ok(dbUser.password_hash.startsWith("pbkdf2_sha256$v2$100000$"));
  assert.equal(dbUser.password_salt, null);

  const dbIdent = await db.prepare("SELECT * FROM user_identities WHERE user_id = ?").bind(reg.user.id).first();
  assert.equal(dbIdent.provider, "email");
  assert.equal(dbIdent.provider_subject, "newdev@example.test");
  assert.equal(dbIdent.email_verified, 0);

  const dbTok = await db.prepare("SELECT * FROM auth_tokens WHERE user_id = ?").bind(reg.user.id).first();
  assert.equal(dbTok.purpose, "verify_email");
  assert.notEqual(dbTok.token_hash, reg.verification_token_for_delivery);
  assert.equal(dbTok.token_hash, await sha256Hex(reg.verification_token_for_delivery));

  // Unverified account cannot sign in
  const blockedLogin = await loginEmailUser(env, makeRequest("/api/auth/login", { method: "POST" }), {
    email: "newdev@example.test",
    password: "ValidPassword123!"
  });
  assert.equal(blockedLogin.ok, false);
  assert.equal(blockedLogin.status, 403);
  assert.equal(blockedLogin.code, "EMAIL_VERIFICATION_REQUIRED");

  // Unverified user object is blocked by requireVerifiedCustomer, createScopedApiKey, and checkout
  const guardRes = requireVerifiedCustomer(reg.user);
  assert.equal(guardRes.ok, false);
  assert.equal(guardRes.status, 403);
  assert.equal(guardRes.code, "EMAIL_VERIFICATION_REQUIRED");

  const keyBlocked = await createScopedApiKey(env, reg.user, { label: "CI", scopes: ["ci:read"] });
  assert.equal(keyBlocked.ok, false);
  assert.equal(keyBlocked.status, 403);
  assert.equal(keyBlocked.code, "EMAIL_VERIFICATION_REQUIRED");

  const checkoutBlocked = await createDodoCheckoutOrder(env, reg.user, { campaign_id: "camp_none" });
  assert.equal(checkoutBlocked.ok, false);
  assert.equal(checkoutBlocked.status, 403);
  assert.equal(checkoutBlocked.code, "EMAIL_VERIFICATION_REQUIRED");

  // Verify email via single-use token -> unlocks login & protected operations
  const verified = await verifyEmailToken(env, reg.verification_token_for_delivery);
  assert.equal(verified.ok, true);
  assert.equal(verified.email_verified, 1);

  const loginOk = await loginEmailUser(env, makeRequest("/api/auth/login", { method: "POST" }), {
    email: "newdev@example.test",
    password: "ValidPassword123!"
  });
  assert.equal(loginOk.ok, true);
  assert.equal(loginOk.user.email_verified, 1);
  assert.ok(loginOk.setCookieHeader.includes("HttpOnly"));
  assert.ok(loginOk.setCookieHeader.includes("Secure"));

  db.close();
});

// ============================================================================
// WP2: A02 — OAuth Same-Email Collision Protection (Unverified & Verified)
// ============================================================================

test("A02: OAuth collision with unverified local identity blocks silent link, promotion, and old credential access", async () => {
  const db = createMigratedD1();
  const env = makeEnv(db);

  // Attacker pre-registers victim@example.test with attacker's password (unverified)
  const attackerReg = await registerEmailUser(env, {
    email: "victim@example.test",
    password: "AttackerPassword99!",
    name: "Attacker Prehijack"
  });
  assert.equal(attackerReg.ok, true);

  // Victim initiates Google OAuth flow
  const start = await startOAuthFlow(env, "google", { origin: TEST_ORIGIN, nextPath: "/app" });
  assert.equal(start.ok, true);

  const mockGoogleFetch = async (url) => {
    if (String(url).includes("oauth2.googleapis.com/token")) {
      return new Response(JSON.stringify({ access_token: "goog_tok_synth_1" }), { status: 200 });
    }
    if (String(url).includes("googleapis.com/oauth2/v3/userinfo")) {
      return new Response(
        JSON.stringify({
          sub: "google-immutable-sub-999",
          email: "victim@example.test",
          email_verified: true,
          name: "Real Victim"
        }),
        { status: 200 }
      );
    }
    throw new Error(`Unexpected URL: ${url}`);
  };

  const cbReq = makeRequest(`/api/auth/google/callback?code=code_1&state=${encodeURIComponent(start.state)}`, {
    headers: { Cookie: `gootester_oauth_bind=${start.browser_nonce}` }
  });

  const cbRes = await completeOAuthCallback(env, "google", cbReq, {
    code: "code_1",
    state: start.state,
    origin: TEST_ORIGIN,
    fetchFn: mockGoogleFetch
  });

  // MUST block silent link!
  assert.equal(cbRes.ok, false);
  assert.equal(cbRes.status, 409);
  assert.equal(cbRes.code, "OAUTH_EMAIL_COLLISION_UNVERIFIED");

  // Existing local user MUST remain unverified, role=customer, and have ZERO google identity attached!
  const localUser = await db.prepare("SELECT * FROM users WHERE email = 'victim@example.test'").first();
  assert.equal(localUser.email_verified, 0);
  assert.equal(localUser.role, "customer");

  const googleIdent = await db.prepare("SELECT * FROM user_identities WHERE provider = 'google'").first();
  assert.equal(googleIdent, null);

  // Attacker's old password still CANNOT log in!
  const attackerLogin = await loginEmailUser(env, makeRequest("/api/auth/login", { method: "POST" }), {
    email: "victim@example.test",
    password: "AttackerPassword99!"
  });
  assert.equal(attackerLogin.ok, false);
  assert.equal(attackerLogin.status, 403);
  assert.equal(attackerLogin.code, "EMAIL_VERIFICATION_REQUIRED");

  // Also test collision with a VERIFIED local user -> requires explicit link_identity confirmation + fresh auth
  const verifiedUser = await seedVerifiedUser(db, {
    id: "usr_verified_local",
    email: "verified-owner@example.test",
    password: "OwnerPassword123!"
  });
  const priorSession = await createSessionForUserV12(env, verifiedUser.id, makeRequest("/api/auth/login", { method: "POST" }));
  const start2 = await startOAuthFlow(env, "google", { origin: TEST_ORIGIN });
  const cbReq2 = makeRequest(`/api/auth/google/callback`, {
    headers: { Cookie: `gootester_oauth_bind=${start2.browser_nonce}` }
  });
  const cbRes2 = await completeOAuthCallback(env, "google", cbReq2, {
    code: "code_2",
    state: start2.state,
    origin: TEST_ORIGIN,
    fetchFn: async (url) => {
      if (String(url).includes("token")) return new Response(JSON.stringify({ access_token: "goog_tok_2" }), { status: 200 });
      return new Response(
        JSON.stringify({ sub: "google-sub-verified-owner", email: "verified-owner@example.test", email_verified: true }),
        { status: 200 }
      );
    }
  });
  assert.equal(cbRes2.ok, false);
  assert.equal(cbRes2.status, 409);
  assert.equal(cbRes2.code, "LINK_CONFIRMATION_REQUIRED");
  assert.ok(cbRes2.link_token_for_confirmation);

  // Unauthenticated explicit link confirmation (login.js collision flow): wrong password MUST return 403 and NOT consume token
  const wrongPwdLink = await confirmIdentityLink(
    env,
    null,
    {
      token: cbRes2.link_token_for_confirmation,
      email: "verified-owner@example.test",
      password: "WrongPassword999!"
    },
    makeRequest("/api/auth/link/confirm", { method: "POST" })
  );
  assert.equal(wrongPwdLink.ok, false);
  assert.equal(wrongPwdLink.status, 403);
  assert.equal(wrongPwdLink.code, "INVALID_CREDENTIALS");

  // Unauthenticated explicit confirmation with valid email + fresh password links identity, revokes prior session, and issues fresh session cookie
  const linkConfirm = await confirmIdentityLink(
    env,
    null,
    {
      token: cbRes2.link_token_for_confirmation,
      email: "verified-owner@example.test",
      password: "OwnerPassword123!"
    },
    makeRequest("/api/auth/link/confirm", { method: "POST" })
  );
  assert.equal(linkConfirm.ok, true);
  assert.equal(linkConfirm.sessions_revoked, true);
  assert.ok(linkConfirm.setCookieHeader.includes("gootester_session="));

  const priorAuth = await getAuthenticatedUserV12(
    makeRequest("/api/auth/me", { headers: { Cookie: `gootester_session=${priorSession.rawToken}` } }),
    env
  );
  assert.equal(priorAuth, null, "Prior session must be invalidated after identity link");

  const newCookieTok = cookieValueFromSetCookie(linkConfirm.setCookieHeader, "gootester_session");
  const newAuth = await getAuthenticatedUserV12(
    makeRequest("/api/auth/me", { headers: { Cookie: `gootester_session=${newCookieTok}` } }),
    env
  );
  assert.equal(newAuth?.id, verifiedUser.id, "Fresh session returned by confirmIdentityLink must authenticate owner");

  db.close();
});

test("A02-legacy: Migrated passwordless verified OAuth owner binds immutable subject once while preserving role and blocking hijacks", async () => {
  const db = createMigratedD1();
  const env = makeEnv(db);

  // Seed legacy V11 migrated passwordless Google admin quarantined with LEGACY_OAUTH_MISSING_SUBJECT (no user_identities row)
  await db.batch([
    db.prepare(`
      INSERT INTO users (id, email, name, avatar_url, auth_provider, email_verified, password_hash, password_salt, credits, role)
      VALUES ('usr_legacy_owner_g', 'legacy-owner-g@example.test', 'Legacy Owner G', NULL, 'google', 1, NULL, NULL, 5, 'admin')
    `),
    db.prepare(`
      INSERT INTO legacy_quarantine (source_table, source_pk, anomaly_code, snapshot_redacted_json)
      VALUES ('users', 'usr_legacy_owner_g', 'LEGACY_OAUTH_MISSING_SUBJECT', '{"auth_provider":"google","email_verified":1}')
    `)
  ]);
  const priorSess = await createSessionForUserV12(
    env,
    "usr_legacy_owner_g",
    makeRequest("/api/auth/login", { method: "POST" })
  );

  // (a) First same-provider Google login binds provider_subject, revokes prior session, writes audit log, and preserves admin role
  const startBind = await startOAuthFlow(env, "google", { origin: TEST_ORIGIN, nextPath: "/admin" });
  assert.equal(startBind.ok, true);
  const bindRes = await completeOAuthCallback(
    env,
    "google",
    makeRequest("/api/auth/google/callback", { headers: { Cookie: `gootester_oauth_bind=${startBind.browser_nonce}` } }),
    {
      code: "code_legacy_bind_1",
      state: startBind.state,
      origin: TEST_ORIGIN,
      fetchFn: async (url) => {
        if (String(url).includes("oauth2.googleapis.com/token")) {
          return new Response(JSON.stringify({ access_token: "goog_legacy_tok_1" }), { status: 200 });
        }
        return new Response(
          JSON.stringify({
            sub: "google-legacy-immutable-sub-001",
            email: "legacy-owner-g@example.test",
            email_verified: true,
            name: "Legacy Owner G"
          }),
          { status: 200 }
        );
      }
    }
  );
  assert.equal(bindRes.ok, true);
  assert.equal(bindRes.status, 200);
  assert.equal(bindRes.action, "legacy_bound");
  assert.equal(bindRes.user.id, "usr_legacy_owner_g");
  assert.equal(bindRes.user.role, "admin");
  assert.equal(bindRes.user.credits, 5);

  const boundIdentity = await db
    .prepare("SELECT * FROM user_identities WHERE user_id = 'usr_legacy_owner_g' AND provider = 'google'")
    .first();
  assert.equal(boundIdentity?.provider_subject, "google-legacy-immutable-sub-001");
  assert.equal(boundIdentity?.email_verified, 1);

  // Prior session MUST be revoked and fresh session MUST authenticate as admin
  assert.equal(
    await getAuthenticatedUserV12(
      makeRequest("/api/auth/me", { headers: { Cookie: `gootester_session=${priorSess.rawToken}` } }),
      env
    ),
    null
  );
  const freshCookie = cookieValueFromSetCookie(bindRes.setCookieHeaders[0], "gootester_session");
  const freshAuth = await getAuthenticatedUserV12(
    makeRequest("/api/auth/me", { headers: { Cookie: `gootester_session=${freshCookie}` } }),
    env
  );
  assert.equal(freshAuth?.id, "usr_legacy_owner_g");
  assert.equal(freshAuth?.role, "admin");

  const auditRow = await db
    .prepare("SELECT event_type, outcome FROM audit_logs WHERE user_id = 'usr_legacy_owner_g' AND event_type = 'auth.oauth_google_legacy_subject_bound'")
    .first();
  assert.equal(auditRow?.outcome, "success");

  // (b) Subsequent login with a DIFFERENT Google provider_subject MUST fail with 409 LINK_CONFIRMATION_REQUIRED
  const startDiffSub = await startOAuthFlow(env, "google", { origin: TEST_ORIGIN });
  const diffSubRes = await completeOAuthCallback(
    env,
    "google",
    makeRequest("/api/auth/google/callback", { headers: { Cookie: `gootester_oauth_bind=${startDiffSub.browser_nonce}` } }),
    {
      code: "code_diff_sub",
      state: startDiffSub.state,
      origin: TEST_ORIGIN,
      fetchFn: async (url) => {
        if (String(url).includes("oauth2.googleapis.com/token")) {
          return new Response(JSON.stringify({ access_token: "goog_diff_tok" }), { status: 200 });
        }
        return new Response(
          JSON.stringify({
            sub: "google-different-sub-999",
            email: "legacy-owner-g@example.test",
            email_verified: true
          }),
          { status: 200 }
        );
      }
    }
  );
  assert.equal(diffSubRes.ok, false);
  assert.equal(diffSubRes.status, 409);
  assert.equal(diffSubRes.code, "LINK_CONFIRMATION_REQUIRED");

  // Even if the bound identity is later revoked, auto-bind MUST NOT re-trigger
  await db.prepare("UPDATE user_identities SET revoked_at = datetime('now') WHERE user_id = 'usr_legacy_owner_g'").run();
  const startAfterRevoke = await startOAuthFlow(env, "google", { origin: TEST_ORIGIN });
  const afterRevokeRes = await completeOAuthCallback(
    env,
    "google",
    makeRequest("/api/auth/google/callback", { headers: { Cookie: `gootester_oauth_bind=${startAfterRevoke.browser_nonce}` } }),
    {
      code: "code_after_revoke",
      state: startAfterRevoke.state,
      origin: TEST_ORIGIN,
      fetchFn: async (url) => {
        if (String(url).includes("oauth2.googleapis.com/token")) {
          return new Response(JSON.stringify({ access_token: "goog_rev_tok" }), { status: 200 });
        }
        return new Response(
          JSON.stringify({
            sub: "google-brand-new-sub-888",
            email: "legacy-owner-g@example.test",
            email_verified: true
          }),
          { status: 200 }
        );
      }
    }
  );
  assert.equal(afterRevokeRes.ok, false);
  assert.equal(afterRevokeRes.status, 409);
  assert.equal(afterRevokeRes.code, "LINK_CONFIRMATION_REQUIRED");

  // (c1) Cross-provider login (GitHub against quarantined Google-only legacy user) MUST fail with 409 LINK_CONFIRMATION_REQUIRED
  await db.batch([
    db.prepare(`
      INSERT INTO users (id, email, name, auth_provider, email_verified, password_hash, role)
      VALUES ('usr_legacy_cross', 'legacy-cross@example.test', 'Legacy Cross', 'google', 1, NULL, 'admin')
    `),
    db.prepare(`
      INSERT INTO legacy_quarantine (source_table, source_pk, anomaly_code, snapshot_redacted_json)
      VALUES ('users', 'usr_legacy_cross', 'LEGACY_OAUTH_MISSING_SUBJECT', '{"auth_provider":"google"}')
    `)
  ]);
  const startCross = await startOAuthFlow(env, "github", { origin: TEST_ORIGIN });
  const crossRes = await completeOAuthCallback(
    env,
    "github",
    makeRequest("/api/auth/github/callback", { headers: { Cookie: `gootester_oauth_bind=${startCross.browser_nonce}` } }),
    {
      code: "gh_cross",
      state: startCross.state,
      origin: TEST_ORIGIN,
      fetchFn: async (url) => {
        const u = String(url);
        if (u.includes("access_token")) return new Response(JSON.stringify({ access_token: "gh_tok_c" }), { status: 200 });
        if (u === "https://api.github.com/user") return new Response(JSON.stringify({ id: 444555, login: "crossdev" }), { status: 200 });
        return new Response(JSON.stringify([{ email: "legacy-cross@example.test", primary: true, verified: true }]), { status: 200 });
      }
    }
  );
  assert.equal(crossRes.ok, false);
  assert.equal(crossRes.status, 409);
  assert.equal(crossRes.code, "LINK_CONFIRMATION_REQUIRED");

  // (c2) Same-provider account that HAS a password_hash MUST fail with 409 LINK_CONFIRMATION_REQUIRED
  const pwdHash = await hashPasswordV12("HasPassword123!");
  await db.batch([
    db.prepare(`
      INSERT INTO users (id, email, name, auth_provider, email_verified, password_hash, role)
      VALUES ('usr_legacy_has_pwd', 'legacy-has-pwd@example.test', 'Legacy Pwd', 'google', 1, ?, 'customer')
    `).bind(pwdHash),
    db.prepare(`
      INSERT INTO legacy_quarantine (source_table, source_pk, anomaly_code, snapshot_redacted_json)
      VALUES ('users', 'usr_legacy_has_pwd', 'LEGACY_OAUTH_MISSING_SUBJECT', '{"auth_provider":"google"}')
    `)
  ]);
  const startHasPwd = await startOAuthFlow(env, "google", { origin: TEST_ORIGIN });
  const hasPwdRes = await completeOAuthCallback(
    env,
    "google",
    makeRequest("/api/auth/google/callback", { headers: { Cookie: `gootester_oauth_bind=${startHasPwd.browser_nonce}` } }),
    {
      code: "g_has_pwd",
      state: startHasPwd.state,
      origin: TEST_ORIGIN,
      fetchFn: async (url) => {
        if (String(url).includes("oauth2.googleapis.com/token")) return new Response(JSON.stringify({ access_token: "t" }), { status: 200 });
        return new Response(JSON.stringify({ sub: "g-sub-pwd", email: "legacy-has-pwd@example.test", email_verified: true }), { status: 200 });
      }
    }
  );
  assert.equal(hasPwdRes.ok, false);
  assert.equal(hasPwdRes.status, 409);
  assert.equal(hasPwdRes.code, "LINK_CONFIRMATION_REQUIRED");

  // (d) Quarantined same-provider account with email_verified = 0 MUST still fail with 409 OAUTH_EMAIL_COLLISION_UNVERIFIED
  await db.batch([
    db.prepare(`
      INSERT INTO users (id, email, name, auth_provider, email_verified, password_hash, role)
      VALUES ('usr_legacy_unver', 'legacy-unver@example.test', 'Legacy Unver', 'github', 0, NULL, 'customer')
    `),
    db.prepare(`
      INSERT INTO legacy_quarantine (source_table, source_pk, anomaly_code, snapshot_redacted_json)
      VALUES ('users', 'usr_legacy_unver', 'LEGACY_OAUTH_MISSING_SUBJECT', '{"auth_provider":"github","email_verified":0}')
    `)
  ]);
  const startUnver = await startOAuthFlow(env, "github", { origin: TEST_ORIGIN });
  const unverRes = await completeOAuthCallback(
    env,
    "github",
    makeRequest("/api/auth/github/callback", { headers: { Cookie: `gootester_oauth_bind=${startUnver.browser_nonce}` } }),
    {
      code: "gh_unver",
      state: startUnver.state,
      origin: TEST_ORIGIN,
      fetchFn: async (url) => {
        const u = String(url);
        if (u.includes("access_token")) return new Response(JSON.stringify({ access_token: "gh_tok_u" }), { status: 200 });
        if (u === "https://api.github.com/user") return new Response(JSON.stringify({ id: 777888, login: "unverdev" }), { status: 200 });
        return new Response(JSON.stringify([{ email: "legacy-unver@example.test", primary: true, verified: true }]), { status: 200 });
      }
    }
  );
  assert.equal(unverRes.ok, false);
  assert.equal(unverRes.status, 409);
  assert.equal(unverRes.code, "OAUTH_EMAIL_COLLISION_UNVERIFIED");

  db.close();
});

// ============================================================================
// WP2: A03 — OAuth PKCE, One-Time State, Replay Rejection, Immutable Subject
// ============================================================================

test("A03: OAuth enforces PKCE S256, browser-bound one-time state, immutable subject, and rejects GitHub noreply/unverified", async () => {
  const db = createMigratedD1();
  const env = makeEnv(db);

  // 1. GitHub OAuth flow verifying PKCE code_verifier, immutable numeric id (NOT mutable login), and replay rejection
  const startGh = await startOAuthFlow(env, "github", { origin: TEST_ORIGIN, planTier: "standard" });
  assert.equal(startGh.ok, true);
  const authUrl = new URL(startGh.redirect_url);
  assert.equal(authUrl.searchParams.get("code_challenge_method"), "S256");
  assert.ok(authUrl.searchParams.get("code_challenge"));

  let capturedCodeVerifier = "";
  const ghFetch = async (url, init) => {
    const u = String(url);
    if (u.includes("github.com/login/oauth/access_token")) {
      const parsedBody = JSON.parse(init.body);
      capturedCodeVerifier = parsedBody.code_verifier;
      return new Response(JSON.stringify({ access_token: "gh_tok_synth_1" }), { status: 200 });
    }
    if (u === "https://api.github.com/user") {
      return new Response(JSON.stringify({ id: 987654321, login: "mutable-handle-v1", name: "GH Dev" }), { status: 200 });
    }
    if (u === "https://api.github.com/user/emails") {
      return new Response(
        JSON.stringify([
          { email: "987654321+mutable@users.noreply.github.com", primary: false, verified: true },
          { email: "gh-dev@example.test", primary: true, verified: true }
        ]),
        { status: 200 }
      );
    }
    throw new Error(`Unexpected URL: ${u}`);
  };

  // Wrong browser cookie MUST fail
  const wrongBrowserReq = makeRequest("/api/auth/github/callback", {
    headers: { Cookie: "gootester_oauth_bind=wrong_nonce_value" }
  });
  const wrongBrowserRes = await completeOAuthCallback(env, "github", wrongBrowserReq, {
    code: "gh_code_1",
    state: startGh.state,
    origin: TEST_ORIGIN,
    fetchFn: ghFetch
  });
  assert.equal(wrongBrowserRes.ok, false);
  assert.equal(wrongBrowserRes.code, "INVALID_OAUTH_STATE");

  // Correct browser cookie succeeds and sends matching PKCE code_verifier
  const validGhReq = makeRequest("/api/auth/github/callback", {
    headers: { Cookie: `gootester_oauth_bind=${startGh.browser_nonce}` }
  });
  const validGhRes = await completeOAuthCallback(env, "github", validGhReq, {
    code: "gh_code_1",
    state: startGh.state,
    origin: TEST_ORIGIN,
    fetchFn: ghFetch
  });
  assert.equal(validGhRes.ok, true);
  assert.equal(validGhRes.user.role, "customer", "Never auto-promote OAuth user to admin");
  assert.equal(await sha256Base64Url(capturedCodeVerifier), startGh.code_challenge);

  // Immutable subject stored as numeric string "987654321", NOT mutable login
  const ghIdent = await db.prepare("SELECT * FROM user_identities WHERE user_id = ?").bind(validGhRes.user.id).first();
  assert.equal(ghIdent.provider, "github");
  assert.equal(ghIdent.provider_subject, "987654321");

  // Renaming GitHub login handle still resolves the same immutable user by numeric id
  const startGhRenamed = await startOAuthFlow(env, "github", { origin: TEST_ORIGIN });
  const renamedRes = await completeOAuthCallback(
    env,
    "github",
    makeRequest("/api/auth/github/callback", { headers: { Cookie: `gootester_oauth_bind=${startGhRenamed.browser_nonce}` } }),
    {
      code: "gh_code_renamed",
      state: startGhRenamed.state,
      origin: TEST_ORIGIN,
      fetchFn: async (url) => {
        if (String(url).includes("access_token")) return new Response(JSON.stringify({ access_token: "gh_tok_2" }), { status: 200 });
        if (String(url) === "https://api.github.com/user") return new Response(JSON.stringify({ id: 987654321, login: "renamed-handle-v2", name: "GH Dev Renamed" }), { status: 200 });
        return new Response(JSON.stringify([{ email: "gh-dev@example.test", primary: true, verified: true }]), { status: 200 });
      }
    }
  );
  assert.equal(renamedRes.ok, true);
  assert.equal(renamedRes.user.id, validGhRes.user.id);

  // Replaying the SAME state + browser cookie MUST be rejected (one-time state!)
  const replayRes = await completeOAuthCallback(env, "github", validGhReq, {
    code: "gh_code_1",
    state: startGh.state,
    origin: TEST_ORIGIN,
    fetchFn: ghFetch
  });
  assert.equal(replayRes.ok, false);
  assert.equal(replayRes.code, "INVALID_OAUTH_STATE");

  // 2. GitHub with ONLY @users.noreply.github.com email MUST be rejected
  const startNoReply = await startOAuthFlow(env, "github", { origin: TEST_ORIGIN });
  const noReplyRes = await completeOAuthCallback(
    env,
    "github",
    makeRequest("/api/auth/github/callback", { headers: { Cookie: `gootester_oauth_bind=${startNoReply.browser_nonce}` } }),
    {
      code: "gh_code_nr",
      state: startNoReply.state,
      origin: TEST_ORIGIN,
      fetchFn: async (url) => {
        if (String(url).includes("access_token")) return new Response(JSON.stringify({ access_token: "t" }), { status: 200 });
        if (String(url) === "https://api.github.com/user") return new Response(JSON.stringify({ id: 555111, login: "onlynoreply" }), { status: 200 });
        return new Response(
          JSON.stringify([{ email: "onlynoreply@users.noreply.github.com", primary: true, verified: true }]),
          { status: 200 }
        );
      }
    }
  );
  assert.equal(noReplyRes.ok, false);
  assert.equal(noReplyRes.status, 403);
  assert.equal(noReplyRes.code, "OAUTH_EMAIL_UNVERIFIED");

  // 3. Google with email_verified !== true (e.g. undefined or false) MUST be rejected
  const startUnverG = await startOAuthFlow(env, "google", { origin: TEST_ORIGIN });
  const unverGRes = await completeOAuthCallback(
    env,
    "google",
    makeRequest("/api/auth/google/callback", { headers: { Cookie: `gootester_oauth_bind=${startUnverG.browser_nonce}` } }),
    {
      code: "g_code_uv",
      state: startUnverG.state,
      origin: TEST_ORIGIN,
      fetchFn: async (url) => {
        if (String(url).includes("token")) return new Response(JSON.stringify({ access_token: "t" }), { status: 200 });
        return new Response(JSON.stringify({ sub: "g-sub-uv", email: "uv@example.test", email_verified: false }), { status: 200 });
      }
    }
  );
  assert.equal(unverGRes.ok, false);
  assert.equal(unverGRes.status, 403);
  assert.equal(unverGRes.code, "OAUTH_EMAIL_UNVERIFIED");

  db.close();
});

// ============================================================================
// WP2: A04 — Role Transitions, Admin Step-Up (Token + CF Access JWT),
//           Self-Elevation/Last-Admin Guard, Password Reset & Unlink Revocation
// ============================================================================

test("A04: Role changes require step-up, block self-change & last-admin demotion, and revoke sessions on role/reset/unlink", async () => {
  const db = createMigratedD1();
  const env = makeEnv(db);

  const admin1 = await seedVerifiedUser(db, {
    id: "usr_admin_1",
    email: "admin1@example.test",
    password: "AdminPassword123!",
    role: "customer"
  });
  const dev2 = await seedVerifiedUser(db, {
    id: "usr_dev_2",
    email: "dev2@example.test",
    password: "Dev2Password123!",
    role: "customer"
  });

  // Controlled offline bootstrap works ONLY when 0 admins exist
  const boot1 = await bootstrapInitialAdmin(env, { userId: admin1.id, approvalRef: "OWNER-TICKET-2026-01" });
  assert.equal(boot1.ok, true);
  assert.equal(boot1.role, "admin");
  admin1.role = "admin";

  // Second bootstrap call MUST fail
  const boot2 = await bootstrapInitialAdmin(env, { userId: dev2.id, approvalRef: "OWNER-TICKET-2026-02" });
  assert.equal(boot2.ok, false);
  assert.equal(boot2.status, 409);

  // Create active session for dev2 BEFORE role elevation
  const dev2Sess = await createSessionForUserV12(env, dev2.id, makeRequest("/api/auth/login", { method: "POST" }));
  assert.ok(
    await getAuthenticatedUserV12(makeRequest("/api/auth/me", { headers: { Cookie: `gootester_session=${dev2Sess.rawToken}` } }), env)
  );

  // Attempting role elevation WITHOUT step-up MUST fail
  const noStepUp = await updateUserRoleV12(env, admin1, {
    targetUserId: dev2.id,
    newRole: "admin",
    reason: "Promote operations engineer",
    stepUp: ""
  });
  assert.equal(noStepUp.ok, false);
  assert.equal(noStepUp.status, 403);
  assert.equal(noStepUp.code, "ADMIN_STEPUP_REQUIRED");

  // Issue fresh step-up token via re-authentication
  const stepUpRes = await issueAdminStepUpToken(env, admin1, { password: "AdminPassword123!" });
  assert.equal(stepUpRes.ok, true);

  // Self role change MUST be blocked
  const selfChange = await updateUserRoleV12(env, admin1, {
    targetUserId: admin1.id,
    newRole: "customer",
    reason: "Self demote attempt",
    stepUp: stepUpRes.stepup_token
  });
  assert.equal(selfChange.ok, false);
  assert.equal(selfChange.status, 403);
  assert.equal(selfChange.code, "SELF_ROLE_CHANGE_FORBIDDEN");

  // Promote dev2 WITH step-up succeeds & atomically revokes dev2's prior sessions
  const promoteRes = await updateUserRoleV12(env, admin1, {
    targetUserId: dev2.id,
    newRole: "admin",
    reason: "Authorized second admin",
    stepUp: stepUpRes.stepup_token
  });
  assert.equal(promoteRes.ok, true);
  assert.equal(promoteRes.sessions_revoked, true);

  const dev2AfterPromote = await getAuthenticatedUserV12(
    makeRequest("/api/auth/me", { headers: { Cookie: `gootester_session=${dev2Sess.rawToken}` } }),
    env
  );
  assert.equal(dev2AfterPromote, null, "Target user's prior sessions must be revoked on role change");

  // Verify CF Access JWT RS256 step-up & fail-closed behavior when CF_ACCESS_REQUIRED=true
  const keyPair = await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true,
    ["sign", "verify"]
  );
  const pubJwk = { ...(await crypto.subtle.exportKey("jwk", keyPair.publicKey)), kid: "kid-cf-test-1" };
  const cfEnv = makeEnv(db, {
    CF_ACCESS_REQUIRED: "true",
    CF_ACCESS_AUD: "aud-gootester-admin-test",
    CF_ACCESS_TEAM_DOMAIN: "https://team-synth.cloudflareaccess.com",
    CF_ACCESS_JWKS_JSON: JSON.stringify({ keys: [pubJwk] })
  });

  // Fail-closed when header missing
  const cfMissing = await verifyAdminStepUp(cfEnv, admin1, makeRequest("/api/admin/users/role", { method: "POST" }));
  assert.equal(cfMissing.ok, false);
  assert.equal(cfMissing.code, "CF_ACCESS_REQUIRED");

  // Sign valid RS256 CF Access JWT
  const headerB64 = bytesToBase64Url(new TextEncoder().encode(JSON.stringify({ alg: "RS256", kid: "kid-cf-test-1" })));
  const payloadB64 = bytesToBase64Url(
    new TextEncoder().encode(
      JSON.stringify({
        aud: ["aud-gootester-admin-test"],
        iss: "https://team-synth.cloudflareaccess.com",
        email: "admin1@example.test",
        exp: Math.floor(Date.now() / 1000) + 300
      })
    )
  );
  const sigBuf = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", keyPair.privateKey, new TextEncoder().encode(`${headerB64}.${payloadB64}`));
  const validJwt = `${headerB64}.${payloadB64}.${bytesToBase64Url(new Uint8Array(sigBuf))}`;

  const cfValid = await verifyAdminStepUp(
    cfEnv,
    admin1,
    makeRequest("/api/admin/users/role", { method: "POST", headers: { "Cf-Access-Jwt-Assertion": validJwt } })
  );
  assert.equal(cfValid.ok, true);
  assert.equal(cfValid.method, "cloudflare_access_jwt");

  // Demote dev2 back to customer, then verify last-admin protection on admin1
  const stepUp2 = await issueAdminStepUpToken(env, admin1, { password: "AdminPassword123!" });
  const demoteDev2 = await updateUserRoleV12(env, admin1, {
    targetUserId: dev2.id,
    newRole: "customer",
    reason: "Rotate admin off",
    stepUp: stepUp2.stepup_token
  });
  assert.equal(demoteDev2.ok, true);

  // Even if another admin actor tried to demote the sole remaining admin, LAST_ADMIN_PROTECTED triggers
  const stepUp3 = await issueAdminStepUpToken(env, admin1, { password: "AdminPassword123!" });
  const fakeSecondActor = { ...dev2, role: "admin" };
  await db.prepare(`
    INSERT INTO auth_tokens (id, user_id, purpose, token_hash, expires_at)
    VALUES ('atok_last_adm', ?, 'admin_stepup', ?, datetime('now', '+5 minutes'))
  `).bind(fakeSecondActor.id, await sha256Hex("stepup_fake_second_actor_token")).run();
  const lastAdminBlocked = await updateUserRoleV12(env, fakeSecondActor, {
    targetUserId: admin1.id,
    newRole: "customer",
    reason: "Should fail last admin check",
    stepUp: "stepup_fake_second_actor_token"
  });
  assert.equal(lastAdminBlocked.ok, false);
  assert.equal(lastAdminBlocked.status, 409);
  assert.equal(lastAdminBlocked.code, "LAST_ADMIN_PROTECTED");

  // Password reset revokes all active sessions of dev2
  const dev2SessBeforeReset = await createSessionForUserV12(env, dev2.id, makeRequest("/api/auth/login", { method: "POST" }));
  const resetReq = await requestPasswordReset(env, dev2.email);
  assert.equal(resetReq.ok, true);
  const resetConf = await confirmPasswordReset(env, {
    token: resetReq.reset_token_for_delivery,
    new_password: "BrandNewPassword456!"
  });
  assert.equal(resetConf.ok, true);
  assert.equal(resetConf.sessions_revoked, true);
  assert.equal(
    await getAuthenticatedUserV12(
      makeRequest("/api/auth/me", { headers: { Cookie: `gootester_session=${dev2SessBeforeReset.rawToken}` } }),
      env
    ),
    null
  );

  // Identity unlink blocks removing last identity, and revokes all sessions when unlinking secondary identity
  const cannotUnlinkLast = await unlinkUserIdentity(env, dev2, `idn_${dev2.id}`);
  assert.equal(cannotUnlinkLast.ok, false);
  assert.equal(cannotUnlinkLast.code, "LAST_IDENTITY_PROTECTED");

  await db.prepare(`
    INSERT INTO user_identities (id, user_id, provider, provider_subject, provider_email, email_verified)
    VALUES ('idn_dev2_gh', ?, 'github', '11223344', ?, 1)
  `).bind(dev2.id, dev2.email).run();

  const dev2SessBeforeUnlink = await createSessionForUserV12(env, dev2.id, makeRequest("/api/auth/login", { method: "POST" }));
  const unlinkOk = await unlinkUserIdentity(env, dev2, "idn_dev2_gh");
  assert.equal(unlinkOk.ok, true);
  assert.equal(unlinkOk.sessions_revoked, true);
  assert.equal(
    await getAuthenticatedUserV12(
      makeRequest("/api/auth/me", { headers: { Cookie: `gootester_session=${dev2SessBeforeUnlink.rawToken}` } }),
      env
    ),
    null
  );

  db.close();
});

test("A04-oauth-stepup: Passwordless OAuth admin exchanges fresh IdP session once for step-up and rejects stale/replayed/revoked proofs", async () => {
  const db = createMigratedD1();
  const env = makeEnv(db);

  // Seed passwordless Google admin with linked active verified identity
  await db.batch([
    db.prepare(`
      INSERT INTO users (id, email, name, auth_provider, email_verified, password_hash, role)
      VALUES ('usr_oauth_admin_1', 'oauth-admin@example.test', 'OAuth Admin', 'google', 1, NULL, 'admin')
    `),
    db.prepare(`
      INSERT INTO user_identities (id, user_id, provider, provider_subject, provider_email, email_verified)
      VALUES ('idn_oauth_admin_g', 'usr_oauth_admin_1', 'google', 'google-admin-sub-777', 'oauth-admin@example.test', 1)
    `)
  ]);

  // 1. OAuth login preserves safe relative /admin/devices next path & sets fresh step_up_at on session
  const start = await startOAuthFlow(env, "google", { origin: TEST_ORIGIN, nextPath: "/admin/devices?tab=v12c" });
  assert.equal(start.ok, true);
  const cbRes = await completeOAuthCallback(
    env,
    "google",
    makeRequest("/api/auth/google/callback", { headers: { Cookie: `gootester_oauth_bind=${start.browser_nonce}` } }),
    {
      code: "code_oauth_admin_1",
      state: start.state,
      origin: TEST_ORIGIN,
      fetchFn: async (url) => {
        if (String(url).includes("oauth2.googleapis.com/token")) {
          return new Response(JSON.stringify({ access_token: "goog_admin_tok" }), { status: 200 });
        }
        return new Response(
          JSON.stringify({
            sub: "google-admin-sub-777",
            email: "oauth-admin@example.test",
            email_verified: true,
            name: "OAuth Admin"
          }),
          { status: 200 }
        );
      }
    }
  );
  assert.equal(cbRes.ok, true);
  assert.equal(cbRes.next_path, "/admin/devices?tab=v12c");

  const sessionTok = cookieValueFromSetCookie(cbRes.setCookieHeaders[0], "gootester_session");
  const authedReq = makeRequest("/api/admin/stepup", {
    method: "POST",
    headers: { Cookie: `gootester_session=${sessionTok}` }
  });
  const meBefore = await getAuthenticatedUserV12(authedReq, env);
  assert.equal(meBefore?.has_password, false);
  assert.equal(meBefore?.fresh_idp_stepup_available, true);

  // 2. Exchange fresh OAuth session ONCE for admin_stepup token
  const stepUpRes = await issueAdminStepUpToken(env, meBefore, {
    oauthFreshSession: true,
    request: authedReq
  });
  assert.equal(stepUpRes.ok, true);
  assert.equal(stepUpRes.method, "oauth_idp_reauth");
  assert.ok(stepUpRes.stepup_token);

  // Verify fresh_idp_stepup_available is now FALSE (step_up_at atomically cleared)
  const meAfter = await getAuthenticatedUserV12(authedReq, env);
  assert.equal(meAfter?.fresh_idp_stepup_available, false);

  // Verify the minted token passes verifyAdminStepUp(consume: true)
  const verifiedStepUp = await verifyAdminStepUp(env, meAfter, stepUpRes.stepup_token, { consume: true });
  assert.equal(verifiedStepUp.ok, true);

  // 3. Replaying oauthFreshSession on the same session MUST fail with 403 STEPUP_REAUTH_REQUIRED
  const replayRes = await issueAdminStepUpToken(env, meAfter, {
    oauthFreshSession: true,
    request: authedReq
  });
  assert.equal(replayRes.ok, false);
  assert.equal(replayRes.status, 403);
  assert.equal(replayRes.code, "STEPUP_REAUTH_REQUIRED");

  // 4. Stale step_up_at (> 300 seconds ago) MUST fail with 403 STEPUP_REAUTH_REQUIRED
  await db.prepare("UPDATE sessions SET step_up_at = datetime('now', '-305 seconds') WHERE user_id = 'usr_oauth_admin_1'").run();
  const meStale = await getAuthenticatedUserV12(authedReq, env);
  assert.equal(meStale?.fresh_idp_stepup_available, false);
  const staleRes = await issueAdminStepUpToken(env, meStale, {
    oauthFreshSession: true,
    request: authedReq
  });
  assert.equal(staleRes.ok, false);
  assert.equal(staleRes.status, 403);
  assert.equal(staleRes.code, "STEPUP_REAUTH_REQUIRED");

  // 5. Revoked OAuth identity MUST fail even if step_up_at is fresh
  await db.batch([
    db.prepare("UPDATE sessions SET step_up_at = datetime('now') WHERE user_id = 'usr_oauth_admin_1'"),
    db.prepare("UPDATE user_identities SET revoked_at = datetime('now') WHERE user_id = 'usr_oauth_admin_1'")
  ]);
  const noOAuthRes = await issueAdminStepUpToken(env, meAfter, {
    oauthFreshSession: true,
    request: authedReq
  });
  assert.equal(noOAuthRes.ok, false);
  assert.equal(noOAuthRes.status, 403);
  assert.equal(noOAuthRes.code, "STEPUP_REAUTH_REQUIRED");

  // 6. Open-redirect nextPath values are rejected
  const evilStart = await startOAuthFlow(env, "google", { origin: TEST_ORIGIN, nextPath: "//evil.example.test/admin" });
  assert.equal(evilStart.ok, true);
  const stateRow = await db.prepare("SELECT next_path FROM oauth_states ORDER BY rowid DESC LIMIT 1").first();
  assert.equal(stateRow?.next_path, "");

  db.close();
});

// ============================================================================
// WP2: A05 — Session Storage (Hash-Only), Expiry, Logout All, & Password KDF
// ============================================================================

test("A05: Sessions store hash only, reject legacy raw sessions & expired cookies, support logout-all, and upgrade legacy V11 KDF", async () => {
  const db = createMigratedD1();
  const env = makeEnv(db);

  // KDF input bounds & legacy V11 verification + automatic rehash on login
  await assert.rejects(() => hashPasswordV12("short"), /at least 8/);
  await assert.rejects(() => hashPasswordV12("x".repeat(129)), /128 bytes/);
  await assert.rejects(() => hashPasswordV12(null), /string/);
  assert.equal((await verifyPasswordV12(12345678, "pbkdf2_sha256$v2$100000$aa$bb")).valid, false);

  // Simulate legacy V11 user password hash: pbkdf2:100000:<hex> with UTF-8 salt
  const legacySalt = "salt_legacy_test_001";
  const legacyKeyMat = await crypto.subtle.importKey("raw", new TextEncoder().encode("LegacyPass123!"), { name: "PBKDF2" }, false, ["deriveBits"]);
  const legacyBits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: new TextEncoder().encode(legacySalt), iterations: 100000, hash: "SHA-256" },
    legacyKeyMat,
    256
  );
  const legacyHash = `pbkdf2:100000:${bytesToHex(new Uint8Array(legacyBits))}`;

  const legacyCheck = await verifyPasswordV12("LegacyPass123!", legacyHash, legacySalt);
  assert.equal(legacyCheck.valid, true);
  assert.equal(legacyCheck.needsRehash, true);
  assert.equal(legacyCheck.version, "v1_legacy");

  await db.prepare(`
    INSERT INTO users (id, email, name, auth_provider, email_verified, password_hash, password_salt, role)
    VALUES ('usr_legacy_kdf', 'legacy-kdf@example.test', 'Legacy KDF', 'email', 1, ?, ?, 'customer')
  `).bind(legacyHash, legacySalt).run();

  const loginLegacy = await loginEmailUser(env, makeRequest("/api/auth/login", { method: "POST" }), {
    email: "legacy-kdf@example.test",
    password: "LegacyPass123!"
  });
  assert.equal(loginLegacy.ok, true);

  // Confirm DB upgraded hash to V12 & cleared password_salt
  const upgradedRow = await db.prepare("SELECT password_hash, password_salt FROM users WHERE id = 'usr_legacy_kdf'").first();
  assert.ok(upgradedRow.password_hash.startsWith("pbkdf2_sha256$v2$100000$"));
  assert.equal(upgradedRow.password_salt, null);

  // Verify session cookie flags (host-only, HttpOnly, Secure, SameSite=Lax) & DB stores ONLY hash
  assert.ok(loginLegacy.setCookieHeader.includes("HttpOnly"));
  assert.ok(loginLegacy.setCookieHeader.includes("Secure"));
  assert.ok(loginLegacy.setCookieHeader.includes("SameSite=Lax"));
  assert.equal(loginLegacy.setCookieHeader.includes("Domain="), false, "Session cookie must be strictly host-only");

  const rawCookieTok = cookieValueFromSetCookie(loginLegacy.setCookieHeader, "gootester_session");
  const expectedHash = await sha256Hex(rawCookieTok);
  const sessRow = await db.prepare("SELECT token, session_hash FROM sessions WHERE user_id = 'usr_legacy_kdf'").first();
  assert.equal(sessRow.session_hash, expectedHash);
  assert.notEqual(sessRow.token, rawCookieTok, "Raw session token must NEVER be stored in sessions.token");

  // Presenting the leaked DB session_hash itself as a cookie MUST fail
  const hashAsCookieAuth = await getAuthenticatedUserV12(
    makeRequest("/api/auth/me", { headers: { Cookie: `gootester_session=${sessRow.session_hash}` } }),
    env
  );
  assert.equal(hashAsCookieAuth, null, "Leaked DB session_hash must not authenticate");

  // Absolute expiry rejected
  const sAbs = await createSessionForUserV12(env, "usr_legacy_kdf", makeRequest("/api/auth/login", { method: "POST" }));
  await db.prepare("UPDATE sessions SET expires_at = datetime('now', '-1 minute') WHERE session_hash = ?")
    .bind(sAbs.sessionHash)
    .run();
  assert.equal(
    await getAuthenticatedUserV12(makeRequest("/api/auth/me", { headers: { Cookie: `gootester_session=${sAbs.rawToken}` } }), env),
    null
  );

  // Legacy plaintext raw-token session (session_hash IS NULL) MUST be rejected cleanly
  await db.prepare(`
    INSERT INTO sessions (token, session_hash, user_id, expires_at)
    VALUES ('gts_legacy_raw_plaintext_token_001', NULL, 'usr_legacy_kdf', datetime('now', '+5 days'))
  `).run();
  const legacyRawAuth = await getAuthenticatedUserV12(
    makeRequest("/api/auth/me", { headers: { Cookie: "gootester_session=gts_legacy_raw_plaintext_token_001" } }),
    env
  );
  assert.equal(legacyRawAuth, null, "Legacy raw-token session must be rejected");

  // Expired idle session MUST be rejected
  const s2 = await createSessionForUserV12(env, "usr_legacy_kdf", makeRequest("/api/auth/login", { method: "POST" }));
  await db.prepare("UPDATE sessions SET idle_expires_at = datetime('now', '-5 minutes') WHERE session_hash = ?")
    .bind(s2.sessionHash)
    .run();
  assert.equal(
    await getAuthenticatedUserV12(makeRequest("/api/auth/me", { headers: { Cookie: `gootester_session=${s2.rawToken}` } }), env),
    null
  );

  // Create two active sessions, logout current revokes one, logoutAll revokes all
  const s3 = await createSessionForUserV12(env, "usr_legacy_kdf", makeRequest("/api/auth/login", { method: "POST" }));
  const s4 = await createSessionForUserV12(env, "usr_legacy_kdf", makeRequest("/api/auth/login", { method: "POST" }));
  await logoutCurrentSession(makeRequest("/api/auth/logout", { method: "POST", headers: { Cookie: `gootester_session=${s3.rawToken}` } }), env);
  assert.equal(
    await getAuthenticatedUserV12(makeRequest("/api/auth/me", { headers: { Cookie: `gootester_session=${s3.rawToken}` } }), env),
    null
  );
  assert.ok(
    await getAuthenticatedUserV12(makeRequest("/api/auth/me", { headers: { Cookie: `gootester_session=${s4.rawToken}` } }), env)
  );

  const logoutAllRes = await logoutAllSessions(env, { id: "usr_legacy_kdf" });
  assert.equal(logoutAllRes.ok, true);
  assert.equal(
    await getAuthenticatedUserV12(makeRequest("/api/auth/me", { headers: { Cookie: `gootester_session=${s4.rawToken}` } }), env),
    null
  );

  db.close();
});

// ============================================================================
// WP2: A06 — Token Expiry, Single-Use Reuse, Purpose-Binding & Non-Enumeration
// ============================================================================

test("A06: Auth tokens are single-use, purpose-bound, expiring, and auth flows avoid account enumeration", async () => {
  const db = createMigratedD1();
  const env = makeEnv(db);

  const reg1 = await registerEmailUser(env, { email: "enum@example.test", password: "Password123!" });
  const regDup = await registerEmailUser(env, { email: "enum@example.test", password: "OtherPassword123!" });

  // Duplicate registration returns identical non-enumerating message & status
  assert.equal(reg1.status, regDup.status);
  assert.equal(reg1.message, regDup.message);
  assert.equal(regDup.verification_token_for_delivery, undefined);

  // Resend & password reset return identical generic messages for existing vs non-existing emails
  const resendExisting = await requestEmailVerificationResend(env, "enum@example.test");
  const resendMissing = await requestEmailVerificationResend(env, "does-not-exist@example.test");
  assert.equal(resendExisting.message, resendMissing.message);
  assert.equal(resendMissing.verification_token_for_delivery, undefined);

  const resetExisting = await requestPasswordReset(env, "enum@example.test");
  const resetMissing = await requestPasswordReset(env, "does-not-exist@example.test");
  assert.equal(resetExisting.message, resetMissing.message);
  assert.equal(resetMissing.reset_token_for_delivery, undefined);

  // Purpose-binding: verify_email token CANNOT be used for confirmPasswordReset
  const crossPurpose = await confirmPasswordReset(env, {
    token: resendExisting.verification_token_for_delivery,
    new_password: "NewPassword999!"
  });
  assert.equal(crossPurpose.ok, false);
  assert.equal(crossPurpose.code, "INVALID_OR_EXPIRED_TOKEN");

  // Old verification token was invalidated when resend generated a fresh one
  const staleRes = await verifyEmailToken(env, reg1.verification_token_for_delivery);
  assert.equal(staleRes.ok, false);

  // Fresh token works ONCE; second reuse fails
  const ok1 = await verifyEmailToken(env, resendExisting.verification_token_for_delivery);
  assert.equal(ok1.ok, true);
  const ok2 = await verifyEmailToken(env, resendExisting.verification_token_for_delivery);
  assert.equal(ok2.ok, false);

  // Expired reset token is rejected
  await db.prepare("UPDATE auth_tokens SET expires_at = datetime('now', '-1 minute') WHERE purpose = 'reset_password'")
    .run();
  const expiredReset = await confirmPasswordReset(env, {
    token: resetExisting.reset_token_for_delivery,
    new_password: "ExpiredTryPassword123!"
  });
  assert.equal(expiredReset.ok, false);
  assert.equal(expiredReset.code, "INVALID_OR_EXPIRED_TOKEN");

  db.close();
});

// ============================================================================
// WP2: S01, S02, S03 — Tenant Isolation, Scoped API Keys, Redaction & Static Hygiene
// ============================================================================

test("S01 & S02: Tenant isolation, admin/customer path matching, and scoped expiring API keys with zero admin inheritance", async () => {
  const db = createMigratedD1();
  const env = makeEnv(db);

  const adminUser = await seedVerifiedUser(db, { id: "usr_adm_s", email: "adm-s@example.test", role: "admin" });
  const tenantA = await seedVerifiedUser(db, { id: "usr_tenant_a", email: "tenant-a@example.test", role: "customer" });
  const tenantB = await seedVerifiedUser(db, { id: "usr_tenant_b", email: "tenant-b@example.test", role: "customer" });

  await seedCampaign(db, { id: "camp_a_1", userId: tenantA.id, appPackage: "com.tenanta.app" });
  await seedCampaign(db, { id: "camp_a_2", userId: tenantA.id, appPackage: "com.tenanta.app2" });
  await seedCampaign(db, { id: "camp_b_1", userId: tenantB.id, appPackage: "com.tenantb.app" });

  // S01: Route variant classifiers catch canonical + case/trailing-slash/alias variants
  assert.equal(isAdminRoutePath("/admin"), true);
  assert.equal(isAdminRoutePath("/ADMIN/"), true);
  assert.equal(isAdminRoutePath("/admin.html"), true);
  assert.equal(isAdminRoutePath("/api/admin/overview"), true);
  assert.equal(isCustomerRoutePath("/app"), true);
  assert.equal(isCustomerRoutePath("/dashboard"), true);
  assert.equal(isCustomerRoutePath("/console"), true);
  assert.equal(isCustomerRoutePath("/app.html"), true);

  // S01: Cross-tenant campaign access denied
  const ownAccess = await assertTenantCampaignAccess(env, tenantA, "camp_a_1");
  assert.equal(ownAccess.ok, true);
  const crossAccess = await assertTenantCampaignAccess(env, tenantB, "camp_a_1");
  assert.equal(crossAccess.ok, false);
  assert.equal(crossAccess.status, 404);

  // S02: Reject invalid/admin scopes and unowned campaign scope
  const badScope = await createScopedApiKey(env, adminUser, { scopes: ["admin:all"] });
  assert.equal(badScope.ok, false);
  assert.equal(badScope.code, "INVALID_SCOPE");

  const badCampScope = await createScopedApiKey(env, tenantB, { scopes: ["ci:read"], campaignId: "camp_a_1" });
  assert.equal(badCampScope.ok, false);
  assert.equal(badCampScope.status, 403);

  // S02: Admin's own CI API key NEVER inherits admin privileges!
  const admKey = await createScopedApiKey(env, adminUser, {
    label: "Admin CI Key",
    scopes: ["ci:read"],
    expiresInDays: 30
  });
  assert.equal(admKey.ok, true);
  assert.ok(admKey.raw_key.startsWith("gt_live_"));

  // DB stores ONLY key_hash, never raw_key
  const dbKey = await db.prepare("SELECT * FROM api_keys WHERE id = ?").bind(admKey.id).first();
  assert.equal(dbKey.key_hash, await sha256Hex(admKey.raw_key));
  assert.ok(!JSON.stringify(dbKey).includes(admKey.raw_key));

  const authAdmKey = await authenticateApiKeyV12(
    makeRequest("/api/v1/ci/status", { headers: { Authorization: `Bearer ${admKey.raw_key}` } }),
    env,
    { requiredScope: "ci:read" }
  );
  assert.equal(authAdmKey.ok, true);
  assert.equal(authAdmKey.apiKey.role, "ci_client");
  assert.equal(authAdmKey.apiKey.is_admin, false, "CI API key must NEVER grant admin privileges");

  // Missing required scope (ci:release) denied
  const wrongScopeRes = await authenticateApiKeyV12(
    makeRequest("/api/v1/ci/release", { method: "POST", headers: { Authorization: `Bearer ${admKey.raw_key}` } }),
    env,
    { requiredScope: "ci:release" }
  );
  assert.equal(wrongScopeRes.ok, false);
  assert.equal(wrongScopeRes.status, 403);
  assert.equal(wrongScopeRes.code, "INSUFFICIENT_SCOPE");

  // Campaign-scoped key blocked on another campaign of same user
  const scopedKey = await createScopedApiKey(env, tenantA, {
    label: "Camp A1 Only",
    scopes: ["ci:release", "ci:read"],
    campaignId: "camp_a_1",
    expiresInDays: 14
  });
  assert.equal(scopedKey.ok, true);

  const wrongCampUse = await authenticateApiKeyV12(
    makeRequest("/api/v1/ci/release", { method: "POST", headers: { Authorization: `Bearer ${scopedKey.raw_key}` } }),
    env,
    { requiredScope: "ci:release", targetCampaignId: "camp_a_2" }
  );
  assert.equal(wrongCampUse.ok, false);
  assert.equal(wrongCampUse.code, "CAMPAIGN_SCOPE_MISMATCH");

  // Cross-tenant revoke denied
  const crossRevoke = await revokeApiKeyV12(env, tenantB, scopedKey.id);
  assert.equal(crossRevoke.ok, false);
  assert.equal(crossRevoke.status, 404);

  // Rotate revokes old key and issues new working key
  const rot = await rotateApiKeyV12(env, tenantA, scopedKey.id);
  assert.equal(rot.ok, true);
  assert.notEqual(rot.raw_key, scopedKey.raw_key);

  const oldAfterRotate = await authenticateApiKeyV12(
    makeRequest("/api/v1/ci/status", { headers: { Authorization: `Bearer ${scopedKey.raw_key}` } }),
    env
  );
  assert.equal(oldAfterRotate.ok, false);
  assert.equal(oldAfterRotate.code, "API_KEY_REVOKED");

  const newAfterRotate = await authenticateApiKeyV12(
    makeRequest("/api/v1/ci/status", { headers: { Authorization: `Bearer ${rot.raw_key}` } }),
    env,
    { requiredScope: "ci:read", targetCampaignId: "camp_a_1" }
  );
  assert.equal(newAfterRotate.ok, true);

  // Expired key denied
  await db.prepare("UPDATE api_keys SET expires_at = datetime('now', '-1 hour') WHERE id = ?").bind(rot.id).run();
  const expiredAuth = await authenticateApiKeyV12(
    makeRequest("/api/v1/ci/status", { headers: { Authorization: `Bearer ${rot.raw_key}` } }),
    env
  );
  assert.equal(expiredAuth.ok, false);
  assert.equal(expiredAuth.code, "API_KEY_EXPIRED");

  db.close();
});

test("S03 & B06: Redacted structured logging, audit redaction, error envelope correlation, and zero hardcoded admin lists", async () => {
  const db = createMigratedD1();
  const env = makeEnv(db);

  const capturedLines = [];
  const reqId = generateRequestId();
  logStructured(
    "error",
    "security.test_event",
    {
      request_id: reqId,
      password: "SuperSecretPassword!",
      api_key: "gt_live_abcdef0123456789abcdef012345",
      email: "private-user@example.test",
      note: `Header Bearer gts_11223344556677889900 and secret ${TEST_WEBHOOK_SECRET} for private-user@example.test`
    },
    (line) => capturedLines.push(line)
  );

  assert.equal(capturedLines.length, 1);
  const logLine = capturedLines[0];
  assert.ok(logLine.includes(reqId));
  assert.equal(logLine.includes("SuperSecretPassword!"), false);
  assert.equal(logLine.includes("gt_live_abcdef"), false);
  assert.equal(logLine.includes("gts_112233"), false);
  assert.equal(logLine.includes(TEST_WEBHOOK_SECRET), false);
  assert.equal(logLine.includes("private-user@example.test"), false);

  // Audit log also redacts sensitive fields
  await writeRedactedAuditLog(env, {
    actorType: "system",
    eventType: "test.redaction_check",
    requestId: reqId,
    metadata: { token: "gts_secret_token_999", user_email: "hidden@example.test" }
  });
  const auditRow = await db.prepare("SELECT metadata_json, request_id FROM audit_logs WHERE request_id = ?").bind(reqId).first();
  assert.equal(auditRow.request_id, reqId);
  assert.equal(auditRow.metadata_json.includes("gts_secret_token_999"), false);
  assert.equal(auditRow.metadata_json.includes("hidden@example.test"), false);

  // Error envelope masks SQL/stack traces & correlates X-Request-Id (B06)
  const errResp = errorEnvelope(
    makeRequest("/api/app/test"),
    500,
    "INTERNAL_ERROR",
    "SQLITE_CONSTRAINT: UNIQUE constraint failed at src/worker.js:123",
    reqId
  );
  assert.equal(errResp.status, 500);
  assert.equal(errResp.headers.get("X-Request-Id"), reqId);
  const errJson = await errResp.json();
  assert.equal(errJson.ok, false);
  assert.equal(errJson.error.request_id, reqId);
  assert.equal(errJson.error.message.includes("SQLITE_"), false);

  // Static check: zero hardcoded admin lists in src/lib/*
  for (const fname of ["crypto_utils.js", "auth_security.js", "payments_dodo.js"]) {
    const src = fs.readFileSync(path.join(process.cwd(), "src/lib", fname), "utf8");
    assert.equal(src.includes("VERIFIED_ADMIN_EMAILS"), false, `${fname} must not contain hardcoded admin emails`);
    assert.equal(src.includes("VERIFIED_ADMIN_GITHUB_LOGINS"), false, `${fname} must not contain hardcoded admin logins`);
    assert.equal(src.includes("FLAGSHIP_FLEET_PROFILES"), false, `${fname} must not reference synthetic fleet profiles`);
  }

  db.close();
});

// ============================================================================
// WP2: B01, B02, B03 — Input Validation, Fail-Closed Atomic Rate Limit, CORS/CSRF
// ============================================================================

test("B01, B02, B03: Strict JSON validation, atomic fail-closed rate limiter, and strict CORS/CSRF", async () => {
  const db = createMigratedD1();
  const prodEnv = makeEnv(db, { APP_ENV: "production" });
  const testEnv = makeEnv(db, { APP_ENV: "test" });

  // B01: Content-Type enforcement (415)
  const badCt = await readValidatedJson(
    makeRequest("/api/app/test", { method: "POST", headers: { "Content-Type": "text/plain" }, body: '{"a":1}' })
  );
  assert.equal(badCt.ok, false);
  assert.equal(badCt.status, 415);

  // B01: Oversized body cap (413)
  const bigBody = JSON.stringify({ data: "A".repeat(2048) });
  const tooBig = await readValidatedJson(
    makeRequest("/api/app/test", { method: "POST", headers: { "Content-Type": "application/json" }, body: bigBody }),
    512
  );
  assert.equal(tooBig.ok, false);
  assert.equal(tooBig.status, 413);

  // B01: Malformed JSON & prototype pollution keys (400)
  const malformed = await readValidatedJson(
    makeRequest("/api/app/test", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{bad json" })
  );
  assert.equal(malformed.ok, false);
  assert.equal(malformed.status, 400);

  const protoAttack = await readValidatedJson(
    makeRequest("/api/app/test", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: '{"__proto__":{"role":"admin"}}'
    })
  );
  assert.equal(protoAttack.ok, false);
  assert.equal(protoAttack.status, 400);

  // B02: Atomic rate limit under concurrent burst
  const burstResults = await Promise.all(
    Array.from({ length: 8 }, () => enforceRateLimit(prodEnv, "auth_login:198.51.100.10", 5, 60, true))
  );
  const allowedCount = burstResults.filter((r) => r.allowed).length;
  const blockedCount = burstResults.filter((r) => !r.allowed && r.status === 429).length;
  assert.equal(allowedCount, 5);
  assert.equal(blockedCount, 3);

  // B02: Fail-closed 503 on DB outage for critical routes
  db.setFailureMode(true);
  const outageRes = await enforceRateLimit(prodEnv, "payment:198.51.100.10", 10, 60, true);
  assert.equal(outageRes.allowed, false);
  assert.equal(outageRes.status, 503);
  assert.equal(outageRes.code, "RATE_LIMITER_UNAVAILABLE");
  db.setFailureMode(null);

  // B03: Strict CORS in production (exact origins only; NO localhost, NO workers.dev, NO evil origin)
  const corsProdOk = buildCorsHeaders(makeRequest("/api/auth/me", { headers: { Origin: "https://totentung.tech" } }), prodEnv);
  assert.equal(corsProdOk["Access-Control-Allow-Origin"], "https://totentung.tech");
  assert.equal(corsProdOk["Access-Control-Allow-Credentials"], "true");

  const corsLocalInProd = buildCorsHeaders(makeRequest("/api/auth/me", { headers: { Origin: "http://localhost:8787" } }), prodEnv);
  assert.equal(corsLocalInProd["Access-Control-Allow-Origin"], undefined);

  const corsWorkersDevInProd = buildCorsHeaders(
    makeRequest("/api/auth/me", { headers: { Origin: "https://gootester.example.workers.dev" } }),
    prodEnv
  );
  assert.equal(corsWorkersDevInProd["Access-Control-Allow-Origin"], undefined);

  const corsLocalInTest = buildCorsHeaders(makeRequest("/api/auth/me", { headers: { Origin: "http://localhost:8787" } }), testEnv);
  assert.equal(corsLocalInTest["Access-Control-Allow-Origin"], "http://localhost:8787");

  // B03: CSRF verification
  const url = new URL(`${TEST_ORIGIN}/api/app/campaigns`);
  assert.equal(
    verifyCsrf(
      makeRequest("/api/app/campaigns", { method: "POST", headers: { Origin: "https://totentung.tech", Cookie: "gootester_session=abc" } }),
      url,
      prodEnv
    ).ok,
    true
  );
  assert.equal(
    verifyCsrf(
      makeRequest("/api/app/campaigns", { method: "POST", headers: { Cookie: "gootester_session=abc" } }),
      url,
      prodEnv
    ).ok,
    false
  );
  assert.equal(
    verifyCsrf(
      makeRequest("/api/app/campaigns", { method: "POST", headers: { Origin: "https://evil.example", Cookie: "gootester_session=abc" } }),
      url,
      prodEnv
    ).ok,
    false
  );
  assert.equal(
    verifyCsrf(
      makeRequest("/api/app/campaigns", { method: "POST", headers: { Origin: "null", Cookie: "gootester_session=abc" } }),
      url,
      prodEnv
    ).ok,
    false
  );
  assert.equal(
    verifyCsrf(
      makeRequest("/api/app/campaigns", {
        method: "POST",
        headers: { Origin: "https://totentung.tech", "Sec-Fetch-Site": "cross-site", Cookie: "gootester_session=abc" }
      }),
      url,
      prodEnv
    ).ok,
    false
  );

  db.close();
});

// ============================================================================
// WP3: P01, P02 — Signed Raw-Byte Webhook Fulfillment & Invalid Rejection
// ============================================================================

test("P01 & P02: Signed payment.succeeded fulfills exactly once; checkout.completed requires authoritative lookup; invalid webhooks mutate nothing", async () => {
  const db = createMigratedD1();
  const env = makeEnv(db);
  await seedConsentedTesters(db, 30);

  const user = await seedVerifiedUser(db, { id: "usr_pay_1", email: "buyer1@example.test" });
  await seedCampaign(db, { id: "camp_pay_1", userId: user.id, planTier: "standard" });

  let capturedIdemKey = "";
  const createRes = await createDodoCheckoutOrder(
    env,
    user,
    { campaign_id: "camp_pay_1", plan_tier: "standard" },
    {
      origin: TEST_ORIGIN,
      fetchFn: async (_url, init) => {
        capturedIdemKey = init.headers["Idempotency-Key"];
        return new Response(
          JSON.stringify({ session_id: "cks_test_p01", checkout_url: "https://test.dodopayments.com/checkout/cks_test_p01" }),
          { status: 200 }
        );
      }
    }
  );
  assert.equal(createRes.ok, true);
  assert.ok(capturedIdemKey.startsWith("checkout_"));
  assert.equal(createRes.amount_cents, 1200);
  assert.equal(createRes.lifecycle_state, "awaiting_payment");

  // P02: Bad signature, stale timestamp, malformed payload -> reject with ZERO DB mutation
  const goodPayload = {
    type: "payment.succeeded",
    data: {
      payment_id: "pay_test_p01",
      status: "succeeded",
      total_amount: 1200,
      currency: "USD",
      product_cart: [{ product_id: "pdt_test_standard", quantity: 1 }],
      metadata: {
        order_id: createRes.order_id,
        user_id: user.id,
        campaign_id: "camp_pay_1",
        plan_tier: "standard",
        expected_amount_cents: "1200",
        currency: "USD",
        environment: "test"
      }
    }
  };

  const badSigReq = new Request(`${TEST_ORIGIN}/api/webhooks/dodopayments`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "webhook-id": "msg_bad_sig",
      "webhook-timestamp": String(Math.floor(Date.now() / 1000)),
      "webhook-signature": "v1,AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA="
    },
    body: JSON.stringify(goodPayload)
  });
  const badSigRes = await handleDodoWebhook(env, badSigReq);
  assert.equal(badSigRes.ok, false);
  assert.equal(badSigRes.code, "INVALID_WEBHOOK_SIGNATURE");

  const staleTsReq = await createSignedWebhookRequest(goodPayload, {
    webhookId: "msg_stale_ts",
    timestampSec: Math.floor(Date.now() / 1000) - 600
  });
  const staleTsRes = await handleDodoWebhook(env, staleTsReq);
  assert.equal(staleTsRes.ok, false);
  assert.equal(staleTsRes.code, "STALE_WEBHOOK_TIMESTAMP");

  const malformedReq = await createSignedWebhookRequest(null, {
    webhookId: "msg_malformed",
    rawBodyOverride: "{not-json!!"
  });
  const malformedRes = await handleDodoWebhook(env, malformedReq);
  assert.equal(malformedRes.ok, false);
  assert.equal(malformedRes.code, "MALFORMED_WEBHOOK_PAYLOAD");

  // Raw-byte tamper after signing & malformed whsec_ secret both fail closed
  const rawOriginal = new TextEncoder().encode(JSON.stringify(goodPayload));
  const rawSig = await signStandardWebhookRaw(TEST_WEBHOOK_SECRET, "msg_tamper_byte", Math.floor(Date.now() / 1000), rawOriginal);
  const tamperedRaw = new TextEncoder().encode(JSON.stringify(goodPayload) + " ");
  const tamperCheck = await verifyStandardWebhookRaw(
    { "webhook-id": "msg_tamper_byte", "webhook-timestamp": String(Math.floor(Date.now() / 1000)), "webhook-signature": rawSig },
    tamperedRaw,
    TEST_WEBHOOK_SECRET
  );
  assert.equal(tamperCheck.ok, false);
  assert.equal(tamperCheck.code, "INVALID_WEBHOOK_SIGNATURE");

  const badSecretCheck = await verifyStandardWebhookRaw(
    { "webhook-id": "msg_tamper_byte", "webhook-timestamp": String(Math.floor(Date.now() / 1000)), "webhook-signature": rawSig },
    rawOriginal,
    "whsec_!!!not_base64!!!"
  );
  assert.equal(badSecretCheck.ok, false);
  assert.equal(badSecretCheck.code, "WEBHOOK_SECRET_INVALID");

  assert.equal((await db.prepare("SELECT COUNT(*) AS c FROM payment_events").first()).c, 0);
  assert.equal((await db.prepare("SELECT COUNT(*) AS c FROM payment_fulfillments").first()).c, 0);

  // P01: checkout.completed alone when payment is still `processing` MUST NOT fulfill!
  const chkPendingReq = await createSignedWebhookRequest(
    { type: "checkout.completed", data: { session_id: "cks_test_p01", payment_id: "pay_test_p01", metadata: { order_id: createRes.order_id } } },
    { webhookId: "msg_chk_pending_1" }
  );
  const chkPendingRes = await handleDodoWebhook(env, chkPendingReq, {
    fetchFn: async (url) => {
      if (String(url).includes("/checkouts/")) return new Response(JSON.stringify({ payment_id: "pay_test_p01" }), { status: 200 });
      return new Response(JSON.stringify({ ...goodPayload.data, status: "processing" }), { status: 200 });
    }
  });
  assert.equal(chkPendingRes.ok, true);
  assert.equal(chkPendingRes.settled, false);
  assert.equal((await db.prepare("SELECT COUNT(*) AS c FROM payment_fulfillments").first()).c, 0);

  // P01: Valid signed payment.succeeded (with multi-sig rotation header & UTF-8 note) fulfills exactly once!
  const signedReq = await createSignedWebhookRequest(
    { ...goodPayload, note: "UTF-8 raw-byte check: 日本語 ✓" },
    { webhookId: "msg_p01_valid_1", extraSignaturePrefix: "v1,oldRotatedSig==" }
  );
  const okRes = await handleDodoWebhook(env, signedReq);
  assert.equal(okRes.ok, true);
  assert.equal(okRes.lifecycle_state, "paid");
  assert.equal(okRes.already_fulfilled, false);

  assert.equal((await db.prepare("SELECT COUNT(*) AS c FROM payment_fulfillments WHERE order_id = ?").bind(createRes.order_id).first()).c, 1);
  assert.equal((await db.prepare("SELECT COUNT(*) AS c FROM campaign_entitlements WHERE campaign_id = 'camp_pay_1' AND source_type = 'dodo_paid'").first()).c, 1);
  assert.equal((await db.prepare("SELECT COUNT(*) AS c FROM credit_ledger WHERE order_id = ?").bind(createRes.order_id).first()).c, 1);
  assert.equal((await db.prepare("SELECT COUNT(*) AS c FROM tester_nodes WHERE campaign_id = 'camp_pay_1'").first()).c, 0, "Payment fulfillment must NOT synthesize fake fleet tester_nodes");

  // Replaying same webhook-id deduplicates cleanly
  const dupWebhookReq = await createSignedWebhookRequest(
    { ...goodPayload, note: "UTF-8 raw-byte check: 日本語 ✓" },
    { webhookId: "msg_p01_valid_1" }
  );
  const dupRes = await handleDodoWebhook(env, dupWebhookReq);
  assert.equal(dupRes.ok, true);
  assert.equal(dupRes.deduplicated, true);
  assert.equal((await db.prepare("SELECT COUNT(*) AS c FROM credit_ledger WHERE order_id = ?").bind(createRes.order_id).first()).c, 1);

  db.close();
});

// ============================================================================
// WP3: P03 & P04 — Missing/Wrong Metadata, Untrusted Return Params & Mismatches
// ============================================================================

test("P03 & P04: Missing metadata, untrusted browser return params, and amount/currency/product/quantity/env mismatches route to review_required", async () => {
  const db = createMigratedD1();
  const env = makeEnv(db);
  await seedConsentedTesters(db, 40, { capacityLimit: 8 });

  const user = await seedVerifiedUser(db, { id: "usr_p34", email: "p34@example.test" });

  async function makeOrder(campId, tier = "standard") {
    await seedCampaign(db, { id: campId, userId: user.id, planTier: tier });
    const res = await createDodoCheckoutOrder(
      env,
      user,
      { campaign_id: campId, plan_tier: tier },
      {
        origin: TEST_ORIGIN,
        fetchFn: async () =>
          new Response(
            JSON.stringify({ session_id: `cks_${campId}`, checkout_url: `https://test.dodopayments.com/c/${campId}` }),
            { status: 200 }
          )
      }
    );
    assert.equal(res.ok, true);
    return res.order_id;
  }

  // P03A: Untrusted client payment_id / status / campaign_id on browser return CANNOT fulfill unpaid order
  const ordReturnAttack = await makeOrder("camp_p03_ret");
  const forgedVerify = await verifyDodoCheckoutReturn(
    env,
    user,
    { order_id: ordReturnAttack, payment_id: "pay_forged_client_123", campaign_id: "camp_other", status: "succeeded" },
    {
      fetchFn: async (url) => {
        // Must ONLY query session cks_camp_p03_ret, NEVER untrusted pay_forged_client_123!
        assert.equal(String(url).includes("pay_forged_client_123"), false, "Must never trust client payment_id");
        return new Response(JSON.stringify({ session_id: "cks_camp_p03_ret", payment_id: null }), { status: 200 });
      }
    }
  );
  assert.equal(forgedVerify.ok, true);
  assert.equal(forgedVerify.payment_status, "awaiting_payment");
  assert.equal((await db.prepare("SELECT COUNT(*) AS c FROM payment_fulfillments").first()).c, 0);

  // P03B: Missing required metadata -> review_required, no fulfillment
  const ordMissingMeta = await makeOrder("camp_p03_meta");
  const missingMetaRes = await reconcileDodoPayment(env, {
    source: "dodo_webhook",
    environment: "test",
    runtimeEnvironment: "test",
    eventId: "evt_p03_missing_meta",
    eventType: "payment.succeeded",
    expectedOrderId: ordMissingMeta,
    paymentPayload: {
      payment_id: "pay_p03_missing_meta",
      status: "succeeded",
      total_amount: 1200,
      currency: "USD",
      product_cart: [{ product_id: "pdt_test_standard", quantity: 1 }],
      metadata: { order_id: ordMissingMeta } // Missing user_id & campaign_id!
    }
  });
  assert.equal(missingMetaRes.ok, false);
  assert.equal(missingMetaRes.lifecycle_state, "review_required");

  // P04: Test each mismatch vector individually (amount, currency, product, quantity, environment)
  const cases = [
    { name: "amount", camp: "camp_p04_amt", override: { total_amount: 600 }, expectedReason: "AMOUNT_MISMATCH" },
    { name: "currency", camp: "camp_p04_cur", override: { currency: "EUR" }, expectedReason: "CURRENCY_MISMATCH" },
    { name: "product", camp: "camp_p04_prd", override: { product_cart: [{ product_id: "pdt_test_basic", quantity: 1 }] }, expectedReason: "PRODUCT_ID_MISMATCH" },
    { name: "quantity", camp: "camp_p04_qty", override: { product_cart: [{ product_id: "pdt_test_standard", quantity: 2 }] }, expectedReason: "QUANTITY_MISMATCH" },
    { name: "environment", camp: "camp_p04_env", override: { metadataEnv: "live" }, expectedReason: "ENVIRONMENT_MISMATCH" }
  ];

  for (const c of cases) {
    const ordId = await makeOrder(c.camp, "standard");
    const payload = {
      payment_id: `pay_${c.camp}`,
      status: "succeeded",
      total_amount: c.override.total_amount ?? 1200,
      currency: c.override.currency ?? "USD",
      product_cart: c.override.product_cart ?? [{ product_id: "pdt_test_standard", quantity: 1 }],
      metadata: {
        order_id: ordId,
        user_id: user.id,
        campaign_id: c.camp,
        environment: c.override.metadataEnv ?? "test"
      }
    };
    const res = await reconcileDodoPayment(env, {
      source: "dodo_webhook",
      environment: "test",
      runtimeEnvironment: "test",
      eventId: `evt_${c.camp}`,
      eventType: "payment.succeeded",
      paymentPayload: payload
    });
    assert.equal(res.ok, false, `Case ${c.name} must fail reconciliation`);
    assert.equal(res.lifecycle_state, "review_required", `Case ${c.name} must enter review_required`);
    assert.ok(res.reasons.includes(c.expectedReason), `Case ${c.name} must include ${c.expectedReason}`);

    const ordRow = await db.prepare("SELECT lifecycle_state, review_reason FROM payment_orders WHERE id = ?").bind(ordId).first();
    assert.equal(ordRow.lifecycle_state, "review_required");
    assert.ok(ordRow.review_reason.includes(c.expectedReason));
  }

  assert.equal((await db.prepare("SELECT COUNT(*) AS c FROM payment_fulfillments").first()).c, 0);
  assert.equal((await db.prepare("SELECT COUNT(*) AS c FROM campaign_entitlements").first()).c, 0);

  db.close();
});

// ============================================================================
// WP3: P05 & P06 — Same Payment Across Two Orders + Concurrent Webhook/Verify Race
// ============================================================================

test("P05 & P06: Same payment ID blocked on second order; concurrent webhook + browser verify creates strictly 1 fulfillment & ledger", async () => {
  const db = createMigratedD1();
  const env = makeEnv(db);
  await seedConsentedTesters(db, 30);

  const user = await seedVerifiedUser(db, { id: "usr_p56", email: "p56@example.test" });
  await seedCampaign(db, { id: "camp_p56_1", userId: user.id, planTier: "standard" });
  await seedCampaign(db, { id: "camp_p56_2", userId: user.id, planTier: "standard" });

  const ord1Res = await createDodoCheckoutOrder(
    env,
    user,
    { campaign_id: "camp_p56_1", plan_tier: "standard" },
    {
      origin: TEST_ORIGIN,
      fetchFn: async () => new Response(JSON.stringify({ session_id: "cks_p56_1", checkout_url: "https://test.dodopayments.com/c/1" }), { status: 200 })
    }
  );
  const ord2Res = await createDodoCheckoutOrder(
    env,
    user,
    { campaign_id: "camp_p56_2", plan_tier: "standard" },
    {
      origin: TEST_ORIGIN,
      fetchFn: async () => new Response(JSON.stringify({ session_id: "cks_p56_2", checkout_url: "https://test.dodopayments.com/c/2" }), { status: 200 })
    }
  );

  const payment1Obj = {
    payment_id: "pay_shared_race_001",
    status: "succeeded",
    total_amount: 1200,
    currency: "USD",
    product_cart: [{ product_id: "pdt_test_standard", quantity: 1 }],
    metadata: {
      order_id: ord1Res.order_id,
      user_id: user.id,
      campaign_id: "camp_p56_1",
      environment: "test"
    }
  };

  // P06: Concurrent Promise.all race between signed webhook + 2 browser return verifies!
  const webhookReq = await createSignedWebhookRequest(
    { type: "payment.succeeded", data: payment1Obj },
    { webhookId: "msg_race_p06_1" }
  );
  const raceFetch = async (url) => {
    // Small microtask delay to force interleaved reads before batch commit
    await Promise.resolve();
    if (String(url).includes("/checkouts/cks_p56_1")) {
      return new Response(JSON.stringify({ session_id: "cks_p56_1", payment_id: "pay_shared_race_001" }), { status: 200 });
    }
    if (String(url).includes("/payments/pay_shared_race_001")) {
      return new Response(JSON.stringify(payment1Obj), { status: 200 });
    }
    throw new Error(`Unexpected URL: ${url}`);
  };

  const [rWebhook, rVerify1, rVerify2] = await Promise.all([
    handleDodoWebhook(env, webhookReq, { fetchFn: raceFetch }),
    verifyDodoCheckoutReturn(env, user, { order_id: ord1Res.order_id }, { fetchFn: raceFetch }),
    verifyDodoCheckoutReturn(env, user, { order_id: ord1Res.order_id }, { fetchFn: raceFetch })
  ]);

  assert.equal(rWebhook.ok, true);
  assert.equal(rVerify1.ok, true);
  assert.equal(rVerify2.ok, true);
  assert.equal(rWebhook.lifecycle_state, "paid");
  assert.equal(rVerify1.lifecycle_state, "paid");
  assert.equal(rVerify2.lifecycle_state, "paid");

  // Strictly 1 fulfillment, 1 entitlement, 1 credit_ledger entry!
  assert.equal((await db.prepare("SELECT COUNT(*) AS c FROM payment_fulfillments WHERE order_id = ?").bind(ord1Res.order_id).first()).c, 1);
  assert.equal((await db.prepare("SELECT COUNT(*) AS c FROM campaign_entitlements WHERE campaign_id = 'camp_p56_1'").first()).c, 1);
  assert.equal((await db.prepare("SELECT COUNT(*) AS c FROM credit_ledger WHERE order_id = ?").bind(ord1Res.order_id).first()).c, 1);

  // P05: Associating the SAME dodo_payment_id with order 2 MUST be blocked!
  const dupPayRes = await reconcileDodoPayment(env, {
    source: "dodo_webhook",
    environment: "test",
    runtimeEnvironment: "test",
    eventId: "msg_p05_reuse_attempt",
    eventType: "payment.succeeded",
    paymentPayload: {
      payment_id: "pay_shared_race_001", // Reused payment_id!
      status: "succeeded",
      total_amount: 1200,
      currency: "USD",
      product_cart: [{ product_id: "pdt_test_standard", quantity: 1 }],
      metadata: {
        order_id: ord2Res.order_id,
        user_id: user.id,
        campaign_id: "camp_p56_2",
        environment: "test"
      }
    }
  });
  assert.equal(dupPayRes.ok, false);
  assert.equal(dupPayRes.status, 409);
  assert.equal(dupPayRes.code, "DUPLICATE_PAYMENT_ID");
  assert.equal(dupPayRes.lifecycle_state, "review_required");
  assert.equal((await db.prepare("SELECT COUNT(*) AS c FROM campaign_entitlements WHERE campaign_id = 'camp_p56_2'").first()).c, 0);

  db.close();
});

// ============================================================================
// WP3: P07, P08, P09, P10 — Timeout/Webhook-Before-Return, Refund/Dispute,
//           Duplicate Paid Order Review, Admin Waiver & Test/Live Isolation
// ============================================================================

test("P07: Checkout timeout saves durable pending order settled safely by webhook-before-return & retryable transient error", async () => {
  const db = createMigratedD1();
  const env = makeEnv(db);
  await seedConsentedTesters(db, 30);

  const user = await seedVerifiedUser(db, { id: "usr_p07", email: "p07@example.test" });
  await seedCampaign(db, { id: "camp_p07", userId: user.id, planTier: "basic" });

  // Simulate network timeout on Dodo POST /checkouts
  const timeoutRes = await createDodoCheckoutOrder(
    env,
    user,
    { campaign_id: "camp_p07", plan_tier: "basic" },
    {
      origin: TEST_ORIGIN,
      fetchFn: async () => {
        throw new Error("Network timeout");
      }
    }
  );
  assert.equal(timeoutRes.ok, false);
  assert.equal(timeoutRes.status, 504);
  assert.equal(timeoutRes.lifecycle_state, "checkout_pending");
  assert.ok(timeoutRes.order_id);

  // Confirm durable pending order exists in DB BEFORE provider responded
  const pendingRow = await db.prepare("SELECT lifecycle_state, amount_cents FROM payment_orders WHERE id = ?").bind(timeoutRes.order_id).first();
  assert.equal(pendingRow.lifecycle_state, "checkout_pending");
  assert.equal(pendingRow.amount_cents, 600);

  // Transient 503 during checkout.completed lookup stays retryable on same webhook-id
  const chkEvent = {
    type: "checkout.completed",
    data: { session_id: "cks_p07_late", payment_id: "pay_p07_late", metadata: { order_id: timeoutRes.order_id } }
  };
  const retryReq1 = await createSignedWebhookRequest(chkEvent, { webhookId: "msg_p07_retry_1" });
  const transientFail = await handleDodoWebhook(env, retryReq1, {
    fetchFn: async () => new Response("Service Unavailable", { status: 503 })
  });
  assert.equal(transientFail.ok, false);
  assert.equal(transientFail.status, 503);
  assert.equal(transientFail.retryable, true);

  // Retry SAME webhook-id once Dodo recovers -> settles durable checkout_pending order!
  const retryReq2 = await createSignedWebhookRequest(chkEvent, { webhookId: "msg_p07_retry_1" });
  const recovered = await handleDodoWebhook(env, retryReq2, {
    fetchFn: async (url) => {
      if (String(url).includes("/checkouts/")) return new Response(JSON.stringify({ payment_id: "pay_p07_late" }), { status: 200 });
      return new Response(
        JSON.stringify({
          payment_id: "pay_p07_late",
          status: "succeeded",
          total_amount: 600,
          currency: "USD",
          product_cart: [{ product_id: "pdt_test_basic", quantity: 1 }],
          metadata: {
            order_id: timeoutRes.order_id,
            user_id: user.id,
            campaign_id: "camp_p07",
            environment: "test"
          }
        }),
        { status: 200 }
      );
    }
  });
  assert.equal(recovered.ok, true);
  assert.equal(recovered.lifecycle_state, "paid");

  // Browser return afterward sees paid immediately without re-fulfilling
  const postReturn = await verifyDodoCheckoutReturn(env, user, { order_id: timeoutRes.order_id });
  assert.equal(postReturn.ok, true);
  assert.equal(postReturn.lifecycle_state, "paid");

  // Orphan reconciliation expires stale abandoned orders > 72h
  await seedCampaign(db, { id: "camp_p07_old", userId: user.id, planTier: "basic" });
  await db.prepare(`
    INSERT INTO payment_orders (id, user_id, user_email, campaign_id, plan_tier, amount_usd, amount_cents, currency, quantity, provider, environment, dodo_product_id, status, lifecycle_state, created_at)
    VALUES ('ord_stale_orphan', ?, ?, 'camp_p07_old', 'basic', 14, 1400, 'USD', 1, 'dodopayments', 'test', 'pdt_test_basic', 'pending', 'awaiting_payment', datetime('now', '-80 hours'))
  `).bind(user.id, user.email).run();
  const orphanRes = await reconcileOrphanOrders(env, { fetchFn: async () => new Response("{}", { status: 404 }) });
  assert.equal(orphanRes.expired, 1);

  db.close();
});

test("P08: Partial refund, full refund, and dispute lifecycle preserve historical QA evidence", async () => {
  const db = createMigratedD1();
  const env = makeEnv(db);
  await seedConsentedTesters(db, 30);

  const user = await seedVerifiedUser(db, { id: "usr_p08", email: "p08@example.test" });
  await seedCampaign(db, { id: "camp_p08", userId: user.id, planTier: "premium" });

  // Seed historical QA check-in evidence to prove refunds/disputes NEVER delete QA history
  await db.prepare(`
    INSERT INTO daily_checkins (campaign_id, day_number, date_str, version_code, testers_active, status, provenance)
    VALUES ('camp_p08', 1, date('now'), 1, 1, 'verified', 'observed_v12')
  `).run();

  const ord = await createDodoCheckoutOrder(
    env,
    user,
    { campaign_id: "camp_p08", plan_tier: "premium" },
    {
      origin: TEST_ORIGIN,
      fetchFn: async () => new Response(JSON.stringify({ session_id: "cks_p08", checkout_url: "https://test.dodopayments.com/c/p08" }), { status: 200 })
    }
  );
  await handleDodoWebhook(
    env,
    await createSignedWebhookRequest(
      {
        type: "payment.succeeded",
        data: {
          payment_id: "pay_p08",
          status: "succeeded",
          total_amount: 2000,
          currency: "USD",
          product_cart: [{ product_id: "pdt_test_premium", quantity: 1 }],
          metadata: { order_id: ord.order_id, user_id: user.id, campaign_id: "camp_p08", environment: "test" }
        }
      },
      { webhookId: "msg_p08_paid" }
    )
  );

  // 1. Partial refund -> partially_refunded
  const partialRes = await handleDodoWebhook(
    env,
    await createSignedWebhookRequest(
      {
        type: "refund.succeeded",
        data: { payment_id: "pay_p08", amount: 1000, is_partial: true, metadata: { order_id: ord.order_id } }
      },
      { webhookId: "msg_p08_partial_refund" }
    )
  );
  assert.equal(partialRes.ok, true);
  assert.equal(partialRes.lifecycle_state, "partially_refunded");
  assert.equal((await db.prepare("SELECT status FROM campaign_entitlements WHERE campaign_id = 'camp_p08'").first()).status, "partially_refunded");

  // 2. Dispute opened -> disputed; Dispute won -> restored to paid/active
  const dispOpen = await handleDodoWebhook(
    env,
    await createSignedWebhookRequest(
      { type: "dispute.opened", data: { payment_id: "pay_p08", metadata: { order_id: ord.order_id } } },
      { webhookId: "msg_p08_disp_open" }
    )
  );
  assert.equal(dispOpen.lifecycle_state, "disputed");
  assert.equal((await db.prepare("SELECT status FROM campaign_entitlements WHERE campaign_id = 'camp_p08'").first()).status, "disputed");

  const dispWon = await handleDodoWebhook(
    env,
    await createSignedWebhookRequest(
      { type: "dispute.won", data: { payment_id: "pay_p08", metadata: { order_id: ord.order_id } } },
      { webhookId: "msg_p08_disp_won" }
    )
  );
  assert.equal(dispWon.lifecycle_state, "paid");
  assert.equal((await db.prepare("SELECT status FROM campaign_entitlements WHERE campaign_id = 'camp_p08'").first()).status, "active");

  // 3. Full refund -> refunded, while historical QA evidence remains untouched
  const fullRefund = await handleDodoWebhook(
    env,
    await createSignedWebhookRequest(
      { type: "refund.succeeded", data: { payment_id: "pay_p08", amount: 2000, is_partial: false, metadata: { order_id: ord.order_id } } },
      { webhookId: "msg_p08_full_refund" }
    )
  );
  assert.equal(fullRefund.lifecycle_state, "refunded");
  assert.equal((await db.prepare("SELECT status FROM campaign_entitlements WHERE campaign_id = 'camp_p08'").first()).status, "refunded");
  assert.equal((await db.prepare("SELECT COUNT(*) AS c FROM daily_checkins WHERE campaign_id = 'camp_p08'").first()).c, 1, "Historical QA evidence must be preserved");
  const p08Ledger = await db.prepare("SELECT delta, balance_after FROM credit_ledger WHERE user_id = ? ORDER BY id ASC").bind(user.id).all();
  assert.deepEqual(
    p08Ledger.results.map((r) => [r.delta, r.balance_after]),
    [[1, 1], [0, 1], [-1, 0]],
    "credit_ledger.balance_after must track cumulative user delta across paid, partial refund, and full refund"
  );

  db.close();
});

test("P09: Repeated checkout blocked once entitled; concurrent second paid order routes to review_required without overwriting paid plan", async () => {
  const db = createMigratedD1();
  const env = makeEnv(db);
  await seedConsentedTesters(db, 40, { capacityLimit: 6 });

  const user = await seedVerifiedUser(db, { id: "usr_p09", email: "p09@example.test" });
  await seedCampaign(db, { id: "camp_p09", userId: user.id, planTier: "standard" });

  // User opens two checkout sessions BEFORE either pays
  const mockCreate = async () =>
    new Response(
      JSON.stringify({ session_id: `cks_${Math.random().toString(36).slice(2, 8)}`, checkout_url: "https://test.dodopayments.com/c/x" }),
      { status: 200 }
    );
  const ordA = await createDodoCheckoutOrder(env, user, { campaign_id: "camp_p09", plan_tier: "standard" }, { origin: TEST_ORIGIN, fetchFn: mockCreate });
  const ordB = await createDodoCheckoutOrder(env, user, { campaign_id: "camp_p09", plan_tier: "basic" }, { origin: TEST_ORIGIN, fetchFn: mockCreate });

  // Order A (standard) pays first
  const payA = await reconcileDodoPayment(env, {
    source: "dodo_webhook",
    environment: "test",
    runtimeEnvironment: "test",
    eventId: "msg_p09_a",
    eventType: "payment.succeeded",
    paymentPayload: {
      payment_id: "pay_p09_a",
      status: "succeeded",
      total_amount: 1200,
      currency: "USD",
      product_cart: [{ product_id: "pdt_test_standard", quantity: 1 }],
      metadata: { order_id: ordA.order_id, user_id: user.id, campaign_id: "camp_p09", environment: "test" }
    }
  });
  assert.equal(payA.ok, true);
  assert.equal(payA.lifecycle_state, "paid");

  // Starting a 3rd checkout is blocked immediately with 409
  const ordC = await createDodoCheckoutOrder(env, user, { campaign_id: "camp_p09", plan_tier: "premium" }, { origin: TEST_ORIGIN, fetchFn: mockCreate });
  assert.equal(ordC.ok, false);
  assert.equal(ordC.status, 409);
  assert.equal(ordC.code, "CAMPAIGN_ALREADY_ENTITLED");

  // Order B (basic) later settles -> routed to review_required, does NOT silently downgrade standard entitlement!
  const payB = await reconcileDodoPayment(env, {
    source: "dodo_webhook",
    environment: "test",
    runtimeEnvironment: "test",
    eventId: "msg_p09_b",
    eventType: "payment.succeeded",
    paymentPayload: {
      payment_id: "pay_p09_b",
      status: "succeeded",
      total_amount: 600,
      currency: "USD",
      product_cart: [{ product_id: "pdt_test_basic", quantity: 1 }],
      metadata: { order_id: ordB.order_id, user_id: user.id, campaign_id: "camp_p09", environment: "test" }
    }
  });
  assert.equal(payB.ok, false);
  assert.equal(payB.status, 409);
  assert.equal(payB.code, "DUPLICATE_CAMPAIGN_ENTITLEMENT");
  assert.equal(payB.lifecycle_state, "review_required");

  const ent = await db.prepare("SELECT plan_tier, order_id FROM campaign_entitlements WHERE campaign_id = 'camp_p09'").first();
  assert.equal(ent.plan_tier, "standard", "Existing paid plan must not be silently overwritten");
  assert.equal(ent.order_id, ordA.order_id);

  // Second DISTINCT payment ID settled on ALREADY-FULFILLED order A MUST return 409 review_required (never silent already_fulfilled!)
  const secondPaySameOrder = await reconcileDodoPayment(env, {
    source: "dodo_webhook",
    environment: "test",
    runtimeEnvironment: "test",
    eventId: "msg_p09_second_pay_same_ord",
    eventType: "payment.succeeded",
    paymentPayload: {
      payment_id: "pay_p09_distinct_second",
      status: "succeeded",
      total_amount: 1200,
      currency: "USD",
      product_cart: [{ product_id: "pdt_test_standard", quantity: 1 }],
      metadata: { order_id: ordA.order_id, user_id: user.id, campaign_id: "camp_p09", environment: "test" }
    }
  });
  assert.equal(secondPaySameOrder.ok, false);
  assert.equal(secondPaySameOrder.status, 409);
  assert.equal(secondPaySameOrder.code, "SECOND_PAYMENT_ON_FULFILLED_ORDER");
  assert.equal(secondPaySameOrder.lifecycle_state, "review_required");
  assert.equal(
    (await db.prepare("SELECT process_status FROM payment_events WHERE event_id = 'msg_p09_second_pay_same_ord'").first()).process_status,
    "review_required"
  );
  assert.equal(
    (await db.prepare("SELECT COUNT(*) AS c FROM audit_logs WHERE event_type = 'payment.second_payment_on_fulfilled_order' AND target_id = ?").bind(ordA.order_id).first()).c,
    1
  );

  // Verify cumulative credit_ledger.balance_after calculation across multiple fulfillments for the same user
  const ledgerRowsBefore = await db.prepare("SELECT delta, balance_after FROM credit_ledger WHERE user_id = ? ORDER BY id ASC").bind(user.id).all();
  assert.equal(ledgerRowsBefore.results[0].balance_after, 1);

  // Also test CONCURRENT Promise.all race between two distinct paid orders on the same campaign + cross-tenant verify block (S01)
  await seedCampaign(db, { id: "camp_p09_race", userId: user.id, planTier: "standard" });
  const rOrd1 = await createDodoCheckoutOrder(env, user, { campaign_id: "camp_p09_race", plan_tier: "standard" }, { origin: TEST_ORIGIN, fetchFn: mockCreate });
  const rOrd2 = await createDodoCheckoutOrder(env, user, { campaign_id: "camp_p09_race", plan_tier: "basic" }, { origin: TEST_ORIGIN, fetchFn: mockCreate });

  const [race1, race2] = await Promise.all([
    reconcileDodoPayment(env, {
      source: "dodo_webhook",
      environment: "test",
      runtimeEnvironment: "test",
      eventId: "msg_p09_race_1",
      eventType: "payment.succeeded",
      paymentPayload: {
        payment_id: "pay_p09_race_1",
        status: "succeeded",
        total_amount: 1200,
        currency: "USD",
        product_cart: [{ product_id: "pdt_test_standard", quantity: 1 }],
        metadata: { order_id: rOrd1.order_id, user_id: user.id, campaign_id: "camp_p09_race", environment: "test" }
      }
    }),
    reconcileDodoPayment(env, {
      source: "dodo_webhook",
      environment: "test",
      runtimeEnvironment: "test",
      eventId: "msg_p09_race_2",
      eventType: "payment.succeeded",
      paymentPayload: {
        payment_id: "pay_p09_race_2",
        status: "succeeded",
        total_amount: 600,
        currency: "USD",
        product_cart: [{ product_id: "pdt_test_basic", quantity: 1 }],
        metadata: { order_id: rOrd2.order_id, user_id: user.id, campaign_id: "camp_p09_race", environment: "test" }
      }
    })
  ]);
  assert.equal([race1.ok, race2.ok].filter(Boolean).length, 1, "Exactly one competing paid order may win campaign entitlement");
  assert.equal([race1.lifecycle_state, race2.lifecycle_state].includes("review_required"), true);
  assert.equal((await db.prepare("SELECT COUNT(*) AS c FROM campaign_entitlements WHERE campaign_id = 'camp_p09_race'").first()).c, 1);

  // Cross-tenant verifyDodoCheckoutReturn returns 404 without calling provider
  const otherTenant = await seedVerifiedUser(db, { id: "usr_p09_other", email: "other-p09@example.test" });
  let providerCalled = false;
  const crossVerify = await verifyDodoCheckoutReturn(
    env,
    otherTenant,
    { order_id: rOrd1.order_id },
    { fetchFn: async () => { providerCalled = true; return new Response("{}"); } }
  );
  assert.equal(crossVerify.ok, false);
  assert.equal(crossVerify.status, 404);
  assert.equal(providerCalled, false);

  db.close();
});

test("P10: Admin waiver creates audited non-payment entitlement with zero fake orders; test order cannot settle live runtime; discrepancy report works", async () => {
  const db = createMigratedD1();
  const testEnv = makeEnv(db, { DODO_ENV: "test" });
  const liveEnv = makeEnv(db, { APP_ENV: "production", DODO_ENV: "live" });
  await seedConsentedTesters(db, 30, { provenance: "operator_verified", capacityLimit: 5 });

  const admin = await seedVerifiedUser(db, {
    id: "usr_admin_p10",
    email: "admin-p10@example.test",
    password: "AdminStrongPassword1!",
    role: "admin"
  });
  const customer = await seedVerifiedUser(db, { id: "usr_cust_p10", email: "cust-p10@example.test" });

  await seedCampaign(db, { id: "camp_waiver", userId: customer.id, planTier: "standard" });
  await seedCampaign(db, { id: "camp_env_iso", userId: customer.id, planTier: "standard" });

  // Waiver without step-up or empty reason fails
  const noStep = await grantAdminWaiver(testEnv, admin, "camp_waiver", "Partner scholarship grant", { stepUp: "" });
  assert.equal(noStep.ok, false);
  assert.equal(noStep.status, 403);

  const step1 = await issueAdminStepUpToken(testEnv, admin, { password: "AdminStrongPassword1!" });
  const noReason = await grantAdminWaiver(testEnv, admin, "camp_waiver", " ", { stepUp: step1.stepup_token });
  assert.equal(noReason.ok, false);
  assert.equal(noReason.status, 400);

  // Valid step-up + non-empty reason creates admin_waiver entitlement with ZERO fake payment_orders
  const step2 = await issueAdminStepUpToken(testEnv, admin, { password: "AdminStrongPassword1!" });
  const waiverOk = await grantAdminWaiver(testEnv, admin, "camp_waiver", "Approved pilot testing scholarship #2026-09", {
    stepUp: step2.stepup_token
  });
  assert.equal(waiverOk.ok, true);
  assert.equal(waiverOk.source_type, "admin_waiver");
  assert.equal(waiverOk.order_id, null);

  assert.equal((await db.prepare("SELECT COUNT(*) AS c FROM payment_orders WHERE campaign_id = 'camp_waiver'").first()).c, 0);
  assert.equal((await db.prepare("SELECT COUNT(*) AS c FROM payment_fulfillments WHERE campaign_id = 'camp_waiver'").first()).c, 0);
  assert.equal((await db.prepare("SELECT COUNT(*) AS c FROM credit_ledger WHERE campaign_id = 'camp_waiver'").first()).c, 0);
  assert.equal((await db.prepare("SELECT source_type, granted_by FROM campaign_entitlements WHERE campaign_id = 'camp_waiver'").first()).source_type, "admin_waiver");
  assert.equal((await db.prepare("SELECT COUNT(*) AS c FROM audit_logs WHERE event_type = 'admin.waiver_granted' AND target_id = 'camp_waiver'").first()).c, 1);

  // Test-mode order CANNOT settle under live runtime!
  const testOrder = await createDodoCheckoutOrder(
    testEnv,
    customer,
    { campaign_id: "camp_env_iso", plan_tier: "standard" },
    {
      origin: TEST_ORIGIN,
      fetchFn: async () => new Response(JSON.stringify({ session_id: "cks_test_iso", checkout_url: "https://test.dodopayments.com/c/iso" }), { status: 200 })
    }
  );
  assert.equal(testOrder.environment, "test");

  const crossEnvRes = await reconcileDodoPayment(liveEnv, {
    source: "dodo_webhook",
    environment: "test",
    runtimeEnvironment: "live",
    eventId: "msg_p10_cross_env",
    eventType: "payment.succeeded",
    paymentPayload: {
      payment_id: "pay_p10_test_in_live",
      status: "succeeded",
      total_amount: 1200,
      currency: "USD",
      product_cart: [{ product_id: "pdt_test_standard", quantity: 1 }],
      metadata: { order_id: testOrder.order_id, user_id: customer.id, campaign_id: "camp_env_iso", environment: "test" }
    }
  });
  assert.equal(crossEnvRes.ok, false);
  assert.equal(crossEnvRes.code, "PAYMENT_RECONCILIATION_MISMATCH");
  assert.ok(crossEnvRes.reasons.includes("ENVIRONMENT_MISMATCH"));
  assert.equal((await db.prepare("SELECT COUNT(*) AS c FROM campaign_entitlements WHERE campaign_id = 'camp_env_iso'").first()).c, 0);

  // C03 / P10: Staging environment (APP_ENV: "staging") strictly caps Dodo environment to "test", NEVER "live"!
  assert.equal(resolveDodoEnvironment({ APP_ENV: "staging", DODO_ENVIRONMENT: "test" }, { dodo_mode: "live" }), "test");
  assert.equal(resolveDodoEnvironment({ APP_ENV: "staging" }, { dodo_mode: "live" }), "test");
  assert.equal(resolveDodoEnvironment({ APP_ENV: "production", DODO_ENVIRONMENT: "test" }, { dodo_mode: "live" }), "test");
  assert.equal(resolveDodoEnvironment({ APP_ENV: "production", DODO_ENVIRONMENT: "live" }, {}), "live");

  const stagingEnv = makeEnv(db, { APP_ENV: "staging", DODO_ENV: undefined, DODO_ENVIRONMENT: "test" });
  await seedCampaign(db, { id: "camp_staging_cap", userId: customer.id, planTier: "basic" });
  let stagingTargetUrl = "";
  const stagingCheckout = await createDodoCheckoutOrder(
    stagingEnv,
    customer,
    { campaign_id: "camp_staging_cap", plan_tier: "basic" },
    {
      origin: TEST_ORIGIN,
      fetchFn: async (u) => {
        stagingTargetUrl = String(u);
        return new Response(JSON.stringify({ session_id: "cks_stg_1", checkout_url: "https://test.dodopayments.com/c/stg" }), { status: 200 });
      }
    }
  );
  assert.equal(stagingCheckout.ok, true);
  assert.equal(stagingCheckout.environment, "test");
  assert.ok(stagingTargetUrl.startsWith("https://test.dodopayments.com/"), "Staging must strictly target test.dodopayments.com");

  // Discrepancy report accurately surfaces waiver count, review_required order, UI contract aliases & anomalies
  const report = await getPaymentDiscrepancyReport(testEnv);
  assert.equal(report.ok, true);
  assert.equal(report.counts.active_waiver_entitlements_count, 1);
  assert.equal(report.counts.paid_orders_count, 0);
  assert.equal(report.paid_total_cents, 0);
  assert.equal(report.currency, "USD");
  assert.equal(report.review_required_count, 1);
  assert.equal(report.unmatched_events_count, 1);
  assert.equal(report.refunded_count, 0);
  assert.equal(report.disputed_count, 0);
  assert.ok(Array.isArray(report.anomalies) && report.anomalies.length >= 2);
  assert.equal(report.review_required_orders.length, 1);
  assert.equal(report.review_required_orders[0].id, testOrder.order_id);
  assert.equal(report.has_discrepancies, true);

  db.close();
});

// ============================================================================
// Wave 5: INV-03 Historical Pricing Snapshot Preservation ($24 vs new $6/$12/$20)
// ============================================================================

test("Wave5-INV03: Historical 2400-cent order preserves 2400 while new $6/$12/$20 checkouts snapshot 600/1200/2000 & v12-2026-11-25", async () => {
  const db = createMigratedD1();
  const env = makeEnv(db);
  await seedConsentedTesters(db, 30, { capacityLimit: 5 });

  assert.equal(TERMS_VERSION_V12, "v12-2026-11-25");
  assert.equal(PRICING_PLANS_V12.basic.amount_cents, 600);
  assert.equal(PRICING_PLANS_V12.standard.amount_cents, 1200);
  assert.equal(PRICING_PLANS_V12.premium.amount_cents, 2000);

  const user = await seedVerifiedUser(db, { id: "usr_inv03", email: "inv03@example.test" });
  await seedCampaign(db, { id: "camp_hist_tako", userId: user.id, planTier: "standard" });
  await seedCampaign(db, { id: "camp_new_std", userId: user.id, planTier: "standard" });

  // Seed historical $24 (2400-cent) order ord_live_takolingo_01
  await db.prepare(`
    INSERT INTO payment_orders (
      id, user_id, user_email, campaign_id, plan_tier, amount_usd, amount_cents, currency,
      quantity, provider, environment, dodo_product_id, status, lifecycle_state, terms_version, paid_at
    ) VALUES (
      'ord_live_takolingo_01', ?, ?, 'camp_hist_tako', 'standard', 24, 2400, 'USD',
      1, 'dodopayments', 'live', 'pdt_legacy_24', 'paid', 'paid', 'v12a-rev2-2026-11-24', datetime('now', '-5 days')
    )
  `).bind(user.id, user.email).run();

  // New $12 Standard checkout snapshots 1200 cents and v12-2026-11-25
  const newOrder = await createDodoCheckoutOrder(
    env,
    user,
    { campaign_id: "camp_new_std", plan_tier: "standard" },
    {
      origin: TEST_ORIGIN,
      fetchFn: async () =>
        new Response(JSON.stringify({ session_id: "cks_inv03_new", checkout_url: "https://test.dodopayments.com/c/inv03" }), { status: 200 })
    }
  );
  assert.equal(newOrder.ok, true);
  assert.equal(newOrder.amount_cents, 1200);
  assert.equal(newOrder.plan_snapshot.amount_cents, 1200);
  assert.equal(newOrder.plan_snapshot.terms_version, "v12-2026-11-25");

  // Historical order remains untouched at 2400 cents (INV-03)
  const histRow = await db.prepare("SELECT amount_usd, amount_cents, terms_version FROM payment_orders WHERE id = 'ord_live_takolingo_01'").first();
  assert.equal(histRow.amount_usd, 24);
  assert.equal(histRow.amount_cents, 2400);
  assert.equal(histRow.terms_version, "v12a-rev2-2026-11-24");

  const newRow = await db.prepare("SELECT amount_usd, amount_cents, terms_version FROM payment_orders WHERE id = ?").bind(newOrder.order_id).first();
  assert.equal(newRow.amount_usd, 12);
  assert.equal(newRow.amount_cents, 1200);
  assert.equal(newRow.terms_version, "v12-2026-11-25");

  db.close();
});

// ============================================================================
// Wave 5: Admin Settings + Dynamic Policy Versions + Upgraded /api/admin/dodo/sync
// ============================================================================

test("Wave5-DodoSync-Settings: Admin settings update open-sales/policy versions & /api/admin/dodo/sync reuses exact $6 and creates $12/$20 products", async () => {
  const db = createMigratedD1();
  const createdPayloads = [];
  const env = makeEnv(db, {
    __TEST_FETCH: async (u, init = {}) => {
      const urlStr = String(u);
      if (urlStr === "https://test.dodopayments.com/products?page_size=100" && (init.method || "GET") === "GET") {
        return new Response(
          JSON.stringify({
            items: [
              // Matching $6 Basic product -> MUST reuse!
              { product_id: "pdt_existing_basic_6", name: "GOOtester Basic — 12 Testers / 14 Days", price: { price: 600, currency: "USD" } },
              // Legacy $24 Standard product -> MUST NOT reuse (wrong price)!
              { product_id: "pdt_legacy_std_24", name: "GOOtester Standard — Legacy", price: { price: 2400, currency: "USD" } },
              // Non-GOOtester product at $20 -> MUST NOT reuse!
              { product_id: "pdt_unrelated_20", name: "Other Brand Premium", price: { price: 2000, currency: "USD" } }
            ]
          }),
          { status: 200 }
        );
      }
      if (urlStr === "https://test.dodopayments.com/products" && init.method === "POST") {
        const body = JSON.parse(String(init.body || "{}"));
        createdPayloads.push(body);
        const tierTag = body.name.toLowerCase().includes("standard") ? "std_12" : "prem_20";
        return new Response(JSON.stringify({ product_id: `pdt_created_${tierTag}` }), { status: 201 });
      }
      throw new Error(`Unexpected Dodo fetch: ${init.method || "GET"} ${urlStr}`);
    }
  });

  const admin = await seedVerifiedUser(db, {
    id: "usr_w5_admin",
    email: "admin-w5@example.test",
    password: "AdminWave5Password!1",
    role: "admin"
  });
  const adminSess = await createSessionForUserV12(env, admin.id);
  const adminCookie = `gootester_session=${adminSess.rawToken}`;

  async function workerReq(method, pathname, { cookie = "", stepUp = "", body = null } = {}) {
    const headers = { Origin: TEST_ORIGIN };
    if (cookie) headers.Cookie = cookie;
    if (stepUp) headers["X-Admin-StepUp-Token"] = stepUp;
    if (body !== null) headers["Content-Type"] = "application/json";
    const resp = await worker.fetch(
      new Request(`${TEST_ORIGIN}${pathname}`, { method, headers, body: body !== null ? JSON.stringify(body) : undefined }),
      env
    );
    const json = await resp.json().catch(() => null);
    return { status: resp.status, json };
  }

  // 1. Default summary starts draft-gated and strict capacity blocked when 0 testers
  const pubBefore = await workerReq("GET", "/api/public/summary");
  assert.equal(pubBefore.status, 200);
  assert.equal(pubBefore.json.policy_versions.owner_approved, false);
  assert.equal(pubBefore.json.plans.standard.amount_cents, 1200);
  assert.equal(pubBefore.json.plans.standard.purchasable, false);

  // 2. Update settings via POST /api/admin/settings with step-up
  const su1 = await issueAdminStepUpToken(env, admin, { password: "AdminWave5Password!1" });
  const setRes = await workerReq("POST", "/api/admin/settings", {
    cookie: adminCookie,
    stepUp: su1.stepup_token,
    body: {
      sales_capacity_enabled: "true",
      sales_recruitment_mode: "managed_on_demand",
      policy_terms_version: "v12-2026-11-25",
      policy_privacy_version: "v12-2026-11-25",
      policy_refund_version: "v12-2026-11-25",
      reason: "Owner approved pricing & managed open sales"
    }
  });
  assert.equal(setRes.status, 200);
  assert.equal(setRes.json.updated_keys.length, 5);

  // 3. Public summary now reflects owner_approved=true and managed_recruitment_open with 0 real testers
  const pubAfter = await workerReq("GET", "/api/public/summary");
  assert.equal(pubAfter.status, 200);
  assert.equal(pubAfter.json.policy_versions.owner_approved, true);
  assert.equal(pubAfter.json.policy_versions.terms, "v12-2026-11-25");
  assert.equal(pubAfter.json.verified_available_testers, 0);
  assert.equal(pubAfter.json.plans.basic.purchasable, true);
  assert.equal(pubAfter.json.plans.standard.purchasable, true);
  assert.equal(pubAfter.json.plans.premium.purchasable, true);
  assert.equal(pubAfter.json.plans.standard.capacity_status, "managed_recruitment_open");
  assert.equal(pubAfter.json.plans.standard.fulfillment_mode, "managed_on_demand");

  // 4. POST /api/admin/dodo/sync reuses $6 Basic and creates $12 Standard & $20 Premium
  const su2 = await issueAdminStepUpToken(env, admin, { password: "AdminWave5Password!1" });
  const syncRes = await workerReq("POST", "/api/admin/dodo/sync", {
    cookie: adminCookie,
    stepUp: su2.stepup_token,
    body: {}
  });
  assert.equal(syncRes.status, 200);
  assert.equal(syncRes.json.products_found, 3);
  assert.equal(syncRes.json.created_products.length, 2);
  assert.equal(syncRes.json.synced_products.dodo_product_basic, "pdt_existing_basic_6");
  assert.equal(syncRes.json.synced_products.dodo_product_standard, "pdt_created_std_12");
  assert.equal(syncRes.json.synced_products.dodo_product_premium, "pdt_created_prem_20");
  assert.deepEqual(
    createdPayloads.map((p) => p.price.price),
    [1200, 2000]
  );

  // Persisted in system_settings
  const savedStd = await db.prepare("SELECT value FROM system_settings WHERE key = 'dodo_product_standard'").first();
  assert.equal(savedStd.value, "pdt_created_std_12");

  db.close();
});

// ============================================================================
// Wave 5 Part A: 100% Promo Code Engine — Atomic Claim, Race, Idempotency & Step-Up
// ============================================================================

test("Wave5-PromoEngine: 100% promo preview/redeem, atomic max_redemptions=1 race, idempotency, lifecycle rejection, zero payment_fulfillments inflation & admin step-up", async () => {
  const db = createMigratedD1();
  const env = makeEnv(db);

  // Enable truthful managed_on_demand mode (0 testers in DB!)
  await db.prepare("INSERT OR REPLACE INTO system_settings (key, value) VALUES ('sales_recruitment_mode', 'managed_on_demand')").run();

  const admin = await seedVerifiedUser(db, {
    id: "usr_promo_admin",
    email: "promo-admin@example.test",
    password: "PromoAdminPass!123",
    role: "admin"
  });
  const cust1 = await seedVerifiedUser(db, { id: "usr_promo_c1", email: "promo-c1@example.test" });
  const cust2 = await seedVerifiedUser(db, { id: "usr_promo_c2", email: "promo-c2@example.test" });

  await seedCampaign(db, { id: "camp_pr_1", userId: cust1.id, planTier: "standard" });
  await seedCampaign(db, { id: "camp_pr_2", userId: cust2.id, planTier: "standard" });
  await seedCampaign(db, { id: "camp_pr_tier", userId: cust1.id, planTier: "premium" });

  const adminCookie = `gootester_session=${(await createSessionForUserV12(env, admin.id)).rawToken}`;
  const c1Cookie = `gootester_session=${(await createSessionForUserV12(env, cust1.id)).rawToken}`;
  const c2Cookie = `gootester_session=${(await createSessionForUserV12(env, cust2.id)).rawToken}`;

  async function req(method, pathname, { cookie = "", stepUp = "", idem = "", body = null } = {}) {
    const headers = { Origin: TEST_ORIGIN };
    if (cookie) headers.Cookie = cookie;
    if (stepUp) headers["X-Admin-StepUp-Token"] = stepUp;
    if (idem) headers["Idempotency-Key"] = idem;
    if (body !== null) headers["Content-Type"] = "application/json";
    const resp = await worker.fetch(
      new Request(`${TEST_ORIGIN}${pathname}`, { method, headers, body: body !== null ? JSON.stringify(body) : undefined }),
      env
    );
    const json = await resp.json().catch(() => null);
    return { status: resp.status, json };
  }

  // 1. Admin promo creation requires admin role + step-up
  const noStep = await req("POST", "/api/admin/promos", {
    cookie: adminCookie,
    body: { discount_pct: 100, max_redemptions: 1 }
  });
  assert.equal(noStep.status, 403);

  const custDenied = await req("GET", "/api/admin/promos", { cookie: c1Cookie });
  assert.equal(custDenied.status, 403);

  // 2. Create auto-generated 100% promo (max_redemptions=1, basic+standard only)
  const suCreate1 = await issueAdminStepUpToken(env, admin, { password: "PromoAdminPass!123" });
  const created1 = await req("POST", "/api/admin/promos", {
    cookie: adminCookie,
    stepUp: suCreate1.stepup_token,
    body: {
      discount_pct: 100,
      allowed_tiers: ["basic", "standard"],
      max_redemptions: 1,
      note: "Launch partner beta grant"
    }
  });
  assert.equal(created1.status, 201);
  assert.match(created1.json.issued_code, /^GOO-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  const issuedCode1 = created1.json.issued_code;
  const promoId1 = created1.json.promo.id;

  // Verify plaintext code is NEVER stored in promo_codes or audit_logs or returned by GET /api/admin/promos!
  const rawDbRow = await db.prepare("SELECT * FROM promo_codes WHERE id = ?").bind(promoId1).first();
  assert.equal(rawDbRow.code_hash, await sha256Hex(issuedCode1));
  assert.equal(JSON.stringify(rawDbRow).includes(issuedCode1), false);
  const listAfterCreate = await req("GET", "/api/admin/promos", { cookie: adminCookie });
  assert.equal(listAfterCreate.status, 200);
  assert.equal(JSON.stringify(listAfterCreate.json).includes(issuedCode1), false);

  // 3. Preview rejects disallowed tier ('premium') with 422, accepts 'standard' with $12 -> $0 breakdown
  const badTier = await req("POST", "/api/app/promo/preview", {
    cookie: c1Cookie,
    body: { campaign_id: "camp_pr_tier", plan_tier: "premium", promo_code: issuedCode1 }
  });
  assert.equal(badTier.status, 422);
  assert.equal(badTier.json.error.code, "PROMO_TIER_NOT_ALLOWED");

  const goodPreview = await req("POST", "/api/app/promo/preview", {
    cookie: c1Cookie,
    body: { campaign_id: "camp_pr_1", plan_tier: "standard", promo_code: issuedCode1.toLowerCase() }
  });
  assert.equal(goodPreview.status, 200);
  assert.equal(goodPreview.json.valid, true);
  assert.equal(goodPreview.json.original_amount_cents, 1200);
  assert.equal(goodPreview.json.discount_cents, 1200);
  assert.equal(goodPreview.json.final_amount_cents, 0);
  assert.equal(goodPreview.json.grants_instant_activation, true);

  // 4. Atomic max_redemptions=1 race across TWO distinct users/campaigns -> strictly 1 winner!
  const [raceA, raceB] = await Promise.all([
    req("POST", "/api/app/promo/redeem", {
      cookie: c1Cookie,
      idem: "idem_promo_race_c1",
      body: { campaign_id: "camp_pr_1", plan_tier: "standard", promo_code: issuedCode1 }
    }),
    req("POST", "/api/app/promo/redeem", {
      cookie: c2Cookie,
      idem: "idem_promo_race_c2",
      body: { campaign_id: "camp_pr_2", plan_tier: "standard", promo_code: issuedCode1 }
    })
  ]);
  const winners = [raceA, raceB].filter((r) => r.status === 201);
  const losers = [raceA, raceB].filter((r) => r.status === 409);
  assert.equal(winners.length, 1, "Exactly one concurrent redeemer may claim max_redemptions=1");
  assert.equal(losers.length, 1);
  assert.equal(losers[0].json.error.code, "PROMO_EXHAUSTED");
  assert.equal(
    losers[0].json.error.message,
    "This promo code has run out. Please come back for the next batch."
  );

  const winner = winners[0];
  const winnerCookie = winner === raceA ? c1Cookie : c2Cookie;
  const winnerIdem = winner === raceA ? "idem_promo_race_c1" : "idem_promo_race_c2";
  const winnerCampId = winner.json.campaign_id;

  // Verify winner DB state: $0 order, immutable 1200 plan_snapshot, admin_waiver entitlement, awaiting_setup,
  // ZERO payment_fulfillments, ZERO fake testers, ZERO discrepancy anomalies!
  const promoAfter = await db.prepare("SELECT redeemed_count, status FROM promo_codes WHERE id = ?").bind(promoId1).first();
  assert.equal(promoAfter.redeemed_count, 1);
  assert.equal(promoAfter.status, "exhausted");

  assert.equal((await db.prepare("SELECT COUNT(*) AS c FROM payment_fulfillments").first()).c, 0, "100% promo MUST NEVER insert into payment_fulfillments");
  assert.equal((await db.prepare("SELECT COUNT(*) AS c FROM testers").first()).c, 0, "100% promo MUST NEVER fabricate testers rows");

  const ordRow = await db.prepare("SELECT amount_usd, amount_cents, discount_cents, promo_code_id, provider, plan_snapshot_id FROM payment_orders WHERE id = ?").bind(winner.json.order_id).first();
  assert.equal(ordRow.amount_usd, 0);
  assert.equal(ordRow.amount_cents, 0);
  assert.equal(ordRow.discount_cents, 1200);
  assert.equal(ordRow.promo_code_id, promoId1);
  assert.equal(ordRow.provider, "promo_100");

  const snapRow = await db.prepare("SELECT amount_minor, tier FROM plan_snapshots WHERE id = ?").bind(ordRow.plan_snapshot_id).first();
  assert.equal(snapRow.amount_minor, 1200);
  assert.equal(snapRow.tier, "standard");

  const entRow = await db.prepare("SELECT source_type, reason, status FROM campaign_entitlements WHERE campaign_id = ?").bind(winnerCampId).first();
  assert.equal(entRow.source_type, "admin_waiver");
  assert.ok(entRow.reason.startsWith("PROMO_100_REDEEMED:"));
  assert.equal(entRow.status, "active");

  const campRow = await db.prepare("SELECT status, delivery_state, payment_status FROM campaigns WHERE id = ?").bind(winnerCampId).first();
  assert.equal(campRow.status, "awaiting_setup");
  assert.equal(campRow.delivery_state, "recruiting");
  assert.equal(campRow.payment_status, "waived_admin");

  const disc = await getPaymentDiscrepancyReport(env);
  assert.equal(disc.paid_total_cents, 0);
  assert.equal(disc.counts.paid_orders_count, 0);
  assert.equal(disc.paid_without_fulfillment.length, 0);
  assert.equal(disc.has_discrepancies, false);

  // 5. Idempotent retry returns 200 receipt WITHOUT incrementing redeemed_count
  const replayRes = await req("POST", "/api/app/promo/redeem", {
    cookie: winnerCookie,
    idem: winnerIdem,
    body: { campaign_id: winnerCampId, plan_tier: "standard", promo_code: issuedCode1 }
  });
  assert.equal(replayRes.status, 200);
  assert.equal(replayRes.json.idempotent_replay, true);
  assert.equal(replayRes.json.order_id, winner.json.order_id);
  assert.equal((await db.prepare("SELECT redeemed_count FROM promo_codes WHERE id = ?").bind(promoId1).first()).redeemed_count, 1);

  // 6. Pause, activate, revoke & expiry rejections
  const suCreate2 = await issueAdminStepUpToken(env, admin, { password: "PromoAdminPass!123" });
  const created2 = await req("POST", "/api/admin/promos", {
    cookie: adminCookie,
    stepUp: suCreate2.stepup_token,
    body: { code: "LAUNCH100", discount_pct: 100, max_redemptions: 5 }
  });
  assert.equal(created2.status, 201);
  const promoId2 = created2.json.promo.id;

  const suPause = await issueAdminStepUpToken(env, admin, { password: "PromoAdminPass!123" });
  const paused = await req("POST", `/api/admin/promos/${promoId2}/action`, {
    cookie: adminCookie,
    stepUp: suPause.stepup_token,
    body: { action: "pause", reason: "Hold campaign cohort" }
  });
  assert.equal(paused.status, 200);
  assert.equal(paused.json.promo.status, "paused");

  const loserCookie = winner === raceA ? c2Cookie : c1Cookie;
  const loserCampId = winner === raceA ? "camp_pr_2" : "camp_pr_1";
  const prevPaused = await req("POST", "/api/app/promo/preview", {
    cookie: loserCookie,
    body: { campaign_id: loserCampId, promo_code: "LAUNCH100" }
  });
  assert.equal(prevPaused.status, 409);
  assert.equal(prevPaused.json.error.code, "PROMO_PAUSED");

  // Re-activate then revoke
  const suAct = await issueAdminStepUpToken(env, admin, { password: "PromoAdminPass!123" });
  assert.equal((await req("POST", `/api/admin/promos/${promoId2}/action`, {
    cookie: adminCookie,
    stepUp: suAct.stepup_token,
    body: { action: "activate", reason: "Resume cohort" }
  })).status, 200);

  const suRev = await issueAdminStepUpToken(env, admin, { password: "PromoAdminPass!123" });
  assert.equal((await req("POST", `/api/admin/promos/${promoId2}/action`, {
    cookie: adminCookie,
    stepUp: suRev.stepup_token,
    body: { action: "revoke", reason: "Promo leaked publicly" }
  })).status, 200);

  const prevRevoked = await req("POST", "/api/app/promo/preview", {
    cookie: loserCookie,
    body: { campaign_id: loserCampId, promo_code: "LAUNCH100" }
  });
  assert.equal(prevRevoked.status, 409);
  assert.equal(prevRevoked.json.error.code, "PROMO_REVOKED");

  // Expired promo code rejected with 410 PROMO_EXPIRED
  const expHash = await sha256Hex("EXPIRED100");
  await db.prepare(`
    INSERT INTO promo_codes (id, code_hash, code_hint, discount_pct, allowed_tiers_json, max_redemptions, status, expires_at, created_by)
    VALUES ('prm_expired_1', ?, 'EXPI***00', 100, '["basic","standard","premium"]', 5, 'active', '2020-01-01T00:00:00Z', ?)
  `).bind(expHash, admin.id).run();
  const prevExp = await req("POST", "/api/app/promo/preview", {
    cookie: loserCookie,
    body: { campaign_id: loserCampId, promo_code: "EXPIRED100" }
  });
  assert.equal(prevExp.status, 410);
  assert.equal(prevExp.json.error.code, "PROMO_EXPIRED");

  // Campaign already entitled cannot redeem a second promo
  const suCreate3 = await issueAdminStepUpToken(env, admin, { password: "PromoAdminPass!123" });
  const created3 = await req("POST", "/api/admin/promos", {
    cookie: adminCookie,
    stepUp: suCreate3.stepup_token,
    body: { code: "SECOND100", discount_pct: 100, max_redemptions: 2 }
  });
  assert.equal(created3.status, 201);
  const dupEnt = await req("POST", "/api/app/promo/redeem", {
    cookie: winnerCookie,
    idem: "idem_second_promo_attempt",
    body: { campaign_id: winnerCampId, promo_code: "SECOND100" }
  });
  assert.equal(dupEnt.status, 409);
  assert.equal(dupEnt.json.error.code, "CAMPAIGN_ALREADY_ENTITLED");

  db.close();
});
