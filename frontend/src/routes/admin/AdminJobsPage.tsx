import React, { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Play, RefreshCw } from "lucide-react";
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
import { apiClient } from "../../api/client";
import type { QaJobItem } from "../../api/types";
import { formatMeasuredMetric, formatTimestampUtc } from "../../design/tokens";
import { useAuth } from "../../hooks/useAuth";
import {
  OpsErrorState,
  OpsLoadingState,
  OpsStepUpBar,
  StepUpActionModal,
  formatStatusLabel,
  getOpsStatusTone,
  isLeaseStale,
  redactSensitiveText
} from "../../features/ops";

const RETRYABLE_STATES = new Set(["failed", "dead_letter", "inconclusive", "canceled"]);
const CANCELABLE_STATES = new Set(["queued", "leased", "running"]);

export const AdminJobsPage: React.FC = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();

  const statusFilter = searchParams.get("status") ?? "all";
  const [searchText, setSearchText] = useState("");
  const [selectedJob, setSelectedJob] = useState<QaJobItem | null>(null);
  const [jobAction, setJobAction] = useState<{ job: QaJobItem; action: "retry_job" | "cancel_job" } | null>(null);
  const [watchdogOpen, setWatchdogOpen] = useState(false);
  const [scheduleDaily, setScheduleDaily] = useState(false);
  const [banner, setBanner] = useState<{ tone: "success" | "warning" | "error"; message: string } | null>(null);

  const overviewQuery = useQuery({
    queryKey: ["admin", user?.id, "overview", 50, 0],
    queryFn: ({ signal }) => apiClient.getAdminOverview({ limit: 50, offset: 0 }, signal),
    enabled: Boolean(user?.id),
    retry: 1
  });

  const jobs = overviewQuery.data?.qa_jobs ?? [];
  const qaRuns = overviewQuery.data?.qa_runs ?? [];

  const filteredJobs = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return jobs.filter((job) => {
      if (statusFilter !== "all" && job.status !== statusFilter) return false;
      if (
        q &&
        !job.id.toLowerCase().includes(q) &&
        !job.app_package.toLowerCase().includes(q) &&
        !job.campaign_id.toLowerCase().includes(q) &&
        !(job.assigned_device_id || "").toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [jobs, statusFilter, searchText]);

  if (!user?.id || overviewQuery.isLoading) {
    return (
      <AdminShell title="Job Queue & Lease Attempts" subtitle="Loading QA job queue...">
        <OpsLoadingState cards={4} lines={6} />
      </AdminShell>
    );
  }

  if (overviewQuery.isError || !overviewQuery.data) {
    return (
      <AdminShell title="Job Queue & Lease Attempts">
        <OpsErrorState error={overviewQuery.error} onRetry={() => void overviewQuery.refetch()} />
      </AdminShell>
    );
  }

  const queuedCount = jobs.filter((j) => j.status === "queued").length;
  const activeLeaseCount = jobs.filter((j) => j.status === "leased" || j.status === "running").length;
  const deadLetterCount = jobs.filter((j) => j.status === "dead_letter").length;
  const staleLeaseCount = jobs.filter((j) => isLeaseStale(j.leased_until, j.status)).length;

  const selectedJobRuns = selectedJob ? qaRuns.filter((r) => r.job_id === selectedJob.id) : [];

  const setStatus = (nextStatus: string) => {
    const next = new URLSearchParams(searchParams);
    if (nextStatus && nextStatus !== "all") next.set("status", nextStatus);
    else next.delete("status");
    setSearchParams(next);
  };

  return (
    <AdminShell
      title="Job Queue & Lease Attempts"
      subtitle="Atomic worker leases, retry backoff, and dead-letter recovery"
      actions={
        <div className="ops-toolbar-group">
          <Link to="/admin/devices" className="ops-inline-link">
            Device Fleet
          </Link>
          <Button variant="primary" size="sm" onClick={() => setWatchdogOpen(true)}>
            <Play size={15} aria-hidden="true" />
            Run Lease Watchdog
          </Button>
          <Button variant="secondary" size="sm" onClick={() => void overviewQuery.refetch()}>
            <RefreshCw size={15} aria-hidden="true" />
            Refresh
          </Button>
        </div>
      }
    >
      <div className="ops-page">
        <OpsStepUpBar serverStepUpVerified={overviewQuery.data.stepup_verified} />

        <AlertBanner
          tone="info"
          message="Leases bind one job attempt to one owner-approved device with a finite expiry. Stale completions are rejected server-side; manual fake completion and arbitrary command execution are disabled."
        />

        {banner ? (
          <AlertBanner tone={banner.tone} message={banner.message} onDismiss={() => setBanner(null)} />
        ) : null}

        <div className="gt-grid-4">
          <StatCard label="Queued Jobs" value={queuedCount} />
          <StatCard label="Active Leased / Running" value={activeLeaseCount} tone="info" />
          <StatCard
            label="Stale Leases Detected"
            value={staleLeaseCount}
            tone={staleLeaseCount > 0 ? "warning" : "neutral"}
          />
          <StatCard
            label="Dead-Letter Jobs"
            value={deadLetterCount}
            tone={deadLetterCount > 0 ? "danger" : "neutral"}
          />
        </div>

        <div className="ops-toolbar">
          <div className="ops-toolbar-group">
            <label htmlFor="jobs-status-filter" className="gt-small">
              State
            </label>
            <select
              id="jobs-status-filter"
              className="ops-select ops-select-compact"
              value={statusFilter}
              onChange={(e) => setStatus(e.target.value)}
            >
              <option value="all">All states</option>
              <option value="queued">Queued</option>
              <option value="leased">Leased</option>
              <option value="running">Running</option>
              <option value="evidence_validation">Evidence validation</option>
              <option value="succeeded">Succeeded</option>
              <option value="failed">Failed</option>
              <option value="inconclusive">Inconclusive</option>
              <option value="canceled">Canceled</option>
              <option value="dead_letter">Dead letter</option>
            </select>
          </div>

          <div className="ops-search-wrap">
            <label htmlFor="jobs-search" className="gt-sr-only">
              Search jobs by ID, package, campaign, or device
            </label>
            <input
              id="jobs-search"
              type="search"
              className="ops-input"
              placeholder="Search job ID, package, or device..."
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
            />
          </div>
        </div>

        <Card padding="sm">
          <DataTable
            caption="Automated QA job queue and attempt leases"
            rows={filteredJobs}
            rowKey={(j) => j.id}
            emptyTitle="No QA jobs match filter"
            emptyDescription="Dispatched automated QA jobs appear here with lease attempts and error diagnostics."
            columns={[
              {
                key: "id",
                header: "Job & Operation",
                render: (j) => (
                  <div className="gt-stack-xs">
                    <span className="gt-mono">{j.id}</span>
                    <span className="gt-small gt-muted">{formatStatusLabel(j.operation_type)}</span>
                  </div>
                )
              },
              {
                key: "campaign",
                header: "Campaign / Package",
                render: (j) => (
                  <div className="gt-stack-xs">
                    <Link to={`/admin/campaigns/${encodeURIComponent(j.campaign_id)}`}>{j.campaign_id}</Link>
                    <span className="gt-mono gt-small gt-muted">{j.app_package}</span>
                  </div>
                )
              },
              {
                key: "status",
                header: "State",
                render: (j) => {
                  const stale = isLeaseStale(j.leased_until, j.status);
                  return (
                    <div className="gt-row">
                      <StatusChip status={j.status} label={formatStatusLabel(j.status)} tone={getOpsStatusTone(j.status)} />
                      {stale ? <StatusChip status="stale" label="Stale Lease" tone="danger" /> : null}
                    </div>
                  );
                }
              },
              {
                key: "attempts",
                header: "Attempts",
                render: (j) => (
                  <span className="gt-mono">
                    {j.attempt_no} / {j.max_attempts}
                  </span>
                )
              },
              {
                key: "device",
                header: "Assigned Device",
                render: (j) => <span className="gt-mono">{j.assigned_device_id || "Unassigned"}</span>
              },
              {
                key: "lease",
                header: "Lease Expiry UTC",
                render: (j) => formatTimestampUtc(j.leased_until)
              },
              {
                key: "actions",
                header: "Actions",
                render: (j) => (
                  <div className="ops-toolbar-group">
                    <Button variant="secondary" size="sm" onClick={() => setSelectedJob(j)}>
                      Inspect
                    </Button>
                    {RETRYABLE_STATES.has(j.status) ? (
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => setJobAction({ job: j, action: "retry_job" })}
                      >
                        Retry
                      </Button>
                    ) : null}
                    {CANCELABLE_STATES.has(j.status) ? (
                      <Button
                        variant="destructive"
                        size="sm"
                        onClick={() => setJobAction({ job: j, action: "cancel_job" })}
                      >
                        Cancel
                      </Button>
                    ) : null}
                  </div>
                )
              }
            ]}
          />
        </Card>

        <Drawer open={Boolean(selectedJob)} title="Job Lease & Attempt Details" onClose={() => setSelectedJob(null)}>
          {selectedJob ? (
            <div className="gt-stack-md">
              <dl className="ops-kv-list">
                <dt>Job ID</dt>
                <dd className="gt-mono">{selectedJob.id}</dd>
                <dt>Campaign</dt>
                <dd className="gt-mono">{selectedJob.campaign_id}</dd>
                <dt>Package</dt>
                <dd className="gt-mono">{selectedJob.app_package}</dd>
                <dt>Status</dt>
                <dd>{formatStatusLabel(selectedJob.status)}</dd>
                <dt>Attempts</dt>
                <dd>
                  {selectedJob.attempt_no} / {selectedJob.max_attempts}
                </dd>
                <dt>Assigned Device</dt>
                <dd className="gt-mono">{selectedJob.assigned_device_id || "—"}</dd>
                <dt>Lease Expiry</dt>
                <dd>{formatTimestampUtc(selectedJob.leased_until)}</dd>
                <dt>Last Error Code</dt>
                <dd className="gt-mono">{selectedJob.last_error_code || "None"}</dd>
                <dt>Redacted Error</dt>
                <dd>{redactSensitiveText(selectedJob.last_error_message) || "None"}</dd>
              </dl>

              <h3 className="gt-card-title">Recorded QA Run Attempts ({selectedJobRuns.length})</h3>
              <DataTable
                caption="QA runs linked to selected job"
                rows={selectedJobRuns}
                rowKey={(r) => r.id}
                emptyTitle="No completed runs for this job"
                emptyDescription="Attempt evidence records appear here after worker submission."
                columns={[
                  { key: "att", header: "Attempt", render: (r) => `#${r.attempt_no}` },
                  {
                    key: "outcome",
                    header: "Outcome",
                    render: (r) => (
                      <StatusChip status={r.outcome} label={formatStatusLabel(r.outcome)} tone={getOpsStatusTone(r.outcome)} />
                    )
                  },
                  {
                    key: "ev",
                    header: "Evidence",
                    render: (r) => formatStatusLabel(r.evidence_status)
                  },
                  { key: "ram", header: "RAM", render: (r) => formatMeasuredMetric(r.ram_pss_mb, r.ram_status, "MB") }
                ]}
              />
            </div>
          ) : null}
        </Drawer>

        {/* Retry / Cancel Job Modal */}
        <StepUpActionModal
          open={Boolean(jobAction)}
          title={
            jobAction?.action === "retry_job"
              ? `Retry Job ${jobAction.job.id}`
              : `Cancel Job ${jobAction?.job.id ?? ""}`
          }
          description={
            jobAction?.action === "retry_job"
              ? "Re-queues this retryable job with reset lease state. Historical failed attempt runs remain preserved."
              : "Cancels this active or queued job safely without creating synthetic pass evidence."
          }
          confirmLabel={jobAction?.action === "retry_job" ? "Re-queue Job" : "Cancel Job"}
          destructive={jobAction?.action === "cancel_job"}
          reasonLabel="Job action reason"
          reasonPlaceholder="e.g. Device came back online after USB disconnect..."
          onClose={() => setJobAction(null)}
          onConfirm={async ({ reason }) => {
            if (!jobAction) return;
            await apiClient.adminJobAction({
              action: jobAction.action,
              job_id: jobAction.job.id,
              reason
            });
            setBanner({
              tone: "success",
              message: `Job ${jobAction.job.id} updated (${jobAction.action}).`
            });
            void queryClient.invalidateQueries({ queryKey: ["admin", user?.id, "overview"] });
          }}
        />

        {/* Run Queue Watchdog Modal */}
        <StepUpActionModal
          open={watchdogOpen}
          title="Execute Stale-Lease Watchdog Sweep"
          description="Reclaims expired worker leases, moves exhausted jobs to dead_letter, and writes an audit record."
          confirmLabel="Run Watchdog"
          requireReason={false}
          onClose={() => {
            setWatchdogOpen(false);
            setScheduleDaily(false);
          }}
          extraFields={
            <label className="ops-checkbox-row">
              <input
                type="checkbox"
                checked={scheduleDaily}
                onChange={(e) => setScheduleDaily(e.target.checked)}
              />
              <span>Also schedule eligible daily automated QA runs for active entitled campaigns.</span>
            </label>
          }
          onConfirm={async () => {
            await apiClient.adminJobAction({
              action: "run_watchdog",
              schedule_daily: scheduleDaily
            });
            setBanner({
              tone: "success",
              message: "Stale-lease watchdog sweep executed and audited."
            });
            void queryClient.invalidateQueries({ queryKey: ["admin", user?.id, "overview"] });
            void queryClient.invalidateQueries({ queryKey: ["admin", user?.id, "alerts"] });
          }}
        />
      </div>
    </AdminShell>
  );
};
