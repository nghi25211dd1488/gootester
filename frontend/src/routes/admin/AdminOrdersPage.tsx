import React, { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw, Wrench } from "lucide-react";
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
import { apiClient, getAdminStepUpToken } from "../../api/client";
import type { Order } from "../../api/types";
import { formatMoneyMinor, formatTimestampUtc } from "../../design/tokens";
import { useAuth } from "../../hooks/useAuth";
import {
  OpsErrorState,
  OpsLoadingState,
  StepUpActionModal,
  formatStatusLabel,
  getOpsStatusTone
} from "../../features/ops";

const PAGE_SIZE = 20;

export const AdminOrdersPage: React.FC = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();

  const statusFilter = searchParams.get("status") ?? "";
  const flowFilter = searchParams.get("flow") ?? "";
  const bindingFilter = searchParams.get("binding_state") ?? "";
  const holdFilter = searchParams.get("hold_state") ?? "";
  const queryText = searchParams.get("q") ?? "";
  const offset = Math.max(0, Number.parseInt(searchParams.get("offset") ?? "0", 10) || 0);

  const [searchInput, setSearchInput] = useState(queryText);
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [reconcileModal, setReconcileModal] = useState<{ order: Order; mode: "provider_recheck" | "reconcile" } | null>(null);
  const [approveDiscrepancyOrder, setApproveDiscrepancyOrder] = useState<Order | null>(null);
  const [refundDecisionModal, setRefundDecisionModal] = useState<{
    order: Order;
    refundRequestId: string;
    decision: "approved" | "denied";
  } | null>(null);
  const [banner, setBanner] = useState<{ tone: "success" | "error"; message: string; requestId?: string | null } | null>(
    null
  );

  const ordersQuery = useQuery({
    queryKey: ["admin", user?.id, "orders", statusFilter, flowFilter, bindingFilter, holdFilter, queryText, PAGE_SIZE, offset],
    queryFn: ({ signal }) =>
      apiClient.getAdminOrders(
        {
          status: statusFilter || undefined,
          flow: flowFilter || undefined,
          binding_state: bindingFilter || undefined,
          hold_state: holdFilter || undefined,
          q: queryText || undefined,
          limit: PAGE_SIZE,
          offset
        },
        signal
      ),
    enabled: Boolean(user?.id),
    retry: 1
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
        <OpsLoadingState cards={4} lines={6} />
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
  const backlog = ordersQuery.data.backlog_summary;
  const reviewCount = rows.filter(
    (o) =>
      ["review_required", "mismatch", "disputed"].includes(o.reconciliation_state) ||
      o.hold_state === "review_required" ||
      o.hold_state === "disputed"
  ).length;
  const paidRows = rows.filter((o) => o.reconciliation_state === "matched" && o.paid_at);

  return (
    <AdminShell
      title="Orders & Unbound Plan Queue"
      subtitle={`Authoritative payment & entitlement ledger · Updated ${formatTimestampUtc(ordersQuery.data.as_of)}`}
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
          message="Payment status is derived exclusively from signed Dodo webhooks and server-side checkout verification. Cash paid orders and $0 promo grants are tracked separately; repair actions require admin step-up verification."
        />

        {banner ? (
          <AlertBanner
            tone={banner.tone}
            message={banner.message}
            requestId={banner.requestId}
            onDismiss={() => setBanner(null)}
          />
        ) : null}

        <div className="gt-grid-4">
          <StatCard
            label="Unbound Available Plans"
            value={
              backlog
                ? backlog.unbound_available_liabilities
                : rows.filter((r) => !r.campaign_id && r.service_entitlement_state === "available").length
            }
            denominator={backlog ? `${backlog.bound_orders} bound total` : undefined}
            tone="info"
          />
          <StatCard
            label="Grant Delayed / Repair Needed"
            value={
              backlog
                ? backlog.verified_without_grant_count
                : rows.filter((r) => r.fulfillment_state === "paid_ungranted").length
            }
            tone={(backlog?.verified_without_grant_count ?? 0) > 0 ? "danger" : "success"}
          />
          <StatCard
            label="Verified Paid in View"
            value={paidRows.length}
            denominator={
              backlog
                ? `${backlog.cash_paid_orders} cash · ${backlog.promo_zero_orders} $0 promo`
                : `Total: ${page.total ?? rows.length}`
            }
            tone="success"
          />
          <StatCard
            label="Review / Refund Holds"
            value={backlog ? backlog.held_or_disputed_orders + backlog.review_required_orders : reviewCount}
            denominator={backlog ? `${backlog.held_or_disputed_orders} held · ${backlog.review_required_orders} review` : undefined}
            tone={(backlog ? backlog.held_or_disputed_orders + backlog.review_required_orders : reviewCount) > 0 ? "warning" : "neutral"}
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
            <label htmlFor="admin-orders-flow" className="gt-small">
              Flow
            </label>
            <select
              id="admin-orders-flow"
              className="ops-select ops-select-compact"
              value={flowFilter}
              onChange={(e) => updateParams({ flow: e.target.value, offset: "0" })}
            >
              <option value="">All flows</option>
              <option value="purchase_first_v1">Purchase-first (V12.2)</option>
              <option value="legacy_campaign">Legacy campaign-first</option>
            </select>
          </div>

          <div className="ops-toolbar-group">
            <label htmlFor="admin-orders-binding" className="gt-small">
              Binding
            </label>
            <select
              id="admin-orders-binding"
              className="ops-select ops-select-compact"
              value={bindingFilter}
              onChange={(e) => updateParams({ binding_state: e.target.value, offset: "0" })}
            >
              <option value="">All bindings</option>
              <option value="unbound">Unbound (ready to connect)</option>
              <option value="bound">Bound to app</option>
              <option value="grant_delayed">Grant delayed</option>
            </select>
          </div>

          <div className="ops-toolbar-group">
            <label htmlFor="admin-orders-hold" className="gt-small">
              Hold
            </label>
            <select
              id="admin-orders-hold"
              className="ops-select ops-select-compact"
              value={holdFilter}
              onChange={(e) => updateParams({ hold_state: e.target.value, offset: "0" })}
            >
              <option value="">All holds</option>
              <option value="refund_pending">Refund pending</option>
              <option value="disputed">Disputed</option>
              <option value="review_required">Review required</option>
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
                header: "Order & Flow",
                render: (row) => (
                  <div className="gt-stack-xs">
                    <span className="gt-mono">{row.id}</span>
                    <span className="gt-small gt-muted">
                      {row.order_flow === "purchase_first_v1" ? "Purchase-first" : "Legacy"}
                    </span>
                  </div>
                )
              },
              {
                key: "app",
                header: "App / Binding",
                render: (row) =>
                  row.campaign_id ? (
                    <div className="gt-stack-xs">
                      <Link to={`/admin/campaigns/${encodeURIComponent(row.campaign_id)}`}>
                        <strong>{row.app_name || row.campaign_id}</strong>
                      </Link>
                      {row.app_package ? <span className="gt-mono gt-small gt-muted">{row.app_package}</span> : null}
                    </div>
                  ) : (
                    <div className="gt-stack-xs">
                      <StatusChip
                        status={
                          row.fulfillment_state === "paid_ungranted" ||
                          (row.paid_at && !row.service_entitlement_id && row.order_flow === "purchase_first_v1")
                            ? "review_required"
                            : "available"
                        }
                        label={
                          row.fulfillment_state === "paid_ungranted" ||
                          (row.paid_at && !row.service_entitlement_id && row.order_flow === "purchase_first_v1")
                            ? "Grant delayed"
                            : "Unbound plan"
                        }
                        tone={
                          row.fulfillment_state === "paid_ungranted" ||
                          (row.paid_at && !row.service_entitlement_id && row.order_flow === "purchase_first_v1")
                            ? "danger"
                            : "info"
                        }
                      />
                      {row.service_entitlement_id ? (
                        <span className="gt-mono gt-small gt-muted">{row.service_entitlement_id}</span>
                      ) : null}
                    </div>
                  )
              },
              {
                key: "tier",
                header: "Plan",
                render: (row) => formatStatusLabel(row.tier)
              },
              {
                key: "amount",
                header: "Amount",
                align: "right",
                render: (row) => (
                  <div className="gt-stack-xs">
                    <span className="gt-mono">{formatMoneyMinor(row.amount_minor, row.currency)}</span>
                    {row.is_promo || row.amount_minor === 0 ? <span className="gt-small gt-muted">$0 Promo</span> : null}
                  </div>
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
                key: "hold",
                header: "Reconciliation / Hold",
                render: (row) => (
                  <div className="gt-stack-xs">
                    <StatusChip
                      status={row.reconciliation_state}
                      label={formatStatusLabel(row.reconciliation_state)}
                      tone={getOpsStatusTone(row.reconciliation_state)}
                    />
                    {row.hold_state && row.hold_state !== "none" ? (
                      <StatusChip
                        status={row.hold_state}
                        label={formatStatusLabel(row.hold_state)}
                        tone={row.hold_state === "disputed" ? "danger" : "warning"}
                      />
                    ) : null}
                  </div>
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

        <Drawer open={Boolean(selectedOrder)} title="Order & Entitlement Details" onClose={() => setSelectedOrder(null)}>
          {selectedOrder ? (
            <div className="gt-stack-md">
              <dl className="ops-kv-list">
                <dt>Order ID</dt>
                <dd className="gt-mono">{selectedOrder.id}</dd>
                <dt>Order Flow</dt>
                <dd>{selectedOrder.order_flow || "legacy_campaign"}</dd>
                <dt>Bound Campaign</dt>
                <dd>
                  {selectedOrder.campaign_id ? (
                    <Link to={`/admin/campaigns/${encodeURIComponent(selectedOrder.campaign_id)}`}>
                      {selectedOrder.app_name || selectedOrder.campaign_id}
                    </Link>
                  ) : (
                    "Unbound — waiting for customer to connect an app"
                  )}
                </dd>
                <dt>Entitlement</dt>
                <dd className="gt-mono">
                  {selectedOrder.service_entitlement_id
                    ? `${selectedOrder.service_entitlement_id} (${selectedOrder.service_entitlement_state || "unknown"})`
                    : "None yet"}
                </dd>
                <dt>Fulfillment State</dt>
                <dd>{formatStatusLabel(selectedOrder.fulfillment_state || selectedOrder.entitlement_state)}</dd>
                <dt>Hold State</dt>
                <dd>{formatStatusLabel(selectedOrder.hold_state || "none")}</dd>
                <dt>Refund Request</dt>
                <dd className="gt-mono">
                  {selectedOrder.refund_request_id
                    ? `${selectedOrder.refund_request_id} (${formatStatusLabel(selectedOrder.refund_request_status || "requested")})`
                    : "None"}
                </dd>
                <dt>Plan Tier</dt>
                <dd>{formatStatusLabel(selectedOrder.tier)}</dd>
                <dt>Amount</dt>
                <dd className="gt-mono">{formatMoneyMinor(selectedOrder.amount_minor, selectedOrder.currency)}</dd>
                <dt>Environment</dt>
                <dd>{selectedOrder.environment.toUpperCase()}</dd>
                <dt>Provider State</dt>
                <dd>{formatStatusLabel(selectedOrder.provider_state)}</dd>
                <dt>Reconciliation</dt>
                <dd>{formatStatusLabel(selectedOrder.reconciliation_state)}</dd>
                <dt>Dodo Session ID</dt>
                <dd className="gt-mono">{selectedOrder.dodo_session_id || "—"}</dd>
                <dt>Dodo Payment ID</dt>
                <dd className="gt-mono">{selectedOrder.dodo_payment_id || "—"}</dd>
                <dt>Review Reason</dt>
                <dd>{selectedOrder.review_reason || selectedOrder.hold_reason || "None"}</dd>
                <dt>Created</dt>
                <dd>{formatTimestampUtc(selectedOrder.created_at)}</dd>
                <dt>Verified Paid At</dt>
                <dd>{formatTimestampUtc(selectedOrder.paid_at)}</dd>
              </dl>

              <div className="gt-row">
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => setReconcileModal({ order: selectedOrder, mode: "provider_recheck" })}
                >
                  Re-check Provider Status
                </Button>
                {selectedOrder.order_flow === "purchase_first_v1" &&
                (selectedOrder.fulfillment_state === "paid_ungranted" ||
                  (selectedOrder.paid_at && !selectedOrder.service_entitlement_id) ||
                  selectedOrder.reconciliation_state === "review_required") ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setReconcileModal({ order: selectedOrder, mode: "reconcile" })}
                  >
                    <Wrench size={14} aria-hidden="true" />
                    <span>Repair Grant (Step-Up)</span>
                  </Button>
                ) : null}
                {selectedOrder.reconciliation_state === "review_required" ||
                selectedOrder.provider_state === "review_required" ||
                selectedOrder.hold_state === "review_required" ? (
                  <Button
                    variant="destructive"
                    size="sm"
                    onClick={() => setApproveDiscrepancyOrder(selectedOrder)}
                  >
                    Approve Settled Discrepancy &amp; Grant Entitlement
                  </Button>
                ) : null}
                {selectedOrder.refund_request_id &&
                ["requested", "reviewing"].includes(String(selectedOrder.refund_request_status || "").toLowerCase()) ? (
                  <>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() =>
                        setRefundDecisionModal({
                          order: selectedOrder,
                          refundRequestId: selectedOrder.refund_request_id as string,
                          decision: "approved"
                        })
                      }
                    >
                      Approve Refund (Step-Up)
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() =>
                        setRefundDecisionModal({
                          order: selectedOrder,
                          refundRequestId: selectedOrder.refund_request_id as string,
                          decision: "denied"
                        })
                      }
                    >
                      Deny Refund &amp; Release Hold (Step-Up)
                    </Button>
                  </>
                ) : null}
                {selectedOrder.campaign_id ? (
                  <Link to={`/admin/campaigns/${encodeURIComponent(selectedOrder.campaign_id)}`} className="ops-inline-link">
                    Open Campaign
                  </Link>
                ) : null}
              </div>
            </div>
          ) : null}
        </Drawer>

        <StepUpActionModal
          open={Boolean(reconcileModal)}
          title={
            reconcileModal?.mode === "provider_recheck"
              ? "Re-check Authoritative Provider Status"
              : "Repair Paid Order Entitlement"
          }
          description={
            reconcileModal
              ? reconcileModal.mode === "provider_recheck"
                ? `Run admin-authorized server reconciliation against Dodo Payments / settled receipts for order ${reconcileModal.order.id}. Never marks orders paid without verified provider proof.`
                : `Verify settled receipt and issue missing service entitlement for order ${reconcileModal.order.id}. This action is strictly idempotent and audited.`
              : ""
          }
          confirmLabel={reconcileModal?.mode === "provider_recheck" ? "Re-check provider status" : "Repair entitlement"}
          requireReason
          requireStepUp
          onClose={() => setReconcileModal(null)}
          onConfirm={async ({ reason }) => {
            if (!reconcileModal) return;
            const res = await apiClient.adminReconcileOrder({
              order_id: reconcileModal.order.id,
              reason,
              mode: reconcileModal.mode
            });
            setBanner({
              tone: "success",
              message: res.repaired
                ? `Repaired entitlement ${res.entitlement_id || ""} for order ${res.order_id}.`
                : res.already_granted
                  ? `Order ${res.order_id} verified: entitlement ${res.entitlement_id || "present"} is already active.`
                  : `Server reconciliation completed for ${res.order_id}: provider status '${res.provider_status || res.status || "checked"}', lifecycle '${res.lifecycle_state || "unchanged"}'.`
            });
            setReconcileModal(null);
            setSelectedOrder(null);
            await queryClient.invalidateQueries({ queryKey: ["admin", user?.id, "orders"] });
            await queryClient.invalidateQueries({ queryKey: ["admin", user?.id, "overview"] });
          }}
        />

        <StepUpActionModal
          open={Boolean(refundDecisionModal)}
          title={
            refundDecisionModal?.decision === "approved"
              ? "Approve Unbound Order Refund"
              : "Deny Refund Request & Release Hold"
          }
          description={
            refundDecisionModal
              ? refundDecisionModal.decision === "approved"
                ? `Approve refund request ${refundDecisionModal.refundRequestId} for order ${refundDecisionModal.order.id}. The entitlement remains on hold until provider refund webhook confirms reversal.`
                : `Deny refund request ${refundDecisionModal.refundRequestId} for order ${refundDecisionModal.order.id} and release the refund_pending hold with an immutable audit entry.`
              : ""
          }
          confirmLabel={
            refundDecisionModal?.decision === "approved" ? "Confirm refund approval" : "Confirm denial & release hold"
          }
          destructive={refundDecisionModal?.decision === "approved"}
          requireReason
          requireStepUp
          onClose={() => setRefundDecisionModal(null)}
          onConfirm={async ({ reason }) => {
            if (!refundDecisionModal) return;
            const res = await apiClient.adminDecideRefundRequest({
              refund_request_id: refundDecisionModal.refundRequestId,
              decision: refundDecisionModal.decision,
              reason
            });
            setBanner({
              tone: "success",
              message:
                refundDecisionModal.decision === "approved"
                  ? `Refund request ${res.refund_request.id} approved (${res.refund_request.status}). Entitlement remains held pending provider settlement.`
                  : `Refund request ${res.refund_request.id} denied. Entitlement hold has been released.`
            });
            setRefundDecisionModal(null);
            setSelectedOrder(null);
            await queryClient.invalidateQueries({ queryKey: ["admin", user?.id, "orders"] });
            await queryClient.invalidateQueries({ queryKey: ["admin", user?.id, "overview"] });
          }}
        />

        <StepUpActionModal
          open={Boolean(approveDiscrepancyOrder)}
          title="Approve Settled Discrepancy & Grant Entitlement"
          description={
            approveDiscrepancyOrder
              ? `Resolves review_required discrepancy for order ${approveDiscrepancyOrder.id} and grants the verified testing entitlement. Only use after confirming Dodo receipt is settled.`
              : ""
          }
          confirmLabel="Approve Settled Discrepancy & Grant Entitlement"
          destructive
          requireReason
          requireStepUp
          reasonLabel="Settlement verification & audit reason"
          reasonPlaceholder="Reference the settled Dodo receipt / payment ID verified in the Dodo dashboard..."
          onClose={() => setApproveDiscrepancyOrder(null)}
          extraFields={
            <AlertBanner
              tone="warning"
              title="Strict Settlement Audit Warning"
              message="Only use after confirming Dodo receipt is settled. Never approve unpaid, pending, refunded, or disputed orders."
            />
          }
          onConfirm={async ({ reason }) => {
            if (!approveDiscrepancyOrder) return;
            const res = await apiClient.adminApproveSettledDiscrepancy(
              approveDiscrepancyOrder.id,
              { reason },
              getAdminStepUpToken() || undefined
            );
            setBanner({
              tone: "success",
              message: `Approved settled discrepancy for order ${res.order_id || approveDiscrepancyOrder.id}${
                res.entitlement_id ? ` and granted entitlement ${res.entitlement_id}` : ""
              }.`
            });
            setApproveDiscrepancyOrder(null);
            setSelectedOrder(null);
            await queryClient.invalidateQueries({ queryKey: ["admin", user?.id, "orders"] });
            await queryClient.invalidateQueries({ queryKey: ["admin", user?.id, "overview"] });
          }}
        />
      </div>
    </AdminShell>
  );
};
