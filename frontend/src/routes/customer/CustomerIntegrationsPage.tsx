import React, { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BellRing, Cpu, KeyRound, Link2, RefreshCw, Trash2 } from "lucide-react";
import {
  AlertBanner,
  Button,
  Card,
  CopyBlock,
  CustomerShell,
  DataTable,
  FormField,
  Modal,
  Skeleton,
  StatusChip
} from "../../components";
import { apiClient } from "../../api/client";
import {
  ApiClientError,
  type AgentPairApproveResponse,
  type ApiKeyItem,
  type CustomerWebhookItem,
  type IdeBundleResponse
} from "../../api/types";
import { formatTimestampUtc } from "../../design/tokens";
import { useCustomerDashboard } from "../../features/customer/hooks";
import "../../features/customer/customer.css";

type HookFramework = "kotlin_compose" | "android_views" | "flutter" | "react_native";

const AGENT_SCOPE_OPTIONS: ReadonlyArray<{ id: string; scope: string; description: string }> = [
  { id: "scope-agent-camp-read", scope: "agent:campaign:read", description: "Read campaigns, 14-day progress, feedback & P780 diagnostics" },
  { id: "scope-agent-camp-write", scope: "agent:campaign:write", description: "Bootstrap campaign drafts & check Play opt-in preflight" },
  { id: "scope-agent-rel-write", scope: "agent:release:write", description: "Upload APKs to R2 & encrypt test accounts in qa_account_pool" },
  { id: "scope-agent-qa-trigger", scope: "agent:qa:trigger", description: "Trigger physical TINNO P780 jobs (subject to plan daily quota)" },
  { id: "scope-agent-pkt-export", scope: "agent:packet:export", description: "Export Google Play Production Access questionnaire packet" }
];

const WEBHOOK_EVENT_OPTIONS: ReadonlyArray<{ id: string; event: string; description: string }> = [
  { id: "wh-ev-play-sync", event: "setup.play_track.synced", description: "Google Play Developer API v3 track discovered & testers@gootester.com merged" },
  { id: "wh-ev-p780-done", event: "qa.p780_run.completed", description: "Physical TINNO P780 QA run finished (vitals + screenshot URLs)" },
  { id: "wh-ev-daily", event: "testing.daily_milestone", description: "Observed daily human testing progress (Day 1..14)" },
  { id: "wh-ev-prod-ready", event: "campaign.production_packet.ready", description: "Campaign reached Production Access packet readiness" }
];

const CI_CURL_EXAMPLE = `# Register an immutable release version from CI (optional — never creates verified human days)
curl -X POST "https://<your-gootester-host>/api/v1/ci/release" \\
  -H "Authorization: Bearer <YOUR_GT_LIVE_KEY>" \\
  -H "Idempotency-Key: ci-rel-104" \\
  -H "Content-Type: application/json" \\
  -d '{
    "campaign_id": "<CAMPAIGN_ID>",
    "app_package": "com.yourstudio.myapp",
    "version_name": "1.0.4",
    "version_code": 4
  }'`;

function buildStaticIdeFallback(origin: string, appPackage = "com.yourstudio.myapp", campaignId = "YOUR_CAMPAIGN_ID"): {
  mcp_json: string;
  gradle_kts: string;
  run_config_xml: string;
  qa_hook_code: string;
} {
  const cleanOrigin = origin.replace(/\/+$/, "") || "https://gootester.totentung.tech";
  const mcpJson = JSON.stringify(
    {
      mcpServers: {
        "gootester-http": {
          type: "http",
          url: `${cleanOrigin}/api/mcp`,
          headers: { Authorization: "Bearer ${GOOTESTER_API_KEY}" }
        },
        "gootester-stdio": {
          command: "node",
          args: ["scripts/gootester-mcp-stdio.mjs"],
          env: {
            GOOTESTER_API_URL: cleanOrigin,
            GOOTESTER_API_KEY: "${GOOTESTER_API_KEY}"
          }
        }
      }
    },
    null,
    2
  );

  const gradleKts = `// gradle/gootester.gradle.kts — Run ./gradlew gootesterVerifyOnP780
// Apply in build.gradle.kts: apply(from = rootProject.file("gradle/gootester.gradle.kts"))
// Set GOOTESTER_API_KEY env var or gootester.apiKey in gitignored local.properties.
val gootesterApiUrl = "${cleanOrigin}"
val gootesterCampaignId = "${campaignId}"
val gootesterAppPackage = "${appPackage}"
// Tasks: gootesterStatus, gootesterSyncRelease, gootesterVerifyOnP780`;

  const runConfigXml = `<component name="ProjectRunConfigurationManager">
  <configuration default="false" name="GOOtester: Verify on Physical P780" type="GradleRunConfiguration" factoryName="Gradle">
    <ExternalSystemSettings>
      <option name="externalProjectPath" value="$PROJECT_DIR$" />
      <option name="scriptParameters" value="-Pgootester.campaignId=${campaignId} -Pgootester.lane=L0_express" />
      <option name="taskNames">
        <list>
          <option value=":app:assembleDebug" />
          <option value="gootesterVerifyOnP780" />
        </list>
      </option>
    </ExternalSystemSettings>
  </configuration>
</component>`;

  const qaHookCode = `// Staging / Debug builds ONLY (never enable in Play Store release builds)
val qaIdentity = if (BuildConfig.DEBUG || BuildConfig.BUILD_TYPE == "staging") {
    intent?.getStringExtra("gootester_qa_identity")?.takeIf { it.matches(Regex("^[a-zA-Z0-9._-]{2,64}$")) }
} else null
// Expose semantic tag for P780 verification: Modifier.semantics { contentDescription = "qa_identity:\${qaIdentity}" }`;

  return { mcp_json: mcpJson, gradle_kts: gradleKts, run_config_xml: runConfigXml, qa_hook_code: qaHookCode };
}

