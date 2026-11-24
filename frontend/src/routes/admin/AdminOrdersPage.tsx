import React, { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import {
  AdminShell,
  AlertBanner,
  Button,
  Card,
  DataTable,
  Drawer,
  StatCard,
  StatusChip
} from "../../components";
import { apiClient } from "../../api/client";
import type { Order } from "../../api/types";
import { formatMoneyMinor, formatTimestampUtc } from "../../design/tokens";
import { useAuth } from "../../hooks/useAuth";
import {
  OpsErrorState,
  OpsLoadingState,
  extractErrorDetails,
  formatStatusLabel,
  getOpsStatusTone
} from "../../features/ops";

const PAGE_SIZE = 20;

export const AdminOrdersPage: React.FC = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();

  const statusFilter = searchParams.get("status") ?? "";
  const queryText = searchParams.get("q") ?? "";
  const offset = Math.max(0, Number.parseInt(searchParams.get("offset") ?? "0", 10) || 0);

  const [searchInput, setSearchInput] = useState(queryText);
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [banner, setBanner] = useState<{ tone: "success" | "error"; message: string; requestId?: string | null } | null>(
    null
  );

  const ordersQuery = useQuery({
    queryKey: ["admin", user?.id, "orders", statusFilter, queryText, PAGE_SIZE, offset],
    queryFn: ({ signal }) =>
      apiClient.getAdminOrders(
        {
          status: statusFilter || undefined,
          q: queryText || undefined,
          limit: PAGE_SIZE,
          offset
        },
        signal
      ),
    enabled: Boolean(user?.id),
    retry: 1
  });

  const reconcileMutation = useMutation({
    mutationFn: (order: Order) =>
      apiClient.verifyDodoCheckout({
        order_id: order.id,
        session_id: order.dodo_session_id || undefined,
        payment_id: order.dodo_payment_id || undefined
      }),
    onSuccess: (res) => {
      setBanner({
        tone: "success",
        message: `Server reconciliation completed: provider status '${res.status}', lifecycle '${res.lifecycle_state}'.`
      });
      void queryClient.invalidateQueries({ queryKey: ["admin", user?.id, "orders"] });
      void queryClient.invalidateQueries({ queryKey: ["admin", user?.id, "overview"] });
    },
    onError: (err) => {
      const info = extractErrorDetails(err);
      setBanner({ tone: "error", message: info.message, requestId: info.requestId });
    }
  });

  const updateParams = (updates: Record<string, string>) => {
    const next = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(updates)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    setSearchParams(next);
  };

  if (!user?.id || ordersQuery.isLoading) {
    return (
      <AdminShell title="Orders" subtitle="Loading payment orders...">
        <OpsLoadingState cards={3} lines={6} />
      </AdminShell>
    );
  }

  if (ordersQuery.isError || !ordersQuery.data) {
    return (
      <AdminShell title="Orders">
        <OpsErrorState error={ordersQuery.error} onRetry={() => void ordersQuery.refetch()} />
      </AdminShell>
    );
  }

  const page = ordersQuery.data.page;
  const rows = page.items;
  const reviewCount = rows.filter((o) =>
    ["review_required", "mismatch", "disputed"].includes(o.reconciliation_state)
  ).length;
  const paidRows = rows.filter((o) => o.reconciliation_state === "matched" && o.paid_at);

  return (
    <AdminShell
      title="Orders & Payment Details"
      subtitle={`Authoritative Dodo payment ledger · Updated ${formatTimestampUtc(ordersQuery.data.as_of)}`}
      actions={
        <div className="ops-toolbar-group">
          <Link to="/admin/payments" className="ops-inline-link">
            Reconciliation & Vault
          </Link>
          <Button variant="secondary" size="sm" onClick={() => void ordersQuery.refetch()}>
            <RefreshCw size={15} aria-hidden="true" />
            Refresh
          </Button>
        </div>
      }
    >
      <div className="ops-page">
        <AlertBanner
          tone="info"
          title="Authoritative payment guard"
          message="Payment status is derived exclusively from signed Dodo webhooks and server-side checkout verification. Manual mark-paid actions are permanently disabled; use audited waivers on the campaign detail screen for non-paid grants."
        />

        {banner ? (
          <AlertBanner
            tone={banner.tone}
            message={banner.message}
            requestId={banner.requestId}
            onDismiss={() => setBanner(null)}
          />
        ) : null}

        <div className="gt-grid-3">
          <StatCard label="Orders in View" value={rows.length} denominator={`Total matching: ${page.total ?? rows.length}`} />
          <StatCard label="Verified Paid in View" value={paidRows.length} tone="success" />
          <StatCard
            label="Review Required / Disputed"
            value={reviewCount}
            tone={reviewCount > 0 ? "warning" : "neutral"}
          />
        </div>

        <form
          className="ops-toolbar"
          onSubmit={(e) => {
            e.preventDefault();
            updateParams({ q: searchInput.trim(), offset: "0" });
          }}
        >
          <div className="ops-toolbar-group">
            <label htmlFor="admin-orders-status" className="gt-small">
              Status
            </label>
            <select
              id="admin-orders-status"
              className="ops-select ops-select-compact"
              value={statusFilter}
              onChange={(e) => updateParams({ status: e.target.value, offset: "0" })}
            >
              <option value="">All statuses</option>
              <option value="paid">Paid</option>
              <option value="pending">Pending</option>
              <option value="review_required">Review required</option>
              <option value="refunded">Refunded</option>
              <option value="partially_refunded">Partially refunded</option>
              <option value="disputed">Disputed</option>
              <option value="failed">Failed</option>
            </select>
          </div>

          <div className="ops-toolbar-group">
            <label htmlFor="admin-orders-search" className="gt-sr-only">
              Search orders
            </label>
            <input
              id="admin-orders-search"
              type="search"
              className="ops-input"
              placeholder="Search order ID, app, or package..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
            <Button variant="secondary" size="sm" type="submit">
              Filter
            </Button>
          </div>
        </form>

        <Card padding="sm">
          <DataTable
            caption="Paginated payment orders"
            rows={rows}
            rowKey={(row) => row.id}
            emptyTitle="No matching orders"
            emptyDescription="Adjust filters or search terms to locate payment orders."
            pagination={{
              offset,
              limit: PAGE_SIZE,
              total: page.total,
              hasNext: Boolean(page.next_cursor),
              onPrev: () => updateParams({ offset: String(Math.max(0, offset - PAGE_SIZE)) }),
              onNext: () => updateParams({ offset: String(offset + PAGE_SIZE) })
            }}
            columns={[
              {
                key: "id",
                header: "Order ID",
                render: (row) => <span className="gt-mono">{row.id}</span>
              },
              {
                key: "app",
                header: "App & Campaign",
                render: (row) => (
                  <div className="gt-stack-xs">
                    <Link to={`/admin/campaigns/${encodeURIComponent(row.campaign_id)}`}>
                      <strong>{row.app_name || row.campaign_id}</strong>
                    </Link>
                    {row.app_package ? <span className="gt-mono gt-small gt-muted">{row.app_package}</span> : null}
                  </div>
                )
              },
              {
                key: "tier",
                header: "Tier",
                render: (row) => formatStatusLabel(row.tier)
              },
              {
                key: "amount",
                header: "Amount",
                align: "right",
                render: (row) => <span className="gt-mono">{formatMoneyMinor(row.amount_minor, row.currency)}</span>
              },
              {
                key: "env",
                header: "Env",
                render: (row) => (
                  <StatusChip
                    status={row.environment}
                    label={row.environment.toUpperCase()}
                    tone={row.environment === "live" ? "info" : "neutral"}
                  />
                )
              },
              {
                key: "provider_state",
                header: "Provider State",
                render: (row) => (
                  <StatusChip
                    status={row.provider_state}
                    label={formatStatusLabel(row.provider_state)}
                    tone={getOpsStatusTone(row.provider_state)}
                  />
                )
              },
              {
                key: "reconciliation",
                header: "Reconciliation",
                render: (row) => (
                  <StatusChip
                    status={row.reconciliation_state}
                    label={formatStatusLabel(row.reconciliation_state)}
                    tone={getOpsStatusTone(row.reconciliation_state)}
                  />
                )
              },
              {
                key: "actions",
                header: "Actions",
                render: (row) => (
                  <div className="ops-toolbar-group">
                    <Button variant="secondary" size="sm" onClick={() => setSelectedOrder(row)}>
                      Inspect
                    </Button>
                  </div>
                )
              }
            ]}
          />
        </Card>

        <Drawer open={Boolean(selectedOrder)} title="Order Reconciliation Details" onClose={() => setSelectedOrder(null)}>
          {selectedOrder ? (
            <div className="gt-stack-md">
              <dl className="ops-kv-list">
                <dt>Order ID</dt>
                <dd className="gt-mono">{selectedOrder.id}</dd>
                <dt>Campaign</dt>
                <dd>
                  <Link to={`/admin/campaigns/${encodeURIComponent(selectedOrder.campaign_id)}`}>
                    {selectedOrder.app_name || selectedOrder.campaign_id}
                  </Link>
                </dd>
                <dt>Plan Tier</dt>
                <dd>{formatStatusLabel(selectedOrder.tier)}</dd>
                <dt>Amount</dt>
                <dd className="gt-mono">{formatMoneyMinor(selectedOrder.amount_minor, selectedOrder.currency)}</dd>
                <dt>Environment</dt>
                <dd>{selectedOrder.environment.toUpperCase()}</dd>
                <dt>Provider State</dt>
                <dd>{formatStatusLabel(selectedOrder.provider_state)}</dd>
                <dt>Entitlement State</dt>
                <dd>{formatStatusLabel(selectedOrder.entitlement_state)}</dd>
                <dt>Reconciliation</dt>
                <dd>{formatStatusLabel(selectedOrder.reconciliation_state)}</dd>
                <dt>Dodo Session ID</dt>
                <dd className="gt-mono">{selectedOrder.dodo_session_id || "—"}</dd>
                <dt>Dodo Payment ID</dt>
                <dd className="gt-mono">{selectedOrder.dodo_payment_id || "—"}</dd>
                <dt>Review Reason</dt>
                <dd>{selectedOrder.review_reason || "None"}</dd>
                <dt>Created</dt>
                <dd>{formatTimestampUtc(selectedOrder.created_at)}</dd>
                <dt>Verified Paid At</dt>
                <dd>{formatTimestampUtc(selectedOrder.paid_at)}</dd>
              </dl>

              <div className="gt-row">
                <Button
                  variant="primary"
                  size="sm"
                  loading={reconcileMutation.isPending}
                  onClick={() => reconcileMutation.mutate(selectedOrder)}
                >
                  Re-check Provider Status (POST)
                </Button>
                <Link to={`/admin/campaigns/${encodeURIComponent(selectedOrder.campaign_id)}`} className="ops-inline-link">
                  Open Campaign
                </Link>
              </div>
            </div>
          ) : null}
        </Drawer>
      </div>
    </AdminShell>
  );
};
