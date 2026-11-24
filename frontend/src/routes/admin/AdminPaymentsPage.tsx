import React, { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Lock, RefreshCw } from "lucide-react";
import {
  AdminShell,
  AlertBanner,
  Button,
  Card,
  CopyBlock,
  DataTable,
  EmptyState,
  StatCard,
  StatusChip
} from "../../components";
import { apiClient } from "../../api/client";
import { formatMoneyMinor, formatTimestampUtc } from "../../design/tokens";
import { useAuth } from "../../hooks/useAuth";
import {
  OpsErrorState,
  OpsLoadingState,
  OpsStepUpBar,
  StepUpActionModal,
  extractErrorDetails,
  formatStatusLabel,
  getOpsStatusTone
} from "../../features/ops";

export const AdminPaymentsPage: React.FC = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const [filterState, setFilterState] = useState("all");
  const [syncModalOpen, setSyncModalOpen] = useState(false);
  const [banner, setBanner] = useState<{ tone: "success" | "warning" | "error"; message: string; requestId?: string | null } | null>(
    null
  );

  const overviewQuery = useQuery({
    queryKey: ["admin", user?.id, "overview", 50, 0],
    queryFn: ({ signal }) => apiClient.getAdminOverview({ limit: 50, offset: 0 }, signal),
    enabled: Boolean(user?.id),
    retry: 1
  });

  const ordersQuery = useQuery({
    queryKey: ["admin", user?.id, "orders", "reconciliation"],
    queryFn: ({ signal }) => apiClient.getAdminOrders({ limit: 50, offset: 0 }, signal),
    enabled: Boolean(user?.id),
    retry: 1
  });

  const reconcileOrderMutation = useMutation({
    mutationFn: (payload: { order_id: string; session_id?: string; payment_id?: string }) =>
      apiClient.verifyDodoCheckout(payload),
    onSuccess: (res) => {
      setBanner({
        tone: "success",
        message: `Provider reconciliation complete for order ${res.order_id ?? ""}: status '${res.status}', lifecycle '${res.lifecycle_state}'.`
      });
      void queryClient.invalidateQueries({ queryKey: ["admin", user?.id, "overview"] });
      void queryClient.invalidateQueries({ queryKey: ["admin", user?.id, "orders"] });
    },
    onError: (err) => {
      const info = extractErrorDetails(err);
      setBanner({ tone: "error", message: info.message, requestId: info.requestId });
    }
  });

  const orders = ordersQuery.data?.page.items ?? [];
  const filteredOrders = useMemo(() => {
    if (filterState === "all") return orders;
    return orders.filter((o) => o.reconciliation_state === filterState);
  }, [orders, filterState]);

  if (!user?.id || overviewQuery.isLoading) {
    return (
      <AdminShell title="Payment Reconciliation & Secrets Vault" subtitle="Loading Dodo Payments ledger...">
        <OpsLoadingState cards={4} lines={6} />
      </AdminShell>
    );
  }

  if (overviewQuery.isError || !overviewQuery.data) {
    return (
      <AdminShell title="Payment Reconciliation & Secrets Vault">
        <OpsErrorState error={overviewQuery.error} onRetry={() => void overviewQuery.refetch()} />
      </AdminShell>
    );
  }

  const overview = overviewQuery.data;
  const disc = overview.discrepancy_report;
  const secrets = overview.secret_status;
  const dodoMode = overview.settings.dodo_mode || "test";

  const secretItems = [
    { key: "dodo_api", label: "Dodo Payments API Key", configured: secrets.dodo_api_key_configured },
    { key: "dodo_wh", label: "Dodo Webhook Signing Secret", configured: secrets.dodo_webhook_secret_configured },
    { key: "worker_hmac", label: "Worker Device HMAC Keys", configured: secrets.worker_device_keys_configured },
    { key: "google_oauth", label: "Google OAuth Credentials", configured: secrets.google_oauth_configured },
    { key: "github_oauth", label: "GitHub OAuth Credentials", configured: secrets.github_oauth_configured },
    { key: "cf_access", label: "Cloudflare Access Audience", configured: secrets.cf_access_configured }
  ];

  return (
    <AdminShell
      title="Payment Reconciliation & Secrets Vault"
      subtitle={`Authoritative Dodo Payments ledger vs local orders · Environment: ${dodoMode.toUpperCase()}`}
      actions={
        <div className="ops-toolbar-group">
          <StatusChip
            status={dodoMode}
            label={`Dodo Mode: ${dodoMode.toUpperCase()}`}
            tone={dodoMode === "live" ? "warning" : "info"}
          />
          <Link to="/admin/support" className="ops-inline-link">
            Support Queue
          </Link>
          <Button variant="primary" size="sm" onClick={() => setSyncModalOpen(true)}>
            Sync Dodo Products
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              void overviewQuery.refetch();
              void ordersQuery.refetch();
            }}
          >
            <RefreshCw size={15} aria-hidden="true" />
            Refresh
          </Button>
        </div>
      }
    >
      <div className="ops-page">
        <OpsStepUpBar serverStepUpVerified={overview.stepup_verified} />

        {banner ? (
          <AlertBanner
            tone={banner.tone}
            message={banner.message}
            requestId={banner.requestId}
            onDismiss={() => setBanner(null)}
          />
        ) : null}

        <AlertBanner
          tone="info"
          title="Strict test/live isolation & fail-closed verification"
          message="Test-mode settlements can never unlock live service entitlements. Manual mark-paid overrides are disabled; all revenue totals reflect verified Dodo settlements in integer minor units only."
        />

        {/* KPI Row matching Panel A10 */}
        <div className="gt-grid-4">
          <StatCard
            label="Verified Paid Total"
            value={formatMoneyMinor(disc.paid_total_cents, disc.currency)}
            hint="Excludes admin waivers & pending orders"
            tone="success"
          />
          <StatCard
            label="Review Required"
            value={disc.review_required_count}
            tone={disc.review_required_count > 0 ? "warning" : "neutral"}
          />
          <StatCard
            label="Unmatched Webhook Events"
            value={disc.unmatched_events_count}
            tone={disc.unmatched_events_count > 0 ? "danger" : "neutral"}
          />
          <StatCard
            label="Refunded / Disputed"
            value={`${disc.refunded_count} / ${disc.disputed_count}`}
            tone={disc.disputed_count > 0 ? "danger" : "neutral"}
          />
        </div>

        {/* Encrypted Secrets Presence Vault (BOOLEAN ONLY) + Product Mapping */}
        <Card
          title="Encrypted Secrets Status Vault (Boolean Presence Only)"
          subtitle="Secrets are stored exclusively in Cloudflare Worker encrypted bindings and are NEVER transmitted to or displayed in the browser."
          actions={
            <Link to="/admin/settings" className="ops-inline-link">
              System Configuration
            </Link>
          }
        >
          <div className="gt-stack-md">
            <div className="ops-vault-grid">
              {secretItems.map((item) => (
                <div key={item.key} className="ops-vault-item">
                  <div className="ops-toolbar-group">
                    <Lock size={15} aria-hidden="true" />
                    <span className="gt-small">{item.label}</span>
                  </div>
                  <StatusChip
                    status={item.configured ? "configured" : "missing"}
                    label={item.configured ? "Configured" : "Not Configured"}
                    tone={item.configured ? "success" : "warning"}
                  />
                </div>
              ))}
            </div>

            <div className="gt-grid-2">
              <CopyBlock
                label="Dodo Webhook Endpoint"
                value={overview.webhook_endpoint}
                hint="Verified using raw-body HMAC webhook signature."
              />
              <dl className="ops-kv-list">
                <dt>Basic ($14) Product ID</dt>
                <dd className="gt-mono">{overview.settings.dodo_product_basic || "Not mapped"}</dd>
                <dt>Standard ($24) Product ID</dt>
                <dd className="gt-mono">{overview.settings.dodo_product_standard || "Not mapped"}</dd>
                <dt>Premium ($49) Product ID</dt>
                <dd className="gt-mono">{overview.settings.dodo_product_premium || "Not mapped"}</dd>
              </dl>
            </div>
          </div>
        </Card>

        {/* Discrepancy Anomalies Report */}
        <Card
          title={`Discrepancy & Anomaly Report (${disc.anomalies.length})`}
          subtitle="Duplicate payments, amount/currency mismatches, and unmatched provider webhook events"
        >
          {disc.anomalies.length === 0 ? (
            <EmptyState
              title="Zero payment discrepancies detected"
              description="All recorded Dodo webhook events and local orders reconcile cleanly."
              illustration="orders"
            />
          ) : (
            <DataTable
              caption="Payment discrepancy anomalies"
              rows={disc.anomalies}
              rowKey={(a, idx) => `${a.code}-${a.order_id ?? a.event_id ?? idx}`}
              columns={[
                { key: "code", header: "Anomaly Code", render: (a) => <span className="gt-mono">{a.code}</span> },
                { key: "order", header: "Order ID", render: (a) => <span className="gt-mono">{a.order_id || "—"}</span> },
                { key: "event", header: "Event ID", render: (a) => <span className="gt-mono">{a.event_id || "—"}</span> },
                { key: "reason", header: "Reason", render: (a) => <span>{a.reason}</span> }
              ]}
            />
          )}
        </Card>

        {/* Provider vs Local Order Comparison */}
        <Card
          title="Provider Ledger vs Local Orders"
          subtitle="Trigger server-verified provider status checks for pending or mismatched orders"
          actions={
            <div className="ops-toolbar-group">
              <label htmlFor="payments-rec-filter" className="gt-small">
                Reconciliation
              </label>
              <select
                id="payments-rec-filter"
                className="ops-select ops-select-compact"
                value={filterState}
                onChange={(e) => setFilterState(e.target.value)}
              >
                <option value="all">All states</option>
                <option value="matched">Matched</option>
                <option value="pending">Pending</option>
                <option value="review_required">Review required</option>
                <option value="mismatch">Mismatch</option>
                <option value="refunded">Refunded</option>
                <option value="disputed">Disputed</option>
              </select>
            </div>
          }
        >
          <DataTable
            caption="Order reconciliation comparison table"
            rows={filteredOrders}
            rowKey={(o) => o.id}
            emptyTitle="No orders match filter"
            emptyDescription="Switch reconciliation filter to inspect other orders."
            columns={[
              { key: "id", header: "Order #", render: (o) => <span className="gt-mono">{o.id}</span> },
              {
                key: "app",
                header: "App",
                render: (o) => (
                  <Link to={`/admin/campaigns/${encodeURIComponent(o.campaign_id)}`}>
                    {o.app_name || o.campaign_id}
                  </Link>
                )
              },
              {
                key: "amount",
                header: "Amount",
                align: "right",
                render: (o) => <span className="gt-mono">{formatMoneyMinor(o.amount_minor, o.currency)}</span>
              },
              {
                key: "env",
                header: "Env",
                render: (o) => o.environment.toUpperCase()
              },
              {
                key: "provider",
                header: "Provider State",
                render: (o) => (
                  <StatusChip
                    status={o.provider_state}
                    label={formatStatusLabel(o.provider_state)}
                    tone={getOpsStatusTone(o.provider_state)}
                  />
                )
              },
              {
                key: "rec",
                header: "Reconciliation",
                render: (o) => (
                  <StatusChip
                    status={o.reconciliation_state}
                    label={formatStatusLabel(o.reconciliation_state)}
                    tone={getOpsStatusTone(o.reconciliation_state)}
                  />
                )
              },
              { key: "paid", header: "Paid UTC", render: (o) => formatTimestampUtc(o.paid_at) },
              {
                key: "act",
                header: "Verify",
                render: (o) => (
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={reconcileOrderMutation.isPending}
                    onClick={() =>
                      reconcileOrderMutation.mutate({
                        order_id: o.id,
                        session_id: o.dodo_session_id || undefined,
                        payment_id: o.dodo_payment_id || undefined
                      })
                    }
                  >
                    Refresh Status
                  </Button>
                )
              }
            ]}
          />
        </Card>

        <StepUpActionModal
          open={syncModalOpen}
          title={`Sync Dodo Product Catalog (${dodoMode.toUpperCase()} Environment)`}
          description="Fetches product IDs from Dodo Payments for the currently active environment and updates product mappings with an audit entry."
          confirmLabel="Sync Products"
          requireReason={false}
          onClose={() => setSyncModalOpen(false)}
          onConfirm={async () => {
            const res = await apiClient.syncDodoProducts();
            setBanner({
              tone: "success",
              message: `Synced ${res.products_found} product(s) from Dodo ${res.environment.toUpperCase()} environment.`
            });
            void queryClient.invalidateQueries({ queryKey: ["admin", user?.id, "overview"] });
          }}
        />
      </div>
    </AdminShell>
  );
};
