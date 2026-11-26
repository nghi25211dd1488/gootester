/**
 * src/lib/webhooks_v12f.js — GOOtester V12-F SSRF-Safe Signed Outbound Webhooks & Unified Status Feed
 * ---------------------------------------------------------------------------------------------------
 * Security & Compliance Invariants:
 * - Strict SSRF target validation (HTTPS required outside localhost test override; blocks loopback,
 *   RFC1918 private networks, CGNAT, link-local / cloud metadata 169.254.0.0/16, IPv6 ::1 / fc00::/7 /
 *   fe80::/10 / mapped IPv4, integer/hex/octal IP obfuscations, and metadata.google.internal).
 * - Signing secrets are encrypted at rest in D1 with WebCrypto AES-256-GCM + AAD (`webhook:<id>|user:<uid>`);
 *   zero plaintext webhook secrets stored in D1 or returned on GET list.
 * - Outbound deliveries signed with `X-GOOtester-Signature: sha256=<hmac_sha256_hex>` and `redirect: "error"`.
 * - Unified real-time status feed supports BOTH JSON cursor pagination and `text/event-stream` (SSE).
 * - Preserves `C-025` & `INV-01`: automated P780 QA events always carry `counts_toward_human_testers: false`.
 */

import { hmacSha256Hex, randomOpaqueToken, redactString, sha256Hex } from "./crypto_utils.js";
import { hasApiKeyScope, writeRedactedAuditLog } from "./auth_security.js";
import { encryptCredentialPayload, decryptCredentialPayload } from "./account_pool_v12d.js";
import { randomId } from "./evidence_qa.js";

export const VALID_WEBHOOK_EVENTS = Object.freeze([
  "setup.play_track.synced",
  "qa.p780_run.completed",
  "testing.daily_milestone",
  "campaign.production_packet.ready"
]);

const VALID_WEBHOOK_EVENT_SET = new Set(VALID_WEBHOOK_EVENTS);
const MAX_WEBHOOKS_PER_USER = 20;

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "ip6-localhost",
  "ip6-loopback",
  "metadata",
  "metadata.google.internal",
  "metadata.goog",
  "instance-data"
]);

const BLOCKED_SELF_DOMAINS = Object.freeze(["gootester.com", "totentung.tech"]);
const WEBHOOK_FETCH_TIMEOUT_MS = 5000;
const WEBHOOK_FANOUT_BATCH_SIZE = 4;
const WEBHOOK_CIRCUIT_BREAKER_THRESHOLD = 10;

function isPrivateOrReservedIpv4Octets(a, b, c, d) {
  if ([a, b, c, d].some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local & cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 192 && b === 0 && c === 0) return true; // 192.0.0.0/24
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 benchmark
  if (a >= 224) return true; // multicast & reserved 224.0.0.0/4 + 240.0.0.0/4
  return false;
}

function parseIpv4Literal(host) {
  // Dotted-quad decimal (also catch octal/hex dotted forms by parsing with Number / leading-zero check)
  const parts = host.split(".");
  if (parts.length === 4 && parts.every((p) => /^(?:0x[0-9a-f]+|[0-9]+)$/i.test(p))) {
    const octets = parts.map((p) => {
      if (/^0x/i.test(p)) return Number.parseInt(p, 16);
      if (p.length > 1 && p.startsWith("0")) return Number.parseInt(p, 8);
      return Number.parseInt(p, 10);
    });
    return octets;
  }
  // Single-integer or hex IPv4 (e.g. 2130706433 or 0x7f000001)
  if (/^(?:0x[0-9a-f]+|[0-9]+)$/i.test(host)) {
    const num = /^0x/i.test(host) ? Number.parseInt(host, 16) : Number.parseInt(host, 10);
    if (Number.isFinite(num) && num >= 0 && num <= 0xffffffff) {
      return [(num >>> 24) & 255, (num >>> 16) & 255, (num >>> 8) & 255, num & 255];
    }
    return [-1, -1, -1, -1];
  }
  return null;
}

function expandIpv6To8Groups(cleanInput) {
  let clean = cleanInput;
  // Strip optional zone id (%eth0)
  const zoneIdx = clean.indexOf("%");
  if (zoneIdx >= 0) clean = clean.slice(0, zoneIdx);

  // Convert trailing dotted-quad IPv4 suffix (e.g. ::ffff:127.0.0.1 or ::127.0.0.1) into 2 hex groups
  const lastColon = clean.lastIndexOf(":");
  if (lastColon >= 0 && clean.slice(lastColon + 1).includes(".")) {
    const v4Part = clean.slice(lastColon + 1);
    const octets = parseIpv4Literal(v4Part);
    if (!octets || octets.some((o) => !Number.isInteger(o) || o < 0 || o > 255)) return null;
    const hi = ((octets[0] << 8) | octets[1]).toString(16);
    const lo = ((octets[2] << 8) | octets[3]).toString(16);
    clean = `${clean.slice(0, lastColon + 1)}${hi}:${lo}`;
  }

  const dblParts = clean.split("::");
  if (dblParts.length > 2) return null;

  let groups = [];
  if (dblParts.length === 2) {
    const left = dblParts[0] ? dblParts[0].split(":") : [];
    const right = dblParts[1] ? dblParts[1].split(":") : [];
    const missing = 8 - (left.length + right.length);
    if (missing < 1) return null;
    groups = [...left, ...new Array(missing).fill("0"), ...right];
  } else {
    groups = clean.split(":");
    if (groups.length !== 8) return null;
  }

  const nums = [];
  for (const g of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(g)) return null;
    nums.push(Number.parseInt(g, 16));
  }
  return nums.length === 8 ? nums : null;
}

