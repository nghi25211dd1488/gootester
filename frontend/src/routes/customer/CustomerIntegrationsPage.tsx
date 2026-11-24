import React, { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { KeyRound, RefreshCw, Trash2 } from "lucide-react";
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
import { ApiClientError, type ApiKeyItem } from "../../api/types";
import { formatTimestampUtc } from "../../design/tokens";
import { useCustomerDashboard } from "../../features/customer/hooks";
import "../../features/customer/customer.css";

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

export const CustomerIntegrationsPage: React.FC = () => {
  const queryClient = useQueryClient();
  const dashboardQuery = useCustomerDashboard({ limit: 50, offset: 0 });
  const campaigns = dashboardQuery.data?.campaigns ?? [];
  const apiKeys = dashboardQuery.data?.api_keys ?? [];

  const [label, setLabel] = useState("");
  const [scopeWrite, setScopeWrite] = useState(true);
  const [scopeRead, setScopeRead] = useState(true);
  const [campaignScope, setCampaignScope] = useState("");
  const [expiresDays, setExpiresDays] = useState(90);

  // Ephemeral in-memory ONLY one-time raw key — never written to persistent browser storage
  const [oneTimeRawKey, setOneTimeRawKey] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [keyError, setKeyError] = useState<{ message: string; requestId?: string } | null>(null);

  const [revokeTarget, setRevokeTarget] = useState<ApiKeyItem | null>(null);
  const [rotateTarget, setRotateTarget] = useState<ApiKeyItem | null>(null);
  const [mutatingKey, setMutatingKey] = useState(false);

  // Wipe ephemeral secret from memory on unmount
  useEffect(() => {
    return () => {
      setOneTimeRawKey(null);
    };
  }, []);

  const handleCreateKey = async (e: React.FormEvent) => {
    e.preventDefault();
    setKeyError(null);
    const trimmed = label.trim();
    const scopes: string[] = [];
    if (scopeWrite) scopes.push("ci:release:write");
    if (scopeRead) scopes.push("ci:status:read");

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
      title="Developer API & CI integrations"
      subtitle="Optional scoped API keys for registering immutable Android release versions from GitHub Actions or local build scripts."
      breadcrumbs={[
        { label: "My Apps", href: "/app" },
        { label: "Settings", href: "/app/settings" },
        { label: "Developer API / CI" }
      ]}
    >
      <div className="gt-stack-lg">
        <AlertBanner
          tone="info"
          title="CI integration is optional"
          message="You do NOT need API keys to run Google Play Closed Testing. CI keys only register immutable release metadata and query status — they never fabricate human opt-ins or verified testing days."
        />

        {oneTimeRawKey ? (
          <Card title="Copy your new API key now — shown once only">
            <div className="gt-stack-sm">
              <AlertBanner
                tone="warning"
                title="One-time secret reveal"
                message="This raw gt_live_ key is stored in server hash form only and is NEVER saved to browser storage. Store it in your CI secret vault now; once dismissed, it cannot be displayed again."
              />
              <CopyBlock
                label="One-time CI API key"
                value={oneTimeRawKey}
                oneTimeSecret
                onDismissSecret={() => setOneTimeRawKey(null)}
                hint="Click Dismiss after saving to your CI secrets to clear it from page memory."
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
          <Card title="Create scoped CI API key">
            <form onSubmit={handleCreateKey} noValidate className="gt-stack-md">
              <FormField id="ci-key-label" label="Key label" hint="e.g. GitHub Actions Release Workflow" required>
                <input
                  id="ci-key-label"
                  type="text"
                  className="gt-input"
                  placeholder="GitHub Actions Android Release"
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
                <span className="gt-small gt-label-block">Allowed scopes</span>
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
                Check status with <span className="gt-mono">GET /api/v1/ci/status?campaign_id=&lt;ID&gt;</span>.
              </p>
            </div>
          </Card>
        </div>

        <Card title="Your API keys">
          {dashboardQuery.isLoading ? (
            <Skeleton lines={4} />
          ) : (
            <DataTable<ApiKeyItem>
              caption="Scoped CI API keys"
              rows={apiKeys}
              rowKey={(k) => k.id}
              emptyTitle="No CI API keys created"
              emptyDescription="Create a scoped key above if you want your build pipeline to register releases automatically."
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

        <Modal
          open={Boolean(revokeTarget)}
          title={`Revoke API key "${revokeTarget?.label || ""}"?`}
          description="Any CI pipeline using this key prefix will immediately receive HTTP 401."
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
            Be ready to update your CI secret immediately after rotating.
          </p>
        </Modal>
      </div>
    </CustomerShell>
  );
};
