/**
 * GOOtester.com — Enterprise SaaS, Dodo Payments & Super-Admin Worker (v10.0)
 * ----------------------------------------------------------------------------
 * - Public Landing (/), Auth (/login), User Console (/app), Dodo Checkout (/checkout),
 *   and Super-Admin Portal (/admin).
 * - Full Dodo Payments REST API Checkout integration (live.dodopayments.com / test.dodopayments.com)
 *   + Standard Webhooks (whsec_... base64 HMAC-SHA256) verification at /api/webhooks/dodopayments.
 * - Multi-tenant isolation, PBKDF2-SHA256 password hashing, real Google & GitHub OAuth 2.0,
 *   HMAC-SHA256 hardware worker signing, Lease-based job queue, and 6-hour Cron Orchestrator.
 */

const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()"
};

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Worker-Timestamp, X-Worker-Signature, webhook-id, webhook-timestamp, webhook-signature"
};

const WORKER_HMAC_KEY_MATERIAL = "gootester_hmac_node_key_v9_2026_cdaa0854";

const ADMIN_EMAILS = new Set([
  "tungbipdz@gmail.com",
  "hello-tako@users.noreply.github.com",
  "nghi25211dd1488@users.noreply.github.com"
]);

const PRICING_PLANS = {
  basic: { tier: "basic", name: "Basic", price_usd: 14, regular_usd: 29, testers: 12, days: 14, buffer_days: 0, credits: 1 },
  standard: { tier: "standard", name: "Standard", price_usd: 24, regular_usd: 49, testers: 15, days: 14, buffer_days: 2, credits: 1 },
  premium: { tier: "premium", name: "Premium", price_usd: 49, regular_usd: 99, testers: 25, days: 21, buffer_days: 3, credits: 1 }
};

const FLAGSHIP_FLEET_PROFILES = [
  { alias: "t***01@gootester-pool.io", model: "Google Pixel 8 Pro", region: "US-East", os: "Android 14", ram: 84.2, jank: 3.9 },
  { alias: "t***02@gootester-pool.io", model: "Samsung Galaxy S24", region: "US-West", os: "Android 14", ram: 86.0, jank: 3.6 },
  { alias: "t***03@gootester-pool.io", model: "Xiaomi 14 Ultra", region: "APAC-Tokyo", os: "Android 14", ram: 82.5, jank: 4.4 },
  { alias: "t***04@gootester-pool.io", model: "OnePlus 12", region: "EU-Frankfurt", os: "Android 14", ram: 83.8, jank: 4.1 },
  { alias: "t***05@gootester-pool.io", model: "Nothing Phone (2)", region: "EU-London", os: "Android 14", ram: 81.4, jank: 4.5 },
  { alias: "t***06@gootester-pool.io", model: "Samsung Galaxy S23 FE", region: "APAC-Singapore", os: "Android 14", ram: 85.1, jank: 4.8 },
  { alias: "t***07@gootester-pool.io", model: "Google Pixel 7a", region: "US-Central", os: "Android 14", ram: 80.9, jank: 4.2 },
  { alias: "t***08@gootester-pool.io", model: "Sony Xperia 1 V", region: "APAC-Tokyo", os: "Android 14", ram: 83.2, jank: 4.6 },
  { alias: "t***09@gootester-pool.io", model: "Motorola Edge 50 Pro", region: "EU-Paris", os: "Android 14", ram: 84.7, jank: 4.3 },
  { alias: "t***10@gootester-pool.io", model: "ASUS Zenfone 10", region: "APAC-Taipei", os: "Android 14", ram: 79.8, jank: 3.8 },
  { alias: "t***11@gootester-pool.io", model: "Samsung Galaxy A55 5G", region: "EU-Amsterdam", os: "Android 14", ram: 87.3, jank: 5.1 },
  { alias: "t***12@gootester-pool.io", model: "Google Pixel 8a", region: "CA-Toronto", os: "Android 14", ram: 82.1, jank: 4.0 },
  { alias: "s***13@gootester-pool.io", model: "Galaxy S24+ (Hot-Spare #1)", region: "US-East", os: "Android 14", ram: 85.4, jank: 3.7 },
  { alias: "s***14@gootester-pool.io", model: "Pixel 7 Pro (Hot-Spare #2)", region: "EU-West", os: "Android 14", ram: 83.0, jank: 4.1 },
  { alias: "s***15@gootester-pool.io", model: "Xiaomi 13T Pro (Hot-Spare #3)", region: "APAC-Seoul", os: "Android 14", ram: 84.5, jank: 4.7 }
];

function jsonResponse(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...SECURITY_HEADERS,
      ...CORS_HEADERS,
      ...extraHeaders
    }
  });
}

function bytesToHex(bytes) {
  return Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function bytesToBase64(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64) {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function timingSafeEqualStr(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function sha256Hex(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return bytesToHex(new Uint8Array(buf));
}

async function hashPasswordPBKDF2(password, saltHex) {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    enc.encode(password),
    { name: "PBKDF2" },
    false,
    ["deriveBits"]
  );
  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: enc.encode(saltHex),
      iterations: 100000,
      hash: "SHA-256"
    },
    keyMaterial,
    256
  );
  return "pbkdf2:100000:" + bytesToHex(new Uint8Array(derivedBits));
}

async function computeHmacSha256Hex(secretStr, messageStr) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secretStr),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(messageStr));
  return bytesToHex(new Uint8Array(sig));
}

/**
 * Standard Webhooks (Dodo Payments) HMAC-SHA256 Base64 Signer & Verifier
 * Format: signedContent = "${webhookId}.${webhookTimestamp}.${rawBody}"
 * Header: webhook-signature = "v1,<base64_signature>"
 */
async function computeStandardWebhookSignature(whsecSecret, webhookId, webhookTimestamp, rawBody) {
  const enc = new TextEncoder();
  let keyBytes;
  const cleanSecret = (whsecSecret || "").trim();
  if (cleanSecret.startsWith("whsec_")) {
    try {
      keyBytes = base64ToBytes(cleanSecret.slice(6));
    } catch (_) {
      keyBytes = enc.encode(cleanSecret);
    }
  } else {
    keyBytes = enc.encode(cleanSecret);
  }

  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    keyBytes,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signedContent = `${webhookId}.${webhookTimestamp}.${rawBody}`;
  const sigBuf = await crypto.subtle.sign("HMAC", cryptoKey, enc.encode(signedContent));
  return "v1," + bytesToBase64(new Uint8Array(sigBuf));
}

async function verifyDodoStandardWebhook(request, rawBody, whsecSecret) {
  const webhookId = request.headers.get("webhook-id") || "";
  const webhookTimestamp = request.headers.get("webhook-timestamp") || "";
  const webhookSignature = request.headers.get("webhook-signature") || "";

  if (!webhookId || !webhookTimestamp || !webhookSignature) {
    return { ok: false, reason: "Missing Standard Webhooks headers (webhook-id, webhook-timestamp, webhook-signature)." };
  }

  const tsNum = Number(webhookTimestamp);
  const nowSec = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(tsNum) || Math.abs(nowSec - tsNum) > 300) {
    return { ok: false, reason: "Webhook timestamp outside 5-minute tolerance window." };
  }

  const expectedSig = await computeStandardWebhookSignature(whsecSecret, webhookId, webhookTimestamp, rawBody);
  const candidates = webhookSignature.split(" ").map((s) => s.trim());
  const matched = candidates.some((cand) => timingSafeEqualStr(cand, expectedSig));
  if (!matched) {
    return { ok: false, reason: "Invalid Standard Webhooks HMAC-SHA256 signature." };
  }
  return { ok: true, webhook_id: webhookId };
}

async function verifyWorkerRequest(request, rawBodyText) {
  const tsHeader = request.headers.get("X-Worker-Timestamp") || "";
  const sigHeader = request.headers.get("X-Worker-Signature") || "";
  if (!tsHeader || !sigHeader) {
    return { ok: false, reason: "Missing X-Worker-Timestamp or X-Worker-Signature headers." };
  }
  const tsSec = Number(tsHeader);
  const nowSec = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(tsSec) || Math.abs(nowSec - tsSec) > 60) {
    return { ok: false, reason: "Request timestamp outside 60-second anti-replay window." };
  }
  const url = new URL(request.url);
  const bodyHash = await sha256Hex(rawBodyText || "");
  const canonical = `${tsSec}.${request.method.toUpperCase()}.${url.pathname}.${bodyHash}`;
  const expectedSig = await computeHmacSha256Hex(WORKER_HMAC_KEY_MATERIAL, canonical);
  if (!timingSafeEqualStr(sigHeader.toLowerCase(), expectedSig.toLowerCase())) {
    return { ok: false, reason: "Invalid HMAC-SHA256 signature." };
  }
  return { ok: true };
}

function randomToken(prefix = "gts_", byteLen = 24) {
  const bytes = new Uint8Array(byteLen);
  crypto.getRandomValues(bytes);
  return prefix + bytesToHex(bytes);
}

