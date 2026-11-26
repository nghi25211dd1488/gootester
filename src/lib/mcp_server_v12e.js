/**
 * src/lib/mcp_server_v12e.js — GOOtester V12-E Native Streamable HTTP MCP Server (`POST /api/mcp`)
 * ------------------------------------------------------------------------------------------------
 * Implements Model Context Protocol (JSON-RPC 2.0, protocolVersion "2024-11-05") on Cloudflare Workers:
 * - Methods: `initialize`, `notifications/initialized`, `ping`, `tools/list`, `tools/call`,
 *            `prompts/list`, `prompts/get`.
 * - 10 scoped MCP tools backed by real D1/R2/V12-D/V12-E domain handlers.
 * - 3 workflow MCP prompts (`gootester-preflight`, `gootester-add-qa-hook`, `gootester-fix-feedback`).
 * - Strictly enforces Bearer `gt_live_...` API key authentication, per-tool scope checks,
 *   tenant & campaign isolation, secret redaction, `C-025` (`counts_toward_human_testers: false`),
 *   and `INV-01` truthfulness.
 */

import { SECURITY_HEADERS, redactString } from "./crypto_utils.js";
import { hasApiKeyScope } from "./auth_security.js";
import {
  agentBootstrapCampaign,
  agentCheckPlaySetup,
  agentGet14DayProgress,
  agentGetQaJobDiagnostics,
  agentListFeedbackAndBugs,
  agentUploadReleaseAndRun,
  agentUpsertTestAccounts,
  agentWhoAmI
} from "./agent_api_v12e.js";
import {
  SUPPORTED_QA_HOOK_FRAMEWORKS,
  buildQaHookSnippetForFramework
} from "./ide_bundle_v12e.js";
import { getProductionAnswersForAgent } from "./production_composer_v12e.js";
import { agentReportPlayTrackSynced } from "./play_console_sync_v12f.js";
import { VALID_WEBHOOK_EVENTS, agentCreateWebhook } from "./webhooks_v12f.js";

export { buildQaHookSnippetForFramework };

export const MCP_PROTOCOL_VERSION = "2024-11-05";
export const MCP_SERVER_INFO = Object.freeze({
  name: "gootester-mcp",
  version: "12.5.0"
});

const SUPPORTED_HOOK_FRAMEWORKS = new Set(SUPPORTED_QA_HOOK_FRAMEWORKS);

