import React, { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Download, Flag, Printer } from "lucide-react";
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
import { ApiClientError, type Evidence } from "../../api/types";
import { formatTimestampUtc } from "../../design/tokens";
import { CampaignSubNav } from "../../features/customer/CampaignSubNav";
import { VisualEvidenceGallery } from "../../features/customer/VisualEvidenceGallery";
import { useCampaignDetail } from "../../features/customer/hooks";
import "../../features/customer/customer.css";

export const CustomerReportPage: React.FC = () => {
  const { id: campaignId } = useParams<{ id: string }>();
  const detailQuery = useCampaignDetail(campaignId);
  const detail = detailQuery.data;
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  const handleExportRedactedJson = () => {
    if (!detail) return;
    try {
      // Strictly PII-free, traceable export derived only from authorized DTO fields
      const redactedPayload = {
        schema: "gootester.redacted_testing_report.v12b",
        exported_at_utc: new Date().toISOString(),
        as_of_utc: detail.as_of,
        app: {
          app_name: detail.campaign.app_name,
          app_package: detail.campaign.app_package,
          tier: detail.campaign.tier,
          provenance: detail.campaign.provenance
        },
        observed_window: detail.honest_report_draft.observed_window,
        releases_covered: detail.honest_report_draft.releases_covered,
        human_testing_summary: {
          line: detail.honest_report_draft.human_summary_line,
          target_testers: detail.human_testing.target_testers,
          assigned_count: detail.human_testing.assigned_count,
          confirmed_opt_in_count: detail.human_testing.confirmed_opt_in_count,
          active_participation_count: detail.human_testing.active_participation_count,
          observed_days: detail.human_testing.observed_days,
          google_reported_consecutive_days: detail.human_testing.google_reported_consecutive_days,
          google_status_source: detail.human_testing.google_status_source,
          confidence: detail.human_testing.confidence,
          gaps: detail.human_testing.gaps
        },
        automated_qa_summary_separate: {
          line: detail.honest_report_draft.qa_summary_line,
          run_count: detail.qa_summary.run_count,
          passed_count: detail.qa_summary.passed_count,
          failed_count: detail.qa_summary.failed_count,
          inconclusive_count: detail.qa_summary.inconclusive_count,
          measured_ram_mb: detail.qa_summary.ram_status === "measured" ? detail.qa_summary.measured_ram_mb : null,
          ram_status: detail.qa_summary.ram_status,
          measured_jank_pct: detail.qa_summary.jank_status === "measured" ? detail.qa_summary.measured_jank_pct : null,
          jank_status: detail.qa_summary.jank_status
        },
        limitations: detail.honest_report_draft.limitations,
        missing_evidence: detail.honest_report_draft.missing_evidence,
        disclaimer: detail.honest_report_draft.disclaimer,
        evidence_lineage: detail.evidence_rows.map((e) => ({
          id: e.id,
          type: e.type,
          provenance: e.provenance,
          verification_state: e.verification_state,
          release_id: e.release_id,
          observed_at: e.observed_at,
          subject_alias: e.subject_alias
        }))
      };
      const blob = new Blob([JSON.stringify(redactedPayload, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `gootester-report-${detail.campaign.app_package}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setExportNotice("Redacted JSON report downloaded (pseudonymous participant refs only; zero raw PII).");
    } catch {
      setExportNotice("Could not generate JSON export in this browser. Use Print instead.");
    }
  };

  return (
    <CustomerShell
      title="Testing evidence report"
      subtitle="Every claim below traces directly to observed server evidence — missing measurements stay explicitly unmeasured."
      breadcrumbs={[
        { label: "My Apps", href: "/app" },
        {
          label: detail?.campaign.app_name || "Campaign",
          href: campaignId ? `/app/campaigns/${encodeURIComponent(campaignId)}` : "/app"
        },
        { label: "Report" }
      ]}
      actions={
        detail ? (
          <div className="gt-row">
            <Button variant="secondary" onClick={handleExportRedactedJson}>
              <Download size={15} aria-hidden="true" />
              <span>Export redacted JSON</span>
            </Button>
            <Button variant="secondary" onClick={() => window.print()}>
              <Printer size={15} aria-hidden="true" />
              <span>Print</span>
            </Button>
          </div>
        ) : undefined
      }
    >
      {detailQuery.isLoading ? (
        <Card><Skeleton lines={6} /></Card>
      ) : detailQuery.isError || !detail ? (
        <AlertBanner
          tone="error"
          title="Could not load testing report"
          message={
            detailQuery.error instanceof ApiClientError
              ? detailQuery.error.message
              : "Testing report could not be loaded."
          }
          requestId={detailQuery.error instanceof ApiClientError ? detailQuery.error.requestId : undefined}
        />
      ) : (
        <div className="gt-stack-lg">
          <CampaignSubNav detail={detail} activeTab="report" />

          {exportNotice ? <AlertBanner tone="info" message={exportNotice} /> : null}

          <Card
            title="Evidence summary"
            subtitle={`Report snapshot as of ${formatTimestampUtc(detail.as_of)}`}
          >
            <div className="gt-stack-md">
              <dl className="gt-meta-list">
                <div>
                  <dt>Observed window</dt>
                  <dd>{detail.honest_report_draft.observed_window || "Not started / Unknown"}</dd>
                </div>
                <div>
                  <dt>Releases covered</dt>
                  <dd>
                    {detail.honest_report_draft.releases_covered.length > 0
                      ? detail.honest_report_draft.releases_covered.join(", ")
                      : "None recorded"}
                  </dd>
                </div>
                <div>
                  <dt>Human testing summary</dt>
                  <dd>{detail.honest_report_draft.human_summary_line}</dd>
                </div>
                <div>
                  <dt>Automated QA summary (separate)</dt>
                  <dd>{detail.honest_report_draft.qa_summary_line}</dd>
                </div>
              </dl>

              {detail.honest_report_draft.missing_evidence.length > 0 ? (
                <AlertBanner
                  tone="warning"
                  title="Missing or incomplete evidence"
                  message={detail.honest_report_draft.missing_evidence.join(" · ")}
                />
              ) : null}

              {detail.honest_report_draft.limitations.length > 0 ? (
                <Card muted padding="sm" title="Declared limitations">
                  <ul className="gt-feature-list">
                    {detail.honest_report_draft.limitations.map((lim) => (
                      <li key={lim}>{lim}</li>
                    ))}
                  </ul>
                </Card>
              ) : null}

              <p className="gt-small gt-muted gt-m-0">{detail.honest_report_draft.disclaimer}</p>
            </div>
          </Card>

          <Card
            title="Traceable evidence rows"
            subtitle="Every row shows its provenance and verification state."
          >
            <DataTable<Evidence>
              caption="Evidence lineage table"
              rows={detail.evidence_rows}
              rowKey={(row) => row.id}
              emptyTitle="No evidence rows recorded yet"
              emptyDescription="Once setup checks, human enrollments, feedback, or QA runs occur, each immutable observation appears here."
              columns={[
                {
                  key: "id",
                  header: "Evidence ID",
                  render: (row) => <span className="gt-mono">{row.id}</span>
                },
                {
                  key: "type",
                  header: "Type",
                  render: (row) => row.type.replace(/_/g, " ")
                },
                {
                  key: "verification_state",
                  header: "State",
                  render: (row) => <StatusChip status={row.verification_state} />
                },
                {
                  key: "provenance",
                  header: "Provenance",
                  render: (row) => <ProvenanceBadge provenance={row.provenance} />
                },
                {
                  key: "observed_at",
                  header: "Observed (UTC)",
                  render: (row) => formatTimestampUtc(row.observed_at)
                },
                {
                  key: "subject_alias",
                  header: "Alias / Detail",
                  render: (row) => row.subject_alias || row.summary || "—"
                }
              ]}
            />
          </Card>

          {/* PHYSICAL P780 VISUAL SCREENSHOT GALLERY (V12-F F-01) */}
          <VisualEvidenceGallery campaignId={campaignId} />

          <div className="gt-row-between">
            <Link
              to={`/app/support?campaign_id=${encodeURIComponent(detail.campaign.id)}&category=testing`}
              className="gt-cta-link gt-cta-secondary"
            >
              <Flag size={15} aria-hidden="true" />
              <span>Report a data or evidence discrepancy</span>
            </Link>
            <Link
              to={`/app/campaigns/${encodeURIComponent(detail.campaign.id)}/production`}
              className="gt-cta-link gt-cta-primary"
            >
              Continue to Production Access kit
            </Link>
          </div>
        </div>
      )}
    </CustomerShell>
  );
};
