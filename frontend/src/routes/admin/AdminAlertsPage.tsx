import React, { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Play, RefreshCw } from "lucide-react";
import {
  AdminShell,
  AlertBanner,
  Button,
  EmptyState,
  StatCard,
  StatusChip
} from "../../components";
import { apiClient } from "../../api/client";
import type { AlertItem } from "../../api/types";
import { formatTimestampUtc, safeLocalNextPath } from "../../design/tokens";
import { useAuth } from "../../hooks/useAuth";
import {
  OpsErrorState,
  OpsLoadingState,
  OpsStepUpBar,
  StepUpActionModal,
  formatStatusLabel,
  getOpsStatusTone
} from "../../features/ops";

export const AdminAlertsPage: React.FC = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const [stateFilter, setStateFilter] = useState("open");
  const [severityFilter, setSeverityFilter] = useState("all");
  const [alertAction, setAlertAction] = useState<{ alert: AlertItem; action: "acknowledge" | "resolve" } | null>(null);
  const [watchdogOpen, setWatchdogOpen] = useState(false);
  const [banner, setBanner] = useState<{ tone: "success" | "warning" | "error"; message: string } | null>(null);

  const alertsQuery = useQuery({
    queryKey: ["admin", user?.id, "alerts", stateFilter],
    queryFn: ({ signal }) =>
      apiClient.getAdminAlerts({ state: stateFilter === "all" ? undefined : stateFilter }, signal),
    enabled: Boolean(user?.id),
    retry: 1
  });

  const filteredAlerts = useMemo(() => {
    const items = alertsQuery.data?.items ?? [];
    if (severityFilter === "all") return items;
    return items.filter((a) => a.severity === severityFilter);
  }, [alertsQuery.data?.items, severityFilter]);

  if (!user?.id || alertsQuery.isLoading) {
    return (
      <AdminShell title="Operational Alerts & Watchdog" subtitle="Loading active risks and watchdog alerts...">
        <OpsLoadingState cards={3} lines={5} />
      </AdminShell>
    );
  }

  if (alertsQuery.isError || !alertsQuery.data) {
    return (
      <AdminShell title="Operational Alerts & Watchdog">
        <OpsErrorState error={alertsQuery.error} onRetry={() => void alertsQuery.refetch()} />
      </AdminShell>
    );
  }

  const allItems = alertsQuery.data.items;
  const criticalCount = allItems.filter((a) => a.severity === "critical" && a.state !== "resolved").length;
  const warningCount = allItems.filter((a) => a.severity === "warning" && a.state !== "resolved").length;

  return (
    <AdminShell
      title="Operational Alerts & Watchdog Monitor"
      subtitle={`Derived from live stale-lease, device heartbeat, dead-letter & payment anomalies · Updated ${formatTimestampUtc(alertsQuery.data.as_of)}`}
      actions={
        <div className="ops-toolbar-group">
          <Button variant="primary" size="sm" onClick={() => setWatchdogOpen(true)}>
            <Play size={15} aria-hidden="true" />
            Run Watchdog Sweep
          </Button>
          <Button variant="secondary" size="sm" onClick={() => void alertsQuery.refetch()}>
            <RefreshCw size={15} aria-hidden="true" />
            Refresh
          </Button>
        </div>
      }
    >
      <div className="ops-page">
        <OpsStepUpBar />

        <AlertBanner
          tone="info"
          message="Alerts trace directly to underlying campaign, job, device, or payment anomalies. Acknowledging or resolving an alert does NOT alter campaign evidence or override payment reconciliation."
        />

        {banner ? (
          <AlertBanner tone={banner.tone} message={banner.message} onDismiss={() => setBanner(null)} />
        ) : null}

        <div className="gt-grid-3">
          <StatCard label="Alerts in View" value={filteredAlerts.length} />
          <StatCard label="Critical Unresolved" value={criticalCount} tone={criticalCount > 0 ? "danger" : "neutral"} />
          <StatCard label="Warning Unresolved" value={warningCount} tone={warningCount > 0 ? "warning" : "neutral"} />
        </div>

        <div className="ops-toolbar">
          <div className="ops-toolbar-group">
            <label htmlFor="alerts-state-filter" className="gt-small">
              State
            </label>
            <select
              id="alerts-state-filter"
              className="ops-select ops-select-compact"
              value={stateFilter}
              onChange={(e) => setStateFilter(e.target.value)}
            >
              <option value="open">Unresolved (Open)</option>
              <option value="acknowledged">Acknowledged</option>
              <option value="resolved">Resolved</option>
              <option value="all">All alerts</option>
            </select>

            <label htmlFor="alerts-severity-filter" className="gt-small">
              Severity
            </label>
            <select
              id="alerts-severity-filter"
              className="ops-select ops-select-compact"
              value={severityFilter}
              onChange={(e) => setSeverityFilter(e.target.value)}
            >
              <option value="all">All severities</option>
              <option value="critical">Critical</option>
              <option value="warning">Warning</option>
              <option value="info">Info</option>
            </select>
          </div>
        </div>

        {filteredAlerts.length === 0 ? (
          <EmptyState
            title="No operational alerts match filter"
            description="All monitored stale leases, device heartbeats, and payment checks are currently clear for this filter."
            illustration="alerts"
          />
        ) : (
          <div className="gt-stack-sm" role="list" aria-label="Operational alert list">
            {filteredAlerts.map((alert) => (
              <article key={alert.id} role="listitem" className={`ops-alert-row ops-alert-${alert.severity}`}>
                <div className="gt-stack-xs">
                  <div className="gt-row">
                    {alert.state === "resolved" ? (
                      <CheckCircle2 size={18} aria-hidden="true" />
                    ) : (
                      <AlertTriangle size={18} aria-hidden="true" />
                    )}
                    <strong>{alert.title}</strong>
                    <StatusChip
                      status={alert.severity}
                      label={formatStatusLabel(alert.severity)}
                      tone={getOpsStatusTone(alert.severity)}
                    />
                    <StatusChip
                      status={alert.category}
                      label={formatStatusLabel(alert.category)}
                      tone="neutral"
                    />
                    <StatusChip
                      status={alert.state}
                      label={formatStatusLabel(alert.state)}
                      tone={getOpsStatusTone(alert.state)}
                    />
                  </div>
                  <p className="ops-message-body">{alert.detail}</p>
                  <div className="gt-small gt-muted">
                    Created: {formatTimestampUtc(alert.created_at)} · Updated: {formatTimestampUtc(alert.updated_at)}
                    {alert.resolution_reason ? ` · Resolution: ${alert.resolution_reason}` : ""}
                  </div>
                </div>

                <div className="ops-toolbar-group">
                  <Link to={safeLocalNextPath(alert.href, "/admin")} className="ops-inline-link">
                    Trace to {formatStatusLabel(alert.related_entity_type)}
                  </Link>
                  {alert.state === "open" ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setAlertAction({ alert, action: "acknowledge" })}
                    >
                      Acknowledge
                    </Button>
                  ) : null}
                  {alert.state !== "resolved" ? (
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => setAlertAction({ alert, action: "resolve" })}
                    >
                      Resolve
                    </Button>
                  ) : null}
                </div>
              </article>
            ))}
          </div>
        )}

        <StepUpActionModal
          open={Boolean(alertAction)}
          title={
            alertAction?.action === "resolve"
              ? `Resolve Alert — ${alertAction.alert.title}`
              : `Acknowledge Alert — ${alertAction?.alert.title ?? ""}`
          }
          description="Records an audited alert triage action. Underlying campaign evidence and payment states remain untouched."
          confirmLabel={alertAction?.action === "resolve" ? "Resolve Alert" : "Acknowledge Alert"}
          requireReason={alertAction?.action === "resolve"}
          reasonLabel="Resolution summary"
          reasonPlaceholder="Document how the root cause was verified or remediated..."
          onClose={() => setAlertAction(null)}
          onConfirm={async ({ reason }) => {
            if (!alertAction) return;
            await apiClient.adminAlertAction({
              alert_id: alertAction.alert.id,
              action: alertAction.action,
              reason: reason || undefined
            });
            setBanner({
              tone: "success",
              message: `Alert '${alertAction.alert.title}' marked ${alertAction.action}d.`
            });
            void queryClient.invalidateQueries({ queryKey: ["admin", user?.id, "alerts"] });
          }}
        />

        <StepUpActionModal
          open={watchdogOpen}
          title="Run Stale-Lease & Heartbeat Watchdog"
          description="Sweeps expired job leases and refreshes derived operational anomalies."
          confirmLabel="Execute Sweep"
          requireReason={false}
          onClose={() => setWatchdogOpen(false)}
          onConfirm={async () => {
            await apiClient.adminJobAction({ action: "run_watchdog", schedule_daily: false });
            setBanner({ tone: "success", message: "Watchdog sweep finished and alerts refreshed." });
            void queryClient.invalidateQueries({ queryKey: ["admin", user?.id, "alerts"] });
          }}
        />
      </div>
    </AdminShell>
  );
};