export const MCP_TOOL_DEFINITIONS = Object.freeze([
  {
    name: "gootester_whoami_and_quota",
    description:
      "Inspect authenticated developer profile, scoped campaigns, daily AI-agent trigger quotas (Basic/Standard/Premium), and live TINNO P780 hardware queue depth.",
    requiredScopes: ["agent:campaign:read"],
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false
    }
  },
  {
    name: "gootester_bootstrap_campaign",
    description:
      "Create or update a GOOtester campaign draft from Android project parameters; optionally redeem a 100% promo code or return the checkout path.",
    requiredScopes: ["agent:campaign:write"],
    inputSchema: {
      type: "object",
      properties: {
        app_package: { type: "string", description: "Android applicationId (e.g. com.company.app)" },
        app_name: { type: "string" },
        version_code: { type: "integer", minimum: 1 },
        version_name: { type: "string" },
        plan_tier: { type: "string", enum: ["basic", "standard", "premium"] },
        promo_code: { type: "string", description: "Optional promo code to activate campaign" }
      },
      required: ["app_package"]
    }
  },
  {
    name: "gootester_get_qa_hook_snippet",
    description:
      "Return a non-invasive staging/QA code snippet so the Android app accepts `--es gootester_qa_identity qa_acct_XX` and exposes `qa_identity:qa_acct_XX` for TINNO P780 rotation verification.",
    requiredScopes: ["agent:campaign:read"],
    inputSchema: {
      type: "object",
      properties: {
        framework: {
          type: "string",
          enum: ["kotlin_compose", "android_views", "flutter", "react_native"]
        },
        app_package: { type: "string" }
      },
      required: ["framework", "app_package"]
    }
  },
  {
    name: "gootester_upsert_test_accounts",
    description:
      "Encrypt app-scoped test accounts with AES-256-GCM into the V12-D qa_account_pool vault for automated multi-account rotation on TINNO P780 (zero plaintext secrets stored).",
    requiredScopes: ["agent:release:write"],
    inputSchema: {
      type: "object",
      properties: {
        campaign_id: { type: "string" },
        login_recipe_mode: {
          type: "string",
          enum: ["intent_qa_fixture", "deeplink_token_auth", "ui_credential_form", "anonymous_guest_flow"]
        },
        accounts: {
          type: "array",
          minItems: 1,
          maxItems: 20,
          items: {
            type: "object",
            properties: {
              opaque_id: { type: "string" },
              display_label: { type: "string" },
              username: { type: "string" },
              password: { type: "string" },
              auth_token: { type: "string" },
              deeplink_url: { type: "string" },
              deeplink_uri: { type: "string" }
            },
            required: ["opaque_id"]
          }
        }
      },
      required: ["campaign_id", "accounts"]
    }
  },
  {
    name: "gootester_upload_release_and_run_p780",
    description:
      "Store a verified APK release in Cloudflare R2 and immediately enqueue a physical TINNO P780 hardware QA job (L0_express/L1_standard/L2_deep subject to plan quota; counts_toward_human_testers=false).",
    requiredScopes: ["agent:release:write", "agent:qa:trigger"],
    inputSchema: {
      type: "object",
      properties: {
        campaign_id: { type: "string" },
        version_code: { type: "integer", minimum: 1 },
        version_name: { type: "string" },
        apk_sha256: { type: "string" },
        apk_base64_or_r2_token: { type: "string" },
        apk_base64: { type: "string" },
        queue_lane: { type: "string", enum: ["L0_express", "L1_standard", "L2_deep"] },
        rotation_count: { type: "integer", enum: [1, 3, 5, 20] },
        login_recipe_mode: {
          type: "string",
          enum: ["intent_qa_fixture", "deeplink_token_auth", "ui_credential_form", "anonymous_guest_flow"]
        },
        idempotency_key: { type: "string" }
      },
      required: ["campaign_id", "version_code", "version_name"]
    }
  },
  {
    name: "gootester_get_p780_run_diagnostics",
    description:
      "Fetch AI-ready diagnostics for a TINNO P780 hardware QA job: measured RAM PSS, session leak delta, jank %, crash/ANR counts, redacted stacktrace lines with clickable file:line references, cases, and R2 artifact hashes.",
    requiredScopes: ["agent:campaign:read"],
    inputSchema: {
      type: "object",
      properties: {
        job_id: { type: "string" }
      },
      required: ["job_id"]
    }
  },
  {
    name: "gootester_check_play_setup",
    description:
      "Verify canonical Google Play closed testing opt-in URL reachability and return the Google Group email to add in Play Console.",
    requiredScopes: ["agent:campaign:write"],
    inputSchema: {
      type: "object",
      properties: {
        campaign_id: { type: "string" },
        play_optin_url: { type: "string" }
      },
      required: ["campaign_id"]
    }
  },
  {
    name: "gootester_list_feedback_and_bugs",
    description:
      "List observed human tester feedback and physical TINNO P780 hardware failures for a campaign so an IDE agent can plan and implement fixes.",
    requiredScopes: ["agent:campaign:read"],
    inputSchema: {
      type: "object",
      properties: {
        campaign_id: { type: "string" },
        unresolved_only: { type: "boolean" }
      },
      required: ["campaign_id"]
    }
  },
  {
    name: "gootester_get_14day_progress",
    description:
      "Read dual-clock 14-day closed testing progress (Service Window Clock, Google Play clock, verified human tester participation summary, and missing prerequisites).",
    requiredScopes: ["agent:campaign:read"],
    inputSchema: {
      type: "object",
      properties: {
        campaign_id: { type: "string" }
      },
      required: ["campaign_id"]
    }
  },
  {
    name: "gootester_compose_production_packet",
    description:
      "Compose an evidence-backed Google Play Production Access packet and 4 factual English draft answers strictly from observed D1 records (zero fabricated counts; P780 runs clearly separated from human testers).",
    requiredScopes: ["agent:packet:export"],
    inputSchema: {
      type: "object",
      properties: {
        campaign_id: { type: "string" }
      },
      required: ["campaign_id"]
    }
  },
  {
    name: "gootester_sync_play_closed_track",
    description:
      "Zero-trust Google Play Developer API v3 Closed Testing track sync: return local CLI/Gradle commands so Service Account JSON never leaves the developer's machine, OR report verified local track discovery & testers@gootester.com Google Group merge to auto-complete setup and launch.",
    requiredScopes: ["agent:campaign:write"],
    inputSchema: {
      type: "object",
      properties: {
        campaign_id: { type: "string" },
        report_local_sync: {
          type: "boolean",
          description: "Set true after running scripts/gootester-play-sync.mjs locally to record non-secret track metadata & auto-launch."
        },
        track: { type: "string", description: "Closed testing track name (e.g. alpha)" },
        google_group: { type: "string", description: "Merged Google Group email (default testers@gootester.com)" },
        google_groups_count: { type: "integer", minimum: 1 },
        google_group_added: { type: "boolean" },
        latest_version_code: { type: "integer", minimum: 1 },
        latest_version_name: { type: "string" },
        release_status: { type: "string" },
        edit_committed: { type: "boolean" },
        auto_launch: { type: "boolean" }
      },
      required: ["campaign_id"]
    }
  },
  {
    name: "gootester_subscribe_webhook",
    description:
      "Register an SSRF-validated HTTPS outbound webhook subscription signed with HMAC-SHA256 (X-GOOtester-Signature) for continuous campaign status tracking (setup.play_track.synced, qa.p780_run.completed, testing.daily_milestone, campaign.production_packet.ready).",
    requiredScopes: ["agent:campaign:write"],
    inputSchema: {
      type: "object",
      properties: {
        target_url: { type: "string", description: "Public HTTPS webhook listener URL" },
        label: { type: "string" },
        campaign_id: { type: "string", description: "Optional campaign scope" },
        events: {
          type: "array",
          items: { type: "string", enum: [...VALID_WEBHOOK_EVENTS] }
        }
      },
      required: ["target_url"]
    }
  }
]);

