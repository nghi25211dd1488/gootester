import React, { useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import {
  AdminShell,
  AlertBanner,
  Button,
  Card,
  DataTable,
  Drawer,
  EmptyState,
  ProvenanceBadge,
  StatCard,
  StatusChip,
  Tabs
} from "../../components";
import { apiClient } from "../../api/client";
import type { AuditLogItem, LegacyQuarantineItem, TesterFeedbackItem } from "../../api/types";
import { formatMeasuredMetric, formatTimestampUtc } from "../../design/tokens";
import { useAuth } from "../../hooks/useAuth";
import {
  OpsErrorState,
  OpsLoadingState,
  OpsStepUpBar,
  StepUpActionModal,
  formatRedactedMetadata,
  formatStatusLabel,
  getOpsStatusTone
} from "../../features/ops";

type ActivityTab = "enrollments" | "feedback" | "qa_runs" | "audit" | "quarantine";

const PAGE_SIZE = 25;

export const AdminCampaignActivityPage: React.FC = () => {
  const { id = "" } = useParams();
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState<ActivityTab>("enrollments");
  const [offset, setOffset] = useState(0);
  const [feedbackStatusFilter, setFeedbackStatusFilter] = useState("all");
  const [feedbackAction, setFeedbackAction] = useState<{
    item: TesterFeedbackItem;
    nextStatus: "acknowledged" | "resolved" | "redacted";
  } | null>(null);
  const [inspectedAudit, setInspectedAudit] = useState<AuditLogItem | null>(null);
  const [inspectedQuarantine, setInspectedQuarantine] = useState<LegacyQuarantineItem | null>(null);
  const [banner, setBanner] = useState<{ tone: "success" | "warning" | "error"; message: string } | null>(null);

  const detailQuery = useQuery({
    queryKey: ["admin", user?.id, "campaign", id],
    queryFn: ({ signal }) => apiClient.getAdminCampaignDetail(id, signal),
    enabled: Boolean(user?.id && id),
    retry: 1
  });

  const activityQuery = useQuery({
    queryKey: ["admin", user?.id, "activity", id, PAGE_SIZE, offset],
    queryFn: ({ signal }) => apiClient.getAdminActivity({ campaign_id: id, limit: PAGE_SIZE, offset }, signal),
    enabled: Boolean(user?.id && id),
    retry: 1
  });

  const filteredFeedback = useMemo(() => {
    const items = activityQuery.data?.feedback ?? detailQuery.data?.feedback ?? [];
    if (feedbackStatusFilter === "all") return items;
    return items.filter((f) => f.status === feedbackStatusFilter);
  }, [activityQuery.data?.feedback, detailQuery.data?.feedback, feedbackStatusFilter]);

  if (!user?.id || (detailQuery.isLoading && activityQuery.isLoading)) {
    return (
      <AdminShell
        title="Activity, Evidence & Audit Trail"
        breadcrumbs={[{ label: "Campaigns", href: "/admin/campaigns" }, { label: "Activity" }]}
      >
        <OpsLoadingState cards={4} lines={6} />
      </AdminShell>
    );
  }

  if (activityQuery.isError && detailQuery.isError) {
    return (
      <AdminShell
        title="Activity, Evidence & Audit Trail"
        breadcrumbs={[{ label: "Campaigns", href: "/admin/campaigns" }, { label: "Activity" }]}
      >
        <OpsErrorState error={activityQuery.error} onRetry={() => void activityQuery.refetch()} />
      </AdminShell>
    );
  }

  const campaign = detailQuery.data?.campaign;
  const human = detailQuery.data?.human_testing;
  const dayCalendar = detailQuery.data?.day_calendar ?? [];
  const enrollments = activityQuery.data?.human_enrollments ?? detailQuery.data?.human_enrollments ?? [];
  const qaRuns = activityQuery.data?.qa_runs ?? detailQuery.data?.qa_runs ?? [];
  const auditLogs = activityQuery.data?.audit_logs ?? [];
  const quarantineRows = activityQuery.data?.legacy_quarantine ?? [];

  const refreshAll = () => {
    void detailQuery.refetch();
    void activityQuery.refetch();
  };

  return (
    <AdminShell
      title={`Activity & Evidence — ${campaign?.app_name || id}`}
      subtitle={`Append-only human observations, automated QA runs & security audit trail · Updated ${formatTimestampUtc(activityQuery.data?.as_of ?? detailQuery.data?.as_of)}`}
      breadcrumbs={[
        { label: "Campaigns", href: "/admin/campaigns" },
        { label: campaign?.app_name || id, href: `/admin/campaigns/${encodeURIComponent(id)}` },
        { label: "Activity & Feedback" }
      ]}
      actions={
        <Button variant="secondary" size="sm" onClick={refreshAll}>
          <RefreshCw size={15} aria-hidden="true" />
          Refresh
        </Button>
      }
    >
      <div className="ops-page">
        <OpsStepUpBar />

        {banner ? (
          <AlertBanner tone={banner.tone} message={banner.message} onDismiss={() => setBanner(null)} />
        ) : null}

        <AlertBanner
          tone="info"
          title="Append-only evidence & continuity integrity"
          message="Historical observations are never overwritten. Unknown or missing days remain neutral and are never auto-marked green from elapsed time. If a participant opts out, prior continuity does not carry over and replacements start at day 0."
        />

        {/* Summary KPI Strip matching Panel A05 */}
        <div className="gt-grid-4">
          <StatCard
            label="Confirmed Human Opt-Ins"
            value={human?.confirmed_opt_in_count ?? null}
            denominator={human ? `Target: ${human.target_testers}` : undefined}
          />
          <StatCard
            label="Observed Service Days"
            value={human?.observed_days ?? null}
            denominator={human ? `Target window: ${human.service_target_days} days` : undefined}
            hint="Distinct from Google Play counter"
          />
          <StatCard
            label="Automated QA Runs"
            value={qaRuns.length}
            hint="Optional device QA (not human check-ins)"
          />
          <StatCard
            label="Human Feedback Items"
            value={filteredFeedback.length}
            hint="All user text rendered strictly inert"
          />
        </div>

        {/* Service Window Observation Calendar */}
        <Card
          title="Daily Observation Calendar"
          subtitle="Human check-ins and automated QA runs shown separately; unknown days stay neutral"
        >
          {dayCalendar.length === 0 ? (
            <EmptyState
              title="No daily observations recorded yet"
              description="Calendar tiles populate once the service window starts and real evidence is logged."
              illustration="report"
            />
          ) : (
            <div className="ops-calendar-grid" role="list" aria-label="Campaign daily observation grid">
              {dayCalendar.map((day) => (
                <div
                  key={`${day.day_index}-${day.date_utc}`}
                  role="listitem"
                  className={`ops-calendar-cell ops-calendar-${day.state}`}
                >
                  <div className="gt-row-between">
                    <span className="ops-calendar-day">Day {day.day_index}</span>
                    <StatusChip
                      status={day.state}
                      label={formatStatusLabel(day.state)}
                      tone={getOpsStatusTone(day.state)}
                    />
                  </div>
                  <span className="ops-calendar-meta gt-mono">{day.date_utc}</span>
                  <span className="ops-calendar-meta">
                    Human: {day.human_checkins_count ?? "—"} · QA: {day.qa_runs_count ?? "—"}
                  </span>
                  <span className="ops-calendar-meta">Source: {formatStatusLabel(day.source)}</span>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Tabs
          ariaLabel="Evidence and audit categories"
          activeId={activeTab}
          onSelect={(t) => setActiveTab(t as ActivityTab)}
          tabs={[
            { id: "enrollments", label: "Human Enrollments", badge: enrollments.length },
            { id: "feedback", label: "Feedback Review Queue", badge: filteredFeedback.length },
            { id: "qa_runs", label: "Automated QA Runs", badge: qaRuns.length },
            { id: "audit", label: "Audit Logs", badge: auditLogs.length },
            { id: "quarantine", label: "Legacy Quarantine", badge: quarantineRows.length }
          ]}
        />

        {activeTab === "enrollments" ? (
          <Card title="Human Tester Enrollments" subtitle="Pseudonymous participant attestations and provenance">
            <DataTable
              caption="Human tester enrollment evidence"
              rows={enrollments}
              rowKey={(row) => row.id}
              emptyTitle="No human enrollment records"
              emptyDescription="Recorded human enrollments appear here with consent timestamp and source provenance."
              columns={[
                { key: "ref", header: "Participant Alias", render: (r) => <span className="gt-mono">{r.participant_ref}</span> },
                {
                  key: "status",
                  header: "Status",
                  render: (r) => (
                    <StatusChip
                      status={r.enrollment_status}
                      label={formatStatusLabel(r.enrollment_status)}
                      tone={getOpsStatusTone(r.enrollment_status)}
                    />
                  )
                },
                { key: "prov", header: "Provenance", render: (r) => <ProvenanceBadge provenance={r.provenance} /> },
                { key: "consent", header: "Consent UTC", render: (r) => formatTimestampUtc(r.consent_recorded_at) },
                { key: "recorded", header: "Recorded UTC", render: (r) => formatTimestampUtc(r.recorded_at) },
                { key: "summary", header: "Notes (Inert Text)", render: (r) => <span>{r.feedback_summary || "—"}</span> }
              ]}
            />
          </Card>
        ) : null}

        {activeTab === "feedback" ? (
          <Card
            title="Human Tester Feedback Review Queue"
            subtitle="Inspect, acknowledge, resolve, or redact feedback via audited append-only corrections"
            actions={
              <div className="ops-toolbar-group">
                <label htmlFor="feedback-status-filter" className="gt-small">
                  Status
                </label>
                <select
                  id="feedback-status-filter"
                  className="ops-select ops-select-compact"
                  value={feedbackStatusFilter}
                  onChange={(e) => setFeedbackStatusFilter(e.target.value)}
                >
                  <option value="all">All feedback</option>
                  <option value="open">Open</option>
                  <option value="acknowledged">Acknowledged</option>
                  <option value="resolved">Resolved</option>
                  <option value="redacted">Redacted</option>
                </select>
              </div>
            }
          >
            <DataTable
              caption="Tester feedback items"
              rows={filteredFeedback}
              rowKey={(f) => f.id}
              emptyTitle="No feedback items in queue"
              emptyDescription="Only real human tester feedback is shown here. No synthetic ratings or reviews are generated."
              columns={[
                {
                  key: "alias",
                  header: "Tester & Release",
                  render: (f) => (
                    <div className="gt-stack-xs">
                      <strong>{f.participant_alias}</strong>
                      <span className="gt-mono gt-small gt-muted">{f.version_label || f.release_id || "—"}</span>
                    </div>
                  )
                },
                {
                  key: "severity",
                  header: "Severity / Category",
                  render: (f) => (
                    <div className="gt-row">
                      <StatusChip
                        status={f.severity}
                        label={formatStatusLabel(f.severity)}
                        tone={getOpsStatusTone(f.severity)}
                      />
                      <span className="gt-small">{formatStatusLabel(f.category)}</span>
                    </div>
                  )
                },
                {
                  key: "body",
                  header: "Feedback Content",
                  render: (f) => <span className="ops-message-body">{f.body}</span>
                },
                {
                  key: "status",
                  header: "Status",
                  render: (f) => (
                    <StatusChip status={f.status} label={formatStatusLabel(f.status)} tone={getOpsStatusTone(f.status)} />
                  )
                },
                {
                  key: "actions",
                  header: "Audited Actions",
                  render: (f) => (
                    <div className="ops-toolbar-group">
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={f.status === "resolved"}
                        onClick={() => setFeedbackAction({ item: f, nextStatus: "resolved" })}
                      >
                        Resolve
                      </Button>
                      <Button
                        variant="destructive"
                        size="sm"
                        disabled={f.status === "redacted"}
                        onClick={() => setFeedbackAction({ item: f, nextStatus: "redacted" })}
                      >
                        Redact
                      </Button>
                    </div>
                  )
                }
              ]}
            />
          </Card>
        ) : null}

        {activeTab === "qa_runs" ? (
          <Card title="Automated QA Runs" subtitle="Hardware telemetry with strict null vs observed zero preservation">
            <DataTable
              caption="Automated QA run records"
              rows={qaRuns}
              rowKey={(r) => r.id}
              emptyTitle="No automated QA runs recorded"
              emptyDescription="Automated hardware QA runs will appear here once completed by an approved registered device."
              columns={[
                { key: "id", header: "Run ID", render: (r) => <span className="gt-mono">{r.id}</span> },
                { key: "device", header: "Device", render: (r) => <span className="gt-mono">{r.device_id}</span> },
                {
                  key: "outcome",
                  header: "Outcome",
                  render: (r) => (
                    <StatusChip status={r.outcome} label={formatStatusLabel(r.outcome)} tone={getOpsStatusTone(r.outcome)} />
                  )
                },
                {
                  key: "evidence",
                  header: "Evidence",
                  render: (r) => (
                    <StatusChip
                      status={r.evidence_status}
                      label={formatStatusLabel(r.evidence_status)}
                      tone={getOpsStatusTone(r.evidence_status)}
                    />
                  )
                },
                { key: "ram", header: "RAM PSS", render: (r) => formatMeasuredMetric(r.ram_pss_mb, r.ram_status, "MB") },
                { key: "jank", header: "Jank", render: (r) => formatMeasuredMetric(r.jank_pct, r.jank_status, "%") },
                { key: "started", header: "Started UTC", render: (r) => formatTimestampUtc(r.started_at) }
              ]}
            />
          </Card>
        ) : null}

        {activeTab === "audit" ? (
          <Card title="Campaign Audit Logs" subtitle="Append-only security & operational events (redacted)">
            <DataTable
              caption="Paginated campaign audit logs"
              rows={auditLogs}
              rowKey={(a) => a.id}
              emptyTitle="No audit events recorded"
              emptyDescription="All sensitive actions generate append-only audit records here."
              pagination={{
                offset,
                limit: PAGE_SIZE,
                total: null,
                hasNext: auditLogs.length === PAGE_SIZE,
                onPrev: () => setOffset((prev) => Math.max(0, prev - PAGE_SIZE)),
                onNext: () => setOffset((prev) => prev + PAGE_SIZE)
              }}
              columns={[
                { key: "time", header: "Timestamp UTC", render: (a) => formatTimestampUtc(a.created_at) },
                { key: "event", header: "Event Type", render: (a) => <span className="gt-mono">{a.event_type}</span> },
                { key: "actor", header: "Actor", render: (a) => `${a.actor_type} (${a.user_id || "system"})` },
                {
                  key: "outcome",
                  header: "Outcome",
                  render: (a) => (
                    <StatusChip
                      status={a.outcome || "unknown"}
                      label={formatStatusLabel(a.outcome)}
                      tone={getOpsStatusTone(a.outcome)}
                    />
                  )
                },
                {
                  key: "inspect",
                  header: "Metadata",
                  render: (a) => (
                    <Button variant="secondary" size="sm" onClick={() => setInspectedAudit(a)}>
                      Inspect
                    </Button>
                  )
                }
              ]}
            />
          </Card>
        ) : null}

        {activeTab === "quarantine" ? (
          <Card title="Legacy Quarantine Records" subtitle="Anomalous legacy rows preserved read-only without deletion">
            <DataTable
              caption="Legacy quarantined records"
              rows={quarantineRows}
              rowKey={(q) => String(q.id)}
              emptyTitle="No quarantined records"
              emptyDescription="No legacy migration anomalies are associated with this view."
              columns={[
                { key: "table", header: "Source Table", render: (q) => <span className="gt-mono">{q.source_table}</span> },
                { key: "pk", header: "Source PK", render: (q) => <span className="gt-mono">{q.source_pk}</span> },
                { key: "code", header: "Anomaly Code", render: (q) => <span className="gt-mono">{q.anomaly_code}</span> },
                { key: "at", header: "Quarantined UTC", render: (q) => formatTimestampUtc(q.quarantined_at) },
                {
                  key: "view",
                  header: "Snapshot",
                  render: (q) => (
                    <Button variant="secondary" size="sm" onClick={() => setInspectedQuarantine(q)}>
                      View Redacted
                    </Button>
                  )
                }
              ]}
            />
          </Card>
        ) : null}

        <Drawer open={Boolean(inspectedAudit)} title="Redacted Audit Metadata" onClose={() => setInspectedAudit(null)}>
          {inspectedAudit ? (
            <div className="gt-stack-md">
              <dl className="ops-kv-list">
                <dt>Event Type</dt>
                <dd className="gt-mono">{inspectedAudit.event_type}</dd>
                <dt>Request ID</dt>
                <dd className="gt-mono">{inspectedAudit.request_id || "—"}</dd>
                <dt>Timestamp</dt>
                <dd>{formatTimestampUtc(inspectedAudit.created_at)}</dd>
              </dl>
              <pre className="ops-pre">
                <code>{formatRedactedMetadata(inspectedAudit.metadata_json)}</code>
              </pre>
            </div>
          ) : null}
        </Drawer>

        <Drawer
          open={Boolean(inspectedQuarantine)}
          title="Redacted Legacy Quarantine Snapshot"
          onClose={() => setInspectedQuarantine(null)}
        >
          {inspectedQuarantine ? (
            <pre className="ops-pre">
              <code>{formatRedactedMetadata(inspectedQuarantine.snapshot_redacted_json)}</code>
            </pre>
          ) : null}
        </Drawer>

        <StepUpActionModal
          open={Boolean(feedbackAction)}
          title={
            feedbackAction?.nextStatus === "redacted"
              ? "Redact Tester Feedback (Audited)"
              : "Mark Feedback Resolved (Audited)"
          }
          description="Updates feedback moderation status while appending an immutable audit trail entry."
          confirmLabel={feedbackAction?.nextStatus === "redacted" ? "Redact Content" : "Mark Resolved"}
          destructive={feedbackAction?.nextStatus === "redacted"}
          reasonLabel="Moderation / correction reason"
          reasonPlaceholder="e.g. Redacted incidental email address in tester note..."
          onClose={() => setFeedbackAction(null)}
          onConfirm={async ({ reason }) => {
            if (!feedbackAction) return;
            await apiClient.postAdminFeedbackOrEvidenceAction({
              action: "moderate_feedback",
              campaign_id: id,
              feedback_id: feedbackAction.item.id,
              status: feedbackAction.nextStatus,
              reason
            });
            setBanner({
              tone: "success",
              message: `Feedback item updated to '${feedbackAction.nextStatus}' with audit log.`
            });
            void queryClient.invalidateQueries({ queryKey: ["admin", user?.id, "activity", id] });
            void queryClient.invalidateQueries({ queryKey: ["admin", user?.id, "campaign", id] });
          }}
        />
      </div>
    </AdminShell>
  );
};
