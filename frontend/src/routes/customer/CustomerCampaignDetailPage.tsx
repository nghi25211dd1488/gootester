import React from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowRight, Cpu, RefreshCw, Users } from "lucide-react";
import {
  AlertBanner,
  Button,
  Card,
  CustomerShell,
  DualCounterCard,
  ProvenanceBadge,
  Skeleton,
  StatusChip,
  StepTracker,
  TruthfulMetric
} from "../../components";
import { ApiClientError } from "../../api/types";
import {
  formatMeasuredMetric,
  formatTimestampUtc,
  safeLocalNextPath
} from "../../design/tokens";
import { CampaignSubNav } from "../../features/customer/CampaignSubNav";
import { JourneyStepper } from "../../features/customer/JourneyStepper";
import { isPaymentVerified, useCampaignDetail } from "../../features/customer/hooks";
import { getCampaignJourneyState, getHumanStatus } from "../../lib/statusLabels";
import "../../features/customer/customer.css";

export const CustomerCampaignDetailPage: React.FC = () => {
  const { id: campaignId } = useParams<{ id: string }>();
  const detailQuery = useCampaignDetail(campaignId);
  const detail = detailQuery.data;
  const campaign = detail?.campaign;

  const nextActionHref = campaign
    ? safeLocalNextPath(campaign.next_action?.href, `/app/campaigns/${encodeURIComponent(campaign.id)}/setup`)
    : "/app";

  return (
    <CustomerShell
      title={campaign?.app_name || "Campaign overview"}
      subtitle={campaign ? `Package ${campaign.app_package} · Truthful evidence overview` : "Loading campaign details..."}
      breadcrumbs={[
        { label: "My Apps", href: "/app" },
        { label: campaign?.app_name || "Campaign" }
      ]}
      actions={
        campaign?.next_action ? (
          <Link to={nextActionHref} className="gt-cta-link gt-cta-primary">
            <span>{campaign.next_action.label}</span>
            <ArrowRight size={16} aria-hidden="true" />
          </Link>
        ) : undefined
      }
    >
      {detailQuery.isLoading ? (
        <div className="gt-stack-md">
          <Card><Skeleton lines={5} /></Card>
          <Card><Skeleton lines={6} /></Card>
        </div>
      ) : detailQuery.isError || !detail || !campaign ? (
        <AlertBanner
          tone="error"
          title="Could not load campaign details"
          message={
            detailQuery.error instanceof ApiClientError
              ? detailQuery.error.message
              : "This campaign could not be loaded or is outside your account."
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
        (() => {
          const journey = getCampaignJourneyState(campaign);
          const ctaHref = safeLocalNextPath(campaign.next_action?.href, journey.primaryCtaHref);
          const ctaLabel = campaign.next_action?.label || journey.primaryCtaLabel;
          return (
        <div className="gt-stack-lg">
          <CampaignSubNav detail={detail} activeTab="overview" />

          <JourneyStepper
            currentStep={journey.step}
            completedUpTo={journey.segmentsCompleted}
            campaignId={campaign.id}
          />

          {/* NEXT ACTION REQUIRED CARD */}
          <section className="gt-next-action-card" aria-label="Next action required">
            <div className="gt-stack-xs">
              <strong className="gt-small">Next Action · {journey.stepTitle}</strong>
              <p className="gt-m-0">{journey.summary}</p>
            </div>
            <Link to={ctaHref} className="gt-cta-link gt-cta-primary">
              <span>{ctaLabel}</span>
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </section>

          {/* EVIDENCE GAPS ALERT */}
          {detail.human_testing.gaps.length > 0 ? (
            <AlertBanner
              tone="warning"
              title="Evidence gaps or attention items detected"
              message={detail.human_testing.gaps.join(" · ")}
              action={
                <Link
                  to={`/app/support?campaign_id=${encodeURIComponent(campaign.id)}&category=testing`}
                  className="gt-cta-link gt-cta-secondary"
                >
                  Contact support
                </Link>
              }
            />
          ) : null}

          {/* DUAL COUNTER 1: ASSIGNED CAPACITY VS CONFIRMED HUMAN OPT-INS */}
          <DualCounterCard
            title="Human closed testing coverage (strictly separated)"
            subtitle="Assigned slots, confirmed human opt-ins, and active participation are independent quantities."
            leftLabel="Assigned human capacity"
            leftValue={detail.human_testing.assigned_count}
            leftDenominator={detail.human_testing.target_testers}
            leftSource="Roster assignment (not confirmed opt-in)"
            rightLabel="Confirmed human opt-ins"
            rightValue={detail.human_testing.confirmed_opt_in_count}
            rightDenominator={detail.human_testing.target_testers}
            rightSource={`Confidence: ${detail.human_testing.confidence} · Active participation: ${detail.human_testing.active_participation_count ?? "Not measured"}`}
            footnote="1 consented person = at most 1 count. Opt-out breaks a tester's continuous interval; replacement testers begin at Day 0 and never inherit prior days."
          />

          {/* DUAL COUNTER 2: SERVICE CLOCK VS GOOGLE PLAY COUNTER */}
          <DualCounterCard
            title="Service window clock vs. Google Play consecutive days"
            subtitle="GOOtester's observed service days start after setup readiness and actual recruitment start — never at checkout."
            leftLabel="Observed service days"
            leftValue={detail.human_testing.observed_days}
            leftDenominator={detail.human_testing.service_target_days}
            leftSource={`Local observed evidence · as of ${formatTimestampUtc(detail.human_testing.as_of)}`}
            rightLabel="Google Play reported consecutive days"
            rightValue={detail.human_testing.google_reported_consecutive_days}
            rightDenominator={14}
            rightSource={
              detail.human_testing.google_status_source
                ? `Source: ${detail.human_testing.google_status_source}`
                : "Not reported yet (check Play Console directly)"
            }
            footnote={
              detail.human_testing.estimated_end_date
                ? `Estimated service window end (conditional, not Google's official timer): ${detail.human_testing.estimated_end_date}. Google exclusively controls Production Access eligibility.`
                : "No estimated end date is shown while testing start or observations are pending."
            }
          />

          <div className="gt-grid-2">
            {/* MILESTONE CHECKLIST */}
            <Card
              title="Campaign milestones"
              subtitle="Derived strictly from authoritative server states."
            >
              <StepTracker
                orientation="vertical"
                ariaLabel="Campaign progress milestones"
                steps={[
                  {
                    id: "register",
                    label: "Application registered",
                    description: campaign.app_package,
                    status: "complete"
                  },
                  {
                    id: "payment",
                    label: "One-time payment or authorized entitlement",
                    description: detail.entitlement
                      ? `${detail.entitlement.source_type === "admin_waiver" ? "Activated via Promo / Waiver" : "Verified Dodo payment"} · ${getHumanStatus(detail.entitlement.status).label}`
                      : `Payment: ${getHumanStatus(campaign.payment_state).label}`,
                    status: isPaymentVerified(campaign.payment_state)
                      ? "complete"
                      : campaign.payment_state === "pending" || campaign.payment_state === "awaiting_payment"
                        ? "current"
                        : "blocked",
                    href: isPaymentVerified(campaign.payment_state)
                      ? undefined
                      : `/app/campaigns/${encodeURIComponent(campaign.id)}/checkout`
                  },
                  {
                    id: "setup",
                    label: "Google Play Closed testing setup",
                    description: `${getHumanStatus(campaign.setup_state).label} · Ops review: ${getHumanStatus(detail.setup.admin_review_state).label}`,
                    status:
                      campaign.setup_state === "ready_for_recruitment"
                        ? "complete"
                        : campaign.setup_state === "review_required"
                          ? "blocked"
                          : isPaymentVerified(campaign.payment_state)
                            ? "current"
                            : "pending",
                    href: `/app/campaigns/${encodeURIComponent(campaign.id)}/setup`
                  },
                  {
                    id: "human",
                    label: "Human closed testing & evidence",
                    description: getHumanStatus(campaign.human_testing_state).label,
                    status:
                      campaign.human_testing_state === "completed" ||
                      campaign.human_testing_state === "service_window_ended"
                        ? "complete"
                        : campaign.human_testing_state === "insufficient" ||
                            campaign.human_testing_state === "evidence_missing"
                          ? "blocked"
                          : campaign.human_testing_state === "recruiting" ||
                              campaign.human_testing_state === "opt_in_pending" ||
                              campaign.human_testing_state === "ongoing"
                            ? "current"
                            : "pending",
                    href: `/app/campaigns/${encodeURIComponent(campaign.id)}/testers`
                  },
                  {
                    id: "production",
                    label: "Production Access preparation & Google outcome",
                    description: detail.latest_google_decision
                      ? `${getHumanStatus(detail.latest_google_decision.decision_state).label} (${getHumanStatus(detail.latest_google_decision.source).label})`
                      : "Google decision: Not reported yet",
                    status:
                      detail.latest_google_decision?.decision_state === "reported_approved" ||
                      detail.latest_google_decision?.decision_state === "verified_outcome"
                        ? "complete"
                        : detail.latest_google_decision?.decision_state === "reported_rejected"
                          ? "blocked"
                          : campaign.service_state === "ready_for_play_apply"
                            ? "current"
                            : "pending",
                    href: `/app/campaigns/${encodeURIComponent(campaign.id)}/production`
                  }
                ]}
              />
            </Card>

            {/* SEPARATE AUTOMATED HARDWARE QA PANEL (Collapsible Technical Diagnostics) */}
            <details className="gt-disclosure" open>
              <summary className="gt-disclosure__summary">
                <span>Automated Device QA (Supplemental)</span>
                <StatusChip status={detail.qa_summary.last_run_state} />
              </summary>
              <div className="gt-disclosure__body gt-stack-md">
                <div className="gt-row-between">
                  <p className="gt-small gt-muted gt-m-0">
                    Optional technical crash/stability diagnostics — NEVER counted as human closed testers.
                  </p>
                  <Link
                    to={`/app/campaigns/${encodeURIComponent(campaign.id)}/activity`}
                    className="gt-small"
                  >
                    View QA runs
                  </Link>
                </div>

                <div className="gt-row">
                  <Cpu size={16} aria-hidden="true" />
                  <span className="gt-small gt-muted">
                    Runs: {detail.qa_summary.run_count ?? "Not measured"} ({detail.qa_summary.passed_count} passed ·{" "}
                    {detail.qa_summary.failed_count} failed · {detail.qa_summary.inconclusive_count} inconclusive)
                  </span>
                </div>

                <div className="gt-grid-2">
                  <TruthfulMetric
                    label="Observed RAM PSS"
                    value={
                      detail.qa_summary.ram_status === "measured"
                        ? detail.qa_summary.measured_ram_mb
                        : null
                    }
                    status={detail.qa_summary.ram_status}
                    unit="MB"
                    hint={formatMeasuredMetric(detail.qa_summary.measured_ram_mb, detail.qa_summary.ram_status, "MB")}
                  />
                  <TruthfulMetric
                    label="Observed Frame Jank"
                    value={
                      detail.qa_summary.jank_status === "measured"
                        ? detail.qa_summary.measured_jank_pct
                        : null
                    }
                    status={detail.qa_summary.jank_status}
                    unit="%"
                    hint={formatMeasuredMetric(detail.qa_summary.measured_jank_pct, detail.qa_summary.jank_status, "%")}
                  />
                  <TruthfulMetric
                    label="Observed Crashes"
                    value={
                      detail.qa_summary.crash_status === "measured"
                        ? detail.qa_summary.observed_crashes
                        : null
                    }
                    status={detail.qa_summary.crash_status}
                    hint={
                      detail.qa_summary.crash_status === "measured"
                        ? "Measured during QA run"
                        : "Not measured (unknown ≠ 0)"
                    }
                  />
                  <TruthfulMetric
                    label="Observed ANRs"
                    value={
                      detail.qa_summary.anr_status === "measured"
                        ? detail.qa_summary.observed_anrs
                        : null
                    }
                    status={detail.qa_summary.anr_status}
                    hint={
                      detail.qa_summary.anr_status === "measured"
                        ? "Measured during QA run"
                        : "Not measured (unknown ≠ 0)"
                    }
                  />
                </div>

                <p className="gt-small gt-muted gt-m-0">
                  Coverage: {detail.qa_summary.measurement_coverage || "No automated runs recorded"} · Source:{" "}
                  {detail.qa_summary.source} · Updated {formatTimestampUtc(detail.qa_summary.as_of)}
                </p>
              </div>
            </details>
          </div>

          {/* IMMUTABLE RELEASE VERSIONS (Collapsible Technical Details) */}
          <details className="gt-disclosure">
            <summary className="gt-disclosure__summary">
              <span>Immutable release versions ({detail.releases.length})</span>
              <span className="gt-small gt-muted">Technical version lineage</span>
            </summary>
            <div className="gt-disclosure__body gt-stack-md">
              <div className="gt-row-between">
                <p className="gt-small gt-muted gt-m-0">
                  Historical QA runs and tester feedback stay bound to the exact release version observed.
                </p>
                <Link to="/app/integrations" className="gt-small">
                  Optional CI release API
                </Link>
              </div>
              {detail.releases.length === 0 ? (
                <p className="gt-small gt-muted gt-m-0">
                  No release versions registered yet. Releases are added when you update app metadata or trigger optional CI release registration.
                </p>
              ) : (
                <div className="gt-table-region" role="region" aria-label="Registered releases" tabIndex={0}>
                  <table className="gt-table">
                    <caption className="gt-sr-only">Immutable app release versions</caption>
                    <thead>
                      <tr>
                        <th scope="col">Version Name</th>
                        <th scope="col">Version Code</th>
                        <th scope="col">Package ID</th>
                        <th scope="col">Origin</th>
                        <th scope="col">Recorded (UTC)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {detail.releases.map((rel) => (
                        <tr key={rel.id}>
                          <td className="gt-mono">{rel.version_name}</td>
                          <td className="gt-mono">{rel.version_code}</td>
                          <td className="gt-mono">{rel.app_package}</td>
                          <td><ProvenanceBadge provenance={rel.source_origin} /></td>
                          <td>{formatTimestampUtc(rel.created_at)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </details>

          <div className="gt-row">
            <Link to={`/app/campaigns/${encodeURIComponent(campaign.id)}/testers`} className="gt-cta-link gt-cta-secondary">
              <Users size={16} aria-hidden="true" />
              <span>View human testers</span>
            </Link>
            <Link to={`/app/campaigns/${encodeURIComponent(campaign.id)}/report`} className="gt-cta-link gt-cta-secondary">
              Open testing report
            </Link>
            <Link to={`/app/campaigns/${encodeURIComponent(campaign.id)}/production`} className="gt-cta-link gt-cta-primary">
              Production Access kit
            </Link>
          </div>
        </div>
          );
        })()
      )}
    </CustomerShell>
  );
};