export const MCP_PROMPT_DEFINITIONS = Object.freeze([
  {
    name: "gootester-preflight",
    description:
      "Build the current Android APK, upload it to GOOtester, run an L0_express smoke test on the physical TINNO P780 device, and automatically fix any detected crashes or ANRs.",
    arguments: [
      { name: "campaign_id", description: "Optional GOOtester campaign ID", required: false },
      { name: "app_package", description: "Optional Android applicationId", required: false }
    ]
  },
  {
    name: "gootester-add-qa-hook",
    description:
      "Integrate the non-invasive staging-only `gootester_qa_identity` intent hook into MainActivity so TINNO P780 can run multi-account rotation verification.",
    arguments: [
      { name: "framework", description: "kotlin_compose | android_views | flutter | react_native", required: false },
      { name: "app_package", description: "Android applicationId", required: false }
    ]
  },
  {
    name: "gootester-fix-feedback",
    description:
      "Read all recent human tester feedback and TINNO P780 hardware bug reports for this app, propose targeted code fixes, and prepare a new release build.",
    arguments: [
      { name: "campaign_id", description: "GOOtester campaign ID", required: true }
    ]
  },
  {
    name: "gootester-autopilot",
    description:
      "Run the 100% automated end-to-end customer workflow: bootstrap campaign, zero-trust local Play Closed Testing track & testers@gootester.com Google Group sync, streaming binary APK upload to physical TINNO P780, download PNG screenshots, and subscribe to live status tracking.",
    arguments: [
      { name: "app_package", description: "Android applicationId", required: false },
      { name: "campaign_id", description: "Optional existing campaign ID", required: false }
    ]
  }
]);