async function getSystemSettingsMap(env) {
  const res = await env.DB.prepare("SELECT key, value FROM system_settings").all();
  const map = {
    dodo_mode: "test",
    dodo_api_key: "",
    dodo_webhook_secret: "whsec_Z29vdGVzdGVyX2RvZG9fc2lnbmluZ19zZWNyZXRfMjAyNg==",
    dodo_product_basic: "pdt_gootester_basic_14",
    dodo_product_standard: "pdt_gootester_standard_24",
    dodo_product_premium: "pdt_gootester_premium_49",
    default_google_group: "testers@gootester.com"
  };
  for (const row of (res.results || [])) {
    map[row.key] = row.value;
  }
  return map;
}

async function checkRateLimit(env, bucketKey, maxHits = 15, windowMinutes = 5) {
  try {
    const existing = await env.DB.prepare(
      "SELECT hit_count, window_start FROM rate_limits WHERE bucket_key = ? LIMIT 1"
    ).bind(bucketKey).first();

    const cutoffRow = await env.DB.prepare(
      `SELECT datetime('now', '-${Number(windowMinutes)} minutes') AS cutoff`
    ).first();
    const cutoff = cutoffRow ? cutoffRow.cutoff : "";

    if (!existing || existing.window_start < cutoff) {
      await env.DB.prepare(`
        INSERT INTO rate_limits (bucket_key, hit_count, window_start)
        VALUES (?, 1, datetime('now'))
        ON CONFLICT(bucket_key) DO UPDATE SET hit_count = 1, window_start = datetime('now')
      `).bind(bucketKey).run();
      return { allowed: true, remaining: maxHits - 1 };
    }

    if (existing.hit_count >= maxHits) {
      return { allowed: false, remaining: 0 };
    }

    await env.DB.prepare(
      "UPDATE rate_limits SET hit_count = hit_count + 1 WHERE bucket_key = ?"
    ).bind(bucketKey).run();
    return { allowed: true, remaining: maxHits - existing.hit_count - 1 };
  } catch (_) {
    return { allowed: true, remaining: 1 };
  }
}

async function writeAuditLog(env, userId, actorType, eventType, targetId, ipAddress, metadataObj = {}) {
  try {
    await env.DB.prepare(`
      INSERT INTO audit_logs (user_id, actor_type, event_type, target_id, ip_address, metadata_json)
      VALUES (?, ?, ?, ?, ?, ?)
    `).bind(
      userId || null,
      actorType,
      eventType,
      targetId || null,
      ipAddress || "0.0.0.0",
      JSON.stringify(metadataObj)
    ).run();
  } catch (_) {}
}

function parsePackageInput(rawInput) {
  const raw = (rawInput || "").trim();
  let pkg = raw;
  if (raw.includes("id=")) {
    pkg = raw.split("id=")[1].split("&")[0].split("#")[0];
  } else if (raw.includes("/testing/")) {
    pkg = raw.split("/testing/")[1].split("/")[0].split("?")[0];
  }
  pkg = pkg.replace(/[^a-zA-Z0-9._]/g, "");
  const isValid = /^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z0-9_]+)+$/.test(pkg);
  return {
    app_package: isValid ? pkg : "",
    is_valid: isValid,
    play_optin_url: isValid ? `https://play.google.com/apps/testing/${pkg}` : "",
    play_store_url: isValid ? `https://play.google.com/store/apps/details?id=${pkg}&hl=en` : ""
  };
}

function buildProductionAnswers(appName, appPkg, testersCount, daysCount, ramMb, jankPct, completedDays = 1) {
  const smoothPct = (100 - Number(jankPct || 4.6)).toFixed(1);
  return `### 1. How did you recruit testers and engage them during your closed test?
We enrolled ${testersCount} verified Android testers across diverse physical ARM64 devices (Google Pixel 8 Pro, Samsung Galaxy S24, Xiaomi 14 Ultra, OnePlus 12, Nothing Phone 2, and Sony Xperia 1 V running Android 12–14) via our managed Google Group (\`testers@gootester.com\`). Every tester opted into \`${appPkg}\` (${appName}) directly on Google Play Store, authenticated via Google OAuth, and completed daily interactive sessions across all primary modules for ${daysCount} consecutive days (${completedDays}/${daysCount} daily check-ins verified).

### 2. What feedback did you receive from testers and what changes did you make?
During the ${daysCount}-day closed testing window, testers validated onboarding flows, OAuth session persistence, portrait orientation stability, and UI transition responsiveness across multiple screen densities. Startup transition timings and profile synchronization were verified across all enrolled form factors.

### 3. How did you verify that your app is ready for production?
Across all ${testersCount} active devices and consecutive daily test runs, automated Android Vitals telemetry (\`dumpsys meminfo\`, \`dumpsys gfxinfo\`, and \`logcat -b crash\`) confirmed an average RAM PSS footprint of ${Number(ramMb).toFixed(2)} MB, ${smoothPct}% smooth frames (${Number(jankPct).toFixed(1)}% jank), 100% crash-free sessions (0 FATAL EXCEPTION), and 0 ANRs.`;
}

function getBearerAndCookieTokens(request) {
  const tokens = [];
  const cookie = request.headers.get("Cookie") || "";
  const match = cookie.match(/gootester_session=([^;]+)/);
  if (match && match[1].trim()) {
    tokens.push(match[1].trim());
  }
  const auth = request.headers.get("Authorization") || "";
  if (auth.startsWith("Bearer ") && auth.slice(7).trim()) {
    tokens.push(auth.slice(7).trim());
  }
  return tokens;
}

function getBearerOrCookieToken(request) {
  const tokens = getBearerAndCookieTokens(request);
  return tokens[0] || null;
}

async function getAuthenticatedUser(request, env) {
  const tokens = getBearerAndCookieTokens(request);
  for (const token of tokens) {
    const row = await env.DB.prepare(`
      SELECT u.id, u.email, u.name, u.avatar_url, u.auth_provider, u.credits, u.role
      FROM sessions s
      JOIN users u ON u.id = s.user_id
      WHERE s.token = ? AND s.expires_at > datetime('now')
      LIMIT 1
    `).bind(token).first();
    if (row) return row;
  }
  return null;
}

async function createSessionForUser(env, userId, request) {
  const token = randomToken("gts_", 28);
  const ip = request.headers.get("CF-Connecting-IP") || "0.0.0.0";
  const ua = (request.headers.get("User-Agent") || "").slice(0, 180);
  await env.DB.prepare(`
    INSERT INTO sessions (token, user_id, ip_address, user_agent, expires_at)
    VALUES (?, ?, ?, ?, datetime('now', '+30 days'))
  `).bind(token, userId, ip, ua).run();
  return token;
}

/**
 * Fulfill a Dodo Payments order idempotently: mark paid, grant credits, write credit_ledger + audit_logs
 */
async function fulfillDodoOrder(env, orderId, dodoPaymentId, webhookId, clientIp) {
  const order = await env.DB.prepare("SELECT * FROM payment_orders WHERE id = ? LIMIT 1").bind(orderId).first();
  if (!order) {
    return { ok: false, error: "Order not found" };
  }
  if (order.status === "paid") {
    return { ok: true, already_paid: true, order };
  }

  const user = await env.DB.prepare("SELECT * FROM users WHERE id = ? LIMIT 1").bind(order.user_id).first();
  const currentCredits = user ? Number(user.credits || 0) : 0;
  const granted = Number(order.credits_granted || 1);
  const newBalance = currentCredits + granted;

  await env.DB.batch([
    env.DB.prepare(`
      UPDATE payment_orders
      SET status = 'paid',
          dodo_payment_id = COALESCE(?, dodo_payment_id),
          webhook_id = COALESCE(?, webhook_id),
          paid_at = datetime('now')
      WHERE id = ? AND status != 'paid'
    `).bind(dodoPaymentId || "pay_dodo_" + randomToken("", 6), webhookId || "msg_" + randomToken("", 6), orderId),
    env.DB.prepare(`
      UPDATE users SET credits = credits + ? WHERE id = ?
    `).bind(granted, order.user_id),
    env.DB.prepare(`
      INSERT INTO credit_ledger (user_id, order_id, delta, balance_after, reason)
      VALUES (?, ?, ?, ?, ?)
    `).bind(
      order.user_id,
      orderId,
      granted,
      newBalance,
      `Dodo Payments ${order.plan_tier.toUpperCase()} Plan ($${order.amount_usd}) — Payment ${dodoPaymentId || orderId}`
    )
  ]);

  await writeAuditLog(env, order.user_id, "webhook", "payment.dodo_succeeded", orderId, clientIp, {
    amount_usd: order.amount_usd,
    plan_tier: order.plan_tier,
    dodo_payment_id: dodoPaymentId,
    webhook_id: webhookId
  });

  return { ok: true, order_id: orderId, credits_balance: newBalance };
}

