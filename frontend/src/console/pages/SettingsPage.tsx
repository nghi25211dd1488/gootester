import React, { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BellRing,
  KeyRound,
  Link2,
  LogOut,
  Moon,
  Plus,
  RefreshCw,
  Shield,
  Sun,
  Trash2,
  Unlink
} from "lucide-react";
import { ConsoleShell } from "../components/ConsoleShell";
import { CiCdAutoPushCard } from "../components/CiCdAutoPushCard";
import {
  Alert,
  Button,
  Card,
  CopyBox,
  FormField,
  Modal,
  Skeleton,
  StatusBadge,
  useToast
} from "../components/Primitives";
import { consoleApi } from "../lib/api";
import { useConsoleAuth } from "../lib/auth";
import { formatDate, getConsoleOrigin } from "../lib/format";
import { ConsoleApiError, type LinkedIdentity } from "../lib/types";

type SettingsTab = "profile" | "api" | "preferences";

const SCOPE_OPTIONS = [
  { scope: "ci:release:write", label: "Upload APK builds & register releases" },
  { scope: "ci:campaign:read", label: "Read app status & testing progress" },
  { scope: "agent:campaign:read", label: "Read feedback & automated device QA metrics" },
  { scope: "agent:qa:trigger", label: "Trigger automated real-device QA checks" },
  { scope: "agent:packet:export", label: "Export Production Access questionnaire drafts" }
] as const;

const WEBHOOK_EVENTS = [
  { event: "setup.play_track.synced", label: "Google Play track synced" },
  { event: "qa.p780_run.completed", label: "Automated real-device QA check finished" },
  { event: "testing.daily_milestone", label: "Daily human testing milestone recorded" },
  { event: "campaign.production_packet.ready", label: "Production Access kit ready" }
] as const;