function buildPromptMessages(promptName, args = {}) {
  const safeCampaign = redactString(String(args?.campaign_id || "<your_campaign_id>"), 80);
  const safePackage = redactString(String(args?.app_package || "<com.yourstudio.app>"), 120);
  const safeFramework = SUPPORTED_HOOK_FRAMEWORKS.has(String(args?.framework || "").trim().toLowerCase())
    ? String(args.framework).trim().toLowerCase()
    : "kotlin_compose";

  if (promptName === "gootester-preflight") {
    return {
      description: MCP_PROMPT_DEFINITIONS[0].description,
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text:
              `Run a complete GOOtester physical TINNO P780 preflight for campaign '${safeCampaign}' (${safePackage}):\n` +
              `1. Call gootester_whoami_and_quota to verify campaign entitlement and remaining daily quota.\n` +
              `2. Build the latest APK locally, compute its SHA-256, and call gootester_upload_release_and_run_p780 on queue_lane='L0_express' (rotation_count=1).\n` +
              `3. Poll gootester_get_p780_run_diagnostics until completion.\n` +
              `4. If any crash, ANR, or high RAM leak delta is observed, inspect the referenced file:line stacktrace, fix the root cause in code, rebuild, and re-verify on P780.`
          }
        }
      ]
    };
  }

  if (promptName === "gootester-add-qa-hook") {
    return {
      description: MCP_PROMPT_DEFINITIONS[1].description,
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text:
              `Integrate GOOtester's staging-only QA Identity Hook for '${safePackage}' (${safeFramework}):\n` +
              `1. Call gootester_get_qa_hook_snippet with framework='${safeFramework}' and app_package='${safePackage}'.\n` +
              `2. Guard the hook strictly behind debug/staging build flags (never active in Play Store release builds).\n` +
              `3. Ensure launching with \`--es gootester_qa_identity qa_acct_01\` loads the test fixture and exposes semantic label \`qa_identity:qa_acct_01\`.\n` +
              `4. Never automate Google Sign-In or Play Store credentials.`
          }
        }
      ]
    };
  }

  if (promptName === "gootester-fix-feedback") {
    return {
      description: MCP_PROMPT_DEFINITIONS[2].description,
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text:
              `Triage and fix feedback for GOOtester campaign '${safeCampaign}':\n` +
              `1. Call gootester_list_feedback_and_bugs with campaign_id='${safeCampaign}' and unresolved_only=true.\n` +
              `2. Group findings by severity (blocker/major/minor), separating consented human tester feedback from TINNO P780 hardware findings.\n` +
              `3. Implement minimal, clean code fixes with unit tests, bump versionCode, and verify the updated build via gootester_upload_release_and_run_p780.`
          }
        }
      ]
    };
  }

  if (promptName === "gootester-autopilot") {
    return {
      description: MCP_PROMPT_DEFINITIONS[3].description,
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text:
              `Execute 100% automated GOOtester Autopilot for '${safePackage}' (campaign '${safeCampaign}'):\n` +
              `1. Call gootester_bootstrap_campaign to create/update the campaign draft (and redeem promo_code if provided).\n` +
              `2. Call gootester_sync_play_closed_track to run local zero-trust scripts/gootester-play-sync.mjs (adds testers@gootester.com to Closed Testing track without uploading Service Account keys) and report sync metadata.\n` +
              `3. Stream the built .apk via PUT /api/v1/agent/releases/upload-binary?run_qa=1 (or run node scripts/gootester-autopilot.mjs / ./gradlew gootesterAutopilot) to execute physical TINNO P780 verification.\n` +
              `4. Poll gootester_get_p780_run_diagnostics, download captured PNG screenshots from download_url, and optionally call gootester_subscribe_webhook for 14-day status updates (remember counts_toward_human_testers=false for P780 QA).`
          }
        }
      ]
    };
  }

  return null;
}

/**
 * Compose factual Google Play Production Access packet via `production_composer_v12e.js`.
 */
async function defaultComposeProductionPacket(env, apiKeyCtx, input = {}) {
  return getProductionAnswersForAgent(env, apiKeyCtx, input.campaign_id);
}

const MCP_SECRET_KEY_RE =
  /^(?:raw_key|password|passwd|pwd|secret|client_secret|private_key|auth_token|access_token|refresh_token|lease_token|session_token|authorization|cookie|key_hash|secret_hash|ciphertext_b64|iv_b64|issued_key_cipher_b64|issued_key_iv_b64|issued_key_tag_b64|password_hash|password_salt)$/i;