export const CustomerIntegrationsPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const dashboardQuery = useCustomerDashboard({ limit: 50, offset: 0 });
  const campaigns = dashboardQuery.data?.campaigns ?? [];
  const apiKeys = dashboardQuery.data?.api_keys ?? [];

  // 1-Click Device Code Pairing state
  const urlPairCode = (searchParams.get("pair_code") || searchParams.get("code") || "").trim().toUpperCase();
  const [pairCode, setPairCode] = useState(urlPairCode);
  const [pairCampaignId, setPairCampaignId] = useState("");
  const [pairSubmitting, setPairSubmitting] = useState(false);
  const [pairResult, setPairResult] = useState<AgentPairApproveResponse | null>(null);
  const [pairError, setPairError] = useState<{ message: string; requestId?: string } | null>(null);

  useEffect(() => {
    if (urlPairCode) {
      setPairCode(urlPairCode);
    }
  }, [urlPairCode]);

  // Scoped API Key creation state
  const [label, setLabel] = useState("");
  const [scopeWrite, setScopeWrite] = useState(true);
  const [scopeRead, setScopeRead] = useState(true);
  const [agentScopes, setAgentScopes] = useState<Record<string, boolean>>({
    "agent:campaign:read": false,
    "agent:campaign:write": false,
    "agent:release:write": false,
    "agent:qa:trigger": false,
    "agent:packet:export": false
  });
  const [campaignScope, setCampaignScope] = useState("");
  const [expiresDays, setExpiresDays] = useState(90);

  // Android Studio & MCP Starter Kit state
  const [bundleCampaignId, setBundleCampaignId] = useState("");
  const [hookFramework, setHookFramework] = useState<HookFramework>("kotlin_compose");

  // Ephemeral in-memory ONLY one-time raw key — never written to persistent browser storage
  const [oneTimeRawKey, setOneTimeRawKey] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [keyError, setKeyError] = useState<{ message: string; requestId?: string } | null>(null);

  // V12-F (WP-F4): Outbound Signed Customer Webhooks state
  const [whLabel, setWhLabel] = useState("");
  const [whTargetUrl, setWhTargetUrl] = useState("");
  const [whCampaignScope, setWhCampaignScope] = useState("");
  const [whEvents, setWhEvents] = useState<Record<string, boolean>>({
    "setup.play_track.synced": true,
    "qa.p780_run.completed": true,
    "testing.daily_milestone": true,
    "campaign.production_packet.ready": true
  });
  const [whCreating, setWhCreating] = useState(false);
  const [whError, setWhError] = useState<{ message: string; requestId?: string } | null>(null);
  const [oneTimeWebhookSecret, setOneTimeWebhookSecret] = useState<string | null>(null);
  const [deletingWebhookId, setDeletingWebhookId] = useState<string | null>(null);

  const [revokeTarget, setRevokeTarget] = useState<ApiKeyItem | null>(null);
  const [rotateTarget, setRotateTarget] = useState<ApiKeyItem | null>(null);
  const [mutatingKey, setMutatingKey] = useState(false);

  // Wipe ephemeral secrets from memory on unmount
  useEffect(() => {
    return () => {
      setOneTimeRawKey(null);
      setOneTimeWebhookSecret(null);
    };
  }, []);

  const webhooksQuery = useQuery({
    queryKey: ["customer", "webhooks"],
    queryFn: ({ signal }) => apiClient.listCustomerWebhooks(undefined, signal),
    retry: false
  });
  const webhooksList = webhooksQuery.data?.webhooks ?? [];

  const effectiveBundleCampaignId = bundleCampaignId || campaigns[0]?.id || "";
  const selectedBundleCampaign = useMemo(
    () => campaigns.find((c) => c.id === effectiveBundleCampaignId) ?? null,
    [campaigns, effectiveBundleCampaignId]
  );

  const ideBundleQuery = useQuery<IdeBundleResponse>({
    queryKey: ["customer", "ide-bundle", effectiveBundleCampaignId, hookFramework],
    queryFn: ({ signal }) => apiClient.getCampaignIdeBundle(effectiveBundleCampaignId, hookFramework, signal),
    enabled: Boolean(effectiveBundleCampaignId),
    retry: false
  });

  const origin = typeof window !== "undefined" && window.location?.origin
    ? window.location.origin
    : "https://gootester.totentung.tech";

  const staticFallback = useMemo(
    () =>
      buildStaticIdeFallback(
        origin,
        selectedBundleCampaign?.app_package || "com.yourstudio.myapp",
        selectedBundleCampaign?.id || "YOUR_CAMPAIGN_ID"
      ),
    [origin, selectedBundleCampaign?.app_package, selectedBundleCampaign?.id]
  );

  const activeMcpJson = ideBundleQuery.data?.mcp_json || staticFallback.mcp_json;
  const activeGradleKts = ideBundleQuery.data?.gradle_kts || staticFallback.gradle_kts;
  const activeRunXml = ideBundleQuery.data?.android_studio_run_config_xml || staticFallback.run_config_xml;
  const activeQaHook =
    ideBundleQuery.data?.qa_hook_snippets?.[hookFramework]?.code ||
    ideBundleQuery.data?.selected_qa_hook?.code ||
    staticFallback.qa_hook_code;

  const handlePairAction = async (action: "approve" | "deny") => {
    setPairError(null);
    setPairResult(null);
    const cleaned = pairCode.trim().toUpperCase();
    if (!/^GT-[A-Z0-9]{4}-[A-Z0-9]{2}$/.test(cleaned)) {
      setPairError({ message: "Enter a valid device pairing code in format GT-XXXX-XX." });
      return;
    }
    setPairSubmitting(true);
    try {
      const res = await apiClient.approveAgentDevicePairing({
        user_code: cleaned,
        campaign_id: pairCampaignId || null,
        action
      });
      setPairResult(res);
      await queryClient.invalidateQueries({ queryKey: ["customer"] });
    } catch (err) {
      if (err instanceof ApiClientError) {
        setPairError({ message: err.message, requestId: err.requestId });
      } else {
        setPairError({ message: "Could not process the AI Agent pairing request right now." });
      }
    } finally {
      setPairSubmitting(false);
    }
  };

  const handleCreateKey = async (e: React.FormEvent) => {
    e.preventDefault();
    setKeyError(null);
    const trimmed = label.trim();
    const scopes: string[] = [];
    if (scopeWrite) scopes.push("ci:release:write");
    if (scopeRead) scopes.push("ci:status:read");
    for (const opt of AGENT_SCOPE_OPTIONS) {
      if (agentScopes[opt.scope]) scopes.push(opt.scope);
    }

    if (trimmed.length < 2) {
      setKeyError({ message: "Provide a descriptive key label (at least 2 characters)." });
      return;
    }
    if (scopes.length === 0) {
      setKeyError({ message: "Select at least one API key scope." });
      return;
    }

    setCreating(true);
    try {
      const res = await apiClient.createApiKey({
        label: trimmed,
        scopes,
        campaign_id: campaignScope || null,
        expires_in_days: expiresDays
      });
      setOneTimeRawKey(res.raw_key);
      setLabel("");
      await queryClient.invalidateQueries({ queryKey: ["customer"] });
    } catch (err) {
      if (err instanceof ApiClientError) {
        setKeyError({ message: err.message, requestId: err.requestId });
      } else {
        setKeyError({ message: "Could not create API key right now." });
      }
    } finally {
      setCreating(false);
    }
  };

  const handleConfirmRevoke = async () => {
    if (!revokeTarget || mutatingKey) return;
    setKeyError(null);
    setMutatingKey(true);
    try {
      await apiClient.revokeApiKey(revokeTarget.id);
      setRevokeTarget(null);
      await queryClient.invalidateQueries({ queryKey: ["customer"] });
    } catch (err) {
      if (err instanceof ApiClientError) {
        setKeyError({ message: err.message, requestId: err.requestId });
      } else {
        setKeyError({ message: "Could not revoke API key." });
      }
    } finally {
      setMutatingKey(false);
    }
  };

  const handleCreateWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    setWhError(null);
    const trimmedUrl = whTargetUrl.trim();
    const selectedEvents = WEBHOOK_EVENT_OPTIONS.filter((o) => whEvents[o.event]).map((o) => o.event);
    if (!trimmedUrl.startsWith("https://")) {
      setWhError({ message: "Webhook target URL must start with https:// (private & loopback hosts are blocked)." });
      return;
    }
    if (selectedEvents.length === 0) {
      setWhError({ message: "Select at least one lifecycle event to subscribe to." });
      return;
    }
    setWhCreating(true);
    try {
      const res = await apiClient.createCustomerWebhook({
        label: whLabel.trim() || "GOOtester Status Webhook",
        target_url: trimmedUrl,
        campaign_id: whCampaignScope || null,
        events: selectedEvents
      });
      setOneTimeWebhookSecret(res.signing_secret);
      setWhLabel("");
      setWhTargetUrl("");
      await queryClient.invalidateQueries({ queryKey: ["customer", "webhooks"] });
    } catch (err) {
      if (err instanceof ApiClientError) {
        setWhError({ message: err.message, requestId: err.requestId });
      } else {
        setWhError({ message: "Could not register webhook subscription right now." });
      }
    } finally {
      setWhCreating(false);
    }
  };

  const handleDeleteWebhook = async (webhookId: string) => {
    setWhError(null);
    setDeletingWebhookId(webhookId);
    try {
      await apiClient.deleteCustomerWebhook(webhookId);
      await queryClient.invalidateQueries({ queryKey: ["customer", "webhooks"] });
    } catch (err) {
      if (err instanceof ApiClientError) {
        setWhError({ message: err.message, requestId: err.requestId });
      } else {
        setWhError({ message: "Could not delete webhook subscription." });
      }
    } finally {
      setDeletingWebhookId(null);
    }
  };

  const handleConfirmRotate = async () => {
    if (!rotateTarget || mutatingKey) return;
    setKeyError(null);
    setMutatingKey(true);
    try {
      const res = await apiClient.rotateApiKey(rotateTarget.id, 90);
      setOneTimeRawKey(res.raw_key);
      setRotateTarget(null);
      await queryClient.invalidateQueries({ queryKey: ["customer"] });
    } catch (err) {
      if (err instanceof ApiClientError) {
        setKeyError({ message: err.message, requestId: err.requestId });
      } else {
        setKeyError({ message: "Could not rotate API key." });
      }
    } finally {
      setMutatingKey(false);
    }
  };

  return (
    <CustomerShell
      title="Developer API, AI Agent (MCP) & Android Studio"
      subtitle="Connect Android Studio Gemini, Antigravity, Cursor, Claude Code, or CI pipelines via 1-click Device Pairing and scoped API keys."
      breadcrumbs={[
        { label: "My Apps", href: "/app" },
        { label: "Settings", href: "/app/settings" },
        { label: "Developer API / MCP / IDE" }
      ]}
    >
      <div className="gt-stack-lg">
        <AlertBanner
          tone="info"
          title="CI & AI Agent integration is optional"
          message="You do NOT need API keys or MCP to run Google Play Closed Testing. Automated TINNO P780 hardware checks and CI/MCP keys never fabricate human opt-ins or verified human testing days (counts_toward_human_testers = false)."
        />

        {/* 1-CLICK AI AGENT DEVICE CODE PAIRING */}
        <Card
          title="1-Click AI Agent Device Pairing"
          subtitle="Approve a pairing code (GT-XXXX-XX) requested by Android Studio Gemini, Antigravity, Cursor, Claude Code, or Gradle without copy-pasting raw API keys."
        >
          <div className="gt-stack-md">
            {pairError ? (
              <AlertBanner tone="error" message={pairError.message} requestId={pairError.requestId} />
            ) : null}

            {pairResult ? (
              <AlertBanner
                tone={pairResult.status === "approved" ? "success" : "warning"}
                title={
                  pairResult.status === "approved"
                    ? `AI Agent paired (${pairResult.user_code})`
                    : `Pairing denied (${pairResult.user_code})`
                }
                message={
                  pairResult.status === "approved"
                    ? `Authorized "${pairResult.client_name}" with key ${pairResult.key_prefix || "gt_live_..."}. Your IDE/agent will retrieve the encrypted one-time key automatically on its next poll.`
                    : `Denied pairing request for "${pairResult.client_name}". No API key was issued.`
                }
              />
            ) : null}

            <div className="gt-grid-2">
              <FormField
                id="agent-pair-code"
                label="Device pairing code"
                hint="Format: GT-XXXX-XX (auto-filled when opened from ?pair_code=...)"
              >
                <input
                  id="agent-pair-code"
                  type="text"
                  className="gt-input gt-mono"
                  placeholder="GT-8492-XK"
                  value={pairCode}
                  onChange={(e) => setPairCode(e.target.value.toUpperCase())}
                />
              </FormField>

              <FormField
                id="agent-pair-campaign"
                label="Scope paired agent to app (recommended)"
                hint="Limit the paired IDE/agent to a single campaign or allow all owned apps."
              >
                <select
                  id="agent-pair-campaign"
                  className="gt-select"
                  value={pairCampaignId}
                  onChange={(e) => setPairCampaignId(e.target.value)}
                >
                  <option value="">All my owned campaigns</option>
                  {campaigns.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.app_name} ({c.app_package})
                    </option>
                  ))}
                </select>
              </FormField>
            </div>

            <div className="gt-row">
              <Button
                variant="primary"
                loading={pairSubmitting}
                disabled={pairSubmitting || !pairCode.trim()}
                onClick={() => void handlePairAction("approve")}
              >
                <Link2 size={15} aria-hidden="true" />
                <span>Approve AI Agent</span>
              </Button>
              <Button
                variant="secondary"
                disabled={pairSubmitting || !pairCode.trim()}
                onClick={() => void handlePairAction("deny")}
              >
                Deny request
              </Button>
            </div>
          </div>
        </Card>

        {oneTimeRawKey ? (
          <Card title="Copy your new API key now — shown once only">
            <div className="gt-stack-sm">
              <AlertBanner
                tone="warning"
                title="One-time secret reveal"
                message="This raw gt_live_ key is stored in server hash form only and is NEVER saved to browser storage. Store it in your CI secret vault or gitignored local.properties now; once dismissed, it cannot be displayed again."
              />
              <CopyBlock
                label="One-time API key"
                value={oneTimeRawKey}
                oneTimeSecret
                onDismissSecret={() => setOneTimeRawKey(null)}
                hint="Click Dismiss after saving to your secret vault to clear it from page memory."
              />
              <div>
                <Button variant="secondary" size="sm" onClick={() => setOneTimeRawKey(null)}>
                  I saved this key — clear from screen
                </Button>
              </div>
            </div>
          </Card>
        ) : null}

        {keyError ? (
          <AlertBanner tone="error" message={keyError.message} requestId={keyError.requestId} />
        ) : null}

        <div className="gt-split-layout">
          <Card title="Create scoped CI & AI Agent API key">
            <form onSubmit={handleCreateKey} noValidate className="gt-stack-md">
              <FormField id="ci-key-label" label="Key label" hint="e.g. Android Studio Gemini or GitHub Actions" required>
                <input
                  id="ci-key-label"
                  type="text"
                  className="gt-input"
                  placeholder="Android Studio & MCP Key"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  required
                />
              </FormField>

              <div className="gt-grid-2">
                <FormField id="ci-key-campaign" label="Restrict to app (recommended)">
                  <select
                    id="ci-key-campaign"
                    className="gt-select"
                    value={campaignScope}
                    onChange={(e) => setCampaignScope(e.target.value)}
                  >
                    <option value="">All my owned campaigns</option>
                    {campaigns.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.app_name} ({c.app_package})
                      </option>
                    ))}
                  </select>
                </FormField>

                <FormField id="ci-key-expiry" label="Expiration window">
                  <select
                    id="ci-key-expiry"
                    className="gt-select"
                    value={expiresDays}
                    onChange={(e) => setExpiresDays(Number(e.target.value))}
                  >
                    <option value={30}>30 days</option>
                    <option value={90}>90 days (Recommended)</option>
                    <option value={180}>180 days</option>
                    <option value={365}>365 days</option>
                  </select>
                </FormField>
              </div>

              <div className="gt-stack-xs">
                <span className="gt-small gt-label-block">CI bridge scopes (backward-compatible)</span>
                <label htmlFor="scope-write" className="gt-checkbox-row">
                  <input
                    id="scope-write"
                    type="checkbox"
                    className="gt-checkbox-input"
                    checked={scopeWrite}
                    onChange={(e) => setScopeWrite(e.target.checked)}
                  />
                  <span className="gt-small">
                    <span className="gt-mono">ci:release:write</span> — Register immutable app releases
                  </span>
                </label>
                <label htmlFor="scope-read" className="gt-checkbox-row">
                  <input
                    id="scope-read"
                    type="checkbox"
                    className="gt-checkbox-input"
                    checked={scopeRead}
                    onChange={(e) => setScopeRead(e.target.checked)}
                  />
                  <span className="gt-small">
                    <span className="gt-mono">ci:status:read</span> — Read campaign &amp; QA release status
                  </span>
                </label>
              </div>

              <div className="gt-stack-xs">
                <span className="gt-small gt-label-block">AI Agent &amp; MCP scopes (V12-E)</span>
                {AGENT_SCOPE_OPTIONS.map((opt) => (
                  <label key={opt.scope} htmlFor={opt.id} className="gt-checkbox-row">
                    <input
                      id={opt.id}
                      type="checkbox"
                      className="gt-checkbox-input"
                      checked={Boolean(agentScopes[opt.scope])}
                      onChange={(e) =>
                        setAgentScopes((prev) => ({ ...prev, [opt.scope]: e.target.checked }))
                      }
                    />
                    <span className="gt-small">
                      <span className="gt-mono">{opt.scope}</span> — {opt.description}
                    </span>
                  </label>
                ))}
              </div>

              <Button type="submit" variant="primary" loading={creating} disabled={creating}>
                <KeyRound size={15} aria-hidden="true" />
                <span>Create API key</span>
              </Button>
            </form>
          </Card>

          <Card title="Release API quickstart" subtitle="Use a CI secret placeholder — never commit keys to Git.">
            <div className="gt-stack-sm">
              <pre className="gt-code-pre"><code>{CI_CURL_EXAMPLE}</code></pre>
              <p className="gt-small gt-muted gt-m-0">
                Check status with <span className="gt-mono">GET /api/v1/ci/status?campaign_id=&lt;ID&gt;</span> or connect AI coding agents via{" "}
                <span className="gt-mono">POST /api/mcp</span>.
              </p>
            </div>
          </Card>
        </div>

        {/* ANDROID STUDIO & AI AGENT (MCP) STARTER KIT */}
        <Card
          title="Android Studio & AI Agent (MCP) Starter Kit"
          subtitle="Drop these files into your Android project to enable 1-click physical TINNO P780 verification (./gradlew gootesterVerifyOnP780) and native MCP tools in Android Studio Gemini, Antigravity, Cursor, Claude Code, or Windsurf."
        >
          <div className="gt-stack-md">
            <div className="gt-grid-2">
              <FormField id="ide-bundle-campaign" label="Target app for starter kit">
                <select
                  id="ide-bundle-campaign"
                  className="gt-select"
                  value={effectiveBundleCampaignId}
                  onChange={(e) => setBundleCampaignId(e.target.value)}
                >
                  {campaigns.length === 0 ? (
                    <option value="">Template (create an app first to pre-fill ID)</option>
                  ) : null}
                  {campaigns.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.app_name} ({c.app_package})
                    </option>
                  ))}
                </select>
              </FormField>

              <FormField id="ide-hook-framework" label="QA Identity Hook framework">
                <select
                  id="ide-hook-framework"
                  className="gt-select"
                  value={hookFramework}
                  onChange={(e) => setHookFramework(e.target.value as HookFramework)}
                >
                  <option value="kotlin_compose">Kotlin + Jetpack Compose</option>
                  <option value="android_views">Android Views (XML / Kotlin)</option>
                  <option value="flutter">Flutter (Android)</option>
                  <option value="react_native">React Native (Android)</option>
                </select>
              </FormField>
            </div>

            <div className="gt-row">
              <Cpu size={15} className="gt-muted" aria-hidden="true" />
              <span className="gt-small gt-muted">
                MCP Endpoint: <span className="gt-mono">{origin}/api/mcp</span> · 10 MCP tools &amp; 3 prompts · Physical P780 runs keep{" "}
                <span className="gt-mono">counts_toward_human_testers = false</span>.
              </span>
            </div>

            <CopyBlock
              label=".mcp.json — Android Studio Gemini / Antigravity / Cursor / Claude Code"
              value={activeMcpJson}
              hint="Save to your project root and export GOOTESTER_API_KEY in your shell."
            />

            <CopyBlock
              label="gradle/gootester.gradle.kts — ./gradlew gootesterVerifyOnP780"
              value={activeGradleKts}
              hint="Apply from root build.gradle.kts; reads GOOTESTER_API_KEY env or local.properties."
            />

            <CopyBlock
              label=".idea/runConfigurations/GOOtester_Physical_P780.xml — 1-Click Android Studio Toolbar Button"
              value={activeRunXml}
              hint="Adds 'GOOtester: Verify on Physical P780' directly to Android Studio's Run dropdown."
            />

            <CopyBlock
              label={`QA Identity Hook (${hookFramework}) — Staging/Debug Multi-Account Rotation`}
              value={activeQaHook}
              hint="Guard strictly behind DEBUG/staging flags; handles --es gootester_qa_identity qa_acct_01."
            />
          </div>
        </Card>

        <Card title="Your API keys">
          {dashboardQuery.isLoading ? (
            <Skeleton lines={4} />
          ) : (
            <DataTable<ApiKeyItem>
              caption="Scoped CI & AI Agent API keys"
              rows={apiKeys}
              rowKey={(k) => k.id}
              emptyTitle="No API keys created"
              emptyDescription="Create a scoped key above or use 1-Click Device Pairing to connect your IDE or CI pipeline."
              columns={[
                {
                  key: "label",
                  header: "Label",
                  render: (k) => (
                    <div className="gt-stack-xs">
                      <strong>{k.label}</strong>
                      <span className="gt-small gt-mono gt-muted">{k.key_prefix}••••••••</span>
                    </div>
                  )
                },
                {
                  key: "scopes",
                  header: "Scopes",
                  render: (k) => (
                    <span className="gt-small gt-mono">{k.scopes.join(", ")}</span>
                  )
                },
                {
                  key: "status",
                  header: "Status",
                  render: (k) => {
                    const isRevoked = Boolean(k.revoked_at);
                    const isExpired = Boolean(k.expires_at && new Date(k.expires_at).getTime() < Date.now());
                    return (
                      <StatusChip
                        status={isRevoked ? "revoked" : isExpired ? "expired" : "active"}
                        tone={isRevoked ? "danger" : isExpired ? "warning" : "success"}
                      />
                    );
                  }
                },
                {
                  key: "dates",
                  header: "Expires / Last used (UTC)",
                  render: (k) => (
                    <div className="gt-small">
                      <div>Expires: {formatTimestampUtc(k.expires_at)}</div>
                      <div>Last used: {k.last_used_at ? formatTimestampUtc(k.last_used_at) : "Never"}</div>
                    </div>
                  )
                },
                {
                  key: "actions",
                  header: "Actions",
                  render: (k) =>
                    k.revoked_at ? (
                      <span className="gt-small gt-muted">Revoked</span>
                    ) : (
                      <div className="gt-row">
                        <Button variant="secondary" size="sm" onClick={() => setRotateTarget(k)}>
                          <RefreshCw size={14} aria-hidden="true" />
                          <span>Rotate</span>
                        </Button>
                        <Button variant="destructive" size="sm" onClick={() => setRevokeTarget(k)}>
                          <Trash2 size={14} aria-hidden="true" />
                          <span>Revoke</span>
                        </Button>
                      </div>
                    )
                }
              ]}
            />
          )}
        </Card>

        {/* OUTBOUND SIGNED CUSTOMER WEBHOOKS (V12-F WP-F4) */}
        <Card
          title="Outbound Signed Status Webhooks (Slack / Discord / GitHub / Agent)"
          subtitle="Receive real-time HMAC-SHA256 signed POST notifications (`X-GOOtester-Signature: sha256=...`) for Play track syncs, P780 hardware QA completions, daily milestones, and Production Access readiness."
        >
          <div className="gt-stack-md">
            {whError ? (
              <AlertBanner tone="error" message={whError.message} requestId={whError.requestId} />
            ) : null}

            {oneTimeWebhookSecret ? (
              <Card muted padding="sm" title="Save your webhook signing secret now (shown once)">
                <div className="gt-stack-sm">
                  <AlertBanner
                    tone="warning"
                    message="This HMAC-SHA256 signing secret is encrypted with AES-256-GCM at rest and cannot be retrieved again after you leave this page."
                  />
                  <CopyBlock label="One-time webhook signing secret" value={oneTimeWebhookSecret} />
                  <Button variant="secondary" size="sm" onClick={() => setOneTimeWebhookSecret(null)}>
                    I&apos;ve saved this signing secret — clear from screen
                  </Button>
                </div>
              </Card>
            ) : null}

            <form onSubmit={handleCreateWebhook} noValidate className="gt-stack-md">
              <div className="gt-grid-2">
                <FormField id="wh-label" label="Webhook label">
                  <input
                    id="wh-label"
                    type="text"
                    className="gt-input"
                    placeholder="e.g. Discord Release Bot or n8n Listener"
                    value={whLabel}
                    onChange={(e) => setWhLabel(e.target.value)}
                  />
                </FormField>

                <FormField
                  id="wh-target-url"
                  label="HTTPS target URL"
                  hint="Public HTTPS endpoint only (private/loopback/metadata IPs blocked by SSRF guard)."
                  required
                >
                  <input
                    id="wh-target-url"
                    type="url"
                    className="gt-input gt-mono"
                    placeholder="https://hooks.example.com/gootester"
                    value={whTargetUrl}
                    onChange={(e) => setWhTargetUrl(e.target.value)}
                    required
                  />
                </FormField>
              </div>

              <FormField id="wh-campaign-scope" label="Campaign filter (optional)">
                <select
                  id="wh-campaign-scope"
                  className="gt-select"
                  value={whCampaignScope}
                  onChange={(e) => setWhCampaignScope(e.target.value)}
                >
                  <option value="">All my campaigns</option>
                  {campaigns.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.app_name} ({c.app_package})
                    </option>
                  ))}
                </select>
              </FormField>

              <fieldset className="gt-fieldset">
                <legend className="gt-small gt-label-block">Subscribed lifecycle events</legend>
                <div className="gt-stack-xs">
                  {WEBHOOK_EVENT_OPTIONS.map((opt) => (
                    <label key={opt.event} htmlFor={opt.id} className="gt-checkbox-row">
                      <input
                        id={opt.id}
                        type="checkbox"
                        checked={Boolean(whEvents[opt.event])}
                        onChange={(e) => setWhEvents((prev) => ({ ...prev, [opt.event]: e.target.checked }))}
                      />
                      <span>
                        <code className="gt-mono">{opt.event}</code> — {opt.description}
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>

              <div>
                <Button type="submit" variant="primary" loading={whCreating} disabled={whCreating}>
                  <BellRing size={15} aria-hidden="true" />
                  <span>Add signed webhook</span>
                </Button>
              </div>
            </form>

            <DataTable<CustomerWebhookItem>
              caption="Registered outbound webhooks"
              rows={webhooksList}
              rowKey={(w) => w.id}
              emptyTitle="No outbound webhooks configured"
              emptyDescription="Add an HTTPS listener above or call MCP tool gootester_subscribe_webhook to automate 14-day status notifications."
              columns={[
                {
                  key: "label",
                  header: "Label & Target",
                  render: (w) => (
                    <div className="gt-stack-xs">
                      <strong>{w.label}</strong>
                      <span className="gt-small gt-mono gt-muted">{w.target_url}</span>
                    </div>
                  )
                },
                {
                  key: "events",
                  header: "Events",
                  render: (w) => <span className="gt-small gt-mono">{w.events.join(", ")}</span>
                },
                {
                  key: "status",
                  header: "Status",
                  render: (w) => (
                    <div className="gt-stack-xs">
                      <StatusChip status={w.status} />
                      {w.last_status_code ? (
                        <span className="gt-small gt-muted">Last HTTP {w.last_status_code}</span>
                      ) : null}
                    </div>
                  )
                },
                {
                  key: "actions",
                  header: "Actions",
                  render: (w) => (
                    <Button
                      variant="destructive"
                      size="sm"
                      loading={deletingWebhookId === w.id}
                      disabled={deletingWebhookId === w.id}
                      onClick={() => void handleDeleteWebhook(w.id)}
                    >
                      <Trash2 size={14} aria-hidden="true" />
                      <span>Delete</span>
                    </Button>
                  )
                }
              ]}
            />
          </div>
        </Card>

        <Modal
          open={Boolean(revokeTarget)}
          title={`Revoke API key "${revokeTarget?.label || ""}"?`}
          description="Any IDE, MCP client, or CI pipeline using this key prefix will immediately receive HTTP 401."
          destructive
          onClose={() => setRevokeTarget(null)}
          footer={
            <div className="gt-row">
              <Button variant="secondary" onClick={() => setRevokeTarget(null)}>Cancel</Button>
              <Button variant="destructive" loading={mutatingKey} disabled={mutatingKey} onClick={() => void handleConfirmRevoke()}>
                Confirm revoke
              </Button>
            </div>
          }
        >
          <p className="gt-small gt-muted">
            Revocation is permanent and recorded in your account security audit log.
          </p>
        </Modal>

        <Modal
          open={Boolean(rotateTarget)}
          title={`Rotate API key "${rotateTarget?.label || ""}"?`}
          description="Generates a fresh one-time key with the same scopes and revokes the previous key."
          onClose={() => setRotateTarget(null)}
          footer={
            <div className="gt-row">
              <Button variant="secondary" onClick={() => setRotateTarget(null)}>Cancel</Button>
              <Button variant="primary" loading={mutatingKey} disabled={mutatingKey} onClick={() => void handleConfirmRotate()}>
                Rotate key
              </Button>
            </div>
          }
        >
          <p className="gt-small gt-muted">
            Be ready to update your CI secret or local.properties immediately after rotating.
          </p>
        </Modal>
      </div>
    </CustomerShell>
  );
};
