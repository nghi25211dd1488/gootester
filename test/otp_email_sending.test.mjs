import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/worker.js";
import { createMigratedD1 } from "./helpers/local_d1.mjs";

const BASE_ORIGIN = "https://dashboard.gootester.com";

function makeEnv(db, { sentEmails = [], emailSendError = null } = {}) {
  return {
    DB: db,
    APP_ENV: "production",
    PUBLIC_ORIGIN: "https://gootester.com",
    DASHBOARD_ORIGIN: "https://dashboard.gootester.com",
    ADMIN_ORIGIN: "https://admin.gootester.com",
    COOKIE_DOMAIN: ".gootester.com",
    ALLOWED_ORIGINS:
      "https://gootester.com,https://dashboard.gootester.com,https://admin.gootester.com",
    EMAIL_FROM: "noreply@gootester.com",
    EMAIL_FROM_NAME: "GOOtester",
    EMAIL_REPLY_TO: "support@gootester.com",
    EMAIL: {
      async send(message) {
        if (emailSendError) {
          throw emailSendError;
        }
        sentEmails.push(message);
        return { messageId: `cf_msg_${sentEmails.length}` };
      }
    }
  };
}

async function postJson(env, path, body, { cookie = "" } = {}) {
  const headers = {
    "Content-Type": "application/json",
    Origin: BASE_ORIGIN,
    "CF-Connecting-IP": "198.51.100.42"
  };
  if (cookie) headers.Cookie = cookie;
  const req = new Request(`${BASE_ORIGIN}${path}`, {
    method: "POST",
    headers,
    body: JSON.stringify(body)
  });
  const res = await worker.fetch(req, env, {});
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { res, status: res.status, json, text };
}

test("OTP-01: Register sends 6-digit OTP via Cloudflare Email Sending (no magic link, no OTP leak in JSON) and auto-issues verified session on valid OTP", async () => {
  const db = createMigratedD1();
  const sentEmails = [];
  const env = makeEnv(db, { sentEmails });

  const reg = await postJson(env, "/api/auth/register", {
    name: "OTP Indie Dev",
    email: "otpdev@example.test",
    password: "StrongOtpPassword123!"
  });

  assert.equal(reg.status, 202, reg.text);
  assert.equal(reg.json.ok, true);
  assert.equal(reg.json.verification_mode, "otp_6");
  // Must NEVER leak raw OTP or token in HTTP response
  assert.equal(reg.json.verification_otp_for_delivery, undefined);
  assert.equal(reg.json.verification_token_for_delivery, undefined);
  assert.equal(sentEmails.length, 1);

  const msg = sentEmails[0];
  assert.equal(msg.to, "otpdev@example.test");
  assert.equal(msg.from.email, "noreply@gootester.com");
  assert.equal(msg.from.name, "GOOtester");
  assert.equal(msg.replyTo, "support@gootester.com");
  assert.ok(msg.html && msg.text, "Both HTML and plain-text bodies must be included");
  assert.ok(!msg.html.includes("?token="), "Email must use 6-digit OTP instead of magic link");
  assert.ok(!msg.text.includes("?token="), "Plain-text email must not contain magic link");

  const codeMatch = msg.text.match(/Your 6-digit code:\s*(\d{6})/);
  assert.ok(codeMatch, `Expected 6-digit code in email text, got: ${msg.text}`);
  const otpCode = codeMatch[1];
  assert.ok(msg.subject.startsWith(`${otpCode} `));

  // Wrong OTP is denied and reports remaining attempts
  const wrongCode = otpCode === "000000" ? "111111" : "000000";
  const badVerify = await postJson(env, "/api/auth/verify-email", {
    email: "otpdev@example.test",
    code: wrongCode
  });
  assert.equal(badVerify.status, 400);
  assert.equal(badVerify.json.error.code, "INVALID_OR_EXPIRED_OTP");

  // Valid 6-digit OTP verifies email AND sets HttpOnly session cookie
  const goodVerify = await postJson(env, "/api/auth/verify-email", {
    email: "otpdev@example.test",
    code: otpCode
  });
  assert.equal(goodVerify.status, 200, goodVerify.text);
  assert.equal(goodVerify.json.ok, true);
  assert.equal(goodVerify.json.verified, true);
  assert.equal(goodVerify.json.email_verified, 1);
  const setCookie = goodVerify.res.headers.get("set-cookie") || "";
  assert.ok(setCookie.includes("gootester_session="), "OTP verification should issue session cookie");
  assert.ok(setCookie.includes("HttpOnly"));

  // Replay of already-consumed OTP fails
  const replay = await postJson(env, "/api/auth/verify-email", {
    email: "otpdev@example.test",
    code: otpCode
  });
  assert.equal(replay.status, 400);

  // New session works immediately on /api/auth/me
  const sessionCookie = setCookie.split(";")[0];
  const meReq = new Request(`${BASE_ORIGIN}/api/auth/me`, {
    method: "GET",
    headers: { Cookie: sessionCookie }
  });
  const meRes = await worker.fetch(meReq, env, {});
  const meJson = await meRes.json();
  assert.equal(meRes.status, 200);
  assert.equal(meJson.authenticated, true);
  assert.equal(meJson.user.email, "otpdev@example.test");
  assert.equal(meJson.user.email_verified, 1);

  db.close();
});