function redactMcpString(input) {
  if (typeof input !== "string") return "";
  let s = input;
  s = s.replace(/gt_live_[A-Za-z0-9_-]{8,}/g, "[REDACTED_API_KEY]");
  s = s.replace(/gts_[A-Za-z0-9_-]{8,}/g, "[REDACTED_SESSION]");
  s = s.replace(/whsec_[A-Za-z0-9+/=_-]+/g, "[REDACTED_WEBHOOK_SECRET]");
  s = s.replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [REDACTED]");
  s = s.replace(/pbkdf2(?:_sha256)?[:$][A-Za-z0-9$:_]+/gi, "[REDACTED_HASH]");
  s = s.replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, "[REDACTED_JWT]");
  s = s.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, (match) => {
    const lower = match.toLowerCase();
    if (lower.endsWith("@gootester.com") || lower === "gootester-community@googlegroups.com") return match;
    return "[REDACTED_EMAIL]";
  });
  return s;
}

function redactMcpOutput(value, depth = 0, seen = new WeakSet()) {
  if (value === null || value === undefined) return value;
  if (typeof value === "boolean" || typeof value === "number") return value;
  if (typeof value === "string") return redactMcpString(value);
  if (depth > 8) return "[MAX_DEPTH]";
  if (Array.isArray(value)) {
    return value.slice(0, 100).map((item) => redactMcpOutput(item, depth + 1, seen));
  }
  if (typeof value === "object") {
    if (seen.has(value)) return "[CIRCULAR]";
    seen.add(value);
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (MCP_SECRET_KEY_RE.test(k)) {
        out[k] = "[REDACTED]";
      } else {
        out[k] = redactMcpOutput(v, depth + 1, seen);
      }
    }
    return out;
  }
  return "[UNSUPPORTED]";
}

function jsonRpcResult(id, result) {
  return { jsonrpc: "2.0", id, result };
}

function jsonRpcError(id, code, message, data = undefined) {
  const err = { code, message: redactString(String(message || "MCP error"), 300) };
  if (data !== undefined) err.data = redactMcpOutput(data);
  return { jsonrpc: "2.0", id: id ?? null, error: err };
}

function makeToolSuccess(payload) {
  const safe = redactMcpOutput(payload);
  return {
    content: [{ type: "text", text: JSON.stringify(safe, null, 2) }],
    structuredContent: safe,
    isError: false
  };
}

function makeToolError(code, message, extra = {}) {
  const safe = redactMcpOutput({
    ok: false,
    error_code: code,
    message: redactString(String(message || "Tool execution failed."), 300),
    ...extra
  });
  return {
    content: [{ type: "text", text: JSON.stringify(safe, null, 2) }],
    structuredContent: safe,
    isError: true
  };
}

/**
 * Execute a single JSON-RPC 2.0 MCP payload given an already-authenticated `apiKeyCtx`.
 */
