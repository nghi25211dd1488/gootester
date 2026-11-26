/**
 * src/lib/email_service.js — GOOtester Transactional Email Engine (Cloudflare Email Sending)
 * ------------------------------------------------------------------------------------------
 * Uses the native Cloudflare Workers `send_email` binding (`env.EMAIL.send(...)`) on Paid Workers
 * with zero third-party API keys required. Always sends both clean HTML and plain-text bodies
 * for maximum inbox deliverability (SPF + DKIM + DMARC aligned on `gootester.com`).
 *
 * Security & Privacy Invariants:
 * - Never logs plaintext OTP codes or unredacted recipient email addresses.
 * - Supports `env.EMAIL_DELIVERY_HOOK` for deterministic automated test verification.
 * - Records redacted delivery telemetry (`auth.email_delivered` / `auth.email_delivery_failed`).
 */

import { redactEmail, redactString } from "./crypto_utils.js";

const DEFAULT_FROM_EMAIL = "noreply@gootester.com";
const DEFAULT_FROM_NAME = "GOOtester";
const DEFAULT_REPLY_TO = "support@gootester.com";

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatOtpSpaced(code) {
  const clean = String(code || "").replace(/\D/g, "");
  if (clean.length === 6) {
    return `${clean.slice(0, 3)} ${clean.slice(3)}`;
  }
  return clean;
}

function resolveEmailConfig(env = {}) {
  const fromEmail =
    typeof env?.EMAIL_FROM === "string" && env.EMAIL_FROM.includes("@")
      ? env.EMAIL_FROM.trim()
      : DEFAULT_FROM_EMAIL;
  const fromName =
    typeof env?.EMAIL_FROM_NAME === "string" && env.EMAIL_FROM_NAME.trim()
      ? env.EMAIL_FROM_NAME.trim()
      : DEFAULT_FROM_NAME;
  const replyTo =
    typeof env?.EMAIL_REPLY_TO === "string" && env.EMAIL_REPLY_TO.includes("@")
      ? env.EMAIL_REPLY_TO.trim()
      : DEFAULT_REPLY_TO;
  return { fromEmail, fromName, replyTo };
}

function sanitizeCtaUrl(rawUrl, env = {}) {
  if (typeof rawUrl !== "string" || !rawUrl.trim()) return "";
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol === "https:") return parsed.toString();
    const appEnv = String(env?.APP_ENV || "").trim().toLowerCase();
    if (
      (appEnv === "local" || appEnv === "test") &&
      parsed.protocol === "http:" &&
      (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1")
    ) {
      return parsed.toString();
    }
  } catch (_) {
    // reject invalid URLs
  }
  return "";
}