test("OTP-02: 5 failed OTP attempts revoke code; Resend issues fresh code and invalidates prior OTP", async () => {
  const db = createMigratedD1();
  const sentEmails = [];
  const env = makeEnv(db, { sentEmails });

  await postJson(env, "/api/auth/register", {
    name: "Brute Force Guard",
    email: "guard@example.test",
    password: "StrongPassword!88"
  });
  assert.equal(sentEmails.length, 1);
  const otp1 = sentEmails[0].text.match(/Your 6-digit code:\s*(\d{6})/)[1];
  const wrong = otp1 === "999999" ? "888888" : "999999";

  for (let i = 1; i <= 4; i++) {
    const attempt = await postJson(env, "/api/auth/verify-email", {
      email: "guard@example.test",
      code: wrong
    });
    assert.equal(attempt.status, 400);
    assert.equal(attempt.json.error.code, "INVALID_OR_EXPIRED_OTP");
  }

  // 5th failure locks & revokes this OTP
  const fifth = await postJson(env, "/api/auth/verify-email", {
    email: "guard@example.test",
    code: wrong
  });
  assert.equal(fifth.status, 429);
  assert.equal(fifth.json.error.code, "OTP_ATTEMPTS_EXCEEDED");

  // Even the original valid otp1 is now permanently revoked
  const afterLock = await postJson(env, "/api/auth/verify-email", {
    email: "guard@example.test",
    code: otp1
  });
  assert.equal(afterLock.status, 400);

  // Resend delivers a fresh 6-digit OTP via Cloudflare Email Sending
  const resend = await postJson(env, "/api/auth/resend-verification", {
    email: "guard@example.test"
  });
  assert.equal(resend.status, 200);
  assert.equal(sentEmails.length, 2);
  const otp2 = sentEmails[1].text.match(/Your 6-digit code:\s*(\d{6})/)[1];

  const okVerify = await postJson(env, "/api/auth/verify-email", {
    email: "guard@example.test",
    code: otp2
  });
  assert.equal(okVerify.status, 200);
  assert.equal(okVerify.json.email_verified, 1);

  db.close();
});

test("OTP-03: Password reset uses 6-digit OTP via Cloudflare Email Sending and revokes all prior sessions", async () => {
  const db = createMigratedD1();
  const sentEmails = [];
  const env = makeEnv(db, { sentEmails });

  await postJson(env, "/api/auth/register", {
    name: "Reset Dev",
    email: "resetdev@example.test",
    password: "OldPassword!123"
  });
  const verifyOtp = sentEmails[0].text.match(/Your 6-digit code:\s*(\d{6})/)[1];
  const verifyRes = await postJson(env, "/api/auth/verify-email", {
    email: "resetdev@example.test",
    code: verifyOtp
  });
  const oldCookie = (verifyRes.res.headers.get("set-cookie") || "").split(";")[0];

  const reqReset = await postJson(env, "/api/auth/password-reset/request", {
    email: "resetdev@example.test"
  });
  assert.equal(reqReset.status, 200);
  assert.equal(sentEmails.length, 2);
  const resetOtp = sentEmails[1].text.match(/Your 6-digit code:\s*(\d{6})/)[1];
  assert.ok(sentEmails[1].subject.includes("password reset code"));

  const confReset = await postJson(env, "/api/auth/password-reset/confirm", {
    email: "resetdev@example.test",
    code: resetOtp,
    new_password: "BrandNewPassword!456"
  });
  assert.equal(confReset.status, 200, confReset.text);
  assert.equal(confReset.json.sessions_revoked, true);

  // Prior session is immediately revoked
  const meOld = await worker.fetch(
    new Request(`${BASE_ORIGIN}/api/auth/me`, { method: "GET", headers: { Cookie: oldCookie } }),
    env,
    {}
  );
  assert.equal(meOld.status, 401);

  // New password works
  const loginNew = await postJson(env, "/api/auth/login", {
    email: "resetdev@example.test",
    password: "BrandNewPassword!456"
  });
  assert.equal(loginNew.status, 200);

  db.close();
});

test("OTP-04: Cloudflare Email Sending failure on resend returns truthful 503 EMAIL_DELIVERY_FAILED and audits failure", async () => {
  const db = createMigratedD1();
  const err = new Error("Sender domain not available");
  err.code = "E_SENDER_DOMAIN_NOT_AVAILABLE";
  const env = makeEnv(db, { emailSendError: err });

  // Register still succeeds cleanly with delivery_warning so account isn't stranded
  const reg = await postJson(env, "/api/auth/register", {
    name: "Fail Test",
    email: "faildev@example.test",
    password: "StrongPassword!77"
  });
  assert.equal(reg.status, 202);
  assert.ok(reg.json.delivery_warning);

  // Explicit resend reports truthful 503 EMAIL_DELIVERY_FAILED
  const resend = await postJson(env, "/api/auth/resend-verification", {
    email: "faildev@example.test"
  });
  assert.equal(resend.status, 503);
  assert.equal(resend.json.error.code, "EMAIL_DELIVERY_FAILED");

  const audit = await db
    .prepare("SELECT event_type, outcome FROM audit_logs WHERE event_type = 'auth.email_delivery_failed'")
    .all();
  assert.ok(audit.results.length >= 2);

  db.close();
});