function isBlockedIpv6Literal(host) {
  const clean = host.replace(/^\[|\]$/g, "").toLowerCase();
  if (!clean.includes(":")) return false;

  const g = expandIpv6To8Groups(clean);
  if (!g) return true; // Fail closed on malformed IPv6

  const [g0, g1, g2, g3, g4, g5, g6, g7] = g;

  // Unspecified ::/128, Loopback ::1/128, and deprecated IPv4-compatible ::/96 (e.g. ::127.0.0.1)
  if (g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0) return true;

  // IPv4-mapped ::ffff:0:0/96 (e.g. ::ffff:127.0.0.1 or 0:0:0:0:0:ffff:7f00:1)
  if (g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0xffff) {
    return isPrivateOrReservedIpv4Octets((g6 >> 8) & 255, g6 & 255, (g7 >> 8) & 255, g7 & 255);
  }

  // IPv4-translated ::ffff:0:0:0/96
  if (g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0xffff && g5 === 0) return true;

  // NAT64 well-known 64:ff9b::/96 and local-use 64:ff9b:1::/48
  if (g0 === 0x0064 && g1 === 0xff9b && ((g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0) || g2 === 0x0001)) {
    return true;
  }

  // 6to4 2002::/16 (embeds arbitrary IPv4 addresses)
  if (g0 === 0x2002) return true;

  // Teredo 2001:0000::/32 & Documentation 2001:db8::/32
  if (g0 === 0x2001 && (g1 === 0x0000 || g1 === 0x0db8)) return true;

  // Discard prefix 100::/64
  if (g0 === 0x0100 && g1 === 0 && g2 === 0 && g3 === 0) return true;

  // Unique local fc00::/7
  if ((g0 & 0xfe00) === 0xfc00) return true;

  // Link-local fe80::/10 & deprecated site-local fec0::/10
  if ((g0 & 0xffc0) === 0xfe80 || (g0 & 0xffc0) === 0xfec0) return true;

  // Multicast ff00::/8
  if ((g0 & 0xff00) === 0xff00) return true;

  return false;
}

/**
 * SSRF-safe webhook target URL validator.
 */
export function validateWebhookTargetUrl(rawUrl, { allowLocalhost = false } = {}) {
  if (typeof rawUrl !== "string" || !rawUrl.trim()) {
    return { ok: false, status: 400, code: "WEBHOOK_URL_REQUIRED", error: "target_url is required." };
  }
  const trimmed = rawUrl.trim();
  if (trimmed.length > 512) {
    return { ok: false, status: 422, code: "WEBHOOK_URL_TOO_LONG", error: "target_url must be <= 512 characters." };
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, status: 422, code: "INVALID_WEBHOOK_URL", error: "target_url must be a valid URL." };
  }

  if (parsed.username || parsed.password) {
    return {
      ok: false,
      status: 422,
      code: "WEBHOOK_CREDENTIALS_FORBIDDEN",
      error: "target_url must not contain embedded username or password credentials."
    };
  }

  const host = parsed.hostname.toLowerCase().replace(/\.+$/, "");
  const isLocalHostOverride =
    allowLocalhost === true && (host === "localhost" || host === "127.0.0.1" || host === "[::1]");

  if (parsed.protocol !== "https:" && !(isLocalHostOverride && parsed.protocol === "http:")) {
    return {
      ok: false,
      status: 422,
      code: "WEBHOOK_HTTPS_REQUIRED",
      error: "Webhook target_url must use https://."
    };
  }

  if (!isLocalHostOverride) {
    // Restrict to standard HTTPS port 443 (empty string in URL means default 443)
    if (parsed.port && parsed.port !== "443") {
      return {
        ok: false,
        status: 422,
        code: "WEBHOOK_SSRF_BLOCKED",
        error: "Webhook target_url must use standard HTTPS port 443."
      };
    }

    const isSelfOrigin = BLOCKED_SELF_DOMAINS.some((d) => host === d || host.endsWith(`.${d}`));
    if (
      !host ||
      isSelfOrigin ||
      BLOCKED_HOSTNAMES.has(host) ||
      host.endsWith(".localhost") ||
      host.endsWith(".local") ||
      host.endsWith(".internal")
    ) {
      return {
        ok: false,
        status: 422,
        code: "WEBHOOK_SSRF_BLOCKED",
        error: "Webhook target host is blocked by SSRF security policy."
      };
    }

    if (isBlockedIpv6Literal(host)) {
      return {
        ok: false,
        status: 422,
        code: "WEBHOOK_SSRF_BLOCKED",
        error: "Webhook target IPv6 address is blocked by SSRF security policy."
      };
    }

    const ipv4Octets = parseIpv4Literal(host);
    if (ipv4Octets) {
      if (isPrivateOrReservedIpv4Octets(ipv4Octets[0], ipv4Octets[1], ipv4Octets[2], ipv4Octets[3])) {
        return {
          ok: false,
          status: 422,
          code: "WEBHOOK_SSRF_BLOCKED",
          error: "Webhook target private/loopback/link-local IPv4 address is blocked by SSRF security policy."
        };
      }
    } else if (!host.includes(".") && !host.includes(":")) {
      return {
        ok: false,
        status: 422,
        code: "WEBHOOK_SSRF_BLOCKED",
        error: "Webhook target must use a fully qualified public domain name."
      };
    }
  }

  return { ok: true, normalizedUrl: parsed.toString(), host };
}

function buildWebhookSecretAad(webhookId, userId) {
  return `webhook:${webhookId}|user:${userId}`;
}