function buildOtpEmailContent({ purpose, otpCode, expiresInMinutes = 10, recipientName = "", replyTo = DEFAULT_REPLY_TO }) {
  const safeCode = String(otpCode || "").replace(/\D/g, "").slice(0, 8);
  const spacedCode = formatOtpSpaced(safeCode);
  const ttl = Math.max(1, Number(expiresInMinutes) || 10);
  const safeReplyTo =
    typeof replyTo === "string" && replyTo.includes("@") ? replyTo.trim() : DEFAULT_REPLY_TO;
  const greetingName = typeof recipientName === "string" && recipientName.trim()
    ? recipientName.trim().slice(0, 80)
    : "";
  const greetingLine = greetingName ? `Hi ${greetingName},` : "Hi there,";

  const isPasswordReset = purpose === "reset_password";
  const subject = isPasswordReset
    ? `${safeCode} is your GOOtester password reset code`
    : `${safeCode} is your GOOtester verification code`;

  const eyebrow = isPasswordReset ? "PASSWORD RECOVERY" : "EMAIL VERIFICATION";
  const heading = isPasswordReset ? "Reset your GOOtester password" : "Verify your GOOtester email";
  const intro = isPasswordReset
    ? "Enter the 6-digit security code below on the password reset page to choose a new password. Completing this reset will sign out all existing sessions."
    : "Enter the 6-digit verification code below to confirm your email address and activate your GOOtester developer console.";
  const safetyNote = isPasswordReset
    ? "If you did not request a password reset, you can safely ignore this email. Your password will remain unchanged."
    : "If you did not create a GOOtester account, you can safely ignore this email.";

  const text = [
    greetingLine,
    "",
    intro,
    "",
    `Your 6-digit code: ${safeCode}`,
    `Expires in: ${ttl} minutes`,
    "",
    "For your security, never share this code with anyone. GOOtester support will never ask for your verification code.",
    "",
    safetyNote,
    "",
    "— The GOOtester Team",
    "https://gootester.com"
  ].join("\n");

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background-color:#f6f5f0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#111827;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f6f5f0;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:520px;background-color:#ffffff;border:1px solid #e5e7eb;border-radius:16px;overflow:hidden;">
          <tr>
            <td style="padding:28px 32px 20px 32px;border-bottom:1px solid #f1f5f9;">
              <span style="display:inline-block;font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#166534;background-color:#dcfce7;padding:4px 10px;border-radius:999px;">
                ${escapeHtml(eyebrow)}
              </span>
              <h1 style="margin:14px 0 0 0;font-size:22px;line-height:1.3;font-weight:800;color:#0f172a;letter-spacing:-0.02em;">
                ${escapeHtml(heading)}
              </h1>
            </td>
          </tr>
          <tr>
            <td style="padding:24px 32px 28px 32px;">
              <p style="margin:0 0 12px 0;font-size:15px;line-height:1.6;color:#334155;">
                ${escapeHtml(greetingLine)}
              </p>
              <p style="margin:0 0 22px 0;font-size:15px;line-height:1.6;color:#334155;">
                ${escapeHtml(intro)}
              </p>
              <div style="background-color:#f8fafc;border:1.5px solid #cbd5e1;border-radius:12px;padding:20px 16px;text-align:center;margin:0 0 20px 0;">
                <div style="font-size:12px;font-weight:600;letter-spacing:0.06em;text-transform:uppercase;color:#64748b;margin-bottom:8px;">
                  One-Time Verification Code
                </div>
                <div style="font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:36px;font-weight:800;letter-spacing:0.22em;color:#0f172a;line-height:1.1;">
                  ${escapeHtml(spacedCode)}
                </div>
                <div style="font-size:12.5px;color:#475569;margin-top:10px;">
                  Valid for <strong>${ttl} minutes</strong> · Single use
                </div>
              </div>
              <p style="margin:0 0 12px 0;font-size:13px;line-height:1.55;color:#475569;">
                For your security, do not share this code with anyone. GOOtester staff will never ask you for this code.
              </p>
              <p style="margin:0;font-size:13px;line-height:1.55;color:#64748b;">
                ${escapeHtml(safetyNote)}
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding:16px 32px;background-color:#f8fafc;border-top:1px solid #f1f5f9;font-size:12px;color:#64748b;line-height:1.5;">
              <strong style="color:#0f172a;">GOOtester</strong> · Managed Google Play Closed Testing Operations<br />
              Need help? Reply to <a href="mailto:${escapeHtml(safeReplyTo)}" style="color:#166534;text-decoration:none;">${escapeHtml(safeReplyTo)}</a>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { subject, html, text };
}

/**
 * Delivers an authentication 6-digit OTP email via Cloudflare Email Sending (`env.EMAIL.send`)
 * and invokes `env.EMAIL_DELIVERY_HOOK` when present (for automated test suites).
 */
