import React, { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Download, RefreshCw } from "lucide-react";
import {
  AlertBanner,
  Button,
  Card,
  CustomerShell,
  ProvenanceBadge,
  Skeleton,
  StatusChip,
  TruthfulMetric
} from "../../components";
import { apiClient } from "../../api/client";
import { ApiClientError } from "../../api/types";
import { formatMeasuredMetric, formatTimestampUtc } from "../../design/tokens";
import { CampaignSubNav } from "../../features/customer/CampaignSubNav";
import { VisualEvidenceGallery } from "../../features/customer/VisualEvidenceGallery";
import { useCampaignDetail } from "../../features/customer/hooks";
import { getHumanStatus } from "../../lib/statusLabels";
import "../../features/customer/customer.css";

interface CustomerCampaignResultsPageProps {
  initialSection?: "summary" | "testers" | "activity" | "feedback" | "report";
}

/**
 * S10 — Test Results (/app/campaigns/:id/results)
 * Consolidates human participation, automated QA, tester feedback, activity timeline,
 * honest evidence report, and Google Play outcome inside ONE tab (UX-022, UX-023, REG-005).
 * Strictly separates human testing from automated device QA and unknown (null) from 0.
 */
export const CustomerCampaignResultsPage: React.FC<CustomerCampaignResultsPageProps> = ({
  initialSection = "summary"
}) => {
  const { id: campaignId } = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  const detailQuery = useCampaignDetail(campaignId);
  const detail = detailQuery.data;
  const campaign = detail?.campaign;

  const [updatingFbId, setUpdatingFbId] = useState<string | null>(null);
  const [fbError, setFbError] = useState<string | null>(null);

  const handleFeedbackAction = async (feedbackId: string, status: "acknowledged" | "resolved") => {
    if (!campaign) return;
    setUpdatingFbId(feedbackId);
    setFbError(null);
    try {
      await apiClient.updateFeedbackStatus(campaign.id, { feedback_id: feedbackId, status });
      await queryClient.invalidateQueries({ queryKey: ["customer"] });
    } catch (err) {
      setFbError(err instanceof ApiClientError ? err.message : "Could not update feedback status.");
    } finally {
      setUpdatingFbId(null);
    }
  };

  const handleDownloadReport = () => {
    if (!detail || !campaign) return;
    const draft = detail.honest_report_draft;
    const lines = [
      `# GOOtester Evidence Report — ${campaign.app_name} (${campaign.app_package})`,
      `Generated as of: ${detail.as_of}`,
      ``,
      `## Observed Service Window`,
      draft.observed_window,
      ``,
      `## Human Closed Testing`,
      draft.human_summary_line,
      ``,
      `## Automated Device QA (Supplemental — Not Human Testers)`,
      draft.qa_summary_line,
      ``,
      `## Limitations & Disclaimer`,
      ...draft.limitations.map((l) => `- ${l}`),
      draft.disclaimer
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${campaign.app_package}-evidence-report.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <CustomerShell
      title="Test results"
      subtitle={campaign ? `${campaign.app_name} · Verified observations and evidence` : "Loading test results..."}
      breadcrumbs={[
        { label: "Overview", href: "/app" },
        { label: "My apps", href: "/app/apps" },
        { label: campaign?.app_name || "App", href: campaignId ? `/app/campaigns/${encodeURIComponent(campaignId)}` : "/app/apps" },
        { label: "Test results" }
      ]}
    >
      {detailQuery.isLoading ? (
        <Card><Skeleton lines={6} /></Card>
      ) : detailQuery.isError || !detail || !campaign ? (
        <AlertBanner
          tone="error"
          title="Could not load test results"
          message={
            detailQuery.error instanceof ApiClientError
              ? detailQuery.error.message
              : "Unable to load results right now."
          }
          requestId={detailQuery.error instanceof ApiClientError ? detailQuery.error.requestId : undefined}
          action={
            <Button variant="secondary" onClick={() => void detailQuery.refetch()}>
              <RefreshCw size={15} aria-hidden="true" />
              <span>Retry</span>
            </Button>
          }
        />
      ) : (
        <div className="gt-stack-lg">
          <CampaignSubNav detail={detail} activeTab="results" />

          {initialSection !== "summary" ? (
            <p className="gt-small gt-muted gt-m-0">
              Showing section: <strong>{initialSection}</strong> (all testing results are now organized in one view).
            </p>
          ) : null}

          {/* 1. Human tester participation (strictly separate from automated QA) */}
          <section id="testers" aria-labelledby="results-human-heading">
            <Card
              title="Tester participation"
              subtitle="Human closed testing participation is tracked separately from automated device QA."
            >
              <div className="gt-stack-md">
                <div className="gt-grid-3">
                  <TruthfulMetric
                    label="Assigned human slots"
                    value={detail.human_testing.assigned_count}
                    unit={`/ ${detail.human_testing.target_testers}`}
                  />
                  <TruthfulMetric
                    label="Confirmed human opt-ins"
                    value={detail.human_testing.confirmed_opt_in_count}
                    unit={`/ ${detail.human_testing.target_testers}`}
                  />
                  <TruthfulMetric
                    label="Observed service days"
                    value={detail.human_testing.observed_days}
                    unit={`/ ${detail.human_testing.service_target_days}d`}
                  />
                </div>
                {detail.human_enrollments.length === 0 ? (
                  <p className="gt-small gt-muted gt-m-0">
                    Not yet verified. Consented human tester participation records will appear here once recorded.
                  </p>
                ) : (
                  <div className="gt-stack-xs">
                    {detail.human_enrollments.slice(0, 20).map((h) => (
                      <div key={h.id} className="gt-subtle-box gt-row-between">
                        <div>
                          <strong className="gt-small">{h.participant_ref}</strong>
                          <span className="gt-small gt-muted"> · {formatTimestampUtc(h.recorded_at)}</span>
                        </div>
                        <div className="gt-row">
                          <ProvenanceBadge provenance={h.provenance} />
                          <StatusChip status={h.enrollment_status} />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </Card>
          </section>

          {/* 2. Automated QA (Supplemental — never counted as human testers; null != 0) */}
          <section id="qa" aria-labelledby="results-qa-heading">
            <Card
              title="Automated QA (Supplemental)"
              subtitle="Automated device stability checks are independent from human testers. Unmeasured values remain unknown rather than zero."
            >
              <div className="gt-stack-md">
                <p className="gt-small gt-muted gt-m-0">{detail.qa_summary.measurement_coverage}</p>
                <details className="gt-disclosure">
                  <summary className="gt-disclosure__summary">Technical details &amp; measured vitals</summary>
                  <div className="gt-disclosure__body gt-grid-2">
                    <TruthfulMetric
                      label="Measured RAM (PSS)"
                      value={detail.qa_summary.measured_ram_mb}
                      unit="MB"
                      status={detail.qa_summary.ram_status}
                      hint={formatMeasuredMetric(detail.qa_summary.measured_ram_mb, detail.qa_summary.ram_status, "MB")}
                    />
                    <TruthfulMetric
                      label="Measured jank"
                      value={detail.qa_summary.measured_jank_pct}
                      unit="%"
                      status={detail.qa_summary.jank_status}
                      hint={formatMeasuredMetric(detail.qa_summary.measured_jank_pct, detail.qa_summary.jank_status, "%")}
                    />
                    <TruthfulMetric
                      label="Observed crashes"
                      value={detail.qa_summary.observed_crashes}
                      status={detail.qa_summary.crash_status}
                    />
                    <TruthfulMetric
                      label="Observed ANRs"
                      value={detail.qa_summary.observed_anrs}
                      status={detail.qa_summary.anr_status}
                    />
                  </div>
                </details>
              </div>
            </Card>
          </section>

          {/* 2b. Physical P780 Visual Screenshot Evidence Gallery (V12-F WP-F2) */}
          <section id="screenshots" aria-label="Physical P780 visual screenshots">
            <VisualEvidenceGallery campaignId={campaign.id} />
          </section>

          {/* 3. Feedback & issues */}
          <section id="feedback" aria-labelledby="results-feedback-heading">
            <Card title={`Tester feedback (${detail.feedback.length})`}>
              <div className="gt-stack-sm">
                {fbError ? <AlertBanner tone="error" message={fbError} /> : null}
                {detail.feedback.length === 0 ? (
                  <p className="gt-small gt-muted gt-m-0">
                    No attributable human tester feedback recorded yet.
                  </p>
                ) : (
                  detail.feedback.map((item) => (
                    <div key={item.id} className="gt-subtle-box gt-stack-xs">
                      <div className="gt-row-between">
                        <div className="gt-row">
                          <strong className="gt-small">{item.participant_alias}</strong>
                          <StatusChip status={item.severity} />
                          <StatusChip status={item.status} />
                        </div>
                        <span className="gt-small gt-muted">{formatTimestampUtc(item.observed_at)}</span>
                      </div>
                      <p className="gt-small gt-m-0">{item.body}</p>
                      {item.status !== "redacted" && item.status !== "resolved" ? (
                        <div className="gt-row">
                          {item.status === "open" ? (
                            <Button
                              variant="secondary"
                              size="sm"
                              disabled={updatingFbId === item.id}
                              onClick={() => void handleFeedbackAction(item.id, "acknowledged")}
                            >
                              Acknowledge
                            </Button>
                          ) : null}
                          <Button
                            variant="secondary"
                            size="sm"
                            disabled={updatingFbId === item.id}
                            onClick={() => void handleFeedbackAction(item.id, "resolved")}
                          >
                            Mark fixed
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  ))
                )}
              </div>
            </Card>
          </section>

          {/* 4. Chronological Activity & Evidence Report */}
          <section id="report" aria-labelledby="results-report-heading">
            <Card
              title="Evidence report &amp; Google Play outcome"
              subtitle="Review actual evidence before applying in Google Play Console. Google Play makes all Production Access decisions independently."
              actions={
                <Button variant="secondary" size="sm" onClick={handleDownloadReport}>
                  <Download size={15} aria-hidden="true" />
                  <span>Download report</span>
                </Button>
              }
            >
              <div className="gt-stack-md">
                <p className="gt-small gt-m-0">
                  <strong>Google Play outcome:</strong>{" "}
                  {detail.latest_google_decision
                    ? getHumanStatus(detail.latest_google_decision.decision_state).label
                    : "Not confirmed. Review your Play Console independently."}
                </p>

                {(detail.honest_report_draft?.missing_evidence?.length ?? 0) > 0 ? (
                  <AlertBanner
                    tone="info"
                    title="Missing evidence notes"
                    message={detail.honest_report_draft.missing_evidence.join(" · ")}
                  />
                ) : null}

                <div className="gt-row">
                  <Link
                    to={`/app/campaigns/${encodeURIComponent(campaign.id)}/production`}
                    className="gt-cta-link gt-cta-secondary"
                  >
                    Production Access guidance &amp; Google outcome
                  </Link>
                </div>

                {(detail.evidence_rows?.length ?? 0) > 0 ? (
                  <details className="gt-disclosure" open={initialSection === "activity"}>
                    <summary className="gt-disclosure__summary">
                      Chronological activity ({detail.evidence_rows.length})
                    </summary>
                    <div className="gt-disclosure__body gt-stack-xs">
                      {detail.evidence_rows.slice(0, 30).map((ev) => (
                        <div key={ev.id} className="gt-row-between gt-small">
                          <span>{ev.summary || ev.type}</span>
                          <span className="gt-muted">{formatTimestampUtc(ev.observed_at)}</span>
                        </div>
                      ))}
                    </div>
                  </details>
                ) : null}
              </div>
            </Card>
          </section>
        </div>
      )}
    </CustomerShell>
  );
};