export async function signWebhookBodyHeader(secret, rawBodyText) {
  const sigHex = await hmacSha256Hex(secret, rawBodyText);
  return `sha256=${sigHex}`;
}

function formatPublicWebhookRow(row) {
  if (!row) return null;
  let events = [];
  try {
    const parsed = JSON.parse(row.events_json || "[]");
    if (Array.isArray(parsed)) events = parsed;
  } catch {
    events = [];
  }
  return {
    id: row.id,
    campaign_id: row.campaign_id || null,
    label: row.label,
    target_url: row.target_url,
    events,
    secret_prefix: row.secret_prefix,
    status: row.status,
    consecutive_failures: Number(row.consecutive_failures || 0),
    last_delivered_at: row.last_delivered_at || null,
    last_status_code: row.last_status_code ?? null,
    created_at: row.created_at,
    updated_at: row.updated_at
  };
}

/**
 * List tenant-owned outbound webhooks (NEVER exposes ciphertext or plaintext signing secret).
 */
export async function listCustomerWebhooks(env, actorUser, { campaignId = null, scopedCampaignId = null } = {}) {
  if (!actorUser || !actorUser.id) {
    return { ok: false, status: 401, code: "UNAUTHORIZED", error: "Authentication required." };
  }
  const where = ["user_id = ?"];
  const binds = [actorUser.id];

  const effectiveCamp = scopedCampaignId || campaignId;
  if (effectiveCamp) {
    where.push("(campaign_id IS NULL OR campaign_id = ?)");
    binds.push(String(effectiveCamp).trim());
  }

  const res = await env.DB.prepare(
    `SELECT * FROM customer_webhooks
     WHERE ${where.join(" AND ")}
     ORDER BY created_at DESC`
  )
    .bind(...binds)
    .all();

  return {
    ok: true,
    status: 200,
    supported_events: [...VALID_WEBHOOK_EVENTS],
    webhooks: (res.results || []).map(formatPublicWebhookRow)
  };
}

/**
 * Register a new SSRF-validated customer webhook with AES-256-GCM encrypted signing secret.
 * Returns the raw signing secret ONCE on creation; zero plaintext stored in D1.
 */
export async function createCustomerWebhook(env, actorUser, input = {}, ctx = {}) {
  if (!actorUser || !actorUser.id) {
    return { ok: false, status: 401, code: "UNAUTHORIZED", error: "Authentication required." };
  }

  const urlCheck = validateWebhookTargetUrl(input.target_url, {
    allowLocalhost: Boolean(ctx.allowLocalhost)
  });
  if (!urlCheck.ok) return urlCheck;

  const label =
    typeof input.label === "string" && input.label.trim().length >= 2
      ? redactString(input.label.trim(), 80)
      : "GOOtester Status Webhook";

  const rawEvents = Array.isArray(input.events) && input.events.length > 0 ? input.events : [...VALID_WEBHOOK_EVENTS];
  const normalizedEvents = [];
  for (const ev of rawEvents) {
    const clean = typeof ev === "string" ? ev.trim() : "";
    if (!VALID_WEBHOOK_EVENT_SET.has(clean)) {
      return {
        ok: false,
        status: 422,
        code: "INVALID_WEBHOOK_EVENT",
        error: `Unsupported webhook event '${redactString(clean, 48)}'. Valid events: ${VALID_WEBHOOK_EVENTS.join(", ")}.`
      };
    }
    if (!normalizedEvents.includes(clean)) normalizedEvents.push(clean);
  }
  if (normalizedEvents.length === 0) {
    return { ok: false, status: 422, code: "WEBHOOK_EVENTS_REQUIRED", error: "Select at least one webhook event." };
  }

  let targetCampaignId = typeof input.campaign_id === "string" && input.campaign_id.trim() ? input.campaign_id.trim() : null;
  if (ctx.scopedCampaignId) {
    if (targetCampaignId && targetCampaignId !== ctx.scopedCampaignId) {
      return { ok: false, status: 403, code: "CAMPAIGN_SCOPE_MISMATCH", error: "API key is scoped to a different campaign." };
    }
    targetCampaignId = ctx.scopedCampaignId;
  }

  if (targetCampaignId) {
    const camp = await env.DB.prepare("SELECT id, user_id FROM campaigns WHERE id = ? LIMIT 1")
      .bind(targetCampaignId)
      .first();
    if (!camp) {
      return { ok: false, status: 404, code: "CAMPAIGN_NOT_FOUND", error: "Campaign not found." };
    }
    if (actorUser.role !== "admin" && camp.user_id !== actorUser.id) {
      return { ok: false, status: 403, code: "FORBIDDEN", error: "You do not own this campaign." };
    }
  }

  const countRow = await env.DB.prepare("SELECT COUNT(*) AS cnt FROM customer_webhooks WHERE user_id = ?")
    .bind(actorUser.id)
    .first();
  if (Number(countRow?.cnt || 0) >= MAX_WEBHOOKS_PER_USER) {
    return {
      ok: false,
      status: 429,
      code: "WEBHOOK_LIMIT_REACHED",
      error: `Maximum of ${MAX_WEBHOOKS_PER_USER} webhook subscriptions per account reached.`
    };
  }

  const webhookId = randomId("whk_", 10);
  const rawSigningSecret = randomOpaqueToken("gtwhk_", 24);
  const secretPrefix = `${rawSigningSecret.slice(0, 12)}...`;
  let enc;
  try {
    enc = await encryptCredentialPayload(
      env,
      { secret: rawSigningSecret },
      { keyVersion: 1, aad: buildWebhookSecretAad(webhookId, actorUser.id) }
    );
  } catch (err) {
    if (String(err?.message || "").includes("VAULT_MASTER_KEY_UNCONFIGURED")) {
      return {
        ok: false,
        status: 503,
        code: "VAULT_KEY_UNCONFIGURED",
        error: "Webhook secret vault master key is not configured on this server."
      };
    }
    throw err;
  }

  const nowIso = new Date(typeof ctx.nowMs === "number" ? ctx.nowMs : Date.now()).toISOString();
  await env.DB.prepare(
    `INSERT INTO customer_webhooks (
       id, user_id, campaign_id, label, target_url, events_json,
       secret_ciphertext_b64, secret_iv_b64, secret_key_version, secret_prefix,
       status, created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`
  )
    .bind(
      webhookId,
      actorUser.id,
      targetCampaignId,
      label,
      urlCheck.normalizedUrl,
      JSON.stringify(normalizedEvents),
      enc.ciphertext_b64,
      enc.iv_b64,
      enc.key_version,
      secretPrefix,
      nowIso,
      nowIso
    )
    .run();

  const saved = await env.DB.prepare("SELECT * FROM customer_webhooks WHERE id = ? LIMIT 1").bind(webhookId).first();
  await writeRedactedAuditLog(env, {
    userId: actorUser.id,
    actorType: actorUser.role === "admin" ? "admin" : "user",
    eventType: "webhook.created_v12f",
    targetId: webhookId,
    ipAddress: ctx.clientIp,
    requestId: ctx.requestId,
    outcome: "success",
    metadata: { campaign_id: targetCampaignId, events: normalizedEvents, host: urlCheck.host }
  });

  return {
    ok: true,
    status: 201,
    webhook: formatPublicWebhookRow(saved),
    signing_secret: rawSigningSecret,
    signature_header: "X-GOOtester-Signature",
    signature_format: "sha256=<hmac_sha256_hex>",
    one_time_notice: "Store this signing_secret securely now. It will never be displayed again."
  };
}

