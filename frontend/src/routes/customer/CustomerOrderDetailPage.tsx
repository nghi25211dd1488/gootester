import React, { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowRight, ExternalLink, RefreshCw } from "lucide-react";
import {
  AlertBanner,
  Button,
  Card,
  CustomerShell,
  FormField,
  Skeleton,
  StatusChip
} from "../../components";
import { apiClient } from "../../api/client";
import { ApiClientError } from "../../api/types";
import { formatMoneyMinor, formatTimestampUtc } from "../../design/tokens";
import { useCustomerPurchaseDetail } from "../../features/customer/hooks";
import "../../features/customer/customer.css";

/**
 * S13 — Customer Order Detail (/app/billing/orders/:id)
 * - Displays immutable plan snapshot, verification status, entitlement state, linked app (if any), and terms version
 * - Supports order-level refund request without requiring a campaign (API14, REF-001)
 */
export const CustomerOrderDetailPage: React.FC = () => {
  const { id: orderId } = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  const detailQuery = useCustomerPurchaseDetail(orderId);

  const [refundOpen, setRefundOpen] = useState(false);
  const [refundReason, setRefundReason] = useState("");
  const [refundSubmitting, setRefundSubmitting] = useState(false);
  const [refundNotice, setRefundNotice] = useState<{ tone: "success" | "error"; message: string; requestId?: string } | null>(null);

  const order = detailQuery.data?.order ?? null;
  const entitlement = detailQuery.data?.entitlement ?? null;
  const refundRequests = detailQuery.data?.refund_requests ?? [];

  const handleRequestRefund = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!order) return;
    if (refundReason.trim().length < 10) {
      setRefundNotice({ tone: "error", message: "Please provide at least 10 characters explaining your refund request." });
      return;
    }
    setRefundSubmitting(true);
    setRefundNotice(null);
    try {
      const res = await apiClient.requestOrderRefund(order.id, { reason: refundReason.trim() });
      setRefundReason("");
      setRefundOpen(false);
      setRefundNotice({ tone: "success", message: res.message });
      await queryClient.invalidateQueries({ queryKey: ["customer"] });
      void detailQuery.refetch();
    } catch (err) {
      if (err instanceof ApiClientError) {
        setRefundNotice({ tone: "error", message: err.message, requestId: err.requestId });
      } else {
        setRefundNotice({ tone: "error", message: "Could not submit your refund request right now." });
      }
    } finally {
      setRefundSubmitting(false);
    }
  };

  return (
    <CustomerShell
      title={order ? `${order.plan_snapshot.name} plan order` : "Order details"}
      subtitle={order ? `Reference ${order.support_ref} · Placed ${formatTimestampUtc(order.created_at)}` : "Loading order details..."}
      breadcrumbs={[
        { label: "Overview", href: "/app" },
        { label: "Billing", href: "/app/billing" },
        { label: order?.support_ref || "Order" }
      ]}
    >
      <div className="gt-stack-lg">
        {detailQuery.isLoading ? (
          <Card><Skeleton lines={6} /></Card>
        ) : detailQuery.isError || !order ? (
          <AlertBanner
            tone="error"
            title="Order not found"
            message={
              detailQuery.error instanceof ApiClientError
                ? detailQuery.error.message
                : "This order could not be loaded or does not belong to your account."
            }
            requestId={detailQuery.error instanceof ApiClientError ? detailQuery.error.requestId : undefined}
            action={
              <Link to="/app/billing" className="gt-cta-link gt-cta-secondary">
                Back to Billing
              </Link>
            }
          />
        ) : (
          <>
            {refundNotice ? (
              <AlertBanner
                tone={refundNotice.tone}
                message={refundNotice.message}
                requestId={refundNotice.requestId}
              />
            ) : null}

            <Card>
              <div className="gt-stack-md">
                <div className="gt-row-between">
                  <div>
                    <h2 className="gt-card-title">{order.plan_snapshot.name} plan</h2>
                    <p className="gt-small gt-muted gt-m-0">
                      {order.plan_snapshot.target_testers} target testers · {order.plan_snapshot.service_days}-day window
                      {order.plan_snapshot.buffer_days > 0 ? ` (+${order.plan_snapshot.buffer_days}d buffer)` : ""}
                    </p>
                  </div>
                  <StatusChip status={order.display_state} label={order.display_label} />
                </div>

                <div className="gt-subtle-box gt-stack-xs">
                  <div className="gt-row-between">
                    <span className="gt-muted">Amount</span>
                    <strong>
                      {order.source === "promo_100"
                        ? "$0.00 (100% Promo)"
                        : `${formatMoneyMinor(order.amount_cents, order.currency)} ${order.currency}`}
                    </strong>
                  </div>
                  <div className="gt-row-between">
                    <span className="gt-muted">Connected app</span>
                    <span>
                      {order.app?.campaign_id ? (
                        <Link to={`/app/campaigns/${encodeURIComponent(order.app.campaign_id)}`}>
                          {order.app.name || order.app.package_id || order.app.campaign_id}
                        </Link>
                      ) : (
                        "Not connected"
                      )}
                    </span>
                  </div>
                  <div className="gt-row-between">
                    <span className="gt-muted">Terms version</span>
                    <span className="gt-mono gt-small">{order.plan_snapshot.terms_version}</span>
                  </div>
                  <div className="gt-row-between">
                    <span className="gt-muted">Verified at</span>
                    <span className="gt-small">{order.verified_at ? formatTimestampUtc(order.verified_at) : "Pending"}</span>
                  </div>
                </div>

                {/* Single contextual primary action */}
                <div className="gt-row">
                  {order.allowed_actions.includes("connect_app") && entitlement ? (
                    <Link
                      to={`/app/entitlements/${encodeURIComponent(entitlement.id)}/connect`}
                      className="gt-cta-link gt-cta-primary"
                    >
                      <span>Connect app</span>
                      <ArrowRight size={16} aria-hidden="true" />
                    </Link>
                  ) : order.allowed_actions.includes("verify_status") ? (
                    <Link
                      to={`/app/checkout/return?order_id=${encodeURIComponent(order.id)}`}
                      className="gt-cta-link gt-cta-primary"
                    >
                      <RefreshCw size={15} aria-hidden="true" />
                      <span>Check payment status</span>
                    </Link>
                  ) : order.app?.campaign_id ? (
                    <Link
                      to={`/app/campaigns/${encodeURIComponent(order.app.campaign_id)}`}
                      className="gt-cta-link gt-cta-primary"
                    >
                      <span>View app</span>
                      <ArrowRight size={16} aria-hidden="true" />
                    </Link>
                  ) : null}

                  {order.checkout_url ? (
                    <a href={order.checkout_url} className="gt-cta-link gt-cta-secondary">
                      <span>Resume hosted payment</span>
                      <ExternalLink size={15} aria-hidden="true" />
                    </a>
                  ) : null}

                  <Link
                    to={`/app/support?order_id=${encodeURIComponent(order.id)}&category=billing`}
                    className="gt-cta-link gt-cta-secondary"
                  >
                    Contact support
                  </Link>

                  {order.allowed_actions.includes("request_refund") ? (
                    <Button variant="ghost" onClick={() => setRefundOpen((v) => !v)}>
                      {refundOpen ? "Cancel refund request" : "Request refund"}
                    </Button>
                  ) : null}
                </div>

                {refundOpen ? (
                  <form onSubmit={handleRequestRefund} className="gt-subtle-box gt-stack-sm">
                    <FormField
                      id="order-refund-reason"
                      label="Why are you requesting a refund?"
                      hint="Submitting a refund request places your plan on hold until operations reviews it under the published refund policy."
                      required
                    >
                      <textarea
                        id="order-refund-reason"
                        className="gt-textarea"
                        rows={3}
                        placeholder="Describe the reason for your refund request..."
                        value={refundReason}
                        onChange={(e) => setRefundReason(e.target.value)}
                        required
                      />
                    </FormField>
                    <Button type="submit" variant="destructive" loading={refundSubmitting} disabled={refundSubmitting}>
                      Submit refund request
                    </Button>
                  </form>
                ) : null}

                <details className="gt-disclosure">
                  <summary className="gt-disclosure__summary">Technical order reference</summary>
                  <div className="gt-disclosure__body gt-small gt-muted gt-stack-xs">
                    <div>Order ID: <span className="gt-mono">{order.id}</span></div>
                    <div>Flow: <span className="gt-mono">{order.flow}</span> · Environment: <span className="gt-mono">{order.environment}</span></div>
                    {order.entitlement_id ? <div>Plan ID: <span className="gt-mono">{order.entitlement_id}</span></div> : null}
                  </div>
                </details>
              </div>
            </Card>

            {refundRequests.length > 0 ? (
              <Card title="Refund requests">
                <div className="gt-stack-sm">
                  {refundRequests.map((r) => (
                    <div key={r.id} className="gt-subtle-box gt-row-between">
                      <div>
                        <strong className="gt-small">{r.reason}</strong>
                        <p className="gt-small gt-muted gt-m-0">
                          Submitted {formatTimestampUtc(r.created_at)}
                          {r.decision_reason ? ` · Decision: ${r.decision_reason}` : ""}
                        </p>
                      </div>
                      <StatusChip status={r.status} />
                    </div>
                  ))}
                </div>
              </Card>
            ) : null}
          </>
        )}
      </div>
    </CustomerShell>
  );
};
