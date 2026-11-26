import React, { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, CreditCard, Plus } from "lucide-react";
import { ConsoleShell } from "../components/ConsoleShell";
import {
  Alert,
  Button,
  ButtonLink,
  Card,
  Drawer,
  EmptyState,
  FormField,
  Skeleton,
  StatusBadge,
  useToast
} from "../components/Primitives";
import { consoleApi } from "../lib/api";
import {
  createIdempotencyKey,
  formatDate,
  formatDateTime,
  formatMoney,
  formatPlanName,
  getPlainOrderStatus,
  isUnpaidPendingOrder
} from "../lib/format";
import { ConsoleApiError } from "../lib/types";

export const BillingPage: React.FC = () => {
  const { orderId: routeOrderId } = useParams<{ orderId?: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { pushToast } = useToast();

  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(routeOrderId || null);
  const [refundReason, setRefundReason] = useState("");
  const [refundSubmitting, setRefundSubmitting] = useState(false);
  const [refundErr, setRefundErr] = useState<string | null>(null);
  const [canceling, setCanceling] = useState(false);
  const [cancelErr, setCancelErr] = useState<string | null>(null);

  useEffect(() => {
    setSelectedOrderId(routeOrderId || null);
  }, [routeOrderId]);

  const purchasesQuery = useQuery({
    queryKey: ["console", "purchases"],
    queryFn: ({ signal }) => consoleApi.listPurchases(signal)
  });

  const orderDetailQuery = useQuery({
    queryKey: ["console", "purchase-detail", selectedOrderId],
    queryFn: ({ signal }) => consoleApi.getPurchaseDetail(selectedOrderId!, signal),
    enabled: Boolean(selectedOrderId)
  });

  const openOrder = (id: string) => {
    setRefundReason("");
    setRefundErr(null);
    setCancelErr(null);
    setSelectedOrderId(id);
    navigate(`/app/billing/orders/${encodeURIComponent(id)}`, { replace: false });
  };

  const closeDrawer = () => {
    setSelectedOrderId(null);
    if (routeOrderId) {
      navigate("/app/billing", { replace: true });
    }
  };

  const handleCancelUnpaid = async (id: string) => {
    setCanceling(true);
    setCancelErr(null);
    try {
      await consoleApi.cancelPurchase(id);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["console", "purchases"] }),
        queryClient.invalidateQueries({ queryKey: ["console", "purchase-detail", id] }),
        queryClient.invalidateQueries({ queryKey: ["console", "overview"] })
      ]);
      pushToast({ title: "Unpaid order canceled", tone: "success" });
    } catch (err) {
      setCancelErr(err instanceof ConsoleApiError ? err.message : "Could not cancel this order right now.");
    } finally {
      setCanceling(false);
    }
  };

  const handleRequestRefund = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!selectedOrderId) return;
    setRefundErr(null);
    const trimmed = refundReason.trim();
    if (trimmed.length < 5) {
      setRefundErr("Enter at least 5 characters explaining your refund request.");
      return;
    }
    setRefundSubmitting(true);
    try {
      const idem = createIdempotencyKey("ref");
      await consoleApi.requestOrderRefund(
        selectedOrderId,
        { reason: trimmed, idempotency_key: idem },
        idem
      );
      setRefundReason("");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["console", "purchase-detail", selectedOrderId] }),
        queryClient.invalidateQueries({ queryKey: ["console", "purchases"] }),
        queryClient.invalidateQueries({ queryKey: ["console", "overview"] })
      ]);
      pushToast({
        title: "Refund request submitted",
        description: "Our team will review your request and update this order.",
        tone: "success"
      });
    } catch (err) {
      setRefundErr(err instanceof ConsoleApiError ? err.message : "Could not submit your refund request.");
    } finally {
      setRefundSubmitting(false);
    }
  };

  const orders = purchasesQuery.data?.items ?? [];
  const readyPlans = (purchasesQuery.data?.available_entitlements ?? []).filter(
    (p) => p.can_bind && p.state === "available"
  );

  const activeOrder = orderDetailQuery.data?.order ?? null;
  const activeBadge = activeOrder ? getPlainOrderStatus(activeOrder) : null;
  const canRequestRefund = Boolean(
    orderDetailQuery.data &&
      activeOrder &&
      activeOrder.amount_cents > 0 &&
      (orderDetailQuery.data.allowed_actions.includes("request_refund") ||
        activeOrder.payment_state === "paid" ||
        activeOrder.payment_state === "paid_verified") &&
      orderDetailQuery.data.refund_requests.length === 0
  );

  return (
    <ConsoleShell title="Billing" breadcrumbs={[{ label: "My Apps", to: "/app" }, { label: "Billing" }]}>
      <div className="c-stack">
        <div className="c-page-head">
          <div>
            <h1 className="c-page-title">Billing &amp; Plans</h1>
            <p className="c-page-subtitle">View receipts, unused ready plans, and manage refunds.</p>
          </div>
          <div className="c-page-actions">
            <ButtonLink to="/app/start" variant="primary">
              <Plus size={15} aria-hidden="true" />
              Buy Plan
            </ButtonLink>
          </div>
        </div>

        {/* Ready Unused Plans */}
        {readyPlans.length > 0 ? (
          <div className="c-stack-sm">
            {readyPlans.map((plan) => (
              <div key={plan.id} className="c-banner" data-tone="brand">
                <div>
                  <p className="c-alert-title">
                    Ready to set up: {formatPlanName(plan.plan_snapshot.tier)} Plan ({plan.plan_snapshot.service_days}{" "}
                    days)
                  </p>
                  <p className="c-muted">
                    Includes {plan.plan_snapshot.target_testers}+ real human testers · Purchased{" "}
                    {formatDate(plan.granted_at)}
                  </p>
                </div>
                <ButtonLink to={`/app/setup/${encodeURIComponent(plan.id)}`} variant="primary" size="sm">
                  Connect App
                  <ArrowRight size={14} aria-hidden="true" />
                </ButtonLink>
              </div>
            ))}
          </div>
        ) : null}

        {purchasesQuery.isError ? (
          <Alert tone="danger" title="Could not load orders">
            <div className="c-stack-xs">
              <span>
                {purchasesQuery.error instanceof ConsoleApiError
                  ? purchasesQuery.error.message
                  : "Unable to load your billing history."}
              </span>
              <div>
                <Button size="sm" variant="secondary" onClick={() => void purchasesQuery.refetch()}>
                  Retry
                </Button>
              </div>
            </div>
          </Alert>
        ) : null}

        {purchasesQuery.isLoading ? (
          <div className="c-stack-sm">
            <Skeleton variant="card" />
            <Skeleton variant="card" />
          </div>
        ) : null}

        {!purchasesQuery.isLoading && orders.length === 0 ? (
          <EmptyState
            icon={<CreditCard size={20} aria-hidden="true" />}
            title="No orders yet"
            description="Plans are one-time per Android app with no recurring subscription."
            action={
              <ButtonLink to="/app/start" variant="primary">
                Choose a Plan
              </ButtonLink>
            }
          />
        ) : null}

        {!purchasesQuery.isLoading && orders.length > 0 ? (
          <div className="c-table-wrap">
            <table className="c-table">
              <thead>
                <tr>
                  <th>Plan</th>
                  <th>App</th>
                  <th>Date</th>
                  <th>Amount</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {orders.map((order) => {
                  const badge = getPlainOrderStatus(order);
                  return (
                    <tr key={order.id}>
                      <td data-label="Plan">
                        <strong>{formatPlanName(order.plan_snapshot.tier)}</strong>
                      </td>
                      <td data-label="App">{order.app?.name || "Not connected yet"}</td>
                      <td data-label="Date">{formatDate(order.created_at)}</td>
                      <td data-label="Amount">{formatMoney(order.amount_cents, order.currency)}</td>
                      <td data-label="Status">
                        <StatusBadge label={badge.label} tone={badge.tone} />
                      </td>
                      <td data-no-label="true">
                        <Button size="sm" variant="secondary" onClick={() => openOrder(order.id)}>
                          Details
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : null}
      </div>

      {/* Order Detail Slide-Over Drawer */}
      <Drawer open={Boolean(selectedOrderId)} onClose={closeDrawer} title="Order Details">
        {orderDetailQuery.isLoading ? (
          <div className="c-stack-sm">
            <Skeleton variant="title" />
            <Skeleton variant="card" />
          </div>
        ) : orderDetailQuery.isError ? (
          <Alert tone="danger" title="Could not load order details">
            {orderDetailQuery.error instanceof ConsoleApiError
              ? orderDetailQuery.error.message
              : "Order not found."}
          </Alert>
        ) : activeOrder ? (
          <div className="c-stack">
            <div className="c-row-between">
              <div>
                <h3 className="c-section-title">{formatPlanName(activeOrder.plan_snapshot.tier)} Plan</h3>
                <span className="c-subtle">{formatDateTime(activeOrder.created_at)}</span>
              </div>
              {activeBadge ? <StatusBadge label={activeBadge.label} tone={activeBadge.tone} /> : null}
            </div>

            <Card subtle tight>
              <div className="c-stack-xs">
                <div className="c-summary-line">
                  <span className="c-muted">Order reference</span>
                  <span className="c-mono">{activeOrder.support_ref || activeOrder.id}</span>
                </div>
                <div className="c-summary-line">
                  <span className="c-muted">Testing window</span>
                  <span>
                    {activeOrder.plan_snapshot.service_days} days · {activeOrder.plan_snapshot.target_testers}+ testers
                  </span>
                </div>
                {activeOrder.discount_cents > 0 ? (
                  <div className="c-summary-line">
                    <span className="c-muted">Discount</span>
                    <span>-{formatMoney(activeOrder.discount_cents, activeOrder.currency)}</span>
                  </div>
                ) : null}
                <div className="c-summary-line c-summary-total">
                  <span>Total</span>
                  <span>{formatMoney(activeOrder.amount_cents, activeOrder.currency)}</span>
                </div>
              </div>
            </Card>

            {/* Quick action for ready plan */}
            {orderDetailQuery.data?.entitlement?.can_bind ? (
              <ButtonLink
                to={`/app/setup/${encodeURIComponent(orderDetailQuery.data.entitlement.id)}`}
                variant="primary"
                block
              >
                Connect this plan to an app
                <ArrowRight size={15} aria-hidden="true" />
              </ButtonLink>
            ) : activeOrder.campaign_id ? (
              <ButtonLink
                to={`/app/campaigns/${encodeURIComponent(activeOrder.campaign_id)}`}
                variant="secondary"
                block
              >
                Open connected app
              </ButtonLink>
            ) : null}

            {/* Unpaid order actions */}
            {isUnpaidPendingOrder(activeOrder) ? (
              <div className="c-stack-sm">
                {activeOrder.checkout_url && activeOrder.checkout_url.startsWith("https://") ? (
                  <a href={activeOrder.checkout_url} className="c-btn c-btn-primary c-btn-block">
                    Resume checkout
                  </a>
                ) : null}
                {cancelErr ? <Alert tone="danger">{cancelErr}</Alert> : null}
                <Button
                  variant="danger"
                  block
                  loading={canceling}
                  onClick={() => void handleCancelUnpaid(activeOrder.id)}
                >
                  Cancel unpaid order
                </Button>
              </div>
            ) : null}

            {/* Existing refund requests */}
            {(orderDetailQuery.data?.refund_requests.length ?? 0) > 0 ? (
              <div className="c-stack-xs">
                <div className="c-divider" />
                <h3 className="c-section-title">Refund request</h3>
                {orderDetailQuery.data!.refund_requests.map((rr) => (
                  <Alert key={rr.id} tone="info" title={`Status: ${rr.status}`}>
                    <div className="c-stack-xs">
                      <span>{rr.reason}</span>
                      {rr.decision_reason ? <span className="c-subtle">{rr.decision_reason}</span> : null}
                    </div>
                  </Alert>
                ))}
              </div>
            ) : null}

            {/* Request Refund form */}
            {canRequestRefund ? (
              <form className="c-stack-sm" onSubmit={(ev) => void handleRequestRefund(ev)}>
                <div className="c-divider" />
                <h3 className="c-section-title">Request a refund</h3>
                <FormField
                  label="Reason for refund"
                  rightMeta={`${refundReason.trim().length} / 5+ chars`}
                  hint="Requests are reviewed according to our Refund Policy."
                >
                  {(fp) => (
                    <textarea
                      {...fp}
                      className="c-textarea"
                      placeholder="Tell us why you need a refund..."
                      value={refundReason}
                      onChange={(e) => setRefundReason(e.target.value)}
                    />
                  )}
                </FormField>
                {refundErr ? <Alert tone="danger">{refundErr}</Alert> : null}
                <Button type="submit" variant="secondary" block loading={refundSubmitting}>
                  Submit refund request
                </Button>
              </form>
            ) : null}
          </div>
        ) : null}
      </Drawer>
    </ConsoleShell>
  );
};