/**
 * Delete a tenant-owned outbound webhook subscription.
 */
export async function deleteCustomerWebhook(env, actorUser, webhookId, ctx = {}) {
  if (!actorUser || !actorUser.id) {
    return { ok: false, status: 401, code: "UNAUTHORIZED", error: "Authentication required." };
  }
  const cleanId = typeof webhookId === "string" ? webhookId.trim() : "";
  if (!cleanId) {
    return { ok: false, status: 400, code: "WEBHOOK_ID_REQUIRED", error: "webhook_id is required." };
  }

  const row = await env.DB.prepare("SELECT * FROM customer_webhooks WHERE id = ? LIMIT 1").bind(cleanId).first();
  if (!row) {
    return { ok: false, status: 404, code: "WEBHOOK_NOT_FOUND", error: "Webhook subscription not found." };
  }
  if (actorUser.role !== "admin" && row.user_id !== actorUser.id) {
    return { ok: false, status: 403, code: "FORBIDDEN", error: "You do not own this webhook subscription." };
  }
  if (ctx.scopedCampaignId && row.campaign_id !== ctx.scopedCampaignId) {
    return { ok: false, status: 403, code: "CAMPAIGN_SCOPE_MISMATCH", error: "API key cannot delete this webhook." };
  }

  await env.DB.batch([
    env.DB.prepare("DELETE FROM webhook_deliveries WHERE webhook_id = ?").bind(cleanId),
    env.DB.prepare("DELETE FROM customer_webhooks WHERE id = ?").bind(cleanId)
  ]);

  await writeRedactedAuditLog(env, {
    userId: actorUser.id,
    actorType: actorUser.role === "admin" ? "admin" : "user",
    eventType: "webhook.deleted_v12f",
    targetId: cleanId,
    ipAddress: ctx.clientIp,
    requestId: ctx.requestId,
    outcome: "success",
    metadata: { campaign_id: row.campaign_id || null }
  });

  return { ok: true, status: 200, deleted: true, webhook_id: cleanId };
}

/**
 * Dispatch an HMAC-SHA256 signed webhook event to all matching active subscriptions for `(userId, campaignId)`.
 */
