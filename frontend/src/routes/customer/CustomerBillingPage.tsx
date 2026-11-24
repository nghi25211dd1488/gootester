import React from "react";
import { Link } from "react-router-dom";
import { RefreshCw } from "lucide-react";
import {
  AlertBanner,
  Button,
  Card,
  CustomerShell,
  DataTable,
  Skeleton,
  StatusChip
} from "../../components";
import { ApiClientError, type Order } from "../../api/types";
import { formatMoneyMinor, formatTimestampUtc } from "../../design/tokens";
import { useCustomerDashboard } from "../../features/customer/hooks";
import "../../features/customer/customer.css";

export const CustomerBillingPage: React.FC = () => {
  const dashboardQuery = useCustomerDashboard({ limit: 50, offset: 0 });
  const orders = dashboardQuery.data?.orders ?? [];

  const discrepancyOrders = orders.filter(
    (o) => o.reconciliation_state === "review_required" || o.reconciliation_state === "mismatch" || o.reconciliation_state === "disputed"
  );

  return (
    <CustomerShell
      title="Billing & orders"
      subtitle="One-time per-app campaign orders, Dodo Payments reconciliation status, and refund records."
      breadcrumbs={[
        { label: "My Apps", href: "/app" },
        { label: "Billing" }
      ]}
      actions={
        <Link to="/pricing" className="gt-cta-link gt-cta-secondary">
          View plan pricing
        </Link>
      }
    >
      <div className="gt-stack-lg">
        {dashboardQuery.isError ? (
          <AlertBanner
            tone="error"
            title="Could not load billing history"
            message={
              dashboardQuery.error instanceof ApiClientError
                ? dashboardQuery.error.message
                : "Unable to load your orders right now."
            }
            requestId={dashboardQuery.error instanceof ApiClientError ? dashboardQuery.error.requestId : undefined}
            action={
              <Button variant="secondary" onClick={() => void dashboardQuery.refetch()}>
                <RefreshCw size={15} aria-hidden="true" />
                <span>Retry</span>
              </Button>
            }
          />
        ) : null}

        {discrepancyOrders.length > 0 ? (
          <AlertBanner
            tone="warning"
            title="Order reconciliation review required"
            message={`${discrepancyOrders.length} order(s) have a discrepancy, dispute, or duplicate payment flagged for operations review. Do not pay twice — contact billing support with your Order ID.`}
            action={
              <Link to="/app/support?category=billing" className="gt-cta-link gt-cta-secondary">
                Contact billing support
              </Link>
            }
          />
        ) : null}

        {dashboardQuery.isLoading ? (
          <Card><Skeleton lines={5} /></Card>
        ) : (
          <DataTable<Order>
            caption="Per-app billing order history"
            rows={orders}
            rowKey={(o) => o.id}
            emptyTitle="No orders yet"
            emptyDescription="GOOtester uses one-time per-app pricing with no recurring subscriptions. Add an Android app to see verified plan totals before checkout."
            emptyAction={
              <Link to="/app/new" className="gt-cta-link gt-cta-primary">
                Add an app
              </Link>
            }
            columns={[
              {
                key: "id",
                header: "Order ID",
                render: (o) => (
                  <div className="gt-stack-xs">
                    <span className="gt-mono">{o.id}</span>
                    {o.environment === "test" ? (
                      <StatusChip status="sandbox" label="Sandbox" tone="warning" />
                    ) : null}
                  </div>
                )
              },
              {
                key: "app",
                header: "Application",
                render: (o) => (
                  <div className="gt-stack-xs">
                    <Link to={`/app/campaigns/${encodeURIComponent(o.campaign_id)}`}>
                      <strong>{o.app_name || o.campaign_id}</strong>
                    </Link>
                    {o.app_package ? <span className="gt-small gt-mono gt-muted">{o.app_package}</span> : null}
                  </div>
                )
              },
              {
                key: "amount",
                header: "Amount",
                align: "right",
                render: (o) => (
                  <div>
                    <strong>{formatMoneyMinor(o.amount_minor, o.currency)}</strong>{" "}
                    <span className="gt-small gt-muted">{o.currency}</span>
                    <div className="gt-small gt-muted">{o.tier}</div>
                  </div>
                )
              },
              {
                key: "status",
                header: "Payment / Entitlement",
                render: (o) => (
                  <div className="gt-stack-xs">
                    <StatusChip status={o.provider_state} label={`Provider: ${o.provider_state.replace(/_/g, " ")}`} />
                    <StatusChip status={o.reconciliation_state} label={`Reconcile: ${o.reconciliation_state.replace(/_/g, " ")}`} />
                    {o.review_reason ? <span className="gt-small gt-muted">{o.review_reason}</span> : null}
                  </div>
                )
              },
              {
                key: "dates",
                header: "Dates (UTC)",
                render: (o) => (
                  <div className="gt-small">
                    <div>Created: {formatTimestampUtc(o.created_at)}</div>
                    <div>Paid: {o.paid_at ? formatTimestampUtc(o.paid_at) : "— / Not paid"}</div>
                  </div>
                )
              },
              {
                key: "actions",
                header: "Action",
                render: (o) => {
                  const ps = o.provider_state.toLowerCase();
                  if (ps === "pending" || ps === "awaiting_payment" || o.reconciliation_state === "pending") {
                    return (
                      <Link
                        to={`/app/checkout/return?order_id=${encodeURIComponent(o.id)}`}
                        className="gt-cta-link gt-cta-secondary"
                      >
                        Check status
                      </Link>
                    );
                  }
                  if (ps === "failed" || ps === "cancelled" || ps === "canceled" || ps === "expired") {
                    return (
                      <Link
                        to={`/app/campaigns/${encodeURIComponent(o.campaign_id)}/checkout`}
                        className="gt-cta-link gt-cta-secondary"
                      >
                        Retry checkout
                      </Link>
                    );
                  }
                  return (
                    <Link
                      to={`/app/support?campaign_id=${encodeURIComponent(o.campaign_id)}&category=billing`}
                      className="gt-small"
                    >
                      Billing help
                    </Link>
                  );
                }
              }
            ]}
          />
        )}

        <Card muted title="Billing transparency">
          <p className="gt-small gt-muted gt-m-0">
            Payment card details are processed exclusively by Dodo Payments and never touch GOOtester servers. Retest and refund eligibility depends on our{" "}
            <Link to="/legal/refunds">Retest &amp; Refund Policy</Link>.
          </p>
        </Card>
      </div>
    </CustomerShell>
  );
};