export async function sendAuthOtpEmail(
  env,
  {
    purpose,
    email,
    otpCode = "",
    token = "",
    expiresInMinutes = 10,
    recipientName = "",
    requestId = null,
    auditLogger = null
  }
) {
  const targetEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
  const normalizedOtp = String(otpCode || "").replace(/\D/g, "");
  let hookCalled = false;

  if (typeof env?.EMAIL_DELIVERY_HOOK === "function") {
    hookCalled = true;
    try {
      await env.EMAIL_DELIVERY_HOOK({
        purpose,
        email: targetEmail,
        otp_code: normalizedOtp || null,
        token: token || null,
        expires_in_minutes: expiresInMinutes,
        request_id: requestId
      });
    } catch (_) {
      // Never propagate test-hook errors to HTTP caller
    }
  }

  // Only send transactional email for OTP-bearing user email actions
  if (!targetEmail || !normalizedOtp || (purpose !== "verify_email" && purpose !== "reset_password")) {
    return { ok: true, provider: hookCalled ? "test_hook" : "skipped", messageId: null };
  }

  if (!env?.EMAIL || typeof env.EMAIL.send !== "function") {
    if (typeof auditLogger === "function") {
      try {
        await auditLogger(env, {
          actorType: "system",
          eventType: "auth.email_binding_missing",
          requestId,
          metadata: {
            purpose,
            recipient: redactEmail(targetEmail),
            hook_called: hookCalled
          },
          outcome: hookCalled ? "success" : "failed"
        });
      } catch (_) {
        // Ignore audit write failure in unit mocks
      }
    }
    return {
      ok: hookCalled,
      provider: hookCalled ? "test_hook" : "unconfigured",
      code: hookCalled ? null : "EMAIL_BINDING_UNAVAILABLE",
      messageId: null
    };
  }

  const { fromEmail, fromName, replyTo } = resolveEmailConfig(env);

  const { subject, html, text } = buildOtpEmailContent({
    purpose,
    otpCode: normalizedOtp,
    expiresInMinutes,
    recipientName,
    replyTo
  });

  try {
    const result = await env.EMAIL.send({
      from: { email: fromEmail, name: fromName },
      to: targetEmail,
      replyTo,
      subject,
      html,
      text
    });
    const messageId = result?.messageId || null;

    if (typeof auditLogger === "function") {
      try {
        await auditLogger(env, {
          actorType: "system",
          eventType: "auth.email_delivered",
          requestId,
          metadata: {
            purpose,
            provider: "cloudflare_email_sending",
            recipient: redactEmail(targetEmail),
            message_id: messageId
          },
          outcome: "success"
        });
      } catch (_) {
        // Non-fatal
      }
    }

    return { ok: true, provider: "cloudflare_email_sending", messageId };
  } catch (err) {
    const errorCode = typeof err?.code === "string" ? err.code : "EMAIL_SEND_FAILED";
    const errorMessage = redactString(err?.message || String(err || "Unknown email error"), 240);
    console.error("[email_service] Cloudflare Email Sending failed", {
      purpose,
      recipient: redactEmail(targetEmail),
      code: errorCode,
      message: errorMessage,
      requestId
    });

    if (typeof auditLogger === "function") {
      try {
        await auditLogger(env, {
          actorType: "system",
          eventType: "auth.email_delivery_failed",
          requestId,
          metadata: {
            purpose,
            provider: "cloudflare_email_sending",
            recipient: redactEmail(targetEmail),
            error_code: errorCode,
            error_message: errorMessage
          },
          outcome: "failed"
        });
      } catch (_) {
        // Non-fatal
      }
    }

    return {
      ok: false,
      provider: "cloudflare_email_sending",
      code: errorCode,
      message: errorMessage,
      messageId: null
    };
  }
}

function buildTransactionalEmailContent({
  subject,
  eyebrow = "GOOTESTER UPDATE",
  heading = "",
  greetingName = "",
  bodyLines = [],
  ctaLabel = "",
  ctaUrl = "",
  replyTo = DEFAULT_REPLY_TO
}) {
  const safeReplyTo =
    typeof replyTo === "string" && replyTo.includes("@") ? replyTo.trim() : DEFAULT_REPLY_TO;
  const cleanGreeting =
    typeof greetingName === "string" && greetingName.trim() ? greetingName.trim().slice(0, 80) : "";
  const greetingLine = cleanGreeting ? `Hi ${cleanGreeting},` : "Hi there,";
  const cleanEyebrow = String(eyebrow || "GOOTESTER UPDATE").trim().slice(0, 60);
  const cleanHeading = String(heading || subject || "GOOtester notification").trim().slice(0, 140);
  const lines = (Array.isArray(bodyLines) ? bodyLines : [bodyLines])
    .map((line) => String(line ?? "").trim())
    .filter(Boolean);
  const cleanCtaLabel = typeof ctaLabel === "string" ? ctaLabel.trim().slice(0, 80) : "";
  const hasCta = Boolean(cleanCtaLabel && ctaUrl);

  const textParts = [greetingLine, "", ...lines];
  if (hasCta) {
    textParts.push("", `${cleanCtaLabel}: ${ctaUrl}`);
  }
  textParts.push("", "— The GOOtester Team", `Support: ${safeReplyTo}`, "https://gootester.com");
  const text = textParts.join("\n");

  const bodyHtml = lines
    .map(
      (line) =>
        `<p style="margin:0 0 14px 0;font-size:15px;line-height:1.6;color:#334155;">${escapeHtml(line)}</p>`
    )
    .join("\n              ");

  const ctaHtml = hasCta
    ? `<div style="margin:22px 0 8px 0;">
                <a href="${escapeHtml(ctaUrl)}" style="display:inline-block;background-color:#166534;color:#ffffff;font-size:14px;font-weight:700;text-decoration:none;padding:12px 20px;border-radius:10px;">
                  ${escapeHtml(cleanCtaLabel)}
                </a>
              </div>`
    : "";

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background-color:#f6f5f0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#111827;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f6f5f0;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:560px;background-color:#ffffff;border:1px solid #e5e7eb;border-radius:16px;overflow:hidden;">
          <tr>
            <td style="padding:28px 32px 20px 32px;border-bottom:1px solid #f1f5f9;">
              <span style="display:inline-block;font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#166534;background-color:#dcfce7;padding:4px 10px;border-radius:999px;">
                ${escapeHtml(cleanEyebrow)}
              </span>
              <h1 style="margin:14px 0 0 0;font-size:22px;line-height:1.3;font-weight:800;color:#0f172a;letter-spacing:-0.02em;">
                ${escapeHtml(cleanHeading)}
              </h1>
            </td>
          </tr>
          <tr>
            <td style="padding:24px 32px 28px 32px;">
              <p style="margin:0 0 14px 0;font-size:15px;line-height:1.6;color:#334155;">
                ${escapeHtml(greetingLine)}
              </p>
              ${bodyHtml}
              ${ctaHtml}
            </td>
          </tr>
          <tr>
            <td style="padding:16px 32px;background-color:#f8fafc;border-top:1px solid #f1f5f9;font-size:12px;color:#64748b;line-height:1.5;">
              <strong style="color:#0f172a;">GOOtester</strong> · Managed Google Play Closed Testing Operations<br />
              Need help? Reply to <a href="mailto:${escapeHtml(safeReplyTo)}" style="color:#166534;text-decoration:none;">${escapeHtml(safeReplyTo)}</a>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { subject, html, text };
}