export const SettingsPage: React.FC<{ defaultTab?: SettingsTab }> = ({ defaultTab }) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { user, refreshAuth, logout, logoutAll, switchAccount, theme, setTheme } = useConsoleAuth();
  const { pushToast } = useToast();

  const tabParam = (searchParams.get("tab") || "").toLowerCase();
  const activeTab: SettingsTab =
    tabParam === "api" || tabParam === "preferences" || tabParam === "profile"
      ? tabParam
      : searchParams.has("pair_code") || searchParams.has("code")
        ? "api"
        : defaultTab || "profile";

  const setTab = (next: SettingsTab) => {
    const p = new URLSearchParams(searchParams);
    p.set("tab", next);
    setSearchParams(p, { replace: true });
  };

  // --- Profile & Security state ---
  const [displayName, setDisplayName] = useState(user?.name || "");
  const [savingName, setSavingName] = useState(false);
  const [nameErr, setNameErr] = useState<string | null>(null);
  const [unlinkTarget, setUnlinkTarget] = useState<LinkedIdentity | null>(null);
  const [unlinking, setUnlinking] = useState(false);
  const [unlinkErr, setUnlinkErr] = useState<string | null>(null);
  const [sessionBusy, setSessionBusy] = useState<string | null>(null);
  const [sessionErr, setSessionErr] = useState<string | null>(null);

  useEffect(() => {
    if (user?.name !== undefined) setDisplayName(user.name || "");
  }, [user?.name]);

  // --- API & CI Queries ---
  const apiKeysQuery = useQuery({
    queryKey: ["console", "api-keys"],
    queryFn: ({ signal }) => consoleApi.listApiKeys(signal),
    enabled: activeTab === "api"
  });

  const webhooksQuery = useQuery({
    queryKey: ["console", "webhooks"],
    queryFn: ({ signal }) => consoleApi.listWebhooks(undefined, signal),
    enabled: activeTab === "api"
  });

  const overviewQuery = useQuery({
    queryKey: ["console", "overview"],
    queryFn: ({ signal }) => consoleApi.getOverview(signal),
    staleTime: 60_000,
    enabled: activeTab === "api"
  });

  // API key creation
  const [keyLabel, setKeyLabel] = useState("");
  const [selectedScopes, setSelectedScopes] = useState<Record<string, boolean>>({
    "ci:release:write": true,
    "ci:campaign:read": true
  });
  const [keyCampaignId, setKeyCampaignId] = useState("");
  const [creatingKey, setCreatingKey] = useState(false);
  const [keyErr, setKeyErr] = useState<string | null>(null);
  const [oneTimeKey, setOneTimeKey] = useState<string | null>(null);
  const [revokingKeyId, setRevokingKeyId] = useState<string | null>(null);

  // Device Pairing
  const initialPairCode = (searchParams.get("pair_code") || searchParams.get("code") || "").trim().toUpperCase();
  const [pairCode, setPairCode] = useState(initialPairCode);
  const [pairingBusy, setPairingBusy] = useState(false);
  const [pairErr, setPairErr] = useState<string | null>(null);
  const [pairApprovedPrefix, setPairApprovedPrefix] = useState<string | null>(null);

  // Webhooks
  const [whLabel, setWhLabel] = useState("");
  const [whUrl, setWhUrl] = useState("");
  const [whEvents, setWhEvents] = useState<Record<string, boolean>>({
    "testing.daily_milestone": true,
    "qa.p780_run.completed": true
  });
  const [creatingWh, setCreatingWh] = useState(false);
  const [whErr, setWhErr] = useState<string | null>(null);
  const [oneTimeWhSecret, setOneTimeWhSecret] = useState<string | null>(null);
  const [deletingWhId, setDeletingWhId] = useState<string | null>(null);

  const origin = getConsoleOrigin();
  const mcpSnippet = useMemo(
    () =>
      JSON.stringify(
        {
          mcpServers: {
            gootester: {
              type: "http",
              url: `${origin}/api/mcp`,
              headers: { Authorization: "Bearer ${GOOTESTER_API_KEY}" }
            }
          }
        },
        null,
        2
      ),
    [origin]
  );

  // Handlers
  const handleSaveName = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setNameErr(null);
    const trimmed = displayName.trim();
    if (!trimmed) {
      setNameErr("Display name cannot be empty.");
      return;
    }
    setSavingName(true);
    try {
      await consoleApi.updateAccountProfile({ name: trimmed });
      await refreshAuth();
      pushToast({ title: "Display name updated", tone: "success" });
    } catch (err) {
      setNameErr(err instanceof ConsoleApiError ? err.message : "Could not update display name.");
    } finally {
      setSavingName(false);
    }
  };

  const handleConfirmUnlink = async () => {
    if (!unlinkTarget) return;
    setUnlinkErr(null);
    setUnlinking(true);
    try {
      await consoleApi.unlinkIdentity(unlinkTarget.id);
      setUnlinkTarget(null);
      await refreshAuth();
      pushToast({ title: "Sign-in method unlinked", tone: "success" });
    } catch (err) {
      setUnlinkErr(err instanceof ConsoleApiError ? err.message : "Could not unlink sign-in method.");
    } finally {
      setUnlinking(false);
    }
  };

  const handleSessionAction = async (kind: "switch" | "logout" | "logout_all") => {
    setSessionErr(null);
    setSessionBusy(kind);
    const res =
      kind === "switch" ? await switchAccount() : kind === "logout_all" ? await logoutAll() : await logout();
    if (!res.ok) {
      setSessionBusy(null);
      setSessionErr(res.error || "Sign-out failed. Please try again.");
    }
  };

  const handleCreateApiKey = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setKeyErr(null);
    const scopes = Object.entries(selectedScopes)
      .filter(([, checked]) => checked)
      .map(([s]) => s);
    if (!keyLabel.trim()) {
      setKeyErr("Give this API key a descriptive label (e.g. GitHub Actions).");
      return;
    }
    if (scopes.length === 0) {
      setKeyErr("Select at least one permission scope.");
      return;
    }
    setCreatingKey(true);
    try {
      const res = await consoleApi.createApiKey({
        label: keyLabel.trim(),
        scopes,
        campaign_id: keyCampaignId || null,
        expires_in_days: 90
      });
      setKeyLabel("");
      setOneTimeKey(res.raw_key);
      await queryClient.invalidateQueries({ queryKey: ["console", "api-keys"] });
      pushToast({ title: "API key created", tone: "success" });
    } catch (err) {
      setKeyErr(err instanceof ConsoleApiError ? err.message : "Could not create API key.");
    } finally {
      setCreatingKey(false);
    }
  };

  const handleRevokeApiKey = async (keyId: string) => {
    setKeyErr(null);
    setRevokingKeyId(keyId);
    try {
      await consoleApi.revokeApiKey(keyId);
      await queryClient.invalidateQueries({ queryKey: ["console", "api-keys"] });
      pushToast({ title: "API key revoked", tone: "success" });
    } catch (err) {
      const msg = err instanceof ConsoleApiError ? err.message : "Could not revoke API key.";
      setKeyErr(msg);
      pushToast({ title: "Revoke failed", description: msg, tone: "danger" });
    } finally {
      setRevokingKeyId(null);
    }
  };

  const handleApprovePair = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setPairErr(null);
    setPairApprovedPrefix(null);
    if (!pairCode.trim()) {
      setPairErr("Enter the pairing code displayed in your CLI or IDE.");
      return;
    }
    setPairingBusy(true);
    try {
      const res = await consoleApi.approveDevicePairing({
        user_code: pairCode.trim().toUpperCase(),
        action: "approve"
      });
      setPairCode("");
      setPairApprovedPrefix(res.key_prefix || res.client_name);
      await queryClient.invalidateQueries({ queryKey: ["console", "api-keys"] });
      pushToast({ title: "Device paired", tone: "success" });
    } catch (err) {
      setPairErr(err instanceof ConsoleApiError ? err.message : "Could not approve device pairing code.");
    } finally {
      setPairingBusy(false);
    }
  };

  const handleCreateWebhook = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setWhErr(null);
    const events = Object.entries(whEvents)
      .filter(([, on]) => on)
      .map(([e]) => e);
    if (!whLabel.trim() || !whUrl.trim().startsWith("https://")) {
      setWhErr("Provide a label and a valid HTTPS endpoint URL.");
      return;
    }
    if (events.length === 0) {
      setWhErr("Select at least one webhook event.");
      return;
    }
    setCreatingWh(true);
    try {
      const res = await consoleApi.createWebhook({
        label: whLabel.trim(),
        target_url: whUrl.trim(),
        events
      });
      setWhLabel("");
      setWhUrl("");
      setOneTimeWhSecret(res.signing_secret);
      await queryClient.invalidateQueries({ queryKey: ["console", "webhooks"] });
      pushToast({ title: "Webhook created", tone: "success" });
    } catch (err) {
      setWhErr(err instanceof ConsoleApiError ? err.message : "Could not create webhook.");
    } finally {
      setCreatingWh(false);
    }
  };

  const handleDeleteWebhook = async (id: string) => {
    setWhErr(null);
    setDeletingWhId(id);
    try {
      await consoleApi.deleteWebhook(id);
      await queryClient.invalidateQueries({ queryKey: ["console", "webhooks"] });
      pushToast({ title: "Webhook removed", tone: "success" });
    } catch (err) {
      const msg = err instanceof ConsoleApiError ? err.message : "Could not delete webhook.";
      setWhErr(msg);
      pushToast({ title: "Delete failed", description: msg, tone: "danger" });
    } finally {
      setDeletingWhId(null);
    }
  };

  const identities = user?.identities ?? [];
  const canUnlink = identities.length > 1;
  const apiKeys = apiKeysQuery.data?.items ?? [];
  const webhooks = webhooksQuery.data?.webhooks ?? [];
  const apps = overviewQuery.data?.recent_apps ?? [];

  return (
    <ConsoleShell title="Settings" breadcrumbs={[{ label: "My Apps", to: "/app" }, { label: "Settings" }]}>
      <div className="c-stack">
        <div className="c-page-head">
          <div>
            <h1 className="c-page-title">Settings</h1>
            <p className="c-page-subtitle">Manage your developer profile, sign-in methods, API keys, and appearance.</p>
          </div>
        </div>

        {/* 3 Clean Tabs */}
        <div className="c-tabs" role="tablist" aria-label="Settings sections">
          {(
            [
              { id: "profile", label: "Profile & Security" },
              { id: "api", label: "API & CI" },
              { id: "preferences", label: "Preferences" }
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={activeTab === t.id}
              className="c-tab"
              onClick={() => setTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* ==================== TAB 1: PROFILE & SECURITY ==================== */}
        {activeTab === "profile" ? (
          <div className="c-bento-2">
            {/* Left Column: Developer Profile + Account & Sessions */}
            <div className="c-stack">
              <Card>
                <form className="c-stack-sm" onSubmit={(ev) => void handleSaveName(ev)}>
                  <h2 className="c-section-title">Developer Profile</h2>

                  <div className="c-grid-2">
                    <FormField label="Display name" error={nameErr}>
                      {(fp) => (
                        <input
                          {...fp}
                          type="text"
                          className="c-input"
                          value={displayName}
                          onChange={(e) => {
                            setDisplayName(e.target.value);
                            if (nameErr) setNameErr(null);
                          }}
                        />
                      )}
                    </FormField>

                    <div className="c-field">
                      <span className="c-label">Email address</span>
                      <div className="c-row-between c-card c-card-subtle c-card-tight">
                        <span className="c-mono">{user?.email || ""}</span>
                        <StatusBadge label={user?.email_verified ? "Verified" : "Unverified"} tone="success" />
                      </div>
                    </div>
                  </div>

                  <div>
                    <Button type="submit" variant="primary" loading={savingName}>
                      Save profile
                    </Button>
                  </div>
                </form>
              </Card>

              {/* Account & Session Controls */}
              <Card>
                <div className="c-stack-sm">
                  <div>
                    <h2 className="c-section-title">Account &amp; Sessions</h2>
                    <p className="c-subtle">
                      Signed in as <strong>{user?.email}</strong>. Switch accounts or sign out across all browsers.
                    </p>
                  </div>

                  {sessionErr ? <Alert tone="danger">{sessionErr}</Alert> : null}

                  <div className="c-row">
                    <Button
                      variant="secondary"
                      loading={sessionBusy === "switch"}
                      disabled={sessionBusy !== null}
                      onClick={() => void handleSessionAction("switch")}
                    >
                      <RefreshCw size={15} aria-hidden="true" />
                      Switch account
                    </Button>
                    <Button
                      variant="secondary"
                      loading={sessionBusy === "logout"}
                      disabled={sessionBusy !== null}
                      onClick={() => void handleSessionAction("logout")}
                    >
                      <LogOut size={15} aria-hidden="true" />
                      Sign out
                    </Button>
                    <Button
                      variant="danger"
                      loading={sessionBusy === "logout_all"}
                      disabled={sessionBusy !== null}
                      onClick={() => void handleSessionAction("logout_all")}
                    >
                      <Shield size={15} aria-hidden="true" />
                      Sign out all devices
                    </Button>
                  </div>
                </div>
              </Card>
            </div>

            {/* Right Column: Linked Sign-In Methods */}
            <Card>
              <div className="c-stack-sm">
                <div>
                  <h2 className="c-section-title">Linked Sign-In Methods</h2>
                  <p className="c-subtle">
                    At least one sign-in method must stay connected so you never lose access to your account.
                  </p>
                </div>

                {unlinkErr ? <Alert tone="danger">{unlinkErr}</Alert> : null}

                {identities.length === 0 ? (
                  <div className="c-identity-card">
                    <div>
                      <strong>{user?.auth_provider || "Email"}</strong>
                      <div className="c-subtle">{user?.email}</div>
                    </div>
                    <StatusBadge label="Primary" tone="success" />
                  </div>
                ) : (
                  <div className="c-identity-grid">
                    {identities.map((ident) => (
                      <div key={ident.id} className="c-identity-card">
                        <div>
                          <div className="c-row">
                            <strong>
                              {ident.provider === "google"
                                ? "Google"
                                : ident.provider === "github"
                                  ? "GitHub"
                                  : "Email & Password"}
                            </strong>
                            {ident.email_verified ? <StatusBadge label="Verified" tone="success" /> : null}
                          </div>
                          <div className="c-subtle">
                            {ident.provider_email || user?.email} · Added {formatDate(ident.created_at)}
                          </div>
                        </div>

                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={!canUnlink}
                          title={!canUnlink ? "Cannot unlink your only sign-in method" : undefined}
                          onClick={() => setUnlinkTarget(ident)}
                        >
                          <Unlink size={14} aria-hidden="true" />
                          Unlink
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </Card>
          </div>
        ) : null}

        {/* ==================== TAB 2: API & CI ==================== */}
        {activeTab === "api" ? (
          <div className="c-bento-2">
            {/* Left Column: Scoped API Keys + CLI/IDE Device Pairing */}
            <div className="c-stack">
              {/* Scoped API Keys */}
              <Card>
                <div className="c-stack-sm">
                  <div className="c-row">
                    <KeyRound size={16} aria-hidden="true" />
                    <h2 className="c-section-title">Scoped API Keys</h2>
                  </div>

                  <form className="c-stack-sm" onSubmit={(ev) => void handleCreateApiKey(ev)}>
                    <div className="c-grid-2">
                      <FormField label="Key label">
                        {(fp) => (
                          <input
                            {...fp}
                            type="text"
                            className="c-input"
                            placeholder="e.g. GitHub Actions Release"
                            value={keyLabel}
                            onChange={(e) => setKeyLabel(e.target.value)}
                          />
                        )}
                      </FormField>

                      <FormField label="Limit to app (optional)">
                        {(fp) => (
                          <select
                            {...fp}
                            className="c-select"
                            value={keyCampaignId}
                            onChange={(e) => setKeyCampaignId(e.target.value)}
                          >
                            <option value="">All apps on my account</option>
                            {apps.map((a) => (
                              <option key={a.campaign_id} value={a.campaign_id}>
                                {a.name} ({a.package_id})
                              </option>
                            ))}
                          </select>
                        )}
                      </FormField>
                    </div>

                    <div className="c-stack-xs">
                      <span className="c-label">Permissions</span>
                      <div className="c-scope-grid">
                        {SCOPE_OPTIONS.map((opt) => (
                          <label key={opt.scope} className="c-checkbox-row">
                            <input
                              type="checkbox"
                              checked={Boolean(selectedScopes[opt.scope])}
                              onChange={(e) =>
                                setSelectedScopes((prev) => ({ ...prev, [opt.scope]: e.target.checked }))
                              }
                            />
                            <span>{opt.label}</span>
                          </label>
                        ))}
                      </div>
                    </div>

                    {keyErr ? <Alert tone="danger">{keyErr}</Alert> : null}

                    <div>
                      <Button type="submit" variant="primary" loading={creatingKey}>
                        <Plus size={15} aria-hidden="true" />
                        Create API key
                      </Button>
                    </div>
                  </form>

                  <div className="c-divider" />

                  {apiKeysQuery.isLoading ? (
                    <Skeleton variant="card" />
                  ) : apiKeys.length === 0 ? (
                    <p className="c-muted">No API keys created yet.</p>
                  ) : (
                    <div className="c-table-wrap">
                      <table className="c-table">
                        <thead>
                          <tr>
                            <th>Label</th>
                            <th>Prefix</th>
                            <th>Created</th>
                            <th>Status</th>
                            <th />
                          </tr>
                        </thead>
                        <tbody>
                          {apiKeys.map((k) => {
                            const revoked = Boolean(k.revoked_at);
                            return (
                              <tr key={k.id}>
                                <td data-label="Label">
                                  <strong>{k.label}</strong>
                                </td>
                                <td data-label="Prefix">
                                  <span className="c-mono">{k.key_prefix}***</span>
                                </td>
                                <td data-label="Created">{formatDate(k.created_at)}</td>
                                <td data-label="Status">
                                  <StatusBadge label={revoked ? "Revoked" : "Active"} tone={revoked ? "neutral" : "success"} />
                                </td>
                                <td data-no-label="true">
                                  {!revoked ? (
                                    <Button
                                      size="sm"
                                      variant="danger"
                                      loading={revokingKeyId === k.id}
                                      onClick={() => void handleRevokeApiKey(k.id)}
                                    >
                                      Revoke
                                    </Button>
                                  ) : null}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </Card>

              {/* CLI / IDE Device Pairing */}
              <Card>
                <form className="c-stack-sm" onSubmit={(ev) => void handleApprovePair(ev)}>
                  <div className="c-row">
                    <Link2 size={16} aria-hidden="true" />
                    <h2 className="c-section-title">Approve CLI / IDE Device Pairing</h2>
                  </div>
                  <p className="c-subtle">
                    Enter the short pairing code shown in Android Studio or your terminal to grant a scoped token.
                  </p>
                  <div className="c-inline-form">
                    <input
                      type="text"
                      className="c-input c-mono"
                      aria-label="Device pairing code"
                      placeholder="ABCD-1234"
                      value={pairCode}
                      onChange={(e) => setPairCode(e.target.value.toUpperCase())}
                    />
                    <Button type="submit" variant="secondary" loading={pairingBusy}>
                      Approve
                    </Button>
                  </div>
                  {pairErr ? <Alert tone="danger">{pairErr}</Alert> : null}
                  {pairApprovedPrefix ? (
                    <Alert tone="success">Pairing approved ({pairApprovedPrefix}). You can return to your terminal.</Alert>
                  ) : null}
                </form>
              </Card>
            </div>

            {/* Right Column: 1-Click CI/CD Auto-Push + Outbound Webhooks + MCP Quickstart */}
            <div className="c-stack">
              {/* 1-Click CI/CD Auto-Push (GitHub Actions & Gradle) */}
              <CiCdAutoPushCard apps={apps} />

              {/* Outbound Webhooks */}
              <Card>
                <div className="c-stack-sm">
                  <div className="c-row">
                    <BellRing size={16} aria-hidden="true" />
                    <h2 className="c-section-title">Outbound Webhooks</h2>
                  </div>

                  <form className="c-stack-sm" onSubmit={(ev) => void handleCreateWebhook(ev)}>
                    <div className="c-grid-2">
                      <FormField label="Label">
                        {(fp) => (
                          <input
                            {...fp}
                            type="text"
                            className="c-input"
                            placeholder="e.g. Slack / Discord relay"
                            value={whLabel}
                            onChange={(e) => setWhLabel(e.target.value)}
                          />
                        )}
                      </FormField>
                      <FormField label="HTTPS Endpoint URL">
                        {(fp) => (
                          <input
                            {...fp}
                            type="url"
                            className="c-input c-mono"
                            placeholder="https://example.com/webhooks/gootester"
                            value={whUrl}
                            onChange={(e) => setWhUrl(e.target.value)}
                          />
                        )}
                      </FormField>
                    </div>

                    <div className="c-stack-xs">
                      <span className="c-label">Events</span>
                      <div className="c-scope-grid">
                        {WEBHOOK_EVENTS.map((ev) => (
                          <label key={ev.event} className="c-checkbox-row">
                            <input
                              type="checkbox"
                              checked={Boolean(whEvents[ev.event])}
                              onChange={(e) => setWhEvents((prev) => ({ ...prev, [ev.event]: e.target.checked }))}
                            />
                            <span>{ev.label}</span>
                          </label>
                        ))}
                      </div>
                    </div>

                    {whErr ? <Alert tone="danger">{whErr}</Alert> : null}

                    <div>
                      <Button type="submit" variant="secondary" loading={creatingWh}>
                        Add webhook
                      </Button>
                    </div>
                  </form>

                  {webhooksQuery.isLoading ? (
                    <Skeleton variant="card" />
                  ) : webhooks.length > 0 ? (
                    <div className="c-stack-xs">
                      <div className="c-divider" />
                      {webhooks.map((w) => (
                        <div key={w.id} className="c-identity-card">
                          <div>
                            <div className="c-row">
                              <strong>{w.label}</strong>
                              <StatusBadge label={w.status} tone={w.status === "active" ? "success" : "warning"} />
                            </div>
                            <div className="c-mono c-subtle">{w.target_url}</div>
                          </div>
                          <Button
                            size="sm"
                            variant="danger"
                            loading={deletingWhId === w.id}
                            onClick={() => void handleDeleteWebhook(w.id)}
                          >
                            <Trash2 size={14} aria-hidden="true" />
                            Delete
                          </Button>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </div>
              </Card>

              {/* Android Studio / MCP Quickstart (dynamic window.location.origin!) */}
              <Card>
                <div className="c-stack-sm">
                  <h2 className="c-section-title">Android Studio &amp; MCP Quickstart</h2>
                  <p className="c-subtle">
                    Connect your AI coding assistant or CI workflow directly to your GOOtester account.
                  </p>
                  <CopyBox value={`${origin}/api/mcp`} label="MCP endpoint URL" />
                  <pre className="c-code-block">{mcpSnippet}</pre>
                </div>
              </Card>
            </div>
          </div>
        ) : null}

        {/* ==================== TAB 3: PREFERENCES ==================== */}
        {activeTab === "preferences" ? (
          <Card>
            <div className="c-stack">
              <div>
                <h2 className="c-section-title">Appearance</h2>
                <p className="c-subtle">Choose how the GOOtester Developer Console looks in this session.</p>
              </div>
              <div className="c-row">
                <Button
                  variant={theme === "light" ? "primary" : "secondary"}
                  onClick={() => setTheme("light")}
                >
                  <Sun size={15} aria-hidden="true" />
                  Light mode
                </Button>
                <Button
                  variant={theme === "dark" ? "primary" : "secondary"}
                  onClick={() => setTheme("dark")}
                >
                  <Moon size={15} aria-hidden="true" />
                  Dark mode
                </Button>
              </div>
            </div>
          </Card>
        ) : null}
      </div>

      {/* One-time API Key Copy Modal */}
      <Modal open={Boolean(oneTimeKey)} onClose={() => setOneTimeKey(null)} title="Copy your new API key">
        <div className="c-stack">
          <Alert tone="warning">
            This secret key is shown once and cannot be retrieved later. Store it safely in your password manager or CI
            secrets.
          </Alert>
          {oneTimeKey ? <CopyBox value={oneTimeKey} label="API key" /> : null}
          <div>
            <Button variant="primary" block onClick={() => setOneTimeKey(null)}>
              I&apos;ve copied my key
            </Button>
          </div>
        </div>
      </Modal>

      {/* One-time Webhook Signing Secret Modal */}
      <Modal
        open={Boolean(oneTimeWhSecret)}
        onClose={() => setOneTimeWhSecret(null)}
        title="Copy your webhook signing secret"
      >
        <div className="c-stack">
          <Alert tone="warning">
            Save this signing secret now to verify incoming webhook signatures. It will not be displayed again.
          </Alert>
          {oneTimeWhSecret ? <CopyBox value={oneTimeWhSecret} label="Webhook secret" /> : null}
          <div>
            <Button variant="primary" block onClick={() => setOneTimeWhSecret(null)}>
              Done
            </Button>
          </div>
        </div>
      </Modal>

      {/* Confirm Unlink Identity Modal */}
      <Modal
        open={Boolean(unlinkTarget)}
        onClose={() => setUnlinkTarget(null)}
        title="Unlink sign-in method?"
      >
        <div className="c-stack">
          <p className="c-muted">
            Remove <strong>{unlinkTarget?.provider}</strong> ({unlinkTarget?.provider_email || user?.email}) from your
            account? You can still sign in with your remaining linked method.
          </p>
          <div className="c-row-between">
            <Button variant="ghost" onClick={() => setUnlinkTarget(null)} disabled={unlinking}>
              Cancel
            </Button>
            <Button variant="danger" loading={unlinking} onClick={() => void handleConfirmUnlink()}>
              Unlink method
            </Button>
          </div>
        </div>
      </Modal>
    </ConsoleShell>
  );
};
