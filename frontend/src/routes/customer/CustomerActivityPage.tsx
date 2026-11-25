import React, { useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { CheckCircle2, Clock, HelpCircle, MinusCircle, XCircle } from "lucide-react";
import {
  AlertBanner,
  Button,
  Card,
  CustomerShell,
  DataTable,
  ProvenanceBadge,
  Skeleton,
  StatusChip
} from "../../components";
import { ApiClientError, type Evidence, type QaRunItem } from "../../api/types";
import { formatMeasuredMetric, formatTimestampUtc, safeExternalHref } from "../../design/tokens";
import { CampaignSubNav } from "../../features/customer/CampaignSubNav";
import { VisualEvidenceGallery } from "../../features/customer/VisualEvidenceGallery";
import { useCampaignDetail } from "../../features/customer/hooks";
import "../../features/customer/customer.css";

const PAGE_SIZE = 10;

function dayStateIcon(state: string) {
  switch (state) {
    case "observed":
      return <CheckCircle2 size={15} className="gt-pill-icon" aria-hidden="true" />;
    case "partial":
      return <Clock size={15} aria-hidden="true" />;
    case "missed":
      return <XCircle size={15} className="gt-icon-danger" aria-hidden="true" />;
    case "pending":
      return <MinusCircle size={15} aria-hidden="true" />;
    default:
      return <HelpCircle size={15} aria-hidden="true" />;
  }
}

export const CustomerActivityPage: React.FC = () => {
  const { id: campaignId } = useParams<{ id: string }>();
  const detailQuery = useCampaignDetail(campaignId);
  const detail = detailQuery.data;

  const [selectedDayIdx, setSelectedDayIdx] = useState<number | null>(null);
  const [releaseFilter, setReleaseFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [pageOffset, setPageOffset] = useState(0);

  const dayCalendar = detail?.day_calendar ?? [];
  const selectedDay =
    selectedDayIdx !== null
      ? dayCalendar.find((d) => d.day_index === selectedDayIdx) ?? null
      : dayCalendar[0] ?? null;

  const filteredEvidence = useMemo(() => {
    const rows = detail?.evidence_rows ?? [];
    return rows.filter((row) => {
      if (releaseFilter !== "all" && (row.release_id || "none") !== releaseFilter) return false;
      if (typeFilter !== "all" && row.type !== typeFilter) return false;
      return true;
    });
  }, [detail?.evidence_rows, releaseFilter, typeFilter]);

  const pagedEvidence = filteredEvidence.slice(pageOffset, pageOffset + PAGE_SIZE);

  return (
    <CustomerShell
      title="Activity & check-ins"
      subtitle="Observed daily evidence timeline kept strictly separate from automated hardware QA runs and legacy records."
      breadcrumbs={[
        { label: "My Apps", href: "/app" },
        {
          label: detail?.campaign.app_name || "Campaign",
          href: campaignId ? `/app/campaigns/${encodeURIComponent(campaignId)}` : "/app"
        },
        { label: "Activity" }
      ]}
    >
      {detailQuery.isLoading ? (
        <Card><Skeleton lines={6} /></Card>
      ) : detailQuery.isError || !detail ? (
        <AlertBanner
          tone="error"
          title="Could not load activity timeline"
          message={
            detailQuery.error instanceof ApiClientError
              ? detailQuery.error.message
              : "Activity records could not be loaded."
          }
          requestId={detailQuery.error instanceof ApiClientError ? detailQuery.error.requestId : undefined}
        />
      ) : (
        <div className="gt-stack-lg">
          <CampaignSubNav detail={detail} activeTab="activity" />

          {/* SERVICE WINDOW DAY CALENDAR */}
          <Card
            title="Observed service window calendar (UTC)"
            subtitle="Tiles turn observed ONLY when recorded evidence exists — never automatically from calendar time passing."
          >
            {dayCalendar.length === 0 ? (
              <p className="gt-small gt-muted gt-m-0">
                No service window days scheduled yet. The calendar starts after setup review and actual recruitment start.
              </p>
            ) : (
              <div className="gt-stack-md">
                <ol className="gt-day-grid" aria-label="Service window daily observation grid">
                  {dayCalendar.map((day) => {
                    const isSelected = selectedDay?.day_index === day.day_index;
                    return (
                      <li key={day.day_index}>
                        <button
                          type="button"
                          className={`gt-day-tile gt-day-${day.state}`}
                          aria-pressed={isSelected}
                          aria-label={`Day ${day.day_index}, ${day.date_utc}, status ${day.state}`}
                          onClick={() => setSelectedDayIdx(day.day_index)}
                        >
                          <span className="gt-day-num">D{day.day_index}</span>
                          {dayStateIcon(day.state)}
                          <span className="gt-day-state-text">{day.state}</span>
                        </button>
                      </li>
                    );
                  })}
                </ol>

                {selectedDay ? (
                  <Card muted padding="sm" title={`Day ${selectedDay.day_index} detail (${selectedDay.date_utc} UTC)`}>
                    <dl className="gt-meta-list">
                      <div>
                        <dt>Observed status</dt>
                        <dd><StatusChip status={selectedDay.state} /></dd>
                      </div>
                      <div>
                        <dt>Source</dt>
                        <dd>{selectedDay.source}</dd>
                      </div>
                      <div>
                        <dt>Human check-ins</dt>
                        <dd>
                          {selectedDay.human_checkins_count === null
                            ? "— / Not measured (unknown ≠ 0)"
                            : `${selectedDay.human_checkins_count} observed`}
                        </dd>
                      </div>
                      <div>
                        <dt>Automated QA runs</dt>
                        <dd>
                          {selectedDay.qa_runs_count === null
                            ? "— / Not measured"
                            : `${selectedDay.qa_runs_count} runs`}
                        </dd>
                      </div>
                    </dl>
                  </Card>
                ) : null}
              </div>
            )}
          </Card>

          {/* EVIDENCE TIMELINE */}
          <Card
            title="Verified evidence & event timeline"
            subtitle="Append-only observations with provenance and release linkage."
          >
            <div className="gt-stack-md">
              <div className="gt-row">
                <div>
                  <label htmlFor="activity-type-filter" className="gt-small gt-label-block">
                    Event type
                  </label>
                  <select
                    id="activity-type-filter"
                    className="gt-select"
                    value={typeFilter}
                    onChange={(e) => {
                      setTypeFilter(e.target.value);
                      setPageOffset(0);
                    }}
                  >
                    <option value="all">All event types</option>
                    <option value="human_enrollment">Human enrollment</option>
                    <option value="human_checkin">Human check-in</option>
                    <option value="qa_run">Automated QA run</option>
                    <option value="setup_preflight">Setup preflight</option>
                    <option value="google_decision">Google decision</option>
                    <option value="legacy_checkin">Legacy unverified</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="activity-release-filter" className="gt-small gt-label-block">
                    Release version
                  </label>
                  <select
                    id="activity-release-filter"
                    className="gt-select"
                    value={releaseFilter}
                    onChange={(e) => {
                      setReleaseFilter(e.target.value);
                      setPageOffset(0);
                    }}
                  >
                    <option value="all">All releases</option>
                    {detail.releases.map((r) => (
                      <option key={r.id} value={r.id}>
                        v{r.version_name} ({r.version_code})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <DataTable<Evidence>
                caption="Campaign evidence events"
                rows={pagedEvidence}
                rowKey={(row) => row.id}
                emptyTitle="No evidence events match these filters"
                emptyDescription="Recorded human enrollments, check-ins, preflight checks, and automated QA runs will appear here as they happen."
                columns={[
                  {
                    key: "observed_at",
                    header: "Observed (UTC)",
                    render: (row) => formatTimestampUtc(row.observed_at)
                  },
                  {
                    key: "type",
                    header: "Event type",
                    render: (row) => row.type.replace(/_/g, " ")
                  },
                  {
                    key: "verification_state",
                    header: "Verification",
                    render: (row) => <StatusChip status={row.verification_state} />
                  },
                  {
                    key: "provenance",
                    header: "Provenance",
                    render: (row) => <ProvenanceBadge provenance={row.provenance} />
                  },
                  {
                    key: "subject_alias",
                    header: "Subject / Artifact",
                    render: (row) => {
                      const safeArtifact = safeExternalHref(row.artifact_access);
                      return (
                        <div className="gt-stack-xs">
                          <span>{row.subject_alias || row.summary || "—"}</span>
                          {safeArtifact ? (
                            <a href={safeArtifact} target="_blank" rel="noopener noreferrer" className="gt-small">
                              Inspect authorized artifact
                            </a>
                          ) : null}
                        </div>
                      );
                    }
                  }
                ]}
                pagination={
                  filteredEvidence.length > PAGE_SIZE
                    ? {
                        offset: pageOffset,
                        limit: PAGE_SIZE,
                        total: filteredEvidence.length,
                        hasNext: pageOffset + PAGE_SIZE < filteredEvidence.length,
                        onPrev: () => setPageOffset((p) => Math.max(0, p - PAGE_SIZE)),
                        onNext: () => setPageOffset((p) => p + PAGE_SIZE)
                      }
                    : undefined
                }
              />
            </div>
          </Card>

          {/* SEPARATE AUTOMATED QA RUNS TABLE */}
          <Card
            title="Automated hardware QA runs (separate from human testing)"
            subtitle="Each run records observed package/version and strictly distinguishes Not measured from 0."
          >
            <DataTable<QaRunItem>
              caption="Automated QA runs"
              rows={detail.qa_runs}
              rowKey={(row) => row.id}
              emptyTitle="No automated QA runs recorded"
              emptyDescription="Supplemental hardware QA diagnostics are optional and tracked separately from human closed testers."
              columns={[
                {
                  key: "started_at",
                  header: "Started (UTC)",
                  render: (row) => formatTimestampUtc(row.started_at)
                },
                {
                  key: "observed_version",
                  header: "Observed release",
                  render: (row) =>
                    row.observed_version_name
                      ? <span className="gt-mono">{row.observed_version_name} ({row.observed_version_code ?? "?"})</span>
                      : "— / Not observed"
                },
                {
                  key: "outcome",
                  header: "Outcome",
                  render: (row) => <StatusChip status={row.outcome} />
                },
                {
                  key: "evidence_status",
                  header: "Evidence",
                  render: (row) => (
                    <div className="gt-stack-xs">
                      <StatusChip status={row.evidence_status} />
                      {row.rejection_reason ? <span className="gt-small gt-muted">{row.rejection_reason}</span> : null}
                    </div>
                  )
                },
                {
                  key: "metrics",
                  header: "Measured vitals",
                  render: (row) => (
                    <div className="gt-small">
                      <div>RAM: {formatMeasuredMetric(row.ram_pss_mb, row.ram_status, "MB")}</div>
                      <div>Jank: {formatMeasuredMetric(row.jank_pct, row.jank_status, "%")}</div>
                      <div>Crashes: {row.crash_status === "measured" ? String(row.crash_count ?? 0) : "— / Not measured"}</div>
                    </div>
                  )
                }
              ]}
            />
          </Card>

          {/* PHYSICAL P780 VISUAL SCREENSHOT GALLERY (V12-F F-01) */}
          <VisualEvidenceGallery campaignId={campaignId} />

          {/* LEGACY UNVERIFIED RECORDS */}
          {detail.legacy_records.length > 0 ? (
            <Card
              muted
              title="Legacy · Unverified historical records"
              subtitle="Preserved read-only for audit transparency; excluded from V12 verified counts."
            >
              <div className="gt-table-region" role="region" aria-label="Legacy unverified records" tabIndex={0}>
                <table className="gt-table">
                  <caption className="gt-sr-only">Legacy unverified records</caption>
                  <thead>
                    <tr>
                      <th scope="col">Day #</th>
                      <th scope="col">Recorded Date</th>
                      <th scope="col">Original Status</th>
                      <th scope="col">Provenance</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detail.legacy_records.map((rec, i) => (
                      <tr key={`${rec.date_str}-${i}`}>
                        <td>{rec.day_number}</td>
                        <td className="gt-mono">{rec.date_str}</td>
                        <td>{rec.original_status}</td>
                        <td><ProvenanceBadge provenance={rec.provenance || "legacy_unverified"} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="gt-mt-sm">
                <Button variant="ghost" size="sm" onClick={() => setTypeFilter("legacy_checkin")}>
                  Filter timeline to legacy records
                </Button>
              </div>
            </Card>
          ) : null}
        </div>
      )}
    </CustomerShell>
  );
};