/**
 * Sends a general-purpose transactional notification email via Cloudflare Email Sending (`env.EMAIL.send`)
 * with clean HTML + plain-text bodies, `EMAIL_DELIVERY_HOOK` test support, and redacted audit telemetry.
 */
export async function sendTransactionalEmail(
  env,
  {
    to,
    subject,
    eyebrow = "GOOTESTER UPDATE",
    heading = "",
    greetingName = "",
    bodyLines = [],
    ctaLabel = "",
    ctaUrl = "",
    eventType = "transactional",
    requestId = null,
    auditLogger = null
  } = {}
) {
  const targetEmail = typeof to === "string" ? to.trim().toLowerCase() : "";
  const safeSubject = String(subject || "")
    .replace(/[\r\n]+/g, " ")
    .trim()
    .slice(0, 200);
  if (!targetEmail || !targetEmail.includes("@") || !safeSubject) {
    return {
      ok: false,
      provider: "validation",
      code: "INVALID_EMAIL_PAYLOAD",
      messageId: null
    };
  }

  const { fromEmail, fromName, replyTo } = resolveEmailConfig(env);
  const safeCtaUrl = sanitizeCtaUrl(ctaUrl, env);
  const { html, text } = buildTransactionalEmailContent({
    subject: safeSubject,
    eyebrow,
    heading: heading || safeSubject,
    greetingName,
    bodyLines,
    ctaLabel,
    ctaUrl: safeCtaUrl,
    replyTo
  });

  let hookCalled = false;
  if (typeof env?.EMAIL_DELIVERY_HOOK === "function") {
    hookCalled = true;
    try {
      await env.EMAIL_DELIVERY_HOOK({
        purpose: eventType || "transactional",
        event_type: eventType || "transactional",
        email: targetEmail,
        to: targetEmail,
        subject: safeSubject,
        eyebrow,
        heading: heading || safeSubject,
        cta_url: safeCtaUrl || null,
        text,
        request_id: requestId
      });
    } catch (_) {
      // Never propagate test-hook errors
    }
  }

  if (!env?.EMAIL || typeof env.EMAIL.send !== "function") {
    if (typeof auditLogger === "function") {
      try {
        await auditLogger(env, {
          actorType: "system",
          eventType: hookCalled ? "email.transactional_delivered" : "email.transactional_failed",
          requestId,
          metadata: {
            email_event_type: eventType || "transactional",
            provider: hookCalled ? "test_hook" : "unconfigured",
            recipient: redactEmail(targetEmail),
            hook_called: hookCalled
          },
          outcome: hookCalled ? "success" : "failed"
        });
      } catch (_) {
        // Non-fatal
      }
    }
    return {
      ok: hookCalled,
      provider: hookCalled ? "test_hook" : "unconfigured",
      code: hookCalled ? null : "EMAIL_BINDING_UNAVAILABLE",
      messageId: null
    };
  }

  try {
    const result = await env.EMAIL.send({
      from: { email: fromEmail, name: fromName },
      to: targetEmail,
      replyTo,
      subject: safeSubject,
      html,
      text
    });
    const messageId = result?.messageId || null;

    if (typeof auditLogger === "function") {
      try {
        await auditLogger(env, {
          actorType: "system",
          eventType: "email.transactional_delivered",
          requestId,
          metadata: {
            email_event_type: eventType || "transactional",
            provider: "cloudflare_email_sending",
            recipient: redactEmail(targetEmail),
            message_id: messageId
          },
          outcome: "success"
        });
      } catch (_) {
        // Non-fatal
      }
    }

    return { ok: true, provider: "cloudflare_email_sending", messageId };
  } catch (err) {
    const errorCode = typeof err?.code === "string" ? err.code : "EMAIL_SEND_FAILED";
    const errorMessage = redactString(err?.message || String(err || "Unknown email error"), 240);
    console.error("[email_service] Transactional email sending failed", {
      eventType,
      recipient: redactEmail(targetEmail),
      code: errorCode,
      message: errorMessage,
      requestId
    });

    if (typeof auditLogger === "function") {
      try {
        await auditLogger(env, {
          actorType: "system",
          eventType: "email.transactional_failed",
          requestId,
          metadata: {
            email_event_type: eventType || "transactional",
            provider: "cloudflare_email_sending",
            recipient: redactEmail(targetEmail),
            error_code: errorCode,
            error_message: errorMessage
          },
          outcome: "failed"
        });
      } catch (_) {
        // Non-fatal
      }
    }

    return {
      ok: false,
      provider: "cloudflare_email_sending",
      code: errorCode,
      message: errorMessage,
      messageId: null
    };
  }
}

