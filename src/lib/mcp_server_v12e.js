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
import { buildHonestEvidenceReport } from "./evidence_qa.js";
import { computeHumanSummaryDTO, computeServiceClockDTO } from "./human_testers_v12a.js";

export const MCP_PROTOCOL_VERSION = "2024-11-05";
export const MCP_SERVER_INFO = Object.freeze({
  name: "gootester-mcp",
  version: "12.5.0"
});

const SUPPORTED_HOOK_FRAMEWORKS = new Set([
  "kotlin_compose",
  "android_views",
  "flutter",
  "react_native"
]);

/**
 * Generate a non-invasive staging/QA-only QA Identity Hook snippet for `gootester_qa_identity`.
 * Preserves C-025 & Play Store compliance: strictly app-scoped QA fixture hook, zero Google login automation.
 */
export function buildQaHookSnippetForFramework(framework = "kotlin_compose", appPackage = "com.example.app") {
  const fw = SUPPORTED_HOOK_FRAMEWORKS.has(String(framework || "").trim().toLowerCase())
    ? String(framework).trim().toLowerCase()
    : "kotlin_compose";
  const pkg = /^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z][a-zA-Z0-9_]*)+$/.test(String(appPackage || "").trim())
    ? String(appPackage).trim()
    : "com.example.app";

  const adbLaunchCommand =
    `adb shell am start -n ${pkg}/.MainActivity --es gootester_qa_identity qa_acct_01`;

  if (fw === "kotlin_compose") {
    return {
      framework: "kotlin_compose",
      app_package: pkg,
      intent_extra_key: "gootester_qa_identity",
      semantic_tag_prefix: "qa_identity:",
      adb_verify_command: adbLaunchCommand,
      file_hint: "app/src/main/java/.../MainActivity.kt",
      code: `// Staging / QA build variant ONLY (never enable in release Play builds)
val qaIdentity = if (BuildConfig.DEBUG || BuildConfig.BUILD_TYPE == "staging") {
    intent?.getStringExtra("gootester_qa_identity")?.takeIf { it.matches(Regex("^[a-zA-Z0-9._-]{2,64}$")) }
} else null

// Expose verified QA identity marker for P780 UIAutomator session verification:
// Modifier.semantics { contentDescription = "qa_identity:\${qaIdentity}" }
if (qaIdentity != null) {
    QaSessionBootstrap.signInFixture(qaIdentity)
}`
    };
  }

  if (fw === "android_views") {
    return {
      framework: "android_views",
      app_package: pkg,
      intent_extra_key: "gootester_qa_identity",
      semantic_tag_prefix: "qa_identity:",
      adb_verify_command: adbLaunchCommand,
      file_hint: "app/src/main/java/.../MainActivity.kt",
      code: `// Staging / QA build variant ONLY (never enable in release Play builds)
override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    if (BuildConfig.DEBUG || BuildConfig.BUILD_TYPE == "staging") {
        val qaIdentity = intent?.getStringExtra("gootester_qa_identity")
        if (!qaIdentity.isNullOrBlank() && Regex("^[a-zA-Z0-9._-]{2,64}$").matches(qaIdentity)) {
            QaSessionBootstrap.signInFixture(qaIdentity)
            findViewById<View>(android.R.id.content).contentDescription = "qa_identity:$qaIdentity"
        }
    }
}`
    };
  }

  if (fw === "flutter") {
    return {
      framework: "flutter",
      app_package: pkg,
      intent_extra_key: "gootester_qa_identity",
      semantic_tag_prefix: "qa_identity:",
      adb_verify_command: adbLaunchCommand,
      file_hint: "android/app/src/main/kotlin/.../MainActivity.kt + lib/qa_hook.dart",
      code: `// 1) In Android MainActivity.kt (debug/staging only), pass intent extra over MethodChannel("gootester/qa_hook"):
//    intent?.getStringExtra("gootester_qa_identity")
// 2) In Flutter widget tree (guarded by !kReleaseMode):
Semantics(
  label: qaIdentity != null ? 'qa_identity:$qaIdentity' : null,
  child: const MyAppHome(),
)`
    };
  }

  return {
    framework: "react_native",
    app_package: pkg,
    intent_extra_key: "gootester_qa_identity",
    semantic_tag_prefix: "qa_identity:",
    adb_verify_command: adbLaunchCommand,
    file_hint: "android/app/src/main/java/.../MainActivity.kt + src/QaIdentityBadge.tsx",
    code: `// 1) Pass intent.getStringExtra("gootester_qa_identity") into React Native initialProps in debug/staging builds.
// 2) Render semantic accessibilityLabel on root container when __DEV__ is true:
export function QaIdentityMarker({ qaIdentity }: { qaIdentity?: string }) {
  if (!__DEV__ || !qaIdentity) return null;
  return <View accessible accessibilityLabel={\`qa_identity:\${qaIdentity}\`} testID="gootester-qa-identity" />;
}`
  };
}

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
              deeplink_url: { type: "string" }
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
        apk_r2_key: { type: "string" },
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

  return null;
}

