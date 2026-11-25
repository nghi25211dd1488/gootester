import React, { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Lock, Plus, RefreshCw, Tag } from "lucide-react";
import {
  AdminShell,
  AlertBanner,
  Button,
  Card,
  CopyBlock,
  DataTable,
  EmptyState,
  FormField,
  StatCard,
  StatusChip
} from "../../components";
import { apiClient } from "../../api/client";
import type { AdminPromoItem, PlanTier } from "../../api/types";
import { formatMoneyMinor, formatTimestampUtc } from "../../design/tokens";
import { useAuth } from "../../hooks/useAuth";
import { getHumanStatus } from "../../lib/statusLabels";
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

  // 100% Promo Code management state
  const [promoCustomCode, setPromoCustomCode] = useState("");
  const [promoTiers, setPromoTiers] = useState<PlanTier[]>(["basic", "standard", "premium"]);
  const [promoMaxUses, setPromoMaxUses] = useState("1");
  const [promoExpiresAt, setPromoExpiresAt] = useState("");
  const [promoNote, setPromoNote] = useState("");
  const [createPromoModalOpen, setCreatePromoModalOpen] = useState(false);
  const [issuedPromoCode, setIssuedPromoCode] = useState<{ code: string; hint: string; tiers: PlanTier[] } | null>(null);
  const [promoActionTarget, setPromoActionTarget] = useState<{
    promo: AdminPromoItem;
    action: "pause" | "activate" | "revoke";
  } | null>(null);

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

  const promosQuery = useQuery({
    queryKey: ["admin", user?.id, "promos"],
    queryFn: ({ signal }) => apiClient.getAdminPromos(signal),
    enabled: Boolean(user?.id),
    retry: 0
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

  const togglePromoTier = (tier: PlanTier) => {
    setPromoTiers((prev) =>
      prev.includes(tier) ? prev.filter((t) => t !== tier) : [...prev, tier]
    );
  };

  const orders = ordersQuery.data?.page.items ?? [];
  const filteredOrders = useMemo(() => {
    if (filterState === "all") return orders;
    return orders.filter((o) => o.reconciliation_state === filterState);
  }, [orders, filterState]);

  const promoItems = promosQuery.data?.promos ?? [];
  const promoRedemptions = promosQuery.data?.recent_redemptions ?? [];

  if (!user?.id || overviewQuery.isLoading) {
    return (
      <AdminShell title="Payments, Promos & Secrets Vault" subtitle="Loading Dodo Payments ledger...">
        <OpsLoadingState cards={4} lines={6} />
      </AdminShell>
    );
  }

  if (overviewQuery.isError || !overviewQuery.data) {
    return (
      <AdminShell title="Payments, Promos & Secrets Vault">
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
      title="Payments, Promos & Secrets Vault"
      subtitle={`Authoritative Dodo Payments ledger ($6 / $12 / $20), 100% promo codes & secrets presence · Environment: ${dodoMode.toUpperCase()}`}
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
            Sync $6 / $12 / $20 Dodo Products
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              void overviewQuery.refetch();
              void ordersQuery.refetch();
              void promosQuery.refetch();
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
          message="Test-mode settlements can never unlock live service entitlements. 100% promo redemptions activate campaigns at $0.00 via auditable waivers without inflating paid Dodo revenue totals."
        />

        {/* KPI Row matching Panel A10 */}
        <div className="gt-grid-4">
          <StatCard
            label="Verified Paid Total"
            value={formatMoneyMinor(disc.paid_total_cents, disc.currency)}
            hint="Excludes promo waivers & pending orders"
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
                <dt>Basic ($6) Product ID</dt>
                <dd className="gt-mono">{overview.settings.dodo_product_basic || "Not mapped"}</dd>
                <dt>Standard ($12) Product ID</dt>
                <dd className="gt-mono">{overview.settings.dodo_product_standard || "Not mapped"}</dd>
                <dt>Premium ($20) Product ID</dt>
                <dd className="gt-mono">{overview.settings.dodo_product_premium || "Not mapped"}</dd>
              </dl>
            </div>
          </div>
        </Card>

        {/* 100% Promo Codes Manager */}
        <Card
          title="100% Promo Codes"
          subtitle="Issue hashed single-use or multi-use 100% discount codes ($0.00 activation). Raw codes are shown once on creation and never stored in plaintext."
        >
          <div className="gt-stack-md">
            {issuedPromoCode ? (
              <div className="ops-promo-issued" role="status" aria-live="polite">
                <div className="gt-row-between">
                  <div className="gt-row">
                    <Tag size={16} aria-hidden="true" />
                    <strong>New 100% promo code created — copy now (shown once)</strong>
                  </div>
                  <StatusChip status="active" label={`Tiers: ${issuedPromoCode.tiers.join(", ")}`} tone="success" />
                </div>
                <CopyBlock
                  label="One-time promo code"
                  value={issuedPromoCode.code}
                  oneTimeSecret
                  hint={`Stored only as SHA-256 hash (${issuedPromoCode.hint}). Clear this panel once shared safely.`}
                  onDismissSecret={() => setIssuedPromoCode(null)}
                />
              </div>
            ) : null}

            <form
              className="gt-stack-md"
              onSubmit={(e) => {
                e.preventDefault();
                if (promoTiers.length === 0) {
                  setBanner({ tone: "warning", message: "Select at least one allowed plan tier before creating a promo code." });
                  return;
                }
                setCreatePromoModalOpen(true);
              }}
            >
              <div className="gt-grid-3">
                <FormField
                  id="promo-custom-code"
                  label="Custom code (optional)"
                  hint="Leave blank to auto-generate a secure code (e.g. GOO-XXXX-YYYY)."
                >
                  <input
                    id="promo-custom-code"
                    type="text"
                    className="ops-input gt-mono"
                    value={promoCustomCode}
                    onChange={(e) => setPromoCustomCode(e.target.value)}
                    placeholder="Auto-generated if blank"
                    autoComplete="off"
                  />
                </FormField>

                <FormField
                  id="promo-max-uses"
                  label="Max redemptions"
                  hint="Total campaigns allowed to claim this code."
                  required
                >
                  <input
                    id="promo-max-uses"
                    type="number"
                    min={1}
                    max={1000}
                    step={1}
                    className="ops-input gt-mono"
                    value={promoMaxUses}
                    onChange={(e) => setPromoMaxUses(e.target.value)}
                    required
                  />
                </FormField>

                <FormField
                  id="promo-expires-at"
                  label="Expires at (optional UTC ISO)"
                  hint="Example: 2027-01-01T00:00:00Z"
                >
                  <input
                    id="promo-expires-at"
                    type="text"
                    className="ops-input gt-mono"
                    value={promoExpiresAt}
                    onChange={(e) => setPromoExpiresAt(e.target.value)}
                    placeholder="No expiry if blank"
                  />
                </FormField>
              </div>

              <div className="gt-grid-2">
                <div>
                  <span className="gt-label-block">Allowed plan tiers</span>
                  <div className="ops-promo-tiers">
                    {(["basic", "standard", "premium"] as const).map((tier) => (
                      <label key={tier} className="ops-checkbox-row">
                        <input
                          type="checkbox"
                          checked={promoTiers.includes(tier)}
                          onChange={() => togglePromoTier(tier)}
                        />
                        <span>
                          {tier === "basic"
                            ? "Basic ($6)"
                            : tier === "standard"
                              ? "Standard ($12)"
                              : "Premium ($20)"}
                        </span>
                      </label>
                    ))}
                  </div>
                </div>

                <FormField
                  id="promo-internal-note"
                  label="Internal audit note (optional)"
                  hint="Who or which campaign batch this promo code is issued for."
                >
                  <input
                    id="promo-internal-note"
                    type="text"
                    className="ops-input"
                    value={promoNote}
                    onChange={(e) => setPromoNote(e.target.value)}
                    placeholder="e.g. Launch scholarship for indie developer"
                  />
                </FormField>
              </div>

              <div className="gt-row">
                <Button type="submit" variant="primary" size="sm" disabled={promoTiers.length === 0}>
                  <Plus size={15} aria-hidden="true" />
                  <span>Create 100% Promo Code</span>
                </Button>
              </div>
            </form>

            <DataTable
              caption="100% promo codes inventory"
              rows={promoItems}
              rowKey={(p) => p.id}
              isLoading={promosQuery.isLoading}
              emptyTitle="No promo codes created yet"
              emptyDescription="Create a 100% promo code above to let an authorized developer activate a plan at $0.00."
              columns={[
                { key: "hint", header: "Code Hint", render: (p) => <span className="gt-mono">{p.code_hint}</span> },
                {
                  key: "tiers",
                  header: "Allowed Tiers",
                  render: (p) => p.allowed_tiers.map((t) => t.charAt(0).toUpperCase() + t.slice(1)).join(", ")
                },
                {
                  key: "usage",
                  header: "Uses",
                  render: (p) => (
                    <span className="gt-mono">
                      {p.redeemed_count} / {p.max_redemptions}
                    </span>
                  )
                },
                {
                  key: "status",
                  header: "Status",
                  render: (p) => {
                    const meta = getHumanStatus(p.status);
                    return <StatusChip status={p.status} label={meta.label} tone={meta.tone} />;
                  }
                },
                {
                  key: "expires",
                  header: "Expires UTC",
                  render: (p) => (p.expires_at ? formatTimestampUtc(p.expires_at) : "Never")
                },
                { key: "note", header: "Note", render: (p) => p.note || "—" },
                {
                  key: "actions",
                  header: "Controls",
                  render: (p) => (
                    <div className="ops-toolbar-group">
                      {p.status === "active" ? (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => setPromoActionTarget({ promo: p, action: "pause" })}
                        >
                          Pause
                        </Button>
                      ) : null}
                      {p.status === "paused" ? (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => setPromoActionTarget({ promo: p, action: "activate" })}
                        >
                          Activate
                        </Button>
                      ) : null}
                      {p.status !== "revoked" ? (
                        <Button
                          variant="destructive"
                          size="sm"
                          onClick={() => setPromoActionTarget({ promo: p, action: "revoke" })}
                        >
                          Revoke
                        </Button>
                      ) : (
                        <span className="gt-small gt-muted">Revoked</span>
                      )}
                    </div>
                  )
                }
              ]}
            />

            {promoRedemptions.length > 0 ? (
              <div className="gt-stack-sm">
                <h3 className="gt-card-title">Recent Promo Redemptions ({promoRedemptions.length})</h3>
                <DataTable
                  caption="Recent 100% promo code redemptions"
                  rows={promoRedemptions}
                  rowKey={(r) => r.id}
                  columns={[
                    { key: "hint", header: "Code", render: (r) => <span className="gt-mono">{r.code_hint}</span> },
                    {
                      key: "app",
                      header: "Campaign",
                      render: (r) => (
                        <Link to={`/admin/campaigns/${encodeURIComponent(r.campaign_id)}`}>
                          {r.app_name || r.campaign_id}
                        </Link>
                      )
                    },
                    { key: "tier", header: "Tier", render: (r) => formatStatusLabel(r.plan_tier) },
                    {
                      key: "discount",
                      header: "Discount -> Due",
                      render: (r) => (
                        <span className="gt-mono">
                          -{formatMoneyMinor(r.discount_cents, "USD")} -&gt; $0.00
                        </span>
                      )
                    },
                    { key: "order", header: "Order #", render: (r) => <span className="gt-mono">{r.order_id}</span> },
                    { key: "at", header: "Redeemed UTC", render: (r) => formatTimestampUtc(r.redeemed_at) }
                  ]}
                />
              </div>
            ) : null}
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
                render: (o) =>
                  o.campaign_id ? (
                    <Link to={`/admin/campaigns/${encodeURIComponent(o.campaign_id)}`}>
                      {o.app_name || o.campaign_id}
                    </Link>
                  ) : (
                    <span className="gt-small gt-muted">Unbound plan</span>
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
          title={`Sync $6 / $12 / $20 Dodo Products (${dodoMode.toUpperCase()} Environment)`}
          description="Matches existing USD $6 / $12 / $20 GOOtester products in Dodo Payments, creates any missing tier products automatically, and persists their IDs with an audit log entry."
          confirmLabel="Sync $6 / $12 / $20 Products"
          requireReason={false}
          onClose={() => setSyncModalOpen(false)}
          onConfirm={async () => {
            const res = await apiClient.syncDodoProducts();
            const createdCount = Array.isArray(res.created_products) ? res.created_products.length : 0;
            const syncedCount = Object.keys(res.synced_products || {}).length;
            setBanner({
              tone: "success",
              message: `Synced ${syncedCount} tier mapping(s) (${createdCount} created, ${res.products_found} catalog product(s) scanned) in Dodo ${res.environment.toUpperCase()}.`
            });
            await queryClient.invalidateQueries({ queryKey: ["admin", user?.id, "overview"] });
            await overviewQuery.refetch();
          }}
        />

        <StepUpActionModal
          open={createPromoModalOpen}
          title="Issue 100% Discount Promo Code"
          description={`Creates a 100% discount promo code valid for ${promoTiers.join(", ")} (max ${promoMaxUses} use(s)). The raw code is displayed once and stored only as a SHA-256 hash.`}
          confirmLabel="Create Promo Code"
          requireReason={true}
          reasonLabel="Audit justification"
          reasonPlaceholder="Explain why this 100% promo code is being issued..."
          onClose={() => setCreatePromoModalOpen(false)}
          onConfirm={async ({ reason }) => {
            const res = await apiClient.createAdminPromo({
              code: promoCustomCode.trim() || undefined,
              allowed_tiers: promoTiers,
              max_redemptions: Math.max(1, Number(promoMaxUses) || 1),
              expires_at: promoExpiresAt.trim() || undefined,
              note: promoNote.trim() || reason,
              reason
            });
            setIssuedPromoCode({
              code: res.issued_code,
              hint: res.promo.code_hint,
              tiers: res.promo.allowed_tiers
            });
            setPromoCustomCode("");
            setPromoNote("");
            setBanner({
              tone: "success",
              message: `Created 100% promo code (${res.promo.code_hint}). Copy it from the banner above before leaving.`
            });
            void queryClient.invalidateQueries({ queryKey: ["admin", user?.id, "promos"] });
          }}
        />

        <StepUpActionModal
          open={Boolean(promoActionTarget)}
          title={
            promoActionTarget
              ? `${formatStatusLabel(promoActionTarget.action)} Promo Code ${promoActionTarget.promo.code_hint}`
              : "Update Promo Code"
          }
          description="Updates this promo code status immediately on the server and records an audit entry."
          confirmLabel={promoActionTarget ? `${formatStatusLabel(promoActionTarget.action)} Code` : "Confirm"}
          destructive={promoActionTarget?.action === "revoke"}
          requireReason={true}
          reasonLabel="Operational reason"
          reasonPlaceholder="Explain why this promo code status is being updated..."
          onClose={() => setPromoActionTarget(null)}
          onConfirm={async ({ reason }) => {
            if (!promoActionTarget) return;
            const res = await apiClient.actionAdminPromo(promoActionTarget.promo.id, {
              action: promoActionTarget.action,
              reason
            });
            setBanner({
              tone: "success",
              message: `Promo code ${res.promo.code_hint} updated to '${res.promo.status}'.`
            });
            setPromoActionTarget(null);
            void queryClient.invalidateQueries({ queryKey: ["admin", user?.id, "promos"] });
          }}
        />
      </div>
    </AdminShell>
  );
};
