import React from "react";
import { Link } from "react-router-dom";
import { ArrowRight, CheckCircle2, Plus, RefreshCw } from "lucide-react";
import {
  AlertBanner,
  Button,
  Card,
  CustomerShell,
  EmptyState,
  Skeleton,
  StatCard,
  StatusChip
} from "../../components";
import { ApiClientError } from "../../api/types";
import { safeLocalNextPath } from "../../design/tokens";
import { useCustomerOverview } from "../../features/customer/hooks";
import { getHumanStatus } from "../../lib/statusLabels";
import "../../features/customer/customer.css";

/**
 * S01 — Calm Storefront Customer Overview (/app)
 * - ZERO global JourneyStepper
 * - Three authoritative server counters: Active apps / Action required / Available plans (null != 0)
 * - Prioritized single action card (pending payment / available plan ready to connect / setup needed)
 * - Compact recent apps list (max 5) with per-app progress derived from server snapshot (never hardcoded 14)
 */
export const CustomerOverviewPage: React.FC = () => {
  const overviewQuery = useCustomerOverview();
  const data = overviewQuery.data;

  const activeApps = data?.counts?.active_apps ?? null;
  const actionRequired = data?.counts?.action_required ?? null;
  const availablePlans = data?.counts?.available_plans ?? null;
  const primaryAction = data?.primary_action ?? null;
  const extraActions = (data?.actionable_items ?? []).slice(1, 4);
  const recentApps = data?.recent_apps ?? [];
  const totalApps = data?.total_apps ?? 0;

  return (
    <CustomerShell
      title="Your testing overview"
      subtitle="Manage your apps and track your testing progress."
      actions={
        <Link to="/app/plans" className="gt-cta-link gt-cta-primary">
          <Plus size={17} aria-hidden="true" />
          <span>Buy a plan</span>
        </Link>
      }
    >
      <div className="gt-stack-lg">
        {overviewQuery.isError ? (
          <AlertBanner
            tone="error"
            title="Could not load your overview"
            message={
              overviewQuery.error instanceof ApiClientError
                ? overviewQuery.error.message
                : "Unable to load your workspace status right now. Retry to refresh."
            }
            requestId={overviewQuery.error instanceof ApiClientError ? overviewQuery.error.requestId : undefined}
            action={
              <Button variant="secondary" onClick={() => void overviewQuery.refetch()}>
                <RefreshCw size={15} aria-hidden="true" />
                <span>Retry</span>
              </Button>
            }
          />
        ) : null}

        {overviewQuery.isLoading ? (
          <>
            <div className="gt-grid-3">
              <Card><Skeleton lines={2} /></Card>
              <Card><Skeleton lines={2} /></Card>
              <Card><Skeleton lines={2} /></Card>
            </div>
            <Card><Skeleton lines={4} /></Card>
          </>
        ) : data ? (
          <>
            {/* Three compact server-authoritative counters */}
            <div className="gt-grid-3">
              <StatCard label="Active apps" value={activeApps} />
              <StatCard
                label="Action required"
                value={actionRequired}
                tone={actionRequired && actionRequired > 0 ? "warning" : "neutral"}
              />
              <StatCard
                label="Available plans"
                value={availablePlans}
                tone={availablePlans && availablePlans > 0 ? "success" : "neutral"}
              />
            </div>

            {/* Prioritized single action card when actionable work exists */}
            {primaryAction && primaryAction.kind !== "buy_plan" ? (
              <Card>
                <div className="gt-row-between">
                  <div className="gt-calm-row__identity">
                    <span className="gt-app-monogram" aria-hidden="true">
                      <CheckCircle2 size={20} />
                    </span>
                    <div>
                      <h2 className="gt-card-title">{primaryAction.title}</h2>
                      <p className="gt-small gt-muted gt-m-0">{primaryAction.description}</p>
                    </div>
                  </div>
                  <Link
                    to={safeLocalNextPath(primaryAction.action.href, "/app/plans")}
                    className="gt-cta-link gt-cta-dark"
                  >
                    <span>{primaryAction.action.label}</span>
                    <ArrowRight size={16} aria-hidden="true" />
                  </Link>
                </div>

                {extraActions.length > 0 ? (
                  <div className="gt-subtle-box gt-mt-md gt-stack-xs">
                    <strong className="gt-small">Other items needing attention</strong>
                    <ul className="gt-feature-list">
                      {extraActions.map((item) => (
                        <li key={item.key}>
                          <Link to={safeLocalNextPath(item.action.href, "/app")}>
                            {item.title} — {item.action.label}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </Card>
            ) : null}

            {/* Recent apps list (max 5) or calm empty state */}
            {recentApps.length === 0 ? (
              availablePlans && availablePlans > 0 ? (
                <Card muted>
                  <div className="gt-row-between">
                    <div>
                      <h2 className="gt-card-title">No apps connected yet</h2>
                      <p className="gt-small gt-muted gt-m-0">
                        You have {availablePlans} purchased plan(s) ready to connect whenever you are ready.
                      </p>
                    </div>
                    <Link to="/app/plans/owned" className="gt-cta-link gt-cta-secondary">
                      View available plans
                    </Link>
                  </div>
                </Card>
              ) : (
                <EmptyState
                  title="Start testing your app"
                  description="Choose a one-time testing plan first. You can connect your Android app right after checkout or come back later."
                  illustration="apps"
                  action={
                    <Link to="/app/plans" className="gt-cta-link gt-cta-primary">
                      <span>Choose a plan</span>
                      <ArrowRight size={16} aria-hidden="true" />
                    </Link>
                  }
                />
              )
            ) : (
              <section className="gt-stack-sm" aria-labelledby="overview-apps-heading">
                <div className="gt-row-between">
                  <h2 id="overview-apps-heading" className="gt-section-title">
                    My apps
                  </h2>
                  {totalApps > 0 ? (
                    <Link to="/app/apps" className="gt-small">
                      View all ({totalApps})
                    </Link>
                  ) : null}
                </div>

                <div className="gt-calm-list">
                  {recentApps.map((app) => {
                    const statusMeta = getHumanStatus(app.service_state);
                    const targetDays = app.plan_snapshot.service_days;
                    const elapsed = app.service_clock?.elapsed_days ?? null;
                    const pct =
                      elapsed !== null && targetDays > 0
                        ? Math.max(0, Math.min(100, Math.round((elapsed / targetDays) * 100)))
                        : null;
                    const ctaHref = safeLocalNextPath(
                      app.next_action?.href,
                      `/app/campaigns/${encodeURIComponent(app.campaign_id)}`
                    );

                    return (
                      <div key={app.campaign_id} className="gt-calm-row">
                        <div className="gt-calm-row__identity">
                          <span className="gt-app-monogram" aria-hidden="true">
                            {(app.name || "A").slice(0, 1).toUpperCase()}
                          </span>
                          <div>
                            <h3 className="gt-card-title">
                              <Link to={`/app/campaigns/${encodeURIComponent(app.campaign_id)}`}>
                                {app.name}
                              </Link>
                            </h3>
                            <StatusChip
                              status={app.service_state}
                              label={statusMeta.label}
                              tone={statusMeta.tone}
                            />
                          </div>
                        </div>

                        <div>
                          {app.service_clock && elapsed !== null ? (
                            <div className="gt-stack-xs">
                              <span className="gt-small gt-muted">
                                Day {elapsed} of {targetDays} · service window
                              </span>
                              <progress
                                className="gt-progress-native"
                                max={100}
                                value={pct ?? 0}
                                aria-label={`${app.name} service progress: Day ${elapsed} of ${targetDays}`}
                              />
                            </div>
                          ) : (
                            <span className="gt-small gt-muted">
                              {app.delivery_state === "blocked_capacity"
                                ? "Waiting for testing team"
                                : app.service_state === "setup_incomplete"
                                  ? "Waiting for setup"
                                  : `${app.plan_snapshot.name} · ${targetDays}-day window`}
                            </span>
                          )}
                        </div>

                        <Link to={ctaHref} className="gt-cta-link gt-cta-secondary">
                          {app.next_action?.label || "View progress"}
                        </Link>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
          </>
        ) : null}
      </div>
    </CustomerShell>
  );
};
