import React from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Plus, RefreshCw } from "lucide-react";
import {
  AlertBanner,
  Button,
  Card,
  CustomerShell,
  EmptyState,
  Skeleton,
  StatusChip
} from "../../components";
import { ApiClientError } from "../../api/types";
import { formatMoneyMinor, formatTimestampUtc } from "../../design/tokens";
import { useCustomerPurchases } from "../../features/customer/hooks";
import "../../features/customer/customer.css";

/**
 * S12 — Billing (/app/billing)
 * - Two clean grouped panels: Available plans + Orders
 * - Preserves original historical price/snapshot; clearly distinguishes cash vs $0 promo
 * - Never asks customer to add an app before buying (UX-024)
 */
export const CustomerBillingPage: React.FC = () => {
  const purchasesQuery = useCustomerPurchases({ limit: 50, offset: 0 });
  const orders = purchasesQuery.data?.items ?? [];
  const availablePlans = (purchasesQuery.data?.available_entitlements ?? []).filter((e) => e.can_bind);

  const attentionOrders = orders.filter((o) =>
    ["review_required", "disputed", "grant_pending"].includes(o.display_state)
  );

  return (
    <CustomerShell
      title="Billing"
      subtitle="Manage purchased plans and order history."
      breadcrumbs={[
        { label: "Overview", href: "/app" },
        { label: "Billing" }
      ]}
      actions={
        <Link to="/app/plans" className="gt-cta-link gt-cta-primary">
          <Plus size={16} aria-hidden="true" />
          <span>Buy a plan</span>
        </Link>
      }
    >
      <div className="gt-stack-lg">
        {purchasesQuery.isError ? (
          <AlertBanner
            tone="error"
            title="Could not load billing history"
            message={
              purchasesQuery.error instanceof ApiClientError
                ? purchasesQuery.error.message
                : "Unable to load your orders right now."
            }
            requestId={purchasesQuery.error instanceof ApiClientError ? purchasesQuery.error.requestId : undefined}
            action={
              <Button variant="secondary" onClick={() => void purchasesQuery.refetch()}>
                <RefreshCw size={15} aria-hidden="true" />
                <span>Retry</span>
              </Button>
            }
          />
        ) : null}

        {attentionOrders.length > 0 ? (
          <AlertBanner
            tone="warning"
            title="Order review in progress"
            message={`${attentionOrders.length} order(s) require billing review or are finishing confirmation. Do not pay twice — open the order or contact support.`}
            action={
              <Link to="/app/support?category=billing" className="gt-cta-link gt-cta-secondary">
                Contact support
              </Link>
            }
          />
        ) : null}

        {purchasesQuery.isLoading ? (
          <Card><Skeleton lines={5} /></Card>
        ) : purchasesQuery.isError ? null : (
          <>
            {/* Panel 1: Available plans */}
            <section className="gt-stack-sm" aria-labelledby="billing-available-plans-heading">
              <div className="gt-row-between">
                <h2 id="billing-available-plans-heading" className="gt-section-title">
                  Available plans
                </h2>
                {availablePlans.length > 0 ? (
                  <Link to="/app/plans/owned" className="gt-small">
                    Manage all plans
                  </Link>
                ) : null}
              </div>

              {availablePlans.length === 0 ? (
                <Card muted>
                  <p className="gt-small gt-muted gt-m-0">
                    No unconnected plans right now.{" "}
                    <Link to="/app/plans">Buy a plan</Link> whenever you want to test an Android app.
                  </p>
                </Card>
              ) : (
                <div className="gt-calm-list">
                  {availablePlans.map((ent) => (
                    <div key={ent.id} className="gt-calm-row">
                      <div className="gt-stack-xs">
                        <div className="gt-row">
                          <h3 className="gt-card-title">{ent.plan_snapshot.name} plan</h3>
                          <StatusChip status="available" label="Ready to connect" tone="success" />
                        </div>
                        <p className="gt-small gt-muted gt-m-0">Not connected to an app</p>
                      </div>
                      <span className="gt-small gt-muted">
                        {ent.source_type === "promo_100"
                          ? "$0.00 · Promo redemption"
                          : formatMoneyMinor(ent.plan_snapshot.amount_cents, ent.plan_snapshot.currency)}
                      </span>
                      <Link
                        to={`/app/entitlements/${encodeURIComponent(ent.id)}/connect`}
                        className="gt-cta-link gt-cta-secondary"
                      >
                        <span>Connect app</span>
                        <ArrowRight size={15} aria-hidden="true" />
                      </Link>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Panel 2: Orders */}
            <section className="gt-stack-sm" aria-labelledby="billing-orders-heading">
              <h2 id="billing-orders-heading" className="gt-section-title">
                Orders
              </h2>

              {orders.length === 0 ? (
                <EmptyState
                  title="No orders yet"
                  description="GOOtester uses one-time per-app pricing with no recurring subscriptions. Buy a plan to get started."
                  illustration="apps"
                  action={
                    <Link to="/app/plans" className="gt-cta-link gt-cta-primary">
                      Buy a plan
                    </Link>
                  }
                />
              ) : (
                <div className="gt-calm-list">
                  {orders.map((o) => (
                    <div key={o.id} className="gt-calm-row">
                      <div className="gt-stack-xs">
                        <div className="gt-row">
                          <h3 className="gt-card-title">{o.plan_snapshot.name} plan</h3>
                          {o.environment === "test" ? (
                            <StatusChip status="sandbox" label="Sandbox" tone="warning" />
                          ) : null}
                        </div>
                        <p className="gt-small gt-muted gt-m-0">
                          {o.app?.name ? o.app.name : "Not connected"} · {formatTimestampUtc(o.created_at)}
                        </p>
                      </div>

                      <div className="gt-stack-xs">
                        <strong>
                          {o.source === "promo_100"
                            ? "$0.00"
                            : formatMoneyMinor(o.amount_cents, o.currency)}
                        </strong>
                        <StatusChip
                          status={o.display_state}
                          label={o.source === "promo_100" ? "Promo redemption" : o.display_label}
                        />
                      </div>

                      <Link
                        to={`/app/billing/orders/${encodeURIComponent(o.id)}`}
                        className="gt-cta-link gt-cta-secondary"
                      >
                        View order
                      </Link>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <Card muted title="Billing transparency">
              <p className="gt-small gt-muted gt-m-0">
                Payment card details are processed exclusively by Dodo Payments and never touch GOOtester servers. Retest and refund eligibility depends on our{" "}
                <Link to="/legal/refunds">Refund Policy</Link>.
              </p>
            </Card>
          </>
        )}
      </div>
    </CustomerShell>
  );
};