export async function dispatchWebhookEvent(
  env,
  {
    userId,
    campaignId = null,
    eventType,
    payload = {},
    fetchFn = globalThis.fetch,
    allowLocalhost = false,
    nowMs = Date.now()
  }
) {
  if (!userId || !VALID_WEBHOOK_EVENT_SET.has(eventType)) {
    return { ok: true, dispatched: 0, deliveries: [] };
  }

  let subs = [];
  try {
    const subsRes = await env.DB.prepare(
      `SELECT * FROM customer_webhooks
       WHERE user_id = ?
         AND status = 'active'
         AND (campaign_id IS NULL OR campaign_id = ?)`
    )
      .bind(userId, campaignId)
      .all();
    subs = subsRes.results || [];
  } catch {
    // Graceful fallback if migration 0009 hasn't been applied in a minimal fixture
    return { ok: true, dispatched: 0, deliveries: [] };
  }

  const nowIso = new Date(nowMs).toISOString();
  const timestampSec = Math.floor(nowMs / 1000);
  const eventId = randomId("evt_", 10);

  const envelope = {
    event_id: eventId,
    event_type: eventType,
    campaign_id: campaignId,
    occurred_at: nowIso,
    counts_toward_human_testers: false,
    data: payload
  };
  const rawBody = JSON.stringify(envelope);
  const payloadSha = await sha256Hex(rawBody);

  const matchingSubs = subs.filter((sub) => {
    try {
      const parsed = JSON.parse(sub.events_json || "[]");
      return Array.isArray(parsed) && parsed.includes(eventType);
    } catch {
      return false;
    }
  });

  const deliverSingle = async (sub) => {
    const deliveryId = randomId("whd_", 10);
    const ssrfCheck = validateWebhookTargetUrl(sub.target_url, { allowLocalhost });
    if (!ssrfCheck.ok) {
      await env.DB.prepare(
        `INSERT INTO webhook_deliveries (
           id, webhook_id, campaign_id, event_type, event_id, target_url,
           payload_sha256, http_status, delivery_status, error_message, duration_ms, delivered_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, 'blocked_ssrf', ?, 0, ?)`
      )
        .bind(deliveryId, sub.id, campaignId, eventType, eventId, sub.target_url, payloadSha, ssrfCheck.error, nowIso)
        .run();
      return { delivery_id: deliveryId, webhook_id: sub.id, status: "blocked_ssrf", error: ssrfCheck.error };
    }

    let signingSecret = "";
    const startedAt = Date.now();
    try {
      let decrypted;
      try {
        decrypted = await decryptCredentialPayload(
          env,
          {
            ciphertext_b64: sub.secret_ciphertext_b64,
            iv_b64: sub.secret_iv_b64,
            key_version: sub.secret_key_version
          },
          { aad: buildWebhookSecretAad(sub.id, sub.user_id) }
        );
      } catch (decErr) {
        if (String(decErr?.message || "").includes("VAULT_MASTER_KEY_UNCONFIGURED")) {
          const durationMs = Math.max(0, Date.now() - startedAt);
          await env.DB.prepare(
            `INSERT INTO webhook_deliveries (
               id, webhook_id, campaign_id, event_type, event_id, target_url,
               payload_sha256, http_status, delivery_status, error_message, duration_ms, delivered_at
             ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, 'failed', 'VAULT_KEY_UNCONFIGURED', ?, ?)`
          )
            .bind(deliveryId, sub.id, campaignId, eventType, eventId, ssrfCheck.normalizedUrl, payloadSha, durationMs, nowIso)
            .run()
            .catch(() => {});
          return {
            delivery_id: deliveryId,
            webhook_id: sub.id,
            status: "failed",
            code: "VAULT_KEY_UNCONFIGURED",
            error: "Webhook vault master key is not configured."
          };
        }
        throw decErr;
      }

      signingSecret = String(decrypted?.secret || "");
      const sigHeader = await signWebhookBodyHeader(signingSecret, rawBody);
      const timeoutSignal =
        typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
          ? AbortSignal.timeout(WEBHOOK_FETCH_TIMEOUT_MS)
          : undefined;

      const resp = await fetchFn(ssrfCheck.normalizedUrl, {
        method: "POST",
        redirect: "error",
        ...(timeoutSignal ? { signal: timeoutSignal } : {}),
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "User-Agent": "GOOtester-Webhooks/12.6",
          "X-GOOtester-Event": eventType,
          "X-GOOtester-Delivery": deliveryId,
          "X-GOOtester-Timestamp": String(timestampSec),
          "X-GOOtester-Signature": sigHeader
        },
        body: rawBody
      });
      const durationMs = Math.max(0, Date.now() - startedAt);
      const delivered = resp.status >= 200 && resp.status < 300;
      const deliveryStatus = delivered ? "delivered" : "failed";
      const errMsg = delivered ? null : `Target responded with HTTP ${resp.status}`;

      await env.DB.batch([
        env.DB.prepare(
          `INSERT INTO webhook_deliveries (
             id, webhook_id, campaign_id, event_type, event_id, target_url,
             payload_sha256, http_status, delivery_status, error_message, duration_ms, delivered_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).bind(
          deliveryId,
          sub.id,
          campaignId,
          eventType,
          eventId,
          ssrfCheck.normalizedUrl,
          payloadSha,
          resp.status,
          deliveryStatus,
          errMsg,
          durationMs,
          nowIso
        ),
        env.DB.prepare(
          `UPDATE customer_webhooks
           SET last_delivered_at = ?,
               last_status_code = ?,
               consecutive_failures = CASE WHEN ? = 1 THEN 0 ELSE consecutive_failures + 1 END,
               status = CASE WHEN ? = 0 AND consecutive_failures + 1 >= ? THEN 'disabled' ELSE status END,
               updated_at = ?
           WHERE id = ?`
        ).bind(
          nowIso,
          resp.status,
          delivered ? 1 : 0,
          delivered ? 1 : 0,
          WEBHOOK_CIRCUIT_BREAKER_THRESHOLD,
          nowIso,
          sub.id
        )
      ]);
      return {
        delivery_id: deliveryId,
        webhook_id: sub.id,
        status: deliveryStatus,
        http_status: resp.status
      };
    } catch (err) {
      const durationMs = Math.max(0, Date.now() - startedAt);
      const errMsg = redactString(err?.message || "Webhook delivery network error", 200);
      await env.DB.batch([
        env.DB.prepare(
          `INSERT INTO webhook_deliveries (
             id, webhook_id, campaign_id, event_type, event_id, target_url,
             payload_sha256, http_status, delivery_status, error_message, duration_ms, delivered_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, 'failed', ?, ?, ?)`
        ).bind(
          deliveryId,
          sub.id,
          campaignId,
          eventType,
          eventId,
          ssrfCheck.normalizedUrl,
          payloadSha,
          errMsg,
          durationMs,
          nowIso
        ),
        env.DB.prepare(
          `UPDATE customer_webhooks
           SET last_delivered_at = ?,
               consecutive_failures = consecutive_failures + 1,
               status = CASE WHEN consecutive_failures + 1 >= ? THEN 'disabled' ELSE status END,
               updated_at = ?
           WHERE id = ?`
        ).bind(nowIso, WEBHOOK_CIRCUIT_BREAKER_THRESHOLD, nowIso, sub.id)
      ]);
      return { delivery_id: deliveryId, webhook_id: sub.id, status: "failed", error: errMsg };
    } finally {
      signingSecret = "";
    }
  };

  const results = [];
  for (let i = 0; i < matchingSubs.length; i += WEBHOOK_FANOUT_BATCH_SIZE) {
    const batch = matchingSubs.slice(i, i + WEBHOOK_FANOUT_BATCH_SIZE);
    const settled = await Promise.allSettled(batch.map((sub) => deliverSingle(sub)));
    for (let j = 0; j < settled.length; j += 1) {
      const item = settled[j];
      if (item.status === "fulfilled" && item.value) {
        results.push(item.value);
      } else if (item.status === "rejected") {
        results.push({
          delivery_id: null,
          webhook_id: batch[j]?.id || null,
          status: "failed",
          error: redactString(item.reason?.message || "Webhook dispatch failed", 200)
        });
      }
    }
  }

  return { ok: true, event_id: eventId, dispatched: results.length, deliveries: results };
}

/**
 * Non-blocking webhook dispatch helper:
 * Runs `dispatchWebhookEvent` inside `ctx.waitUntil(...)` (or an explicit `waitUntil` callback) when
 * available so latency-sensitive HTTP / cron handlers never stall on slow customer endpoints,
 * falling back to `await` (try/catch safe) when no `waitUntil` hook is provided (e.g. unit tests).
 */
export async function scheduleWebhookDispatch(env, webhookParams, { ctx = null, waitUntil = null } = {}) {
  const waitUntilFn =
    typeof waitUntil === "function"
      ? waitUntil
      : typeof ctx?.waitUntil === "function"
        ? (promise) => ctx.waitUntil(promise)
        : null;

  const task = (async () => {
    try {
      return await dispatchWebhookEvent(env, webhookParams);
    } catch {
      return { ok: false, dispatched: 0, deliveries: [] };
    }
  })();

  if (waitUntilFn) {
    try {
      waitUntilFn(task);
      return { ok: true, scheduled_async: true };
    } catch {
      return await task;
    }
  }
  return await task;
}

/**
 * Agent wrappers enforcing API key scopes + campaign isolation.
 */
export async function agentListWebhooks(env, apiKeyCtx, { campaignId = null } = {}) {
  if (!apiKeyCtx?.user_id) return { ok: false, status: 401, code: "UNAUTHORIZED", error: "Valid API key is required." };
  if (!hasApiKeyScope(apiKeyCtx.scopes || [], "agent:campaign:read")) {
    return { ok: false, status: 403, code: "INSUFFICIENT_SCOPE", error: "API key lacks required scope 'agent:campaign:read'." };
  }
  return listCustomerWebhooks(env, { id: apiKeyCtx.user_id, role: "customer" }, {
    campaignId,
    scopedCampaignId: apiKeyCtx.campaign_id || null
  });
}

export async function agentCreateWebhook(env, apiKeyCtx, input = {}, ctx = {}) {
  if (!apiKeyCtx?.user_id) return { ok: false, status: 401, code: "UNAUTHORIZED", error: "Valid API key is required." };
  if (!hasApiKeyScope(apiKeyCtx.scopes || [], "agent:campaign:write")) {
    return { ok: false, status: 403, code: "INSUFFICIENT_SCOPE", error: "API key lacks required scope 'agent:campaign:write'." };
  }
  return createCustomerWebhook(env, { id: apiKeyCtx.user_id, role: "customer" }, input, {
    ...ctx,
    scopedCampaignId: apiKeyCtx.campaign_id || null
  });
}

export async function agentDeleteWebhook(env, apiKeyCtx, webhookId, ctx = {}) {
  if (!apiKeyCtx?.user_id) return { ok: false, status: 401, code: "UNAUTHORIZED", error: "Valid API key is required." };
  if (!hasApiKeyScope(apiKeyCtx.scopes || [], "agent:campaign:write")) {
    return { ok: false, status: 403, code: "INSUFFICIENT_SCOPE", error: "API key lacks required scope 'agent:campaign:write'." };
  }
  return deleteCustomerWebhook(env, { id: apiKeyCtx.user_id, role: "customer" }, webhookId, {
    ...ctx,
    scopedCampaignId: apiKeyCtx.campaign_id || null
  });
}

/**
 * Unified Campaign Real-Time Status Events Feed (`GET /api/v1/agent/campaigns/:id/events-feed`).
 * Combines Play track syncs, physical TINNO P780 QA completions (with screenshot URLs), setup observations,
 * daily human testing milestones, and webhook delivery statuses into a cursor-addressable chronological feed.
 */
export async function getCampaignUnifiedEventsFeed(
  env,
  actorUser,
  campaignId,
  { cursor = null, limit = 50, origin = "", scopedCampaignId = null } = {}
) {
  if (!actorUser || !actorUser.id) {
    return { ok: false, status: 401, code: "UNAUTHORIZED", error: "Authentication required." };
  }
  const cleanCampId = typeof campaignId === "string" ? campaignId.trim() : "";
  if (!cleanCampId) {
    return { ok: false, status: 400, code: "CAMPAIGN_ID_REQUIRED", error: "campaign_id is required." };
  }
  if (scopedCampaignId && scopedCampaignId !== cleanCampId) {
    return { ok: false, status: 403, code: "CAMPAIGN_SCOPE_MISMATCH", error: "API key is not authorized for this campaign." };
  }

  const camp = await env.DB.prepare("SELECT * FROM campaigns WHERE id = ? LIMIT 1").bind(cleanCampId).first();
  if (!camp) {
    return { ok: false, status: 404, code: "CAMPAIGN_NOT_FOUND", error: "Campaign not found." };
  }
  if (actorUser.role !== "admin" && camp.user_id !== actorUser.id) {
    return { ok: false, status: 403, code: "FORBIDDEN", error: "You do not own this campaign." };
  }

  const events = [];
  const cleanOrigin = typeof origin === "string" ? origin.replace(/\/+$/, "") : "";

  // 1. Play Track Sync events
  try {
    const syncRows = await env.DB.prepare(
      `SELECT * FROM play_track_sync_events WHERE campaign_id = ? ORDER BY synced_at DESC LIMIT 30`
    )
      .bind(camp.id)
      .all();
    for (const s of syncRows.results || []) {
      events.push({
        id: s.id,
        event_type: "setup.play_track.synced",
        occurred_at: s.synced_at,
        summary: `Play Developer API v3 synced track '${s.track_name}' with ${s.google_group} (v${s.latest_version_name || "?"}/${s.latest_version_code ?? "?"})`,
        counts_toward_human_testers: false,
        data: {
          track: s.track_name,
          google_group: s.google_group,
          google_groups_count: Number(s.google_groups_count || 1),
          latest_version_code: s.latest_version_code ?? null,
          latest_version_name: s.latest_version_name || null,
          edit_committed: Number(s.edit_committed) === 1
        }
      });
    }
  } catch {
    // pre-0009 fallback
  }

  // 2. Physical Device QA Runs (+ attached screenshot download URLs, actual device model)
  try {
    const qaRows = await env.DB.prepare(
      `SELECT r.id, r.job_id, r.device_id, r.attempt_no, r.outcome, r.evidence_status, r.observed_version_code,
              r.observed_version_name, r.ram_pss_mb, r.jank_pct, r.crash_count, r.anr_count,
              r.completed_at, r.started_at, j.aggregate_outcome, j.queue_lane,
              d.observed_model, d.label AS device_label
       FROM qa_runs r
       JOIN qa_jobs j ON j.id = r.job_id
       LEFT JOIN registered_devices d ON d.device_id = r.device_id
       WHERE r.campaign_id = ?
       ORDER BY COALESCE(r.completed_at, r.started_at) DESC
       LIMIT 30`
    )
      .bind(camp.id)
      .all();

    for (const r of qaRows.results || []) {
      const ssRes = await env.DB.prepare(
        `SELECT id, opaque_id, case_id, sha256 FROM qa_artifacts
         WHERE run_id = ? AND kind = 'screenshot' AND redacted = 1 AND storage_backend = 'r2_object' AND artifact_status = 'present'
         ORDER BY created_at ASC LIMIT 12`
      )
        .bind(r.id)
        .all();
      const screenshots = (ssRes.results || []).map((a) => ({
        artifact_id: a.id,
        opaque_id: a.opaque_id || null,
        case_id: a.case_id || null,
        sha256: a.sha256,
        download_url: `${cleanOrigin}/api/v1/agent/artifacts/${encodeURIComponent(a.id)}/raw`
      }));
      const deviceModel = r.observed_model || r.device_label || r.device_id || "Android device";
      events.push({
        id: `qa_${r.id}`,
        event_type: "qa.p780_run.completed",
        occurred_at: r.completed_at || r.started_at,
        summary: `Physical ${deviceModel} run ${r.job_id} finished (${r.aggregate_outcome || r.outcome}, ${screenshots.length} screenshot${screenshots.length === 1 ? "" : "s"})`,
        counts_toward_human_testers: false,
        data: {
          run_id: r.id,
          job_id: r.job_id,
          device_id: r.device_id,
          device_model: deviceModel,
          queue_lane: r.queue_lane || "L1_standard",
          outcome: r.outcome,
          aggregate_outcome: r.aggregate_outcome || r.outcome,
          evidence_status: r.evidence_status,
          ram_pss_mb: r.ram_pss_mb ?? null,
          jank_pct: r.jank_pct ?? null,
          crash_count: r.crash_count ?? null,
          anr_count: r.anr_count ?? null,
          screenshots
        }
      });
    }
  } catch {
    // non-fatal
  }

  // 3. Observed Human Testing Daily Milestones (strictly from tester_optin_events + service_windows, falling back to verified daily_checkins — INV-01)
  try {
    const [latestWin, optInDaysRes] = await Promise.all([
      env.DB.prepare(
        `SELECT id, attempt_no, service_days, status, started_at, service_end_at, ended_at
         FROM service_windows
         WHERE campaign_id = ?
         ORDER BY attempt_no DESC
         LIMIT 1`
      )
        .bind(camp.id)
        .first()
        .catch(() => null),
      env.DB.prepare(
        `SELECT substr(observed_at, 1, 10) AS date_str,
                COUNT(DISTINCT tester_id) AS testers_count,
                MAX(observed_at) AS latest_at,
                MAX(CASE WHEN verification_state = 'verified_source' THEN 1 ELSE 0 END) AS has_verified
         FROM tester_optin_events
         WHERE campaign_id = ?
           AND event_type IN ('opt_in', 'participation', 'feedback')
           AND provenance != 'legacy_unverified'
           AND verification_state NOT IN ('invalidated', 'legacy_unverified')
         GROUP BY substr(observed_at, 1, 10)
         ORDER BY date_str ASC
         LIMIT 30`
      )
        .bind(camp.id)
        .all()
        .catch(() => ({ results: [] }))
    ]);

    const optInDays = optInDaysRes.results || [];
    if (optInDays.length > 0) {
      const winStartDateMs =
        latestWin?.started_at ? Date.parse(`${String(latestWin.started_at).slice(0, 10)}T00:00:00.000Z`) : NaN;
      optInDays.forEach((row, idx) => {
        const rowDateMs = Date.parse(`${row.date_str}T00:00:00.000Z`);
        const dayNum =
          Number.isFinite(winStartDateMs) && Number.isFinite(rowDateMs)
            ? Math.max(1, Math.floor((rowDateMs - winStartDateMs) / 86_400_000) + 1)
            : idx + 1;
        const verified = Number(row.has_verified || 0) === 1;
        events.push({
          id: `day_${camp.id}_${row.date_str}`,
          event_type: "testing.daily_milestone",
          occurred_at: row.latest_at || `${row.date_str}T00:00:00.000Z`,
          summary: `Observed Day ${dayNum} milestone (${row.testers_count} active human tester${Number(row.testers_count) === 1 ? "" : "s"}, ${verified ? "verified_source" : "reported"})`,
          counts_toward_human_testers: true,
          data: {
            day_number: dayNum,
            date_str: row.date_str,
            testers_observed: Number(row.testers_count || 0),
            status: verified ? "verified_observed" : "reported_observed",
            provenance: verified ? "verified_source" : "tester_attested",
            service_window_id: latestWin?.id || null,
            service_window_status: latestWin?.status || null
          }
        });
      });
    } else {
      const checkins = await env.DB.prepare(
        `SELECT id, day_number, date_str, status, provenance, created_at
         FROM daily_checkins
         WHERE campaign_id = ? AND provenance IN ('verified_human', 'verified_v12')
         ORDER BY day_number DESC
         LIMIT 30`
      )
        .bind(camp.id)
        .all();
      for (const d of checkins.results || []) {
        events.push({
          id: `day_${d.id}`,
          event_type: "testing.daily_milestone",
          occurred_at: d.created_at || `${d.date_str}T00:00:00.000Z`,
          summary: `Observed Day ${d.day_number} milestone (${d.status})`,
          counts_toward_human_testers: true,
          data: {
            day_number: Number(d.day_number),
            date_str: d.date_str,
            status: d.status,
            provenance: d.provenance
          }
        });
      }
    }
  } catch {
    // non-fatal
  }

  // 4. Outbound Webhook Deliveries
  try {
    const delivRows = await env.DB.prepare(
      `SELECT id, webhook_id, event_type, http_status, delivery_status, delivered_at
       FROM webhook_deliveries
       WHERE campaign_id = ?
       ORDER BY delivered_at DESC
       LIMIT 20`
    )
      .bind(camp.id)
      .all();
    for (const w of delivRows.results || []) {
      events.push({
        id: w.id,
        event_type: "webhook.delivery",
        occurred_at: w.delivered_at,
        summary: `Webhook ${w.event_type} -> ${w.delivery_status} (HTTP ${w.http_status ?? "n/a"})`,
        counts_toward_human_testers: false,
        data: {
          webhook_id: w.webhook_id,
          source_event_type: w.event_type,
          http_status: w.http_status ?? null,
          delivery_status: w.delivery_status
        }
      });
    }
  } catch {
    // non-fatal
  }

  // Sort chronologically (oldest -> newest for cursor/SSE streaming)
  events.sort((a, b) => String(a.occurred_at || "").localeCompare(String(b.occurred_at || "")) || String(a.id).localeCompare(String(b.id)));

  let filtered = events;
  if (typeof cursor === "string" && cursor.trim()) {
    const idx = events.findIndex((e) => e.id === cursor.trim());
    if (idx >= 0) {
      filtered = events.slice(idx + 1);
    } else {
      // Aged-out or unknown cursor must return [] rather than replaying historical events
      filtered = [];
    }
  }

  const boundedLimit = Math.max(1, Math.min(200, Number(limit) || 50));
  const slice = filtered.slice(0, boundedLimit);
  const nextCursor = slice.length > 0 ? slice[slice.length - 1].id : cursor || null;

  return {
    ok: true,
    status: 200,
    campaign_id: camp.id,
    app_package: camp.app_package,
    campaign_status: camp.status,
    setup_state: camp.setup_state,
    delivery_state: camp.delivery_state,
    cursor: cursor || null,
    next_cursor: nextCursor,
    total_events: slice.length,
    events: slice,
    counts_toward_human_testers: false
  };
}

/**
 * Format a unified events feed result as a standard Server-Sent Events (`text/event-stream`) body.
 */
export function formatEventsFeedAsSse(feedResult) {
  const lines = [];
  lines.push(`: gootester-events-feed campaign=${feedResult.campaign_id} status=${feedResult.campaign_status}`);
  lines.push(`retry: 5000`);
  lines.push("");
  for (const ev of feedResult.events || []) {
    lines.push(`id: ${ev.id}`);
    lines.push(`event: ${ev.event_type}`);
    lines.push(`data: ${JSON.stringify(ev)}`);
    lines.push("");
  }
  lines.push(`event: feed.snapshot_complete`);
  lines.push(
    `data: ${JSON.stringify({
      campaign_id: feedResult.campaign_id,
      next_cursor: feedResult.next_cursor,
      total_events: feedResult.total_events
    })}`
  );
  lines.push("");
  return lines.join("\n");
}