export async function executeMcpRpcMessage(env, apiKeyCtx, rpc, ctx = {}) {
  if (!rpc || typeof rpc !== "object" || Array.isArray(rpc)) {
    return { httpStatus: 400, body: jsonRpcError(null, -32600, "Invalid JSON-RPC 2.0 request object.") };
  }

  const id = Object.prototype.hasOwnProperty.call(rpc, "id") ? rpc.id : undefined;
  const method = typeof rpc.method === "string" ? rpc.method.trim() : "";

  if (rpc.jsonrpc !== "2.0" || !method) {
    return { httpStatus: 400, body: jsonRpcError(id ?? null, -32600, "Invalid Request: jsonrpc='2.0' and method are required.") };
  }

  // Notifications
  if (method === "notifications/initialized" || method === "notifications/cancelled") {
    if (id === undefined) {
      return { httpStatus: 202, body: null };
    }
    return { httpStatus: 200, body: jsonRpcResult(id, {}) };
  }

  if (method === "ping") {
    return { httpStatus: 200, body: jsonRpcResult(id ?? null, {}) };
  }

  if (method === "initialize") {
    return {
      httpStatus: 200,
      body: jsonRpcResult(id ?? null, {
        protocolVersion: MCP_PROTOCOL_VERSION,
        capabilities: {
          tools: {},
          prompts: {}
        },
        serverInfo: MCP_SERVER_INFO
      })
    };
  }

  if (method === "tools/list") {
    return {
      httpStatus: 200,
      body: jsonRpcResult(id ?? null, {
        tools: MCP_TOOL_DEFINITIONS.map((t) => ({
          name: t.name,
          description: t.description,
          inputSchema: t.inputSchema
        }))
      })
    };
  }

  if (method === "prompts/list") {
    return {
      httpStatus: 200,
      body: jsonRpcResult(id ?? null, {
        prompts: MCP_PROMPT_DEFINITIONS.map((p) => ({
          name: p.name,
          description: p.description,
          arguments: p.arguments
        }))
      })
    };
  }

  if (method === "prompts/get") {
    const params = rpc.params && typeof rpc.params === "object" ? rpc.params : {};
    const promptName = typeof params.name === "string" ? params.name.trim() : "";
    if (!promptName) {
      return { httpStatus: 200, body: jsonRpcError(id ?? null, -32602, "Prompt name is required.") };
    }
    const promptRes = buildPromptMessages(promptName, params.arguments || {});
    if (!promptRes) {
      return { httpStatus: 200, body: jsonRpcError(id ?? null, -32602, `Unknown prompt '${promptName}'.`) };
    }
    return { httpStatus: 200, body: jsonRpcResult(id ?? null, promptRes) };
  }

  if (method === "tools/call") {
    const params = rpc.params && typeof rpc.params === "object" ? rpc.params : {};
    const toolName = typeof params.name === "string" ? params.name.trim() : "";
    const args = params.arguments && typeof params.arguments === "object" && !Array.isArray(params.arguments)
      ? params.arguments
      : {};

    const toolDef = MCP_TOOL_DEFINITIONS.find((t) => t.name === toolName);
    if (!toolDef) {
      return { httpStatus: 200, body: jsonRpcError(id ?? null, -32602, `Unknown MCP tool '${toolName}'.`) };
    }

    // Enforce per-tool scope authorization
    for (const reqScope of toolDef.requiredScopes) {
      if (!hasApiKeyScope(apiKeyCtx?.scopes || [], reqScope)) {
        return {
          httpStatus: 200,
          body: jsonRpcResult(
            id ?? null,
            makeToolError("INSUFFICIENT_SCOPE", `API key lacks required scope '${reqScope}' for tool '${toolName}'.`, {
              required_scope: reqScope,
              tool: toolName
            })
          )
        };
      }
    }

    const fetchFn = typeof ctx.fetchFn === "function" ? ctx.fetchFn : globalThis.fetch;
    let res;
    try {
      switch (toolName) {
        case "gootester_whoami_and_quota":
          res = await agentWhoAmI(env, apiKeyCtx, ctx);
          break;
        case "gootester_bootstrap_campaign":
          res = await agentBootstrapCampaign(env, apiKeyCtx, args, ctx);
          break;
        case "gootester_get_qa_hook_snippet": {
          const snippet = buildQaHookSnippetForFramework(args.framework, args.app_package);
          res = { ok: true, status: 200, ...snippet };
          break;
        }
        case "gootester_upsert_test_accounts":
          res = await agentUpsertTestAccounts(env, apiKeyCtx, args, ctx);
          break;
        case "gootester_upload_release_and_run_p780": {
          const normalized = { ...args };
          delete normalized.apk_r2_key;
          if (typeof args.apk_base64_or_r2_token === "string" && args.apk_base64_or_r2_token.trim()) {
            const val = args.apk_base64_or_r2_token.trim();
            if (val.startsWith("r2://") || val.startsWith("apks/")) {
              res = {
                ok: false,
                status: 422,
                code: "ARBITRARY_R2_KEY_FORBIDDEN",
                error: "Raw R2 keys cannot be supplied directly; provide apk_base64 or upload via PUT /api/v1/agent/releases/upload-binary."
              };
              break;
            }
            normalized.apk_base64 = val;
          }
          res = await agentUploadReleaseAndRun(env, apiKeyCtx, normalized, ctx);
          break;
        }
        case "gootester_get_p780_run_diagnostics":
          res = await agentGetQaJobDiagnostics(env, apiKeyCtx, String(args.job_id || "").trim(), ctx);
          break;
        case "gootester_check_play_setup":
          res = await agentCheckPlaySetup(env, apiKeyCtx, args, fetchFn, ctx);
          break;
        case "gootester_list_feedback_and_bugs":
          res = await agentListFeedbackAndBugs(env, apiKeyCtx, args, ctx);
          break;
        case "gootester_get_14day_progress":
          res = await agentGet14DayProgress(env, apiKeyCtx, args, ctx);
          break;
        case "gootester_compose_production_packet": {
          const composer =
            typeof ctx.composeProductionPacketFn === "function"
              ? ctx.composeProductionPacketFn
              : defaultComposeProductionPacket;
          res = await composer(env, apiKeyCtx, args, ctx);
          break;
        }
        case "gootester_sync_play_closed_track": {
          const campId = String(args.campaign_id || "").trim();
          if (args.report_local_sync === true) {
            res = await agentReportPlayTrackSynced(env, apiKeyCtx, campId, args, ctx);
          } else {
            const camp = await env.DB.prepare("SELECT id, user_id, app_package, google_group FROM campaigns WHERE id = ? LIMIT 1")
              .bind(campId)
              .first();
            if (!camp) {
              res = { ok: false, status: 404, code: "CAMPAIGN_NOT_FOUND", error: "Campaign not found." };
            } else if (camp.user_id !== apiKeyCtx.user_id) {
              res = { ok: false, status: 403, code: "FORBIDDEN", error: "You do not own this campaign." };
            } else if (apiKeyCtx.campaign_id && apiKeyCtx.campaign_id !== camp.id) {
              res = { ok: false, status: 403, code: "CAMPAIGN_SCOPE_MISMATCH", error: "API key is not authorized for this campaign." };
            } else {
              const grp = camp.google_group || "gootester-community@googlegroups.com";
              const originBase = (ctx.origin || "https://gootester.com").replace(/\/+$/, "");
              res = {
                ok: true,
                status: 200,
                mode: "local_delegated_zero_trust",
                campaign_id: camp.id,
                app_package: camp.app_package,
                google_group: grp,
                report_endpoint: `${originBase}/api/v1/agent/campaigns/${encodeURIComponent(camp.id)}/play-track-synced`,
                local_cli_command: `node scripts/gootester-play-sync.mjs --package ${camp.app_package} --campaign-id ${camp.id} --group ${grp} --service-account "$GOOGLE_APPLICATION_CREDENTIALS" --api-url "${originBase}"`,
                gradle_task: "./gradlew gootesterAutoSetupPlayTrack",
                zero_key_retention: true,
                counts_toward_human_testers: false
              };
            }
          }
          break;
        }
        case "gootester_subscribe_webhook": {
          res = await agentCreateWebhook(env, apiKeyCtx, args, ctx);
          break;
        }
        default:
          return { httpStatus: 200, body: jsonRpcError(id ?? null, -32601, `Unhandled tool '${toolName}'.`) };
      }
    } catch (err) {
      return {
        httpStatus: 200,
        body: jsonRpcResult(
          id ?? null,
          makeToolError("TOOL_EXECUTION_ERROR", "Tool execution failed due to an internal error.", {
            tool: toolName
          })
        )
      };
    }

    if (!res || !res.ok) {
      return {
        httpStatus: 200,
        body: jsonRpcResult(
          id ?? null,
          makeToolError(res?.code || "TOOL_ERROR", res?.error || res?.message || "Tool request failed.", {
            http_status: res?.status || 400,
            tool: toolName
          })
        )
      };
    }

    const cleanOut = { ...res };
    delete cleanOut.status;
    delete cleanOut.http_status;
    return { httpStatus: 200, body: jsonRpcResult(id ?? null, makeToolSuccess(cleanOut)) };
  }

  return { httpStatus: 200, body: jsonRpcError(id ?? null, -32601, `Method '${method}' not found.`) };
}

/**
 * HTTP entry point for `POST /api/mcp`.
 * Expects authenticated `apiKeyCtx` and pre-parsed JSON-RPC body.
 */
export async function handleMcpHttpRequest(env, apiKeyCtx, rpcPayload, ctx = {}) {
  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    ...SECURITY_HEADERS,
    ...(ctx.corsHeaders || {})
  });
  if (ctx.requestId) headers.set("X-Request-Id", ctx.requestId);

  const outcome = await executeMcpRpcMessage(env, apiKeyCtx, rpcPayload, ctx);
  if (outcome.body === null) {
    return new Response(null, { status: outcome.httpStatus || 202, headers });
  }
  return new Response(JSON.stringify(outcome.body), {
    status: outcome.httpStatus || 200,
    headers
  });
}
