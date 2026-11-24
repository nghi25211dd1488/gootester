import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, RefreshCw } from "lucide-react";
import {
  AdminShell,
  AlertBanner,
  Button,
  Card,
  StatCard
} from "../../components";
import { apiClient } from "../../api/client";
import { formatMoneyMinor, formatTimestampUtc } from "../../design/tokens";
import { useAuth } from "../../hooks/useAuth";
import {
  OpsBarChart,
  OpsErrorState,
  OpsLineChart,
  OpsLoadingState,
  downloadRedactedCsv,
  formatPercentTruthful
} from "../../features/ops";

export const AdminAnalyticsPage: React.FC = () => {
  const { user } = useAuth();
  const [days, setDays] = useState<number>(30);

  const analyticsQuery = useQuery({
    queryKey: ["admin", user?.id, "analytics", days],
    queryFn: ({ signal }) => apiClient.getAdminAnalytics({ days }, signal),
    enabled: Boolean(user?.id),
    retry: 1
  });

  if (!user?.id || analyticsQuery.isLoading) {
    return (
      <AdminShell title="Cohort & Funnel Analytics" subtitle="Computing D1 cohort aggregates...">
        <OpsLoadingState cards={4} lines={6} />
      </AdminShell>
    );
  }

  if (analyticsQuery.isError || !analyticsQuery.data) {
    return (
      <AdminShell title="Cohort & Funnel Analytics">
        <OpsErrorState error={analyticsQuery.error} onRetry={() => void analyticsQuery.refetch()} />
      </AdminShell>
    );
  }

  const data = analyticsQuery.data;
  const { kpis, daily_series: series, date_range: range, feature_gate: gate } = data;
  const asOfText = formatTimestampUtc(data.as_of);

  const ordersSeries = series.map((d) => ({
    label: d.date_utc,
    value: d.paid_orders,
    secondaryValue: d.campaigns_created
  }));

  const revenueSeries = series.map((d) => ({
    label: d.date_utc,
    value: d.revenue_usd_minor / 100
  }));

  const qaSeries = series.map((d) => ({
    label: d.date_utc,
    value: d.qa_runs_verified
  }));

  const verifiedRevenueSummary =
    kpis.verified_revenue_by_currency.length === 0
      ? null
      : kpis.verified_revenue_by_currency.map((c) => formatMoneyMinor(c.amount_minor, c.currency)).join(" · ");

  const refundRatePct =
    kpis.paid_orders_count > 0 ? (kpis.refunded_orders_count / kpis.paid_orders_count) * 100 : null;

  const handleExport = () => {
    downloadRedactedCsv(
      `gootester-cohort-analytics-${days}d.csv`,
      ["Date UTC", "Verified Paid Orders", "Verified Revenue USD Minor", "Campaigns Created", "Verified QA Runs"],
      series.map((s) => [s.date_utc, s.paid_orders, s.revenue_usd_minor, s.campaigns_created, s.qa_runs_verified])
    );
  };

  return (
    <AdminShell
      title="Cohort & Funnel Analytics"
      subtitle={`Computed strictly from actual D1 records · Window: ${range.from} to ${range.to} · Updated ${asOfText}`}
      actions={
        <div className="ops-toolbar-group">
          <label htmlFor="analytics-range-select" className="gt-sr-only">
            Analytics window
          </label>
          <select
            id="analytics-range-select"
            className="ops-select ops-select-compact"
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
          >
            <option value={7}>Last 7 days</option>
            <option value={30}>Last 30 days</option>
            <option value={90}>Last 90 days</option>
          </select>
          <Button variant="secondary" size="sm" disabled={series.length === 0} onClick={handleExport}>
            <Download size={15} aria-hidden="true" />
            Export CSV
          </Button>
          <Button variant="secondary" size="sm" onClick={() => void analyticsQuery.refetch()}>
            <RefreshCw size={15} aria-hidden="true" />
            Refresh
          </Button>
        </div>
      }
    >
      <div className="ops-page">
        <AlertBanner
          tone={gate.analytics_available ? "info" : "warning"}
          title="Measurement definitions & cohort truthfulness"
          message={
            gate.note ||
            "All KPIs display exact denominators and source windows. Unknown Google Play decisions are counted separately and never coerced to zero or approved. Multi-currency totals are never summed together."
          }
        />

        {/* 6 KPI Cards matching Panel A12 with honest null/denominator display */}
        <div className="ops-kpi-6">
          <StatCard
            label="Campaign Completion Rate"
            value={formatPercentTruthful(kpis.completion_rate_pct, kpis.completion_denominator)}
            denominator={`${kpis.completed_campaigns_count} completed / ${kpis.completion_denominator} eligible ended`}
            asOf={asOfText}
          />
          <StatCard
            label="Google Production Approval Rate"
            value={formatPercentTruthful(kpis.approval_rate_pct, kpis.known_google_decisions_count)}
            denominator={`${kpis.approved_google_decisions_count} approved / ${kpis.known_google_decisions_count} known decisions`}
            hint={`Unknown / unreported decisions: ${kpis.unknown_google_decisions_count}`}
          />
          <StatCard
            label="Refund & Retest Activity"
            value={formatPercentTruthful(refundRatePct, kpis.paid_orders_count)}
            denominator={`${kpis.refunded_orders_count} refunded / ${kpis.paid_orders_count} paid orders`}
            hint={`Retest requests recorded: ${kpis.retest_requests_count}`}
          />
          <StatCard
            label="Active Capacity (Separated)"
            value={`${kpis.consented_available_testers_count} humans · ${kpis.approved_devices_count} QA devices`}
            denominator={`Active campaigns: ${kpis.active_campaigns_count}`}
            hint="Human testers and automated QA devices are never combined."
          />
          <StatCard
            label="Repeat Purchase Rate"
            value={formatPercentTruthful(kpis.repeat_buyer_rate_pct, kpis.paid_orders_count)}
            denominator={`Repeat buyers: ${kpis.repeat_buyers_count}`}
          />
          <StatCard
            label="Verified Revenue (By Currency)"
            value={verifiedRevenueSummary}
            denominator={`Paid orders: ${kpis.paid_orders_count} · Waivers excluded: ${kpis.waived_campaigns_count}`}
            hint={
              gate.external_cost_feed_configured
                ? "External cost feed linked"
                : "Gross profit not estimated (external cost feed unconfigured)"
            }
          />
        </div>

        {/* 3 Accessible Charts + Tabular Equivalents matching Panel A12 */}
        <div className="gt-grid-2">
          <Card
            title="Verified Paid Orders & Campaign Volume"
            subtitle="Daily count of verified paid orders alongside new campaign creations"
          >
            <OpsLineChart
              title="Daily Verified Paid Orders"
              unitLabel="Verified Paid Orders"
              points={ordersSeries}
              formatValue={(v) => String(v)}
              secondaryLabel="Campaigns Created"
              formatSecondary={(v) => String(v)}
              emptyTitle="No cohort activity recorded in this window"
              emptyDescription="Daily series render strictly from actual D1 order and campaign timestamps."
            />
          </Card>

          <Card
            title="Verified Revenue (USD)"
            subtitle="Daily verified Dodo revenue in USD (waived entitlements and other currencies separated)"
          >
            <OpsLineChart
              title="Daily Verified USD Revenue"
              unitLabel="Revenue (USD)"
              points={revenueSeries}
              formatValue={(v) => formatMoneyMinor(Math.round(v * 100), "USD")}
              emptyTitle="No USD paid revenue in selected range"
              emptyDescription="Zero fabricated or projected revenue points are displayed."
            />
          </Card>
        </div>

        <Card
          title="Verified Automated QA Runs per Day"
          subtitle="Hardware worker runs with evidence_status = 'verified' (distinct from human tester check-ins)"
        >
          <OpsBarChart
            title="Daily Verified QA Runs"
            unitLabel="Verified QA Runs"
            points={qaSeries}
            formatValue={(v) => String(v)}
            emptyTitle="No verified QA runs in selected window"
            emptyDescription="Verified hardware QA runs populate once owner-approved devices complete jobs."
          />
        </Card>
      </div>
    </AdminShell>
  );
};