/**
 * Sends a critical operations alert email to `env.OPS_ALERT_EMAIL` (when configured)
 * for high-priority events such as `review_required`, `GRANT_PENDING_REPAIR`,
 * `dead_letter`, or `blocked_shortfall`.
 */
export async function sendOpsAlertEmail(
  env,
  {
    title,
    detail = "",
    severity = "warning",
    category = "ops",
    href = "",
    requestId = null,
    auditLogger = null
  } = {}
) {
  const rawRecipients = typeof env?.OPS_ALERT_EMAIL === "string" ? env.OPS_ALERT_EMAIL.trim() : "";
  const recipients = rawRecipients
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter((e) => e && e.includes("@"));

  if (recipients.length === 0) {
    return { ok: true, skipped: true, provider: "unconfigured", messageId: null };
  }

  const normalizedSeverity = ["critical", "error", "warning", "info"].includes(
    String(severity || "").toLowerCase()
  )
    ? String(severity).toLowerCase()
    : "warning";
  const safeTitle = String(title || "Operations Alert")
    .replace(/[\r\n]+/g, " ")
    .trim()
    .slice(0, 140);
  const safeCategory = String(category || "ops").trim().slice(0, 60);
  const subject = `[GOOtester OPS · ${normalizedSeverity.toUpperCase()}] ${safeTitle}`;

  const detailLines = Array.isArray(detail)
    ? detail.map((d) => String(d ?? "").trim()).filter(Boolean)
    : String(detail || "")
        .split("\n")
        .map((d) => d.trim())
        .filter(Boolean);

  const bodyLines = [
    ...detailLines,
    `Category: ${safeCategory}`,
    `Severity: ${normalizedSeverity.toUpperCase()}`,
    ...(requestId ? [`Request ID: ${String(requestId).slice(0, 80)}`] : [])
  ];

  const adminOrigin = String(env?.ADMIN_ORIGIN || "https://admin.gootester.com").replace(/\/+$/, "");
  const resolvedHref =
    typeof href === "string" && href.trim()
      ? href.trim().startsWith("/")
        ? `${adminOrigin}${href.trim()}`
        : href.trim()
      : "";

  const results = [];
  for (const recipient of recipients) {
    const res = await sendTransactionalEmail(env, {
      to: recipient,
      subject,
      eyebrow: `OPS ALERT · ${normalizedSeverity.toUpperCase()}`,
      heading: safeTitle,
      greetingName: "Operations Team",
      bodyLines,
      ctaLabel: resolvedHref ? "Open Admin Console" : "",
      ctaUrl: resolvedHref,
      eventType: `ops_alert.${safeCategory}`,
      requestId,
      auditLogger
    });
    results.push(res);
  }

  const first = results[0] || { ok: false, provider: "unconfigured", messageId: null };
  return {
    ...first,
    ok: results.every((r) => r.ok),
    recipients_count: recipients.length
  };
}
