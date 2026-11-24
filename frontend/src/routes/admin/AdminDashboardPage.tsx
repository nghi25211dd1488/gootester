import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, RefreshCw } from "lucide-react";
import {
  AdminShell,
  AlertBanner,
  Button,
  Card,
  DataTable,
  EmptyState,
  StatCard,
  StatusChip
} from "../../components";
import { apiClient } from "../../api/client";
import { formatMoneyMinor, formatTimestampUtc, safeLocalNextPath } from "../../design/tokens";
import { useAuth } from "../../hooks/useAuth";
import { getHumanStatus } from "../../lib/statusLabels";
import {
  OpsDonutChart,
  OpsErrorState,
  OpsLineChart,
  OpsLoadingState,
  OpsStepUpBar,
  formatPercentTruthful,
  formatStatusLabel,
  getOpsStatusTone
} from "../../features/ops";

export const AdminDashboardPage: React.FC = () => {
  const { user } = useAuth();
  const [rangeDays, setRangeDays] = useState<number>(30);

  const overviewQuery = useQuery({
    queryKey: ["admin", user?.id, "overview", 25, 0],
    queryFn: ({ signal }) => apiClient.getAdminOverview({ limit: 25, offset: 0 }, signal),
    enabled: Boolean(user?.id),
    retry: 1
  });

  const analyticsQuery = useQuery({
    queryKey: ["admin", user?.id, "analytics", rangeDays],
    queryFn: ({ signal }) => apiClient.getAdminAnalytics({ days: rangeDays }, signal),
    enabled: Boolean(user?.id),
    retry: 1
  });

  const pipelineQuery = useQuery({
    queryKey: ["admin", user?.id, "pipeline", "summary"],
    queryFn: ({ signal }) => apiClient.getAdminPipeline({ limit: 10, offset: 0 }, signal),
    enabled: Boolean(user?.id),
    retry: 1
  });

  const alertsQuery = useQuery({
    queryKey: ["admin", user?.id, "alerts", "open"],
    queryFn: ({ signal }) => apiClient.getAdminAlerts({ state: "open" }, signal),
    enabled: Boolean(user?.id),
    retry: 1
  });

  const handleRefresh = () => {
    void overviewQuery.refetch();
    void analyticsQuery.refetch();
    void pipelineQuery.refetch();
    void alertsQuery.refetch();
  };

  if (!user?.id || overviewQuery.isLoading) {
    return (
      <AdminShell title="Operations Dashboard" subtitle="Loading live operational aggregates...">
        <OpsLoadingState cards={4} lines={6} />
      </AdminShell>
    );
  }

  if (overviewQuery.isError || !overviewQuery.data) {
    return (
      <AdminShell title="Operations Dashboard">
        <OpsErrorState error={overviewQuery.error} onRetry={() => void overviewQuery.refetch()} />
      </AdminShell>
    );
  }

  const overview = overviewQuery.data;
  const analytics = analyticsQuery.data;
  const stageCounts = pipelineQuery.data?.stage_counts ?? {};
  const openAlerts = alertsQuery.data?.items ?? [];

  const partialFailures: string[] = [];
  if (analyticsQuery.isError) partialFailures.push("cohort analytics");
  if (pipelineQuery.isError) partialFailures.push("pipeline stage breakdown");
  if (alertsQuery.isError) partialFailures.push("operational alerts");

  const revenuePoints = (analytics?.daily_series ?? []).map((row) => ({
    label: row.date_utc,
    value: row.revenue_usd_minor / 100,
    secondaryValue: row.paid_orders
  }));

  const statusSlices = [
    {
      id: "active_testing",
      label: "Active testing",
      value: Number(stageCounts["active_testing"] ?? 0),
      swatchClass: "ops-swatch-success" as const,
      strokeColor: "#237A2A"
    },
    {
      id: "setup_incomplete",
      label: "Setup incomplete",
      value: Number(stageCounts["setup_incomplete"] ?? 0),
      swatchClass: "ops-swatch-warning" as const,
      strokeColor: "#8A5700"
    },
    {
      id: "recruiting",
      label: "Recruiting",
      value: Number(stageCounts["recruiting"] ?? 0),
      swatchClass: "ops-swatch-info" as const,
      strokeColor: "#2456B5"
    },
    {
      id: "ready_for_play_apply",
      label: "Ready for Play apply",
      value: Number(stageCounts["ready_for_play_apply"] ?? 0),
      swatchClass: "ops-swatch-lime" as const,
      strokeColor: "#ACE82E"
    },
    {
      id: "review_hold",
      label: "Review hold / At risk",
      value: Number(stageCounts["review_hold"] ?? 0),
      swatchClass: "ops-swatch-danger" as const,
      strokeColor: "#B42318"
    },
    {
      id: "completed",
      label: "Completed",
      value: Number(stageCounts["completed"] ?? 0),
      swatchClass: "ops-swatch-muted" as const,
      strokeColor: "#525D54"
    }
  ];

  const recentCampaigns = overview.campaigns.slice(0, 8);
  const asOfText = formatTimestampUtc(analytics?.as_of ?? pipelineQuery.data?.as_of ?? new Date().toISOString());

  return (
    <AdminShell
      title="Operations Dashboard"
      subtitle={`Real-time closed testing fulfillment queues · Last ${rangeDays} days · Updated ${asOfText}`}
      actions={
        <div className="ops-toolbar-group">
          <label htmlFor="admin-dashboard-range" className="gt-sr-only">
            Analytics date range
          </label>
          <select
            id="admin-dashboard-range"
            className="ops-select ops-select-compact"
            value={rangeDays}
            onChange={(e) => setRangeDays(Number(e.target.value))}
          >
            <option value={7}>Last 7 days</option>
            <option value={30}>Last 30 days</option>
            <option value={90}>Last 90 days</option>
          </select>
          <Button variant="secondary" size="sm" onClick={handleRefresh}>
            <RefreshCw size={15} aria-hidden="true" />
            Refresh
          </Button>
        </div>
      }
    >
      <div className="ops-page">
        <OpsStepUpBar serverStepUpVerified={overview.stepup_verified} />

        {partialFailures.length > 0 ? (
          <AlertBanner
            tone="warning"
            title="Partial operational metrics loaded"
            message={`Some secondary feeds (${partialFailures.join(", ")}) could not be loaded. Available metrics remain authoritative.`}
            action={
              <Button variant="secondary" size="sm" onClick={handleRefresh}>
                Retry feeds
              </Button>
            }
          />
        ) : null}

        {/* Primary KPI row matching Panel A01 */}
        <div className="gt-grid-4">
          <StatCard
            label="Verified Revenue"
            value={formatMoneyMinor(overview.metrics.verified_revenue_cents, overview.metrics.currency)}
            denominator={`Verified paid orders: ${overview.metrics.paid_orders_count} (excludes waivers)`}
            asOf={asOfText}
            tone="success"
          />
          <StatCard
            label="Verified Paid Orders"
            value={overview.metrics.paid_orders_count}
            hint={
              overview.metrics.review_required_orders_count > 0
                ? `${overview.metrics.review_required_orders_count} order(s) require reconciliation review`
                : "No payment discrepancies open"
            }
            tone={overview.metrics.review_required_orders_count > 0 ? "warning" : "neutral"}
          />
          <StatCard
            label="Active Campaigns"
            value={overview.metrics.active_campaigns_count}
            denominator={`Total accounts: ${overview.metrics.total_users_count}`}
            tone="info"
          />
          <StatCard
            label="Completion Rate"
            value={
              analytics
                ? formatPercentTruthful(analytics.kpis.completion_rate_pct, analytics.kpis.completion_denominator)
                : "— / Not measured"
            }
            denominator={
              analytics
                ? `Denominator: ${analytics.kpis.completion_denominator} eligible ended campaign(s)`
                : "Analytics feed unavailable"
            }
            hint="Observed service completion is distinct from Google Play approval."
          />
        </div>

        {/* Calm 4-Step Daily Operations Queue */}
        <Card
          title="Daily Operations Queue"
          subtitle="Clear, prioritized 4-step operator workflow — start at Step 1 and work across"
        >
          <div className="ops-daily-queue">
            <Link
              to="/admin/campaigns?stage=setup_incomplete"
              className={`ops-daily-card ${(overview.metrics.pending_setup_reviews_count ?? 0) > 0 ? "ops-daily-card--attention" : ""}`}
            >
              <div className="gt-stack-xs">
                <span className="ops-daily-step">Step 1 · Onboarding</span>
                <strong>Awaiting Setup Review</strong>
                <span className="ops-daily-num">{overview.metrics.pending_setup_reviews_count ?? 0}</span>
                <span className="gt-small gt-muted">Verify Play Console group &amp; opt-in links</span>
              </div>
              <span className="ops-inline-link">
                Review setups <ArrowRight size={15} aria-hidden="true" />
              </span>
            </Link>

            <Link
              to="/admin/payments"
              className={`ops-daily-card ${
                overview.discrepancy_report.review_required_count +
                  overview.discrepancy_report.unmatched_events_count >
                0
                  ? "ops-daily-card--attention"
                  : ""
              }`}
            >
              <div className="gt-stack-xs">
                <span className="ops-daily-step">Step 2 · Billing &amp; Promos</span>
                <strong>Payment Discrepancies</strong>
                <span className="ops-daily-num">
                  {overview.discrepancy_report.review_required_count +
                    overview.discrepancy_report.unmatched_events_count}
                </span>
                <span className="gt-small gt-muted">Reconcile orders &amp; issue 100% promo codes</span>
              </div>
              <span className="ops-inline-link">
                Open billing <ArrowRight size={15} aria-hidden="true" />
              </span>
            </Link>

            <Link
              to="/admin/support"
              className={`ops-daily-card ${
                (overview.metrics.open_support_tickets_count ?? 0) +
                  (overview.metrics.pending_retest_refunds_count ?? 0) >
                0
                  ? "ops-daily-card--attention"
                  : ""
              }`}
            >
              <div className="gt-stack-xs">
                <span className="ops-daily-step">Step 3 · Developer Care</span>
                <strong>Open Support &amp; Retests</strong>
                <span className="ops-daily-num">
                  {(overview.metrics.open_support_tickets_count ?? 0) +
                    (overview.metrics.pending_retest_refunds_count ?? 0)}
                </span>
                <span className="gt-small gt-muted">
                  {overview.metrics.open_support_tickets_count ?? 0} tickets ·{" "}
                  {overview.metrics.pending_retest_refunds_count ?? 0} retest/refund requests
                </span>
              </div>
              <span className="ops-inline-link">
                Open queue <ArrowRight size={15} aria-hidden="true" />
              </span>
            </Link>

            <Link
              to="/admin/jobs?status=dead_letter"
              className={`ops-daily-card ${overview.metrics.dead_letter_jobs_count > 0 ? "ops-daily-card--attention" : ""}`}
            >
              <div className="gt-stack-xs">
                <span className="ops-daily-step">Step 4 · Hardware Lab</span>
                <strong>Dead-Letter QA Jobs</strong>
                <span className="ops-daily-num">{overview.metrics.dead_letter_jobs_count}</span>
                <span className="gt-small gt-muted">
                  Approved devices: {overview.metrics.approved_devices_count} / {overview.registered_devices.length}
                </span>
              </div>
              <span className="ops-inline-link">
                Inspect QA jobs <ArrowRight size={15} aria-hidden="true" />
              </span>
            </Link>
          </div>
        </Card>

        {/* Visual Overview Row matching Panel A01 */}
        <div className="gt-grid-2">
          <Card
            title="Verified Revenue Trend"
            subtitle={`Paid orders in ${overview.metrics.currency} over the last ${rangeDays} days (waived entitlements excluded)`}
            actions={
              <Link to="/admin/payments" className="ops-inline-link">
                Reconciliation
              </Link>
            }
          >
            <OpsLineChart
              title="Verified Revenue Trend"
              unitLabel={`Revenue (${overview.metrics.currency})`}
              points={revenuePoints}
              formatValue={(v) => formatMoneyMinor(Math.round(v * 100), overview.metrics.currency)}
              secondaryLabel="Paid Orders"
              formatSecondary={(v) => String(v)}
              emptyTitle="No verified paid orders in selected range"
              emptyDescription="Revenue chart renders exclusively from authoritative paid Dodo fulfillments."
            />
          </Card>

          <Card
            title="Campaign Pipeline Status"
            subtitle="Server-computed campaign distribution across operational stages"
            actions={
              <Link to="/admin/campaigns" className="ops-inline-link">
                Open pipeline
              </Link>
            }
          >
            <OpsDonutChart
              title="Campaign Pipeline Status"
              centerValue={String(overview.metrics.active_campaigns_count)}
              centerLabel="Active"
              slices={statusSlices}
              emptyTitle="No campaigns recorded yet"
              emptyDescription="Stage counts populate once developers create closed testing campaigns."
            />
          </Card>
        </div>

        {/* Bottom Row: Alerts + Recent Campaigns */}
        <div className="gt-grid-2">
          <Card
            title={`Open Operational Alerts (${openAlerts.length})`}
            subtitle="Stale leases, offline devices, and payment anomalies"
            actions={
              <Link to="/admin/alerts" className="ops-inline-link">
                View all alerts
              </Link>
            }
          >
            {openAlerts.length === 0 ? (
              <EmptyState
                title="No open alerts"
                description="No stale leases, dead-letter jobs, or unresolved payment discrepancies require attention."
                illustration="alerts"
              />
            ) : (
              <div className="gt-stack-sm">
                {openAlerts.slice(0, 5).map((alert) => (
                  <div key={alert.id} className={`ops-alert-row ops-alert-${alert.severity}`}>
                    <div className="gt-stack-xs">
                      <div className="gt-row">
                        <StatusChip
                          status={alert.severity}
                          label={formatStatusLabel(alert.severity)}
                          tone={getOpsStatusTone(alert.severity)}
                        />
                        <strong>{alert.title}</strong>
                      </div>
                      <span className="gt-small gt-muted">{alert.detail}</span>
                    </div>
                    <Link to={safeLocalNextPath(alert.href, "/admin/alerts")} className="ops-inline-link">
                      Inspect
                    </Link>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card
            title="Recent Campaigns"
            subtitle="Click any campaign to inspect setup, human enrollments, QA evidence, or audited actions"
            actions={
              <Link to="/admin/campaigns" className="ops-inline-link">
                All campaigns
              </Link>
            }
          >
            <DataTable
              caption="Recent campaigns in operations overview"
              rows={recentCampaigns}
              rowKey={(row, idx) => String(row["id"] ?? idx)}
              emptyTitle="No campaigns yet"
              emptyDescription="Campaigns appear here as indie developers submit Android apps for closed testing."
              columns={[
                {
                  key: "app",
                  header: "App",
                  render: (row) => (
                    <div className="gt-stack-xs">
                      <Link to={`/admin/campaigns/${encodeURIComponent(String(row["id"] ?? ""))}`}>
                        <strong>{String(row["app_name"] || "Untitled App")}</strong>
                      </Link>
                      <span className="gt-mono gt-small gt-muted">{String(row["app_package"] || "—")}</span>
                    </div>
                  )
                },
                {
                  key: "tier",
                  header: "Plan",
                  render: (row) => formatStatusLabel(String(row["plan_tier"] || "unknown"))
                },
                {
                  key: "payment",
                  header: "Payment",
                  render: (row) => {
                    const st = String(row["payment_status"] || "unknown");
                    const meta = getHumanStatus(st);
                    return <StatusChip status={st} label={meta.label} tone={getOpsStatusTone(st)} />;
                  }
                },
                {
                  key: "status",
                  header: "Stage",
                  render: (row) => {
                    const st = String(row["status"] || "unknown");
                    const meta = getHumanStatus(st);
                    return <StatusChip status={st} label={meta.label} tone={getOpsStatusTone(st)} />;
                  }
                }
              ]}
            />
          </Card>
        </div>
      </div>
    </AdminShell>
  );
};