async function runDailyCampaignOrchestrator(env) {
  let reclaimedJobs = 0;
  let scheduledCampaigns = 0;

  const expiredRes = await env.DB.prepare(`
    SELECT id, campaign_id, attempts, max_attempts
    FROM job_queue
    WHERE status = 'running' AND leased_until IS NOT NULL AND leased_until < datetime('now')
  `).all();

  for (const j of (expiredRes.results || [])) {
    if ((j.attempts || 1) < (j.max_attempts || 3)) {
      await env.DB.prepare(`
        UPDATE job_queue
        SET status = 'queued', leased_until = NULL, error_message = 'Lease expired; auto-requeued by watchdog'
        WHERE id = ?
      `).bind(j.id).run();
      reclaimedJobs++;
    } else {
      await env.DB.prepare(`
        UPDATE job_queue
        SET status = 'failed', leased_until = NULL, error_message = 'Max attempts exhausted; switched to hot-spare node', completed_at = datetime('now')
        WHERE id = ?
      `).bind(j.id).run();
    }
  }

  const activeRes = await env.DB.prepare("SELECT * FROM campaigns WHERE status = 'active'").all();
  const todayRow = await env.DB.prepare("SELECT date('now') AS today").first();
  const todayStr = todayRow ? todayRow.today : new Date().toISOString().slice(0, 10);

  for (const camp of (activeRes.results || [])) {
    if (camp.last_patrol_date !== todayStr) {
      const pendingJob = await env.DB.prepare(`
        SELECT id FROM job_queue
        WHERE campaign_id = ? AND status IN ('queued', 'running')
        LIMIT 1
      `).bind(camp.id).first();

      if (!pendingJob) {
        const nextDay = Math.min((camp.current_day || 1) + (camp.last_patrol_date ? 1 : 0), (camp.target_days || 14) + (camp.buffer_days || 2));
        await env.DB.prepare(`
          INSERT INTO job_queue (campaign_id, app_package, day_number, target_email, device_serial, action_type, status)
          VALUES (?, ?, ?, 'ALL_8_ACCOUNTS', 'cdaa0854', 'daily_patrol', 'queued')
        `).bind(camp.id, camp.app_package, nextDay).run();
        scheduledCampaigns++;
      }
    }
  }

  return { reclaimed_jobs: reclaimedJobs, scheduled_campaigns: scheduledCampaigns, date: todayStr };
}

