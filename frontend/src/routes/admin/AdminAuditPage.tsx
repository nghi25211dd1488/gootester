import React, { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, RefreshCw } from "lucide-react";
import {
  AdminShell,
  AlertBanner,
  Button,
  Card,
  DataTable,
  Drawer,
  StatusChip,
  Tabs
} from "../../components";
import { apiClient } from "../../api/client";
import type { AuditLogItem, LegacyQuarantineItem } from "../../api/types";
import { formatTimestampUtc } from "../../design/tokens";
import { useAuth } from "../../hooks/useAuth";
import {
  OpsErrorState,
  OpsLoadingState,
  downloadRedactedCsv,
  formatRedactedMetadata,
  formatStatusLabel,
  getOpsStatusTone
} from "../../features/ops";

const PAGE_SIZE = 30;

export const AdminAuditPage: React.FC = () => {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState<"audit" | "quarantine">("audit");
  const [offset, setOffset] = useState(0);
  const [outcomeFilter, setOutcomeFilter] = useState("all");
  const [searchText, setSearchText] = useState("");
  const [selectedAudit, setSelectedAudit] = useState<AuditLogItem | null>(null);
  const [selectedQuarantine, setSelectedQuarantine] = useState<LegacyQuarantineItem | null>(null);

  const activityQuery = useQuery({
    queryKey: ["admin", user?.id, "activity", "global-audit", PAGE_SIZE, offset],
    queryFn: ({ signal }) => apiClient.getAdminActivity({ limit: PAGE_SIZE, offset }, signal),
    enabled: Boolean(user?.id),
    retry: 1
  });

  const auditLogs = activityQuery.data?.audit_logs ?? [];
  const quarantineRows = activityQuery.data?.legacy_quarantine ?? [];

  const filteredLogs = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return auditLogs.filter((log) => {
      if (outcomeFilter !== "all" && (log.outcome || "").toLowerCase() !== outcomeFilter) return false;
      if (
        q &&
        !log.event_type.toLowerCase().includes(q) &&
        !(log.actor_type || "").toLowerCase().includes(q) &&
        !(log.target_id || "").toLowerCase().includes(q) &&
        !(log.request_id || "").toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [auditLogs, outcomeFilter, searchText]);

  if (!user?.id || activityQuery.isLoading) {
    return (
      <AdminShell title="Security & Audit Logs" subtitle="Loading immutable audit trail...">
        <OpsLoadingState cards={2} lines={7} />
      </AdminShell>
    );
  }

  if (activityQuery.isError || !activityQuery.data) {
    return (
      <AdminShell title="Security & Audit Logs">
        <OpsErrorState error={activityQuery.error} onRetry={() => void activityQuery.refetch()} />
      </AdminShell>
    );
  }

  const handleExportRedacted = () => {
    downloadRedactedCsv(
      `gootester-security-audit-${new Date().toISOString().slice(0, 10)}.csv`,
      ["Timestamp UTC", "Event Type", "Actor Type", "User ID", "Target ID", "Outcome", "Request ID", "Redacted Metadata"],
      filteredLogs.map((l) => [
        l.created_at,
        l.event_type,
        l.actor_type,
        l.user_id ?? "",
        l.target_id ?? "",
        l.outcome ?? "",
        l.request_id ?? "",
        formatRedactedMetadata(l.metadata_json)
      ])
    );
  };

  return (
    <AdminShell
      title="Security & Audit Logs"
      subtitle={`Append-only immutable audit trail & legacy quarantine · Updated ${formatTimestampUtc(activityQuery.data.as_of)}`}
      actions={
        <div className="ops-toolbar-group">
          <Button variant="secondary" size="sm" disabled={filteredLogs.length === 0} onClick={handleExportRedacted}>
            <Download size={15} aria-hidden="true" />
            Export Redacted CSV
          </Button>
          <Button variant="secondary" size="sm" onClick={() => void activityQuery.refetch()}>
            <RefreshCw size={15} aria-hidden="true" />
            Refresh
          </Button>
        </div>
      }
    >
      <div className="ops-page">
        <AlertBanner
          tone="info"
          title="Append-only immutability & XSS-safe redaction"
          message="Audit logs cannot be deleted or modified. All metadata payloads are redacted for tokens/secrets/emails and rendered strictly as inert plain text."
        />

        <Tabs
          ariaLabel="Audit log sections"
          activeId={activeTab}
          onSelect={(id) => setActiveTab(id as "audit" | "quarantine")}
          tabs={[
            { id: "audit", label: "Security Audit Trail", badge: auditLogs.length },
            { id: "quarantine", label: "Legacy Quarantine", badge: quarantineRows.length }
          ]}
        />

        {activeTab === "audit" ? (
          <>
            <div className="ops-toolbar">
              <div className="ops-toolbar-group">
                <label htmlFor="audit-outcome-filter" className="gt-small">
                  Outcome
                </label>
                <select
                  id="audit-outcome-filter"
                  className="ops-select ops-select-compact"
                  value={outcomeFilter}
                  onChange={(e) => setOutcomeFilter(e.target.value)}
                >
                  <option value="all">All outcomes</option>
                  <option value="success">Success</option>
                  <option value="denied">Denied</option>
                  <option value="error">Error</option>
                </select>
              </div>

              <div className="ops-search-wrap">
                <label htmlFor="audit-search-input" className="gt-sr-only">
                  Search audit events by event type, actor, target, or request ID
                </label>
                <input
                  id="audit-search-input"
                  type="search"
                  className="ops-input"
                  placeholder="Search event, actor, target, or request ID..."
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                />
              </div>
            </div>

            <Card padding="sm">
              <DataTable
                caption="Append-only security and operational audit events"
                rows={filteredLogs}
                rowKey={(l) => l.id}
                emptyTitle="No matching audit events"
                emptyDescription="Adjust filters or search terms to locate security audit records."
                pagination={{
                  offset,
                  limit: PAGE_SIZE,
                  total: null,
                  hasNext: auditLogs.length === PAGE_SIZE,
                  onPrev: () => setOffset((p) => Math.max(0, p - PAGE_SIZE)),
                  onNext: () => setOffset((p) => p + PAGE_SIZE)
                }}
                columns={[
                  { key: "time", header: "Timestamp UTC", render: (l) => formatTimestampUtc(l.created_at) },
                  { key: "event", header: "Event Type", render: (l) => <span className="gt-mono">{l.event_type}</span> },
                  {
                    key: "actor",
                    header: "Actor",
                    render: (l) => (
                      <div className="gt-stack-xs">
                        <span>{formatStatusLabel(l.actor_type)}</span>
                        {l.user_id ? <span className="gt-mono gt-small gt-muted">{l.user_id}</span> : null}
                      </div>
                    )
                  },
                  { key: "target", header: "Target", render: (l) => <span className="gt-mono">{l.target_id || "—"}</span> },
                  {
                    key: "outcome",
                    header: "Outcome",
                    render: (l) => (
                      <StatusChip
                        status={l.outcome || "unknown"}
                        label={formatStatusLabel(l.outcome)}
                        tone={getOpsStatusTone(l.outcome)}
                      />
                    )
                  },
                  { key: "req", header: "Request ID", render: (l) => <span className="gt-mono">{l.request_id || "—"}</span> },
                  {
                    key: "meta",
                    header: "Details",
                    render: (l) => (
                      <Button variant="secondary" size="sm" onClick={() => setSelectedAudit(l)}>
                        Inspect
                      </Button>
                    )
                  }
                ]}
              />
            </Card>
          </>
        ) : (
          <Card
            title="Legacy Migration Quarantine"
            subtitle="Historical anomalies quarantined during non-destructive V12 migration (preserved read-only)"
          >
            <DataTable
              caption="Quarantined legacy database rows"
              rows={quarantineRows}
              rowKey={(q) => String(q.id)}
              emptyTitle="No legacy quarantine items"
              emptyDescription="No anomalous legacy rows are present in quarantine."
              columns={[
                { key: "table", header: "Source Table", render: (q) => <span className="gt-mono">{q.source_table}</span> },
                { key: "pk", header: "Source PK", render: (q) => <span className="gt-mono">{q.source_pk}</span> },
                { key: "code", header: "Anomaly Code", render: (q) => <span className="gt-mono">{q.anomaly_code}</span> },
                { key: "time", header: "Quarantined UTC", render: (q) => formatTimestampUtc(q.quarantined_at) },
                {
                  key: "inspect",
                  header: "Snapshot",
                  render: (q) => (
                    <Button variant="secondary" size="sm" onClick={() => setSelectedQuarantine(q)}>
                      Inspect Redacted
                    </Button>
                  )
                }
              ]}
            />
          </Card>
        )}

        <Drawer open={Boolean(selectedAudit)} title="Audit Event Details (Redacted)" onClose={() => setSelectedAudit(null)}>
          {selectedAudit ? (
            <div className="gt-stack-md">
              <dl className="ops-kv-list">
                <dt>Event ID</dt>
                <dd className="gt-mono">{selectedAudit.id}</dd>
                <dt>Event Type</dt>
                <dd className="gt-mono">{selectedAudit.event_type}</dd>
                <dt>Actor</dt>
                <dd>
                  {selectedAudit.actor_type} ({selectedAudit.user_id || "system"})
                </dd>
                <dt>Target</dt>
                <dd className="gt-mono">{selectedAudit.target_id || "—"}</dd>
                <dt>Outcome</dt>
                <dd>{formatStatusLabel(selectedAudit.outcome)}</dd>
                <dt>Request ID</dt>
                <dd className="gt-mono">{selectedAudit.request_id || "—"}</dd>
                <dt>Timestamp UTC</dt>
                <dd>{formatTimestampUtc(selectedAudit.created_at)}</dd>
              </dl>
              <h3 className="gt-card-title">Redacted Metadata (Plain Text)</h3>
              <pre className="ops-pre">
                <code>{formatRedactedMetadata(selectedAudit.metadata_json)}</code>
              </pre>
            </div>
          ) : null}
        </Drawer>

        <Drawer
          open={Boolean(selectedQuarantine)}
          title="Quarantined Record Snapshot (Redacted)"
          onClose={() => setSelectedQuarantine(null)}
        >
          {selectedQuarantine ? (
            <div className="gt-stack-md">
              <dl className="ops-kv-list">
                <dt>Source Table</dt>
                <dd className="gt-mono">{selectedQuarantine.source_table}</dd>
                <dt>Source PK</dt>
                <dd className="gt-mono">{selectedQuarantine.source_pk}</dd>
                <dt>Anomaly Code</dt>
                <dd className="gt-mono">{selectedQuarantine.anomaly_code}</dd>
              </dl>
              <pre className="ops-pre">
                <code>{formatRedactedMetadata(selectedQuarantine.snapshot_redacted_json)}</code>
              </pre>
            </div>
          ) : null}
        </Drawer>
      </div>
    </AdminShell>
  );
};
