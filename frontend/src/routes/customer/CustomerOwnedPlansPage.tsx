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
import { useCustomerEntitlements } from "../../features/customer/hooks";
import "../../features/customer/customer.css";

/**
 * S06 — Available Plans (/app/plans/owned)
 * - Lists verified purchased plans grouped cleanly: Ready to connect / Under review or held / Connected or closed
 * - Multi-plan customers explicitly select which plan to connect (UX-011)
 */
export const CustomerOwnedPlansPage: React.FC = () => {
  const entQuery = useCustomerEntitlements({ limit: 50, offset: 0 });
  const items = entQuery.data?.items ?? [];

  const readyPlans = items.filter((e) => e.can_bind);
  const heldPlans = items.filter((e) => !e.can_bind && e.hold_state !== "none");
  const connectedOrClosed = items.filter((e) => !e.can_bind && e.hold_state === "none");

  return (
    <CustomerShell
      title="Available plans"
      subtitle="Connect a purchased plan to your Android app whenever you are ready."
      breadcrumbs={[
        { label: "Overview", href: "/app" },
        { label: "Available plans" }
      ]}
      actions={
        <Link to="/app/plans" className="gt-cta-link gt-cta-primary">
          <Plus size={16} aria-hidden="true" />
          <span>Buy a plan</span>
        </Link>
      }
    >
      <div className="gt-stack-lg">
        {entQuery.isError ? (
          <AlertBanner
            tone="error"
            title="Could not load purchased plans"
            message={
              entQuery.error instanceof ApiClientError
                ? entQuery.error.message
                : "Unable to load your purchased plans right now."
            }
            requestId={entQuery.error instanceof ApiClientError ? entQuery.error.requestId : undefined}
            action={
              <Button variant="secondary" onClick={() => void entQuery.refetch()}>
                <RefreshCw size={15} aria-hidden="true" />
                <span>Retry</span>
              </Button>
            }
          />
        ) : null}

        {entQuery.isLoading ? (
          <Card><Skeleton lines={5} /></Card>
        ) : items.length === 0 ? (
          <EmptyState
            title="No purchased plans yet"
            description="Buy a one-time testing plan first, then return here anytime to connect your Android app."
            illustration="apps"
            action={
              <Link to="/app/plans" className="gt-cta-link gt-cta-primary">
                <span>Buy a plan</span>
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
            }
          />
        ) : (
          <>
            <section className="gt-stack-sm" aria-labelledby="ready-plans-heading">
              <h2 id="ready-plans-heading" className="gt-section-title">
                Ready to connect ({readyPlans.length})
              </h2>
              {readyPlans.length === 0 ? (
                <Card muted>
                  <p className="gt-small gt-muted gt-m-0">
                    All your active plans are already connected to an app.{" "}
                    <Link to="/app/plans">Buy another plan</Link> when you want to test a new app.
                  </p>
                </Card>
              ) : (
                <div className="gt-calm-list">
                  {readyPlans.map((ent) => (
                    <div key={ent.id} className="gt-calm-row">
                      <div className="gt-stack-xs">
                        <div className="gt-row">
                          <h3 className="gt-card-title">{ent.plan_snapshot.name} plan</h3>
                          <StatusChip status="available" label="Ready to connect" tone="success" />
                        </div>
                        <p className="gt-small gt-muted gt-m-0">
                          {ent.source_type === "promo_100"
                            ? "100% promo redemption ($0.00)"
                            : `${formatMoneyMinor(ent.plan_snapshot.amount_cents, ent.plan_snapshot.currency)} paid`}
                          {" · "}
                          {ent.plan_snapshot.service_days}-day window · Purchased {formatTimestampUtc(ent.granted_at)}
                        </p>
                      </div>

                      <div className="gt-small gt-muted">
                        <Link to={`/app/billing/orders/${encodeURIComponent(ent.order_id)}`}>View order</Link>
                      </div>

                      <Link
                        to={`/app/entitlements/${encodeURIComponent(ent.id)}/connect`}
                        className="gt-cta-link gt-cta-dark"
                      >
                        <span>Connect app</span>
                        <ArrowRight size={15} aria-hidden="true" />
                      </Link>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {heldPlans.length > 0 ? (
              <section className="gt-stack-sm" aria-labelledby="held-plans-heading">
                <h2 id="held-plans-heading" className="gt-section-title">
                  On hold / Under review ({heldPlans.length})
                </h2>
                <div className="gt-calm-list">
                  {heldPlans.map((ent) => (
                    <div key={ent.id} className="gt-calm-row">
                      <div className="gt-stack-xs">
                        <div className="gt-row">
                          <h3 className="gt-card-title">{ent.plan_snapshot.name} plan</h3>
                          <StatusChip status={ent.hold_state} label="We are reviewing your order" tone="warning" />
                        </div>
                        <p className="gt-small gt-muted gt-m-0">
                          {ent.hold_reason || "This plan cannot be connected while a refund or billing review is open."}
                        </p>
                      </div>
                      <Link to={`/app/billing/orders/${encodeURIComponent(ent.order_id)}`} className="gt-small">
                        View order
                      </Link>
                      <Link
                        to={`/app/support?order_id=${encodeURIComponent(ent.order_id)}&category=billing`}
                        className="gt-cta-link gt-cta-secondary"
                      >
                        Contact support
                      </Link>
                    </div>
                  ))}
                </div>
              </section>
            ) : null}

            {connectedOrClosed.length > 0 ? (
              <section className="gt-stack-sm" aria-labelledby="used-plans-heading">
                <h2 id="used-plans-heading" className="gt-section-title">
                  Connected &amp; closed plans ({connectedOrClosed.length})
                </h2>
                <div className="gt-calm-list">
                  {connectedOrClosed.map((ent) => (
                    <div key={ent.id} className="gt-calm-row">
                      <div className="gt-stack-xs">
                        <div className="gt-row">
                          <h3 className="gt-card-title">
                            {ent.bound_app_name || `${ent.plan_snapshot.name} plan`}
                          </h3>
                          <StatusChip status={ent.state} label={ent.state === "revoked" ? "Refunded" : "Connected"} />
                        </div>
                        <p className="gt-small gt-muted gt-m-0">
                          {ent.plan_snapshot.name} plan · {ent.bound_app_package || ent.order_id}
                        </p>
                      </div>
                      <Link to={`/app/billing/orders/${encodeURIComponent(ent.order_id)}`} className="gt-small">
                        View order
                      </Link>
                      {ent.bound_campaign_id ? (
                        <Link
                          to={`/app/campaigns/${encodeURIComponent(ent.bound_campaign_id)}`}
                          className="gt-cta-link gt-cta-secondary"
                        >
                          Open app
                        </Link>
                      ) : (
                        <span className="gt-small gt-muted">Closed</span>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            ) : null}
          </>
        )}
      </div>
    </CustomerShell>
  );
};