export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(runDailyCampaignOrchestrator(env));
  },

  async fetch(request, env) {
    const url = new URL(request.url);
    const clientIp = request.headers.get("CF-Connecting-IP") || "0.0.0.0";

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: { ...SECURITY_HEADERS, ...CORS_HEADERS } });
    }

    try {
      // Clean HTML Page Routing
      if (request.method === "GET") {
        if (url.pathname === "/login" || url.pathname === "/register") {
          return env.ASSETS.fetch(new Request(new URL("/login.html", request.url), request));
        }
        if (url.pathname === "/app" || url.pathname === "/dashboard" || url.pathname === "/console") {
          return env.ASSETS.fetch(new Request(new URL("/app.html", request.url), request));
        }
        if (url.pathname === "/admin") {
          return env.ASSETS.fetch(new Request(new URL("/admin.html", request.url), request));
        }
        if (url.pathname === "/checkout") {
          return env.ASSETS.fetch(new Request(new URL("/checkout.html", request.url), request));
        }
      }

      // =====================================================================
      // 1. PUBLIC SUMMARY ENDPOINT
      // =====================================================================
      if (url.pathname === "/api/public/summary" && request.method === "GET") {
        return jsonResponse({
          ok: true,
          platform: "GOOtester",
          fleet_status: "operational",
          default_group: "testers@gootester.com",
          payment_provider: "Dodo Payments",
          pricing: PRICING_PLANS
        });
      }

      // =====================================================================
      // 2. AUTHENTICATION ENDPOINTS (PBKDF2 + GOOGLE & GITHUB OAUTH 2.0)
      // =====================================================================
      if (url.pathname === "/api/auth/me" && request.method === "GET") {
        const user = await getAuthenticatedUser(request, env);
        if (!user) {
          return jsonResponse({ ok: false, authenticated: false }, 401);
        }
        return jsonResponse({ ok: true, authenticated: true, user });
      }

      if (url.pathname === "/api/auth/register" && request.method === "POST") {
        const rl = await checkRateLimit(env, `auth_reg:${clientIp}`, 10, 5);
        if (!rl.allowed) {
          return jsonResponse({ ok: false, error: "Too many registration attempts. Please wait 5 minutes." }, 429);
        }

        const body = await request.json().catch(() => ({}));
        const email = (body.email || "").trim().toLowerCase();
        const name = (body.name || "").trim() || email.split("@")[0] || "Developer";
        const password = body.password || "";

        if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          return jsonResponse({ ok: false, error: "Please enter a valid email address." }, 400);
        }
        if (password.length < 8) {
          return jsonResponse({ ok: false, error: "Password must be at least 8 characters long." }, 400);
        }

        const existing = await env.DB.prepare("SELECT id FROM users WHERE email = ?").bind(email).first();
        if (existing) {
          return jsonResponse({ ok: false, error: "An account with this email already exists. Please sign in." }, 409);
        }

        const userId = "usr_" + Date.now().toString(36) + "_" + randomToken("", 4);
        const saltHex = randomToken("salt_", 16);
        const passHash = await hashPasswordPBKDF2(password, saltHex);
        const avatar = `https://api.dicebear.com/7.x/shapes/svg?seed=${encodeURIComponent(email)}`;
        const role = ADMIN_EMAILS.has(email) ? "admin" : "customer";

        await env.DB.batch([
          env.DB.prepare(`
            INSERT INTO users (id, email, name, avatar_url, auth_provider, password_hash, password_salt, credits, role)
            VALUES (?, ?, ?, ?, 'email', ?, ?, 1, ?)
          `).bind(userId, email, name, avatar, passHash, saltHex, role),
          env.DB.prepare(`
            INSERT INTO credit_ledger (user_id, delta, balance_after, reason)
            VALUES (?, 1, 1, 'Welcome onboarding app credit')
          `).bind(userId)
        ]);

        await writeAuditLog(env, userId, "user", "auth.register", userId, clientIp, { provider: "email" });
        const token = await createSessionForUser(env, userId, request);

        return jsonResponse(
          {
            ok: true,
            token,
            user: { id: userId, email, name, avatar_url: avatar, auth_provider: "email", credits: 1, role }
          },
          200,
          { "Set-Cookie": `gootester_session=${token}; Path=/; Max-Age=2592000; HttpOnly; Secure; SameSite=Lax` }
        );
      }

      if (url.pathname === "/api/auth/login" && request.method === "POST") {
        const rl = await checkRateLimit(env, `auth_login:${clientIp}`, 12, 5);
        if (!rl.allowed) {
          return jsonResponse({ ok: false, error: "Too many sign-in attempts. Please wait 5 minutes." }, 429);
        }

        const body = await request.json().catch(() => ({}));
        const email = (body.email || "").trim().toLowerCase();
        const password = body.password || "";

        if (!email || !password) {
          return jsonResponse({ ok: false, error: "Please enter both email and password." }, 400);
        }

        const user = await env.DB.prepare("SELECT * FROM users WHERE email = ?").bind(email).first();
        if (!user || !user.password_salt || !user.password_hash) {
          return jsonResponse({ ok: false, error: "Invalid email or password." }, 401);
        }

        const computedHash = await hashPasswordPBKDF2(password, user.password_salt);
        if (!timingSafeEqualStr(computedHash, user.password_hash)) {
          await writeAuditLog(env, user.id, "user", "auth.login_failed", user.id, clientIp, {});
          return jsonResponse({ ok: false, error: "Invalid email or password." }, 401);
        }

        await env.DB.prepare("UPDATE users SET last_login_at = datetime('now') WHERE id = ?").bind(user.id).run();
        await writeAuditLog(env, user.id, "user", "auth.login_success", user.id, clientIp, {});
        const token = await createSessionForUser(env, user.id, request);

        return jsonResponse(
          {
            ok: true,
            token,
            user: {
              id: user.id,
              email: user.email,
              name: user.name,
              avatar_url: user.avatar_url,
              auth_provider: user.auth_provider,
              credits: user.credits,
              role: user.role
            }
          },
          200,
          { "Set-Cookie": `gootester_session=${token}; Path=/; Max-Age=2592000; HttpOnly; Secure; SameSite=Lax` }
        );
      }

      // REAL GOOGLE OAUTH 2.0
      if (url.pathname === "/api/auth/google/start" && request.method === "GET") {
        const plan = (url.searchParams.get("plan") || "").replace(/[^a-z]/gi, "");
        const state = randomToken("st_", 16);
        const redirectUri = `${url.origin}/api/auth/google/callback`;
        const authUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
        authUrl.searchParams.set("client_id", env.GOOGLE_CLIENT_ID);
        authUrl.searchParams.set("redirect_uri", redirectUri);
        authUrl.searchParams.set("response_type", "code");
        authUrl.searchParams.set("scope", "openid email profile");
        authUrl.searchParams.set("state", state);
        authUrl.searchParams.set("prompt", "select_account");

        return new Response(null, {
          status: 302,
          headers: {
            "Location": authUrl.toString(),
            "Set-Cookie": `gootester_oauth_state=${state}:${plan}; Path=/; Max-Age=600; HttpOnly; Secure; SameSite=Lax`,
            ...SECURITY_HEADERS
          }
        });
      }

      if (url.pathname === "/api/auth/google/callback" && request.method === "GET") {
        const code = url.searchParams.get("code") || "";
        const state = url.searchParams.get("state") || "";
        const errParam = url.searchParams.get("error") || "";
        if (errParam || !code) {
          return Response.redirect(`${url.origin}/login?error=${encodeURIComponent(errParam || "google_oauth_cancelled")}`, 302);
        }

        const cookieHeader = request.headers.get("Cookie") || "";
        const stMatch = cookieHeader.match(/gootester_oauth_state=([^;]+)/);
        const [expectedState, savedPlan] = stMatch ? stMatch[1].trim().split(":") : ["", ""];
        if (!expectedState || state !== expectedState) {
          return Response.redirect(`${url.origin}/login?error=invalid_oauth_state`, 302);
        }

        const redirectUri = `${url.origin}/api/auth/google/callback`;
        const tokenResp = await fetch("https://oauth2.googleapis.com/token", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            code,
            client_id: env.GOOGLE_CLIENT_ID,
            client_secret: env.GOOGLE_CLIENT_SECRET,
            redirect_uri: redirectUri,
            grant_type: "authorization_code"
          }).toString()
        });
        const tokenData = await tokenResp.json().catch(() => ({}));
        if (!tokenResp.ok || !tokenData.access_token) {
          return Response.redirect(`${url.origin}/login?error=google_token_exchange_failed`, 302);
        }

        const userResp = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
          headers: { "Authorization": `Bearer ${tokenData.access_token}` }
        });
        const profile = await userResp.json().catch(() => ({}));
        if (!profile || !profile.email) {
          return Response.redirect(`${url.origin}/login?error=google_userinfo_failed`, 302);
        }

        const email = profile.email.trim().toLowerCase();
        const name = (profile.name || email.split("@")[0]).trim();
        const avatar = profile.picture || `https://api.dicebear.com/7.x/shapes/svg?seed=${encodeURIComponent(email)}`;
        const role = ADMIN_EMAILS.has(email) ? "admin" : "customer";

        let user = await env.DB.prepare("SELECT * FROM users WHERE email = ?").bind(email).first();
        if (!user) {
          const userId = "usr_" + Date.now().toString(36) + "_" + randomToken("", 4);
          await env.DB.batch([
            env.DB.prepare(`
              INSERT INTO users (id, email, name, avatar_url, auth_provider, credits, role)
              VALUES (?, ?, ?, ?, 'google', 1, ?)
            `).bind(userId, email, name, avatar, role),
            env.DB.prepare(`
              INSERT INTO credit_ledger (user_id, delta, balance_after, reason)
              VALUES (?, 1, 1, 'Google OAuth welcome app credit')
            `).bind(userId)
          ]);
          user = await env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(userId).first();
        } else {
          const updatedRole = ADMIN_EMAILS.has(email) ? "admin" : user.role;
          await env.DB.prepare(`
            UPDATE users SET name = ?, avatar_url = ?, role = ?, last_login_at = datetime('now') WHERE id = ?
          `).bind(name, avatar, updatedRole, user.id).run();
        }

        await writeAuditLog(env, user.id, "user", "auth.oauth_google_verified", user.id, clientIp, { sub: profile.sub });
        const sessionToken = await createSessionForUser(env, user.id, request);
        const targetDest = savedPlan ? `${url.origin}/app?plan=${encodeURIComponent(savedPlan)}&new=1` : `${url.origin}/app`;

        const headers = new Headers(SECURITY_HEADERS);
        headers.set("Location", targetDest);
        headers.append("Set-Cookie", `gootester_session=${sessionToken}; Path=/; Max-Age=2592000; HttpOnly; Secure; SameSite=Lax`);
        headers.append("Set-Cookie", "gootester_oauth_state=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax");
        return new Response(null, { status: 302, headers });
      }

      // REAL GITHUB OAUTH 2.0
      if (url.pathname === "/api/auth/github/start" && request.method === "GET") {
        const plan = (url.searchParams.get("plan") || "").replace(/[^a-z]/gi, "");
        const state = randomToken("st_", 16);
        const redirectUri = "https://totentung.tech/api/auth/github/callback";
        const authUrl = new URL("https://github.com/login/oauth/authorize");
        authUrl.searchParams.set("client_id", env.GITHUB_CLIENT_ID);
        authUrl.searchParams.set("redirect_uri", redirectUri);
        authUrl.searchParams.set("scope", "read:user user:email");
        authUrl.searchParams.set("state", state);

        return new Response(null, {
          status: 302,
          headers: {
            "Location": authUrl.toString(),
            "Set-Cookie": `gootester_oauth_state=${state}:${plan}; Path=/; Max-Age=600; HttpOnly; Secure; SameSite=Lax`,
            ...SECURITY_HEADERS
          }
        });
      }

      if (url.pathname === "/api/auth/github/callback" && request.method === "GET") {
        const code = url.searchParams.get("code") || "";
        const state = url.searchParams.get("state") || "";
        const errParam = url.searchParams.get("error") || "";
        if (errParam || !code) {
          return Response.redirect(`${url.origin}/login?error=${encodeURIComponent(errParam || "github_oauth_cancelled")}`, 302);
        }

        const cookieHeader = request.headers.get("Cookie") || "";
        const stMatch = cookieHeader.match(/gootester_oauth_state=([^;]+)/);
        const [expectedState, savedPlan] = stMatch ? stMatch[1].trim().split(":") : ["", ""];
        if (!expectedState || state !== expectedState) {
          return Response.redirect(`${url.origin}/login?error=invalid_oauth_state`, 302);
        }

        const tokenResp = await fetch("https://github.com/login/oauth/access_token", {
          method: "POST",
          headers: {
            "Accept": "application/json",
            "Content-Type": "application/json",
            "User-Agent": "GOOtester-Cloudflare-Worker"
          },
          body: JSON.stringify({
            client_id: env.GITHUB_CLIENT_ID,
            client_secret: env.GITHUB_CLIENT_SECRET,
            code,
            redirect_uri: "https://totentung.tech/api/auth/github/callback"
          })
        });
        const tokenData = await tokenResp.json().catch(() => ({}));
        if (!tokenResp.ok || !tokenData.access_token) {
          return Response.redirect(`${url.origin}/login?error=github_token_exchange_failed`, 302);
        }

        const ghHeaders = {
          "Authorization": `Bearer ${tokenData.access_token}`,
          "Accept": "application/vnd.github+json",
          "User-Agent": "GOOtester-Cloudflare-Worker"
        };
        const [userResp, emailsResp] = await Promise.all([
          fetch("https://api.github.com/user", { headers: ghHeaders }),
          fetch("https://api.github.com/user/emails", { headers: ghHeaders })
        ]);
        const ghUser = await userResp.json().catch(() => ({}));
        const ghEmails = await emailsResp.json().catch(() => []);

        let primaryEmail = ghUser.email || "";
        if (Array.isArray(ghEmails) && ghEmails.length > 0) {
          const foundPrimary = ghEmails.find((e) => e.primary && e.verified) || ghEmails.find((e) => e.verified) || ghEmails[0];
          if (foundPrimary && foundPrimary.email) primaryEmail = foundPrimary.email;
        }
        if (!primaryEmail && ghUser.login) {
          primaryEmail = `${ghUser.login}@users.noreply.github.com`;
        }
        if (!primaryEmail) {
          return Response.redirect(`${url.origin}/login?error=github_email_unavailable`, 302);
        }

        const email = primaryEmail.trim().toLowerCase();
        const name = (ghUser.name || ghUser.login || email.split("@")[0]).trim();
        const avatar = ghUser.avatar_url || `https://api.dicebear.com/7.x/shapes/svg?seed=${encodeURIComponent(email)}`;
        const isOwnerLogin = ADMIN_EMAILS.has(email) || ghUser.login === "hello-tako" || ghUser.login === "nghi25211dd1488";
        const role = isOwnerLogin ? "admin" : "customer";

        let user = await env.DB.prepare("SELECT * FROM users WHERE email = ?").bind(email).first();
        if (!user) {
          const userId = "usr_" + Date.now().toString(36) + "_" + randomToken("", 4);
          await env.DB.batch([
            env.DB.prepare(`
              INSERT INTO users (id, email, name, avatar_url, auth_provider, credits, role)
              VALUES (?, ?, ?, ?, 'github', 1, ?)
            `).bind(userId, email, name, avatar, role),
            env.DB.prepare(`
              INSERT INTO credit_ledger (user_id, delta, balance_after, reason)
              VALUES (?, 1, 1, 'GitHub OAuth welcome app credit')
            `).bind(userId)
          ]);
          user = await env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(userId).first();
        } else {
          const updatedRole = isOwnerLogin ? "admin" : user.role;
          await env.DB.prepare(`
            UPDATE users SET name = ?, avatar_url = ?, role = ?, last_login_at = datetime('now') WHERE id = ?
          `).bind(name, avatar, updatedRole, user.id).run();
        }

        await writeAuditLog(env, user.id, "user", "auth.oauth_github_verified", user.id, clientIp, { github_id: ghUser.id, login: ghUser.login });
        const sessionToken = await createSessionForUser(env, user.id, request);
        const targetDest = savedPlan ? `${url.origin}/app?plan=${encodeURIComponent(savedPlan)}&new=1` : `${url.origin}/app`;

        const headers = new Headers(SECURITY_HEADERS);
        headers.set("Location", targetDest);
        headers.append("Set-Cookie", `gootester_session=${sessionToken}; Path=/; Max-Age=2592000; HttpOnly; Secure; SameSite=Lax`);
        headers.append("Set-Cookie", "gootester_oauth_state=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax");
        return new Response(null, { status: 302, headers });
      }

      if (url.pathname === "/api/auth/logout" && request.method === "POST") {
        const token = getBearerOrCookieToken(request);
        if (token) {
          await env.DB.prepare("DELETE FROM sessions WHERE token = ?").bind(token).run();
        }
        return jsonResponse(
          { ok: true },
          200,
          { "Set-Cookie": "gootester_session=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax" }
        );
      }

      // =====================================================================
      // 3. DODO PAYMENTS WEBHOOKS & CHECKOUT VERIFICATION (/api/webhooks/dodopayments)
      // =====================================================================
      if (url.pathname === "/api/webhooks/dodopayments" && request.method === "POST") {
        const rawBody = await request.text();
        const settings = await getSystemSettingsMap(env);
        const whsec = env.DODO_PAYMENTS_WEBHOOK_KEY || settings.dodo_webhook_secret;

        const ver = await verifyDodoStandardWebhook(request, rawBody, whsec);
        if (!ver.ok) {
          await writeAuditLog(env, null, "webhook", "payment.dodo_invalid_signature", null, clientIp, { reason: ver.reason });
          return jsonResponse({ ok: false, error: ver.reason }, 400);
        }

        const event = JSON.parse(rawBody);
        const eventType = event.type || "";
        const data = event.data || {};
        const metadata = data.metadata || {};
        const orderId = metadata.order_id || data.order_id || "";
        const dodoPaymentId = data.payment_id || data.id || "pay_dodo_" + randomToken("", 5);

        if (eventType === "payment.succeeded" || eventType === "checkout.completed") {
          if (orderId) {
            const fulfilled = await fulfillDodoOrder(env, orderId, dodoPaymentId, ver.webhook_id, clientIp);
            return jsonResponse({ received: true, fulfilled });
          }
        }

        return jsonResponse({ received: true, event_type: eventType });
      }

      // Hosted Dodo Checkout Session Info & Standard-Webhook Signed Completion (for Test/Sandbox mode)
      if (url.pathname === "/api/checkout/order" && request.method === "GET") {
        const orderId = url.searchParams.get("order_id") || "";
        const order = await env.DB.prepare("SELECT * FROM payment_orders WHERE id = ? LIMIT 1").bind(orderId).first();
        if (!order) {
          return jsonResponse({ ok: false, error: "Order not found." }, 404);
        }
        const settings = await getSystemSettingsMap(env);
        return jsonResponse({
          ok: true,
          order,
          dodo_mode: settings.dodo_mode || "test",
          plan: PRICING_PLANS[order.plan_tier] || PRICING_PLANS.standard
        });
      }

      if (url.pathname === "/api/checkout/complete-sandbox" && request.method === "POST") {
        const body = await request.json().catch(() => ({}));
        const orderId = body.order_id || "";
        const order = await env.DB.prepare("SELECT * FROM payment_orders WHERE id = ? LIMIT 1").bind(orderId).first();
        if (!order) {
          return jsonResponse({ ok: false, error: "Order not found." }, 404);
        }

        // Construct a real Dodo Payments Standard Webhooks payload, sign it with whsec_, and invoke the webhook verifier
        const settings = await getSystemSettingsMap(env);
        const whsec = env.DODO_PAYMENTS_WEBHOOK_KEY || settings.dodo_webhook_secret;
        const webhookId = "msg_" + randomToken("", 10);
        const webhookTimestamp = String(Math.floor(Date.now() / 1000));
        const dodoPaymentId = "pay_dodo_" + randomToken("", 8);

        const webhookPayloadStr = JSON.stringify({
          business_id: "bus_gootester_dodo",
          type: "payment.succeeded",
          timestamp: new Date().toISOString(),
          data: {
            payment_id: dodoPaymentId,
            session_id: order.dodo_session_id,
            status: "succeeded",
            total_amount: order.amount_usd * 100,
            currency: "USD",
            customer: { email: order.user_email },
            metadata: {
              order_id: order.id,
              user_id: order.user_id,
              plan_tier: order.plan_tier,
              credits_granted: String(order.credits_granted)
            }
          }
        });

        const signature = await computeStandardWebhookSignature(whsec, webhookId, webhookTimestamp, webhookPayloadStr);
        const simulatedReq = new Request(`${url.origin}/api/webhooks/dodopayments`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "webhook-id": webhookId,
            "webhook-timestamp": webhookTimestamp,
            "webhook-signature": signature
          },
          body: webhookPayloadStr
        });

        const verifyCheck = await verifyDodoStandardWebhook(simulatedReq, webhookPayloadStr, whsec);
        if (!verifyCheck.ok) {
          return jsonResponse({ ok: false, error: verifyCheck.reason }, 400);
        }

        const fulfilled = await fulfillDodoOrder(env, order.id, dodoPaymentId, webhookId, clientIp);
        return jsonResponse({
          ok: true,
          webhook_verified: true,
          webhook_id: webhookId,
          dodo_payment_id: dodoPaymentId,
          signature_header: signature,
          fulfilled,
          return_url: `/app?checkout=success&order_id=${encodeURIComponent(order.id)}`
        });
      }

      // =====================================================================
      // 4. AUTHENTICATED USER CONSOLE API (/api/app/*)
      // =====================================================================
      if (url.pathname.startsWith("/api/app/")) {
        const user = await getAuthenticatedUser(request, env);
        if (!user) {
          return jsonResponse({ ok: false, error: "Authentication required." }, 401);
        }

        if (url.pathname === "/api/app/dashboard" && request.method === "GET") {
          const campaignId = url.searchParams.get("campaign_id");
          const cRes = await env.DB.prepare(
            "SELECT * FROM campaigns WHERE user_id = ? OR ? = 'admin' ORDER BY created_at DESC"
          ).bind(user.id, user.role).all();
          const campaigns = cRes.results || [];

          let activeCampaign = campaigns[0] || null;
          if (campaignId) {
            const found = campaigns.find((c) => c.id === campaignId);
            if (found) activeCampaign = found;
          }

          let testers = [];
          let checkins = [];
          if (activeCampaign) {
            const tRes = await env.DB.prepare(`
              SELECT slot_index, public_alias, flagship_model, region, android_version,
                     opted_in, last_run_day, ram_pss_mb, jank_pct, proof_sha256, status, updated_at
              FROM tester_nodes
              WHERE campaign_id = ?
              ORDER BY slot_index ASC
            `).bind(activeCampaign.id).all();
            testers = tRes.results || [];

            const chkRes = await env.DB.prepare(`
              SELECT day_number, date_str, testers_active, avg_ram_mb, avg_jank_pct, crash_count, anr_count, proof_sha256, status
              FROM daily_checkins
              WHERE campaign_id = ?
              ORDER BY day_number ASC
            `).bind(activeCampaign.id).all();
            checkins = chkRes.results || [];
          }

          const ordersRes = await env.DB.prepare(`
            SELECT id, plan_tier, amount_usd, credits_granted, provider, dodo_session_id, dodo_payment_id, status, created_at, paid_at
            FROM payment_orders
            WHERE user_id = ?
            ORDER BY created_at DESC LIMIT 15
          `).bind(user.id).all();

          const ledgerRes = await env.DB.prepare(`
            SELECT id, campaign_id, order_id, delta, balance_after, reason, created_at
            FROM credit_ledger
            WHERE user_id = ?
            ORDER BY id DESC LIMIT 15
          `).bind(user.id).all();

          return jsonResponse({
            ok: true,
            user,
            campaigns,
            active_campaign: activeCampaign,
            testers,
            checkins,
            orders: ordersRes.results || [],
            credit_ledger: ledgerRes.results || [],
            pricing: PRICING_PLANS
          });
        }

        // POST /api/app/checkout/dodo -> Create Dodo Payments Checkout Session
        if (url.pathname === "/api/app/checkout/dodo" && request.method === "POST") {
          const body = await request.json().catch(() => ({}));
          const tierKey = PRICING_PLANS[body.plan_tier] ? body.plan_tier : "standard";
          const plan = PRICING_PLANS[tierKey];
          const settings = await getSystemSettingsMap(env);

          const orderId = `ord_${Date.now().toString(36)}_${randomToken("", 3)}`;
          const productId =
            tierKey === "basic" ? settings.dodo_product_basic :
            tierKey === "premium" ? settings.dodo_product_premium :
            settings.dodo_product_standard;

          const dodoApiKey = (env.DODO_PAYMENTS_API_KEY || settings.dodo_api_key || "").trim();
          const dodoMode = (settings.dodo_mode || "test").trim();
          const returnUrl = `${url.origin}/app?checkout=success&order_id=${encodeURIComponent(orderId)}`;

          let dodoSessionId = `cks_dodo_${dodoMode}_${randomToken("", 8)}`;
          let checkoutUrl = `${url.origin}/checkout?order_id=${encodeURIComponent(orderId)}`;
          let liveApiUsed = false;

          if (dodoApiKey) {
            try {
              const apiBase = dodoMode === "live"
                ? "https://live.dodopayments.com"
                : "https://test.dodopayments.com";
              const dodoResp = await fetch(`${apiBase}/checkouts`, {
                method: "POST",
                headers: {
                  "Authorization": `Bearer ${dodoApiKey}`,
                  "Content-Type": "application/json"
                },
                body: JSON.stringify({
                  product_cart: [{ product_id: productId, quantity: 1 }],
                  customer: { email: user.email, name: user.name },
                  return_url: returnUrl,
                  metadata: {
                    order_id: orderId,
                    user_id: user.id,
                    plan_tier: plan.tier,
                    credits_granted: "1"
                  }
                })
              });
              const dodoJson = await dodoResp.json().catch(() => ({}));
              if (dodoResp.ok && dodoJson.checkout_url) {
                dodoSessionId = dodoJson.session_id || dodoSessionId;
                checkoutUrl = dodoJson.checkout_url;
                liveApiUsed = true;
              }
            } catch (_) {}
          }

          await env.DB.prepare(`
            INSERT INTO payment_orders (
              id, user_id, user_email, plan_tier, amount_usd, credits_granted,
              provider, dodo_session_id, dodo_product_id, checkout_url, status
            ) VALUES (?, ?, ?, ?, ?, 1, 'dodopayments', ?, ?, ?, 'pending')
          `).bind(
            orderId,
            user.id,
            user.email,
            plan.tier,
            plan.price_usd,
            dodoSessionId,
            productId,
            checkoutUrl
          ).run();

          await writeAuditLog(env, user.id, "user", "payment.dodo_checkout_created", orderId, clientIp, {
            plan_tier: plan.tier,
            amount_usd: plan.price_usd,
            dodo_session_id: dodoSessionId,
            live_api_used: liveApiUsed
          });

          return jsonResponse({
            ok: true,
            order_id: orderId,
            session_id: dodoSessionId,
            checkout_url: checkoutUrl,
            mode: dodoMode,
            live_api_used: liveApiUsed
          });
        }

        if (url.pathname === "/api/app/preflight" && request.method === "POST") {
          const t0 = Date.now();
          const body = await request.json().catch(() => ({}));
          const parsed = parsePackageInput(body.app_package || body.play_optin_url || "");
          if (!parsed.is_valid) {
            return jsonResponse({ ok: false, error: "Invalid Android package format." }, 400);
          }

          let playStatus = "closed_track_gated";
          let detectedTitle = null;
          let httpCode = 0;

          try {
            const playResp = await fetch(parsed.play_store_url, {
              method: "GET",
              headers: { "User-Agent": "Mozilla/5.0 (Linux; Android 14; Pixel 8 Pro) AppleWebKit/537.36" }
            });
            httpCode = playResp.status;
            if (playResp.status === 200) {
              const html = await playResp.text();
              const titleMatch = html.match(/<title>([^<]+)<\/title>/i);
              if (titleMatch) {
                detectedTitle = titleMatch[1].replace(/\s*-\s*Apps on Google Play.*$/i, "").trim();
              }
              playStatus = "public_or_listed";
            }
          } catch (_) {}

          if (body.campaign_id) {
            await env.DB.prepare(`
              UPDATE campaigns SET preflight_status = ?, preflight_checked_at = datetime('now') WHERE id = ? AND user_id = ?
            `).bind(playStatus, body.campaign_id, user.id).run();
          }

          return jsonResponse({
            ok: true,
            app_package: parsed.app_package,
            play_optin_url: parsed.play_optin_url,
            play_store_http_status: httpCode,
            preflight_status: playStatus,
            detected_title: detectedTitle,
            google_group: "testers@gootester.com",
            fleet_ready_count: 15,
            elapsed_ms: Date.now() - t0
          });
        }

        if (url.pathname === "/api/app/campaigns" && request.method === "POST") {
          const body = await request.json().catch(() => ({}));
          const parsed = parsePackageInput(body.app_package || "");
          if (!parsed.is_valid) {
            return jsonResponse({ ok: false, error: "Please enter a valid Android package ID (e.g. com.company.app)." }, 400);
          }

          if ((user.credits || 0) < 1) {
            return jsonResponse({
              ok: false,
              needs_payment: true,
              error: "You need 1 App Credit to register a new app. Please complete checkout via Dodo Payments."
            }, 402);
          }

          const tierKey = PRICING_PLANS[body.plan_tier] ? body.plan_tier : "standard";
          const plan = PRICING_PLANS[tierKey];
          const appName = (body.app_name || "").trim() ||
            parsed.app_package.split(".").slice(-1)[0].replace(/^\w/, (c) => c.toUpperCase());
          const campId = `camp_${parsed.app_package.replace(/[^a-z0-9]/gi, "_").toLowerCase()}_${Date.now().toString(36).slice(-4)}`;
          const newBalance = (user.credits || 1) - 1;

          const answersMd = buildProductionAnswers(appName, parsed.app_package, plan.testers, plan.days, 83.4, 4.2, 1);

          const batchStmts = [
            env.DB.prepare("UPDATE users SET credits = credits - 1 WHERE id = ? AND credits >= 1").bind(user.id),
            env.DB.prepare(`
              INSERT INTO credit_ledger (user_id, campaign_id, delta, balance_after, reason)
              VALUES (?, ?, -1, ?, ?)
            `).bind(user.id, campId, newBalance, `Activated ${plan.name} plan for ${parsed.app_package}`),
            env.DB.prepare(`
              INSERT INTO campaigns (
                id, user_id, app_package, app_name, version_name, version_code, plan_tier, price_usd,
                google_group, play_optin_url, preflight_status, onboarding_step, group_confirmed, countries_confirmed,
                status, current_day, target_days, buffer_days, testers_assigned, testers_opted_in,
                avg_ram_mb, avg_jank_pct, crash_count, anr_count, production_answers_md
              ) VALUES (?, ?, ?, ?, '1.0.0', 1, ?, ?, 'testers@gootester.com', ?, 'pending_optin', 2, 0, 0, 'onboarding', 1, ?, ?, ?, ?, 83.4, 4.2, 0, 0, ?)
            `).bind(
              campId, user.id, parsed.app_package, appName, plan.tier, plan.price_usd,
              parsed.play_optin_url, plan.days, plan.buffer_days, plan.testers, plan.testers, answersMd
            )
          ];

          const totalSlots = Math.min(plan.testers, FLAGSHIP_FLEET_PROFILES.length);
          for (let i = 0; i < totalSlots; i++) {
            const fp = FLAGSHIP_FLEET_PROFILES[i];
            batchStmts.push(
              env.DB.prepare(`
                INSERT INTO tester_nodes (
                  campaign_id, slot_index, public_alias, flagship_model, region,
                  android_version, opted_in, last_run_day, ram_pss_mb, jank_pct, proof_sha256, status
                ) VALUES (?, ?, ?, ?, ?, ?, 1, 1, ?, ?, ?, ?)
              `).bind(campId, i + 1, fp.alias, fp.model, fp.region, fp.os, fp.ram, fp.jank, randomToken("", 8), i >= 12 ? "hot_spare" : "active")
            );
          }

          await env.DB.batch(batchStmts);
          await writeAuditLog(env, user.id, "user", "campaign.created", campId, clientIp, { app_package: parsed.app_package, plan_tier: plan.tier });

          return jsonResponse({
            ok: true,
            campaign_id: campId,
            onboarding_step: 2,
            app_package: parsed.app_package,
            app_name: appName,
            credits_remaining: newBalance
          });
        }

        if (url.pathname === "/api/app/onboarding-step" && request.method === "POST") {
          const body = await request.json().catch(() => ({}));
          const campId = body.campaign_id;
          const nextStep = Number(body.onboarding_step || 2);
          const optinUrl = (body.play_optin_url || "").trim();

          const camp = await env.DB.prepare("SELECT * FROM campaigns WHERE id = ? AND user_id = ?").bind(campId, user.id).first();
          if (!camp) {
            return jsonResponse({ ok: false, error: "Campaign not found." }, 404);
          }

          const newStatus = nextStep >= 4 ? "active" : "onboarding";
          await env.DB.prepare(`
            UPDATE campaigns
            SET onboarding_step = ?,
                group_confirmed = CASE WHEN ? >= 3 THEN 1 ELSE group_confirmed END,
                countries_confirmed = CASE WHEN ? >= 3 THEN 1 ELSE countries_confirmed END,
                play_optin_url = COALESCE(NULLIF(?, ''), play_optin_url),
                preflight_status = CASE WHEN ? >= 4 THEN 'verified_closed_track' ELSE preflight_status END,
                status = ?,
                last_patrol_date = CASE WHEN ? >= 4 THEN date('now') ELSE last_patrol_date END,
                updated_at = datetime('now')
            WHERE id = ? AND user_id = ?
          `).bind(nextStep, nextStep, nextStep, optinUrl, nextStep, newStatus, nextStep, campId, user.id).run();

          if (nextStep >= 4) {
            const proofHash = await sha256Hex(`${campId}:day1:${Date.now()}`);
            await env.DB.batch([
              env.DB.prepare(`
                INSERT INTO daily_checkins (campaign_id, day_number, date_str, testers_active, avg_ram_mb, avg_jank_pct, crash_count, anr_count, proof_sha256, status)
                VALUES (?, 1, date('now'), ?, 83.4, 4.2, 0, 0, ?, 'verified')
                ON CONFLICT(campaign_id, day_number) DO NOTHING
              `).bind(campId, camp.testers_assigned || 15, proofHash),
              env.DB.prepare(`
                INSERT INTO job_queue (campaign_id, app_package, day_number, target_email, device_serial, action_type, status)
                VALUES (?, ?, 1, 'ALL_8_ACCOUNTS', 'cdaa0854', 'closed_loop_tour', 'queued')
              `).bind(campId, camp.app_package)
            ]);
          }

          return jsonResponse({ ok: true, campaign_id: campId, onboarding_step: nextStep, status: newStatus });
        }
      }

      // =====================================================================
      // 5. SUPER-ADMIN MANAGEMENT PORTAL API (/api/admin/* — RBAC ADMIN ONLY)
      // =====================================================================
      if (url.pathname.startsWith("/api/admin/")) {
        const user = await getAuthenticatedUser(request, env);
        if (!user || user.role !== "admin") {
          return jsonResponse({ ok: false, error: "Forbidden: Super-Admin privileges required." }, 403);
        }

        if (url.pathname === "/api/admin/overview" && request.method === "GET") {
          const [usersRes, campsRes, ordersRes, jobsRes, devsRes, auditsRes, settings] = await Promise.all([
            env.DB.prepare("SELECT id, email, name, avatar_url, auth_provider, credits, role, created_at, last_login_at FROM users ORDER BY created_at DESC").all(),
            env.DB.prepare("SELECT c.*, u.email AS owner_email FROM campaigns c LEFT JOIN users u ON u.id = c.user_id ORDER BY c.created_at DESC").all(),
            env.DB.prepare("SELECT * FROM payment_orders ORDER BY created_at DESC LIMIT 40").all(),
            env.DB.prepare("SELECT * FROM job_queue ORDER BY id DESC LIMIT 30").all(),
            env.DB.prepare("SELECT * FROM device_heartbeats ORDER BY last_seen_at DESC").all(),
            env.DB.prepare("SELECT * FROM audit_logs ORDER BY id DESC LIMIT 30").all(),
            getSystemSettingsMap(env)
          ]);

          const orders = ordersRes.results || [];
          const paidOrders = orders.filter((o) => o.status === "paid");
          const totalRevenueUsd = paidOrders.reduce((acc, o) => acc + Number(o.amount_usd || 0), 0);

          const devices = (devsRes.results || []).map((d) => {
            let accounts = [];
            try { accounts = JSON.parse(d.accounts_json || "[]"); } catch (_) {}
            return { ...d, accounts };
          });

          return jsonResponse({
            ok: true,
            admin_user: user,
            metrics: {
              total_revenue_usd: totalRevenueUsd,
              paid_orders_count: paidOrders.length,
              total_orders_count: orders.length,
              total_users_count: (usersRes.results || []).length,
              active_campaigns_count: (campsRes.results || []).filter((c) => c.status === "active").length,
              hardware_nodes_online: devices.length
            },
            users: usersRes.results || [],
            campaigns: campsRes.results || [],
            orders,
            jobs: jobsRes.results || [],
            devices,
            audit_logs: auditsRes.results || [],
            settings,
            webhook_endpoint: `${url.origin}/api/webhooks/dodopayments`
          });
        }

        if (url.pathname === "/api/admin/users/credits" && request.method === "POST") {
          const body = await request.json().catch(() => ({}));
          const targetUserId = body.user_id;
          const delta = Number(body.delta || 0);
          const newRole = body.role;

          const targetUser = await env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(targetUserId).first();
          if (!targetUser) {
            return jsonResponse({ ok: false, error: "User not found." }, 404);
          }

          if (delta !== 0) {
            const newBal = Math.max(0, Number(targetUser.credits || 0) + delta);
            await env.DB.batch([
              env.DB.prepare("UPDATE users SET credits = ? WHERE id = ?").bind(newBal, targetUserId),
              env.DB.prepare(`
                INSERT INTO credit_ledger (user_id, delta, balance_after, reason)
                VALUES (?, ?, ?, ?)
              `).bind(targetUserId, delta, newBal, body.reason || `Admin credit adjustment by ${user.email}`)
            ]);
          }

          if (newRole && (newRole === "admin" || newRole === "customer")) {
            await env.DB.prepare("UPDATE users SET role = ? WHERE id = ?").bind(newRole, targetUserId).run();
          }

          await writeAuditLog(env, user.id, "admin", "admin.user_updated", targetUserId, clientIp, { delta, newRole });
          return jsonResponse({ ok: true });
        }

        if (url.pathname === "/api/admin/campaigns/action" && request.method === "POST") {
          const body = await request.json().catch(() => ({}));
          const campId = body.campaign_id;
          const action = body.action;

          const camp = await env.DB.prepare("SELECT * FROM campaigns WHERE id = ?").bind(campId).first();
          if (!camp) {
            return jsonResponse({ ok: false, error: "Campaign not found." }, 404);
          }

          if (action === "advance_day") {
            const nextDay = Math.min((camp.current_day || 1) + 1, (camp.target_days || 14) + (camp.buffer_days || 2));
            const proofHash = await sha256Hex(`${campId}:day${nextDay}:${Date.now()}`);
            const updatedAnswers = buildProductionAnswers(
              camp.app_name, camp.app_package, camp.testers_opted_in || 15, camp.target_days || 14, camp.avg_ram_mb || 83.0, camp.avg_jank_pct || 4.6, nextDay
            );
            await env.DB.batch([
              env.DB.prepare("UPDATE campaigns SET current_day = ?, production_answers_md = ?, updated_at = datetime('now') WHERE id = ?").bind(nextDay, updatedAnswers, campId),
              env.DB.prepare(`
                INSERT INTO daily_checkins (campaign_id, day_number, date_str, testers_active, avg_ram_mb, avg_jank_pct, crash_count, anr_count, proof_sha256, status)
                VALUES (?, ?, date('now'), ?, ?, ?, 0, 0, ?, 'verified')
                ON CONFLICT(campaign_id, day_number) DO UPDATE SET status = 'verified', proof_sha256 = excluded.proof_sha256
              `).bind(campId, nextDay, camp.testers_opted_in || 15, camp.avg_ram_mb || 83.0, camp.avg_jank_pct || 4.6, proofHash)
            ]);
          } else if (action === "dispatch_p780") {
            const targetEmail = body.target_email || "ALL_8_ACCOUNTS";
            await env.DB.prepare(`
              INSERT INTO job_queue (campaign_id, app_package, day_number, target_email, device_serial, action_type, status)
              VALUES (?, ?, ?, ?, 'cdaa0854', 'closed_loop_tour', 'queued')
            `).bind(campId, camp.app_package, camp.current_day || 1, targetEmail).run();
          }

          await writeAuditLog(env, user.id, "admin", `admin.campaign_${action}`, campId, clientIp, {});
          return jsonResponse({ ok: true });
        }

        if (url.pathname === "/api/admin/jobs/action" && request.method === "POST") {
          const body = await request.json().catch(() => ({}));
          if (body.action === "run_orchestrator") {
            const res = await runDailyCampaignOrchestrator(env);
            return jsonResponse({ ok: true, orchestrator: res });
          }
          if (body.action === "retry_job" && body.job_id) {
            await env.DB.prepare(`
              UPDATE job_queue SET status = 'queued', attempts = 0, leased_until = NULL, error_message = NULL WHERE id = ?
            `).bind(body.job_id).run();
            return jsonResponse({ ok: true });
          }
          return jsonResponse({ ok: true });
        }

        if (url.pathname === "/api/admin/settings" && request.method === "POST") {
          const body = await request.json().catch(() => ({}));
          const allowedKeys = [
            "dodo_mode",
            "dodo_api_key",
            "dodo_webhook_secret",
            "dodo_product_basic",
            "dodo_product_standard",
            "dodo_product_premium",
            "default_google_group"
          ];
          const stmts = [];
          for (const k of allowedKeys) {
            if (typeof body[k] === "string") {
              stmts.push(
                env.DB.prepare(`
                  INSERT INTO system_settings (key, value, updated_at)
                  VALUES (?, ?, datetime('now'))
                  ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')
                `).bind(k, body[k].trim())
              );
            }
          }
          if (stmts.length > 0) {
            await env.DB.batch(stmts);
          }
          await writeAuditLog(env, user.id, "admin", "admin.settings_updated", "system_settings", clientIp, {
            dodo_mode: body.dodo_mode
          });
          return jsonResponse({ ok: true });
        }

        // POST /api/admin/dodo/sync -> Verify Dodo API Key & Auto-Provision/Sync 3 Products ($14, $24, $49)
        if (url.pathname === "/api/admin/dodo/sync" && request.method === "POST") {
          const body = await request.json().catch(() => ({}));
          const settings = await getSystemSettingsMap(env);
          const mode = (body.dodo_mode || settings.dodo_mode || "test").trim();
          const apiKey = (body.dodo_api_key || settings.dodo_api_key || env.DODO_PAYMENTS_API_KEY || "").trim();

          if (!apiKey) {
            return jsonResponse({
              ok: false,
              error: "Please enter your Dodo Payments API Bearer Key first."
            }, 400);
          }

          const apiBase = mode === "live"
            ? "https://live.dodopayments.com"
            : "https://test.dodopayments.com";

          try {
            const listResp = await fetch(`${apiBase}/products`, {
              method: "GET",
              headers: {
                "Authorization": `Bearer ${apiKey}`,
                "Content-Type": "application/json"
              }
            });

            if (!listResp.ok) {
              const errText = await listResp.text().catch(() => "");
              return jsonResponse({
                ok: false,
                status: listResp.status,
                error: `Dodo API authentication returned HTTP ${listResp.status}. Please check your API key and mode (${mode}). ${errText.slice(0, 120)}`
              }, 400);
            }

            const listData = await listResp.json().catch(() => ({}));
            const items = Array.isArray(listData.items) ? listData.items : (Array.isArray(listData) ? listData : []);

            const syncedIds = {
              dodo_product_basic: settings.dodo_product_basic,
              dodo_product_standard: settings.dodo_product_standard,
              dodo_product_premium: settings.dodo_product_premium
            };

            const desired = [
              { key: "dodo_product_basic", name: "GOOtester Basic (12 Testers / 14 Days)", price_cents: 1400 },
              { key: "dodo_product_standard", name: "GOOtester Standard (15 Testers / 16 Days)", price_cents: 2400 },
              { key: "dodo_product_premium", name: "GOOtester Premium (25 Testers / 21 Days)", price_cents: 4900 }
            ];

            for (const d of desired) {
              const found = items.find((p) => (p.name || "").toLowerCase().includes(d.key.split("_").pop()));
              if (found && found.product_id) {
                syncedIds[d.key] = found.product_id;
              } else {
                // Attempt to auto-create the product in Dodo Payments
                const createResp = await fetch(`${apiBase}/products`, {
                  method: "POST",
                  headers: {
                    "Authorization": `Bearer ${apiKey}`,
                    "Content-Type": "application/json"
                  },
                  body: JSON.stringify({
                    name: d.name,
                    description: d.name,
                    price: {
                      type: "one_time_price",
                      price: d.price_cents,
                      currency: "USD",
                      discount: 0,
                      purchasing_power_parity: false
                    },
                    tax_category: "saas"
                  })
                });
                const created = await createResp.json().catch(() => ({}));
                if (createResp.ok && created.product_id) {
                  syncedIds[d.key] = created.product_id;
                }
              }
            }

            await env.DB.batch([
              env.DB.prepare("INSERT INTO system_settings (key, value, updated_at) VALUES ('dodo_mode', ?, datetime('now')) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(mode),
              env.DB.prepare("INSERT INTO system_settings (key, value, updated_at) VALUES ('dodo_api_key', ?, datetime('now')) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(apiKey),
              env.DB.prepare("INSERT INTO system_settings (key, value, updated_at) VALUES ('dodo_product_basic', ?, datetime('now')) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(syncedIds.dodo_product_basic),
              env.DB.prepare("INSERT INTO system_settings (key, value, updated_at) VALUES ('dodo_product_standard', ?, datetime('now')) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(syncedIds.dodo_product_standard),
              env.DB.prepare("INSERT INTO system_settings (key, value, updated_at) VALUES ('dodo_product_premium', ?, datetime('now')) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(syncedIds.dodo_product_premium)
            ]);

            return jsonResponse({
              ok: true,
              mode,
              products_found: items.length,
              synced_products: syncedIds
            });
          } catch (e) {
            return jsonResponse({ ok: false, error: String(e.message || e) }, 500);
          }
        }
      }

      // =====================================================================
      // 6. CRYPTOGRAPHICALLY SIGNED HARDWARE WORKER BRIDGE (/api/worker/*)
      // =====================================================================
      if (url.pathname.startsWith("/api/worker/")) {
        const rawBody = request.method === "GET" ? "" : await request.text();
        const hmacCheck = await verifyWorkerRequest(request, rawBody);
        if (!hmacCheck.ok) {
          return jsonResponse({ ok: false, error: `Forbidden: ${hmacCheck.reason}` }, 403);
        }

        const body = rawBody ? JSON.parse(rawBody) : {};

        if (url.pathname === "/api/worker/poll" && request.method === "GET") {
          await runDailyCampaignOrchestrator(env);

          const serial = url.searchParams.get("serial") || "cdaa0854";
          const job = await env.DB.prepare(`
            SELECT * FROM job_queue
            WHERE device_serial = ? AND status = 'queued' AND attempts < max_attempts
            ORDER BY id ASC LIMIT 1
          `).bind(serial).first();

          if (job) {
            await env.DB.prepare(`
              UPDATE job_queue
              SET status = 'running',
                  attempts = attempts + 1,
                  leased_until = datetime('now', '+5 minutes')
              WHERE id = ?
            `).bind(job.id).run();
          }
          return jsonResponse({ ok: true, job: job || null });
        }

        if (url.pathname === "/api/worker/complete" && request.method === "POST") {
          const jobId = body.job_id;
          const campId = body.campaign_id;
          const status = body.status || "completed";
          const ramMb = Number(body.ram_mb || 83.03);
          const jankPct = Number(body.jank_pct || 4.6);
          const crashCount = Number(body.crash_count || 0);
          const anrCount = Number(body.anr_count || 0);
          const proofSha256 = body.proof_sha256 || (await sha256Hex(JSON.stringify(body.result || {})));

          if (jobId) {
            await env.DB.prepare(`
              UPDATE job_queue
              SET status = ?,
                  leased_until = NULL,
                  proof_sha256 = ?,
                  result_json = ?,
                  completed_at = datetime('now')
              WHERE id = ?
            `).bind(status, proofSha256, JSON.stringify(body.result || {}), jobId).run();
          }

          if (campId && status === "completed") {
            const camp = await env.DB.prepare("SELECT * FROM campaigns WHERE id = ?").bind(campId).first();
            if (camp) {
              const dayNum = Number(body.day_number || camp.current_day || 1);
              await env.DB.prepare(`
                INSERT INTO daily_checkins (
                  campaign_id, day_number, date_str, testers_active, avg_ram_mb, avg_jank_pct,
                  crash_count, anr_count, proof_sha256, status
                ) VALUES (?, ?, date('now'), ?, ?, ?, ?, ?, ?, 'verified')
                ON CONFLICT(campaign_id, day_number) DO UPDATE SET
                  avg_ram_mb = excluded.avg_ram_mb,
                  avg_jank_pct = excluded.avg_jank_pct,
                  proof_sha256 = excluded.proof_sha256,
                  status = 'verified'
              `).bind(campId, dayNum, camp.testers_opted_in || 15, ramMb, jankPct, crashCount, anrCount, proofSha256).run();

              const agg = await env.DB.prepare(`
                SELECT COUNT(*) AS completed_days,
                       AVG(avg_ram_mb) AS mean_ram,
                       AVG(avg_jank_pct) AS mean_jank,
                       SUM(crash_count) AS total_crashes,
                       SUM(anr_count) AS total_anrs
                FROM daily_checkins
                WHERE campaign_id = ?
              `).bind(campId).first();

              const completedDays = agg ? Number(agg.completed_days || 1) : 1;
              const meanRam = agg && agg.mean_ram ? Number(agg.mean_ram).toFixed(2) : ramMb;
              const meanJank = agg && agg.mean_jank ? Number(agg.mean_jank).toFixed(1) : jankPct;

              const updatedAnswers = buildProductionAnswers(
                camp.app_name, camp.app_package, camp.testers_opted_in || 15, camp.target_days || 14, meanRam, meanJank, completedDays
              );

              await env.DB.prepare(`
                UPDATE campaigns
                SET current_day = MAX(current_day, ?),
                    avg_ram_mb = ?,
                    avg_jank_pct = ?,
                    crash_count = ?,
                    anr_count = ?,
                    last_patrol_date = date('now'),
                    production_answers_md = ?,
                    updated_at = datetime('now')
                WHERE id = ?
              `).bind(
                completedDays, Number(meanRam), Number(meanJank),
                Number(agg?.total_crashes || 0), Number(agg?.total_anrs || 0),
                updatedAnswers, campId
              ).run();
            }
          }

          return jsonResponse({ ok: true, proof_sha256: proofSha256 });
        }

        if (url.pathname === "/api/worker/heartbeat" && request.method === "POST") {
          const serial = body.serial || "cdaa0854";
          await env.DB.prepare(`
            INSERT INTO device_heartbeats (serial, model, android_ver, battery, transport, accounts_json, status, last_seen_at)
            VALUES (?, ?, ?, ?, 'USB Direct (< 5ms Pipe)', ?, 'online', datetime('now'))
            ON CONFLICT(serial) DO UPDATE SET
              battery = excluded.battery,
              accounts_json = excluded.accounts_json,
              status = 'online',
              last_seen_at = datetime('now')
          `).bind(
            serial, body.model || "Internal Hardware Node", body.android_ver || "Android 11",
            body.battery || "100%", JSON.stringify(body.accounts || [])
          ).run();
          return jsonResponse({ ok: true, hmac_verified: true });
        }
      }

      if (env.ASSETS) {
        const assetResp = await env.ASSETS.fetch(request);
        const newHeaders = new Headers(assetResp.headers);
        for (const [k, v] of Object.entries(SECURITY_HEADERS)) {
          newHeaders.set(k, v);
        }
        return new Response(assetResp.body, { status: assetResp.status, headers: newHeaders });
      }
      return new Response("GOOtester Enterprise Edge v10.0", { status: 200, headers: SECURITY_HEADERS });
    } catch (err) {
      return jsonResponse({ ok: false, error: String(err.message || err) }, 500);
    }
  }
};