/**
 * Fallback composer used in WP-E2 before WP-E3 registers `production_composer_v12e.js`.
 * Can be overridden cleanly by passing `composeProductionPacketFn` or updated directly in WP-E3.
 */
async function defaultComposeProductionPacket(env, apiKeyCtx, input = {}) {
  const reqId = String(input.campaign_id || apiKeyCtx.campaign_id || "").trim();
  if (!reqId) {
    return { ok: false, status: 400, code: "CAMPAIGN_ID_REQUIRED", error: "campaign_id is required." };
  }
  if (apiKeyCtx.campaign_id && apiKeyCtx.campaign_id !== reqId) {
    return {
      ok: false,
      status: 403,
      code: "CAMPAIGN_SCOPE_MISMATCH",
      error: "API key is scoped to a different campaign."
    };
  }
  const camp = await env.DB.prepare("SELECT * FROM campaigns WHERE id = ? AND user_id = ? LIMIT 1")
    .bind(reqId, apiKeyCtx.user_id)
    .first();
  if (!camp) {
    return { ok: false, status: 404, code: "CAMPAIGN_NOT_FOUND", error: "Campaign not found for this API key owner." };
  }

  const [report, humanSummary, serviceClock, releasesRes] = await Promise.all([
    buildHonestEvidenceReport(env, camp.id).catch(() => null),
    computeHumanSummaryDTO(env, camp.id).catch(() => null),
    computeServiceClockDTO(env, camp.id).catch(() => null),
    env.DB.prepare(
      "SELECT id, version_code, version_name, apk_sha256, created_at FROM app_releases WHERE campaign_id = ? ORDER BY version_code ASC"
    )
      .bind(camp.id)
      .all()
      .catch(() => ({ results: [] }))
  ]);

  const optedIn = Number(humanSummary?.opted_in_count ?? camp.testers_opted_in ?? 0);
  const releases = releasesRes.results || [];

  return {
    ok: true,
    status: 200,
    campaign_id: camp.id,
    app_package: camp.app_package,
    app_name: camp.app_name,
    provenance: {
      counts_toward_human_testers_for_p780: false,
      production_approval_guaranteed: false,
      source: "observed_d1_records_only"
    },
    releases_count: releases.length,
    human_testers_opted_in: optedIn,
    service_clock: serviceClock?.service_clock || null,
    honest_report_summary: report?.ok ? report.qa_summary : null,
    answers: {
      recruitment_and_tester_profile:
        `Consented human testers opted into closed testing for ${camp.app_name} (${camp.app_package}) via Google Play closed testing opt-in URL and configured Google Group (${camp.google_group || "testers@gootester.com"}). Observed opted-in human testers: ${optedIn}.`,
      engagement_and_testing_methodology:
        `Closed testing tracked ${releases.length} release build(s) over the active testing window alongside separate automated physical TINNO P780 smoke checks (operational QA only; automated runs do not count toward human testers).`,
      feedback_collected_and_iterations_shipped:
        releases.length > 0
          ? `Tracked releases: ${releases.map((r) => `v${r.version_name} (code ${r.version_code})`).join(", ")}.`
          : "No app release rows have been registered yet.",
      production_readiness_and_hardware_stability:
        report?.ok && report.qa_summary
          ? `Observed verified hardware QA runs: ${Number(report.qa_summary.verified_runs_count || 0)}. Unmeasured metrics remain explicitly reported as not_measured.`
          : "No verified physical device QA runs have been recorded yet."
    }
  };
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
    if (lower.endsWith("@gootester.com")) return match;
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
          if (typeof args.apk_base64_or_r2_token === "string" && args.apk_base64_or_r2_token.trim()) {
            const val = args.apk_base64_or_r2_token.trim();
            if (val.startsWith("r2://") || val.startsWith("apks/")) {
              normalized.apk_r2_key = val.replace(/^r2:\/\/gootester-evidence\//, "");
            } else {
              normalized.apk_base64 = val;
            }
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
