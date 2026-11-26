import React, { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Lock, RefreshCw } from "lucide-react";
import {
  AdminShell,
  AlertBanner,
  Button,
  Card,
  CopyBlock,
  FormField,
  StatusChip
} from "../../components";
import { apiClient } from "../../api/client";
import { OFFICIAL_GOOGLE_CLOSED_TESTING_URL } from "../../design/tokens";
import { useAuth } from "../../hooks/useAuth";
import {
  OpsErrorState,
  OpsLoadingState,
  OpsStepUpBar,
  StepUpActionModal
} from "../../features/ops";

export const AdminSettingsPage: React.FC = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const [dodoMode, setDodoMode] = useState<"test" | "live">("test");
  const [defaultGoogleGroup, setDefaultGoogleGroup] = useState("");
  const [salesRecruitmentMode, setSalesRecruitmentMode] = useState<"strict_pre_enrolled" | "managed_on_demand">(
    "strict_pre_enrolled"
  );
  const [capacityPolicyApproved, setCapacityPolicyApproved] = useState<"true" | "false">("false");
  const [managedBacklogMax, setManagedBacklogMax] = useState("0");
  const [productBasic, setProductBasic] = useState("");
  const [productStandard, setProductStandard] = useState("");
  const [productPremium, setProductPremium] = useState("");
  const [saveConfirmOpen, setSaveConfirmOpen] = useState(false);
  const [syncConfirmOpen, setSyncConfirmOpen] = useState(false);
  const [banner, setBanner] = useState<{ tone: "success" | "warning" | "error"; message: string } | null>(null);

  const overviewQuery = useQuery({
    queryKey: ["admin", user?.id, "overview", 10, 0],
    queryFn: ({ signal }) => apiClient.getAdminOverview({ limit: 10, offset: 0 }, signal),
    enabled: Boolean(user?.id),
    retry: 1
  });

  useEffect(() => {
    const s = overviewQuery.data?.settings;
    if (!s) return;
    setDodoMode(s.dodo_mode === "live" ? "live" : "test");
    setDefaultGoogleGroup(s.default_google_group ?? "");
    setSalesRecruitmentMode(
      s.sales_recruitment_mode === "managed_on_demand" ? "managed_on_demand" : "strict_pre_enrolled"
    );
    setCapacityPolicyApproved(
      String(s.capacity_policy_approved ?? "").trim().toLowerCase() === "true" ? "true" : "false"
    );
    const rawBacklog = s.managed_backlog_max;
    setManagedBacklogMax(
      rawBacklog !== undefined && rawBacklog !== null && String(rawBacklog).trim() !== ""
        ? String(rawBacklog)
        : "0"
    );
    setProductBasic(s.dodo_product_basic ?? "");
    setProductStandard(s.dodo_product_standard ?? "");
    setProductPremium(s.dodo_product_premium ?? "");
  }, [overviewQuery.data?.settings]);

  if (!user?.id || overviewQuery.isLoading) {
    return (
      <AdminShell title="System Configuration" subtitle="Loading non-secret settings and vault presence...">
        <OpsLoadingState cards={3} lines={5} />
      </AdminShell>
    );
  }

  if (overviewQuery.isError || !overviewQuery.data) {
    return (
      <AdminShell title="System Configuration">
        <OpsErrorState error={overviewQuery.error} onRetry={() => void overviewQuery.refetch()} />
      </AdminShell>
    );
  }

  const overview = overviewQuery.data;
  const secrets = overview.secret_status;

  const secretPresence = [
    { key: "dodo_api", label: "Dodo API Key", configured: secrets.dodo_api_key_configured },
    { key: "dodo_wh", label: "Dodo Webhook Signing Secret", configured: secrets.dodo_webhook_secret_configured },
    { key: "worker_hmac", label: "Worker Device HMAC Keys", configured: secrets.worker_device_keys_configured },
    { key: "google_oauth", label: "Google OAuth Secret", configured: secrets.google_oauth_configured },
    { key: "github_oauth", label: "GitHub OAuth Secret", configured: secrets.github_oauth_configured },
    { key: "cf_access", label: "Cloudflare Access Policy", configured: secrets.cf_access_configured }
  ];

  return (
    <AdminShell
      title="System Configuration"
      subtitle="Read-only encrypted secret presence and allowlisted non-secret operational settings"
      actions={
        <div className="ops-toolbar-group">
          <StatusChip
            status={dodoMode}
            label={`Environment: ${dodoMode.toUpperCase()}`}
            tone={dodoMode === "live" ? "warning" : "info"}
          />
          <a
            href={OFFICIAL_GOOGLE_CLOSED_TESTING_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="ops-inline-link"
          >
            Play Closed Testing Docs
            <ExternalLink size={14} aria-hidden="true" />
          </a>
          <Button variant="secondary" size="sm" onClick={() => void overviewQuery.refetch()}>
            <RefreshCw size={15} aria-hidden="true" />
            Refresh
          </Button>
        </div>
      }
    >
      <div className="ops-page">
        <OpsStepUpBar serverStepUpVerified={overview.stepup_verified} />

        {banner ? (
          <AlertBanner tone={banner.tone} message={banner.message} onDismiss={() => setBanner(null)} />
        ) : null}

        <AlertBanner
          tone="info"
          title="Pricing & secret governance"
          message="Plan prices ($6 Basic · 12 testers / 14d, $12 Standard · 15 testers / 14d + 2d buffer, $20 Premium · 25 testers / 21d + 3d buffer) are server-immutable constants and cannot be altered from the UI without owner approval. Raw secrets are never revealed."
        />

        {/* Read-only boolean secret presence */}
        <Card
          title="Encrypted Secrets Status (Read-Only Boolean)"
          subtitle="Managed via Cloudflare Worker secrets — zero raw key values are exposed to frontend bundles or APIs"
        >
          <div className="ops-vault-grid">
            {secretPresence.map((s) => (
              <div key={s.key} className="ops-vault-item">
                <div className="ops-toolbar-group">
                  <Lock size={15} aria-hidden="true" />
                  <span className="gt-small">{s.label}</span>
                </div>
                <StatusChip
                  status={s.configured ? "configured" : "missing"}
                  label={s.configured ? "Configured" : "Not Configured"}
                  tone={s.configured ? "success" : "warning"}
                />
              </div>
            ))}
          </div>
        </Card>

        {/* Non-secret operational settings */}
        <Card
          title="Allowlisted Non-Secret Operational Settings"
          subtitle="Changes require password step-up confirmation and append an audit log record"
          actions={
            <Button variant="secondary" size="sm" onClick={() => setSyncConfirmOpen(true)}>
              Sync $6 / $12 / $20 Dodo Products
            </Button>
          }
        >
          <form
            className="gt-stack-md"
            onSubmit={(e) => {
              e.preventDefault();
              setSaveConfirmOpen(true);
            }}
          >
            <div className="gt-grid-2">
              <FormField
                id="settings-dodo-mode"
                label="Dodo Payments Environment"
                hint="Staging deployments are server-capped to test mode regardless of UI selection."
                required
              >
                <select
                  id="settings-dodo-mode"
                  className="ops-select"
                  value={dodoMode}
                  onChange={(e) => setDodoMode(e.target.value === "live" ? "live" : "test")}
                >
                  <option value="test">test (Sandbox / isolated testing)</option>
                  <option value="live">live (Production billing — owner approved only)</option>
                </select>
              </FormField>

              <FormField
                id="settings-google-group"
                label="Default Testing Google Group"
                hint="Shown to developers during closed testing setup."
                required
              >
                <input
                  id="settings-google-group"
                  type="email"
                  className="ops-input"
                  value={defaultGoogleGroup}
                  onChange={(e) => setDefaultGoogleGroup(e.target.value)}
                  placeholder="gootester-community@googlegroups.com"
                  required
                />
              </FormField>
            </div>

            <div className="gt-grid-3">
              <FormField
                id="settings-recruitment-mode"
                label="Sales Recruitment Mode"
                hint="Controls whether checkout requires pre-enrolled roster supply or allows managed on-demand onboarding."
                required
              >
                <select
                  id="settings-recruitment-mode"
                  className="ops-select"
                  value={salesRecruitmentMode}
                  onChange={(e) =>
                    setSalesRecruitmentMode(
                      e.target.value === "managed_on_demand" ? "managed_on_demand" : "strict_pre_enrolled"
                    )
                  }
                >
                  <option value="strict_pre_enrolled">strict_pre_enrolled (Require verified available roster)</option>
                  <option value="managed_on_demand">managed_on_demand (Allow bounded intake backlog)</option>
                </select>
              </FormField>

              <FormField
                id="settings-capacity-policy-approved"
                label="Capacity Policy Approved"
                hint="Owner governance gate enabling plan purchases under the selected recruitment mode."
                required
              >
                <select
                  id="settings-capacity-policy-approved"
                  className="ops-select"
                  value={capacityPolicyApproved}
                  onChange={(e) => setCapacityPolicyApproved(e.target.value === "true" ? "true" : "false")}
                >
                  <option value="false">false (Sales intake paused until approved)</option>
                  <option value="true">true (Owner-approved sales capacity active)</option>
                </select>
              </FormField>

              <FormField
                id="settings-managed-backlog-max"
                label="Managed Backlog Max"
                hint="Maximum queued managed_on_demand campaigns (integer ≥ 0)."
                required
              >
                <input
                  id="settings-managed-backlog-max"
                  type="number"
                  min={0}
                  max={10000}
                  step={1}
                  className="ops-input gt-mono"
                  value={managedBacklogMax}
                  onChange={(e) => setManagedBacklogMax(e.target.value)}
                  required
                />
              </FormField>
            </div>

            {dodoMode === "live" ? (
              <AlertBanner
                tone="warning"
                title="Live billing environment selected"
                message="Switching to live mode routes checkout sessions to live Dodo Payments. Never switch to live mode during local/staging testing."
              />
            ) : null}

            <div className="gt-grid-3">
              <FormField id="settings-prod-basic" label="Basic Plan ($6) Dodo Product ID">
                <input
                  id="settings-prod-basic"
                  type="text"
                  className="ops-input gt-mono"
                  value={productBasic}
                  onChange={(e) => setProductBasic(e.target.value)}
                  placeholder="pdt_..."
                />
              </FormField>
              <FormField id="settings-prod-standard" label="Standard Plan ($12) Dodo Product ID">
                <input
                  id="settings-prod-standard"
                  type="text"
                  className="ops-input gt-mono"
                  value={productStandard}
                  onChange={(e) => setProductStandard(e.target.value)}
                  placeholder="pdt_..."
                />
              </FormField>
              <FormField id="settings-prod-premium" label="Premium Plan ($20) Dodo Product ID">
                <input
                  id="settings-prod-premium"
                  type="text"
                  className="ops-input gt-mono"
                  value={productPremium}
                  onChange={(e) => setProductPremium(e.target.value)}
                  placeholder="pdt_..."
                />
              </FormField>
            </div>

            <CopyBlock
              label="Webhook Receiver Endpoint (Read-Only)"
              value={overview.webhook_endpoint}
              hint="Register this URL in the Dodo Payments dashboard for your active environment."
            />

            <div className="gt-row">
              <Button variant="primary" type="submit">
                Review & Save Settings
              </Button>
            </div>
          </form>
        </Card>

        <StepUpActionModal
          open={saveConfirmOpen}
          title="Confirm System Configuration Update"
          description="Applies allowlisted non-secret settings on the server and records an audit event."
          confirmLabel="Save Configuration"
          destructive={dodoMode === "live"}
          requireReason={true}
          reasonLabel="Configuration change reason"
          reasonPlaceholder="Explain why these non-secret settings are being updated..."
          onClose={() => setSaveConfirmOpen(false)}
          onConfirm={async ({ reason }) => {
            const parsedBacklogMax = Number.parseInt(managedBacklogMax, 10);
            if (!Number.isInteger(parsedBacklogMax) || parsedBacklogMax < 0 || parsedBacklogMax > 10000) {
              throw new Error("Managed Backlog Max must be an integer between 0 and 10000.");
            }
            const payload = {
              dodo_mode: dodoMode,
              default_google_group: defaultGoogleGroup.trim() || undefined,
              sales_recruitment_mode: salesRecruitmentMode,
              capacity_policy_approved: capacityPolicyApproved === "true",
              managed_backlog_max: parsedBacklogMax,
              dodo_product_basic: productBasic.trim() || undefined,
              dodo_product_standard: productStandard.trim() || undefined,
              dodo_product_premium: productPremium.trim() || undefined,
              reason
            } as Parameters<typeof apiClient.updateAdminSettings>[0] & { reason: string };
            const res = await apiClient.updateAdminSettings(payload);
            setBanner({
              tone: "success",
              message: `Updated settings keys: ${res.updated_keys.join(", ") || "none"}.`
            });
            void queryClient.invalidateQueries({ queryKey: ["admin", user?.id, "overview"] });
          }}
        />

        <StepUpActionModal
          open={syncConfirmOpen}
          title="Sync $6 / $12 / $20 Dodo Products"
          description="Queries Dodo Payments for the active environment, creates missing $6 / $12 / $20 products if needed, and updates product IDs for Basic, Standard, and Premium plans."
          confirmLabel="Run Product Sync"
          requireReason={false}
          onClose={() => setSyncConfirmOpen(false)}
          onConfirm={async () => {
            const res = await apiClient.syncDodoProducts();
            const createdCount = Array.isArray(res.created_products) ? res.created_products.length : 0;
            setBanner({
              tone: "success",
              message: `Synced ${Object.keys(res.synced_products || {}).length} tiers (${createdCount} created, ${res.products_found} found) from Dodo (${res.environment.toUpperCase()}).`
            });
            void queryClient.invalidateQueries({ queryKey: ["admin", user?.id, "overview"] });
          }}
        />
      </div>
    </AdminShell>
  );
};
