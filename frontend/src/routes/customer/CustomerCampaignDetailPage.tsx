import React from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowRight, RefreshCw } from "lucide-react";
import {
  AlertBanner,
  Button,
  Card,
  CustomerShell,
  Skeleton
} from "../../components";
import { ApiClientError } from "../../api/types";
import { formatTimestampUtc, safeLocalNextPath } from "../../design/tokens";
import { CampaignSubNav } from "../../features/customer/CampaignSubNav";
import { useCampaignDetail } from "../../features/customer/hooks";
import { getHumanStatus } from "../../lib/statusLabels";
import "../../features/customer/customer.css";

/**
 * S09 — App Overview (/app/campaigns/:id)
 * - ZERO JourneyStepper, ZERO RAM/jank/ANR telemetry, ZERO 8-tab clutter (UX-009, UX-019..022)
 * - Single Testing progress module using authoritative snapshot service_target_days (14 or 21, never hardcoded)
 * - Shows Waiting for setup / Waiting for testing team whenever service_clock.started_at is null (UX-020)
 * - Separate single line for Google Play status (never equated to service clock)
 * - Single Next step card with one primary CTA or plain "No action needed right now"
 */
export const CustomerCampaignDetailPage: React.FC = () => {
  const { id: campaignId } = useParams<{ id: string }>();
  const detailQuery = useCampaignDetail(campaignId);
  const detail = detailQuery.data;
  const campaign = detail?.campaign;

  return (
    <CustomerShell
      title={campaign?.app_name || "App overview"}
      subtitle={campaign ? `${campaign.tier.charAt(0).toUpperCase() + campaign.tier.slice(1)} plan` : "Loading app details..."}
      breadcrumbs={[
        { label: "Overview", href: "/app" },
        { label: "My apps", href: "/app/apps" },
        { label: campaign?.app_name || "App" }
      ]}
    >
      {detailQuery.isLoading ? (
        <div className="gt-stack-md">
          <Card><Skeleton lines={4} /></Card>
          <Card><Skeleton lines={4} /></Card>
        </div>
      ) : detailQuery.isError || !detail || !campaign ? (
        <AlertBanner
          tone="error"
          title="Could not load app details"
          message={
            detailQuery.error instanceof ApiClientError
              ? detailQuery.error.message
              : "This app could not be loaded or is outside your account."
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
          const targetDays = detail.human_testing.service_target_days || detail.entitlement?.duration_days || 14;
          const clockStarted = Boolean(detail.human_testing.service_clock?.started_at);
          const elapsedDays = clockStarted ? detail.human_testing.observed_days : null;
          const googleDecision = detail.latest_google_decision;
          const latestEvent = detail.evidence_rows?.[0] ?? null;

          const isBlockedCapacity =
            campaign.delivery_state === "blocked_capacity" ||
            campaign.status === "awaiting_device_capacity";
          const isReviewHold =
            campaign.service_state === "review_hold" ||
            campaign.payment_state === "disputed" ||
            campaign.payment_state === "review_required" ||
            campaign.payment_state === "refunded";
          const isPaused = campaign.service_state === "paused";
          const needsSetup =
            campaign.service_state === "setup_incomplete" ||
            campaign.setup_state === "missing" ||
            campaign.setup_state === "review_required";
          const isCompleted = campaign.service_state === "completed" || campaign.service_state === "ready_for_play_apply";
          const needsPayment = campaign.service_state === "awaiting_payment";

          let nextTitle = "No action needed right now";
          let nextBody = "Keep your closed testing track active in Google Play Console. We'll notify you if anything needs your attention.";
          let nextCta: { label: string; href: string } | null = null;

          if (isReviewHold) {
            nextTitle = "Billing or setup review in progress";
            nextBody = "Your campaign is currently held pending billing, refund, or setup review. Check Billing or contact support.";
            nextCta = { label: "Contact support", href: `/app/support?campaign_id=${encodeURIComponent(campaign.id)}&category=billing` };
          } else if (isBlockedCapacity) {
            nextTitle = "Capacity coordination in progress";
            nextBody =
              "Our operations team is coordinating tester and hardware capacity for your campaign before starting your service window. Contact support if you have timeline or region questions.";
            nextCta = {
              label: "Contact support",
              href: `/app/support?campaign_id=${encodeURIComponent(campaign.id)}&category=testing`
            };
          } else if (needsPayment) {
            nextTitle = "Plan activation needed";
            nextBody = "Purchase a testing plan or connect an existing plan to activate this draft app.";
            nextCta = {
              label: campaign.next_action?.label || "Choose a plan",
              href: safeLocalNextPath(campaign.next_action?.href, "/app/plans")
            };
          } else if (needsSetup) {
            nextTitle = "Finish Play Console setup";
            nextBody = "Add our testing Google Group and submit your closed testing opt-in link so our team can review access.";
            nextCta = { label: "Complete setup", href: `/app/campaigns/${encodeURIComponent(campaign.id)}/setup` };
          } else if (isPaused) {
            nextTitle = "Testing paused";
            nextBody = "Testing is paused. Check details in Test results or contact support for assistance.";
            nextCta = { label: "Contact support", href: `/app/support?campaign_id=${encodeURIComponent(campaign.id)}&category=testing` };
          } else if (isCompleted) {
            nextTitle = "Results ready";
            nextBody = "Review your evidence report and check your Google Play Console eligibility independently.";
            nextCta = { label: "View test results", href: `/app/campaigns/${encodeURIComponent(campaign.id)}/results` };
          }

          return (
            <div className="gt-stack-lg">
              <CampaignSubNav detail={detail} activeTab="overview" />

              {isReviewHold ? (
                <AlertBanner
                  tone="warning"
                  title="Action held pending review"
                  message="Testing progression is paused while billing, refund, or setup review is open. Existing records remain preserved."
                />
              ) : null}

              {isBlockedCapacity ? (
                <AlertBanner
                  tone="warning"
                  title="Capacity coordination underway"
                  message="Your plan is active, and our operations team is actively coordinating additional tester/device capacity for your campaign. Your service window clock has not started yet."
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

              <div className="gt-grid-2">
                {/* Single primary progress module */}
                <Card title="Testing progress">
                  <div className="gt-stack-md">
                    {clockStarted && elapsedDays !== null ? (
                      <>
                        <div>
                          <span className="gt-plan-price">Day {elapsedDays}</span>{" "}
                          <span className="gt-muted">of {targetDays}</span>
                        </div>
                        <div
                          className="gt-day-segments"
                          role="progressbar"
                          aria-label={`Service window progress: Day ${elapsedDays} of ${targetDays}`}
                          aria-valuemin={0}
                          aria-valuemax={targetDays}
                          aria-valuenow={elapsedDays}
                        >
                          {Array.from({ length: targetDays }, (_, idx) => (
                            <span
                              key={idx}
                              className={`gt-day-segment ${idx < elapsedDays ? "gt-day-segment--on" : ""}`}
                            />
                          ))}
                        </div>
                        <p className="gt-small gt-muted gt-m-0">
                          {isPaused
                            ? "Testing is paused."
                            : isCompleted
                              ? "Service testing window completed."
                              : "Your service window is running."}
                        </p>
                      </>
                    ) : (
                      <div className="gt-stack-xs">
                        <strong className="gt-card-title">
                          {needsSetup
                            ? "Waiting for setup"
                            : needsPayment
                              ? "Waiting for plan"
                              : isPaused
                                ? "Testing paused"
                                : "Waiting for testing team"}
                        </strong>
                        <p className="gt-small gt-muted gt-m-0">
                          {targetDays}-day service window starts only after Play Console setup is reviewed and testing begins (never at purchase).
                        </p>
                      </div>
                    )}

                    <p className="gt-subtle-box gt-small gt-muted gt-m-0">
                      <strong>Google Play status:</strong>{" "}
                      {googleDecision
                        ? `${getHumanStatus(googleDecision.decision_state).label}${
                            googleDecision.google_reported_consecutive_days != null
                              ? ` (${googleDecision.google_reported_consecutive_days} days reported)`
                              : ""
                          }`
                        : "Not reported yet (check Play Console directly). Service progress is separate from Google Play eligibility."}
                    </p>
                  </div>
                </Card>

                {/* Latest update */}
                <Card title="Latest update">
                  <div className="gt-stack-md">
                    {latestEvent ? (
                      <div className="gt-stack-xs">
                        <strong>{latestEvent.summary || latestEvent.type.replace(/_/g, " ")}</strong>
                        <p className="gt-small gt-muted gt-m-0">
                          {formatTimestampUtc(latestEvent.observed_at)} · {latestEvent.provenance.replace(/_/g, " ")}
                        </p>
                      </div>
                    ) : (
                      <div className="gt-stack-xs">
                        <strong>No testing activity recorded yet</strong>
                        <p className="gt-small gt-muted gt-m-0">
                          Verified human observations and automated QA summaries will appear here once recorded.
                        </p>
                      </div>
                    )}

                    <div>
                      <Link
                        to={`/app/campaigns/${encodeURIComponent(campaign.id)}/results`}
                        className="gt-cta-link gt-cta-secondary"
                      >
                        View test results
                      </Link>
                    </div>
                  </div>
                </Card>
              </div>

              {/* Single contextual Next step card */}
              <Card title="Your next step">
                <div className="gt-row-between">
                  <div className="gt-stack-xs">
                    <strong>{nextTitle}</strong>
                    <p className="gt-small gt-muted gt-m-0">{nextBody}</p>
                  </div>
                  {nextCta ? (
                    <Link to={nextCta.href} className="gt-cta-link gt-cta-primary">
                      <span>{nextCta.label}</span>
                      <ArrowRight size={16} aria-hidden="true" />
                    </Link>
                  ) : (
                    <Link
                      to={`/app/campaigns/${encodeURIComponent(campaign.id)}/setup`}
                      className="gt-small"
                    >
                      View setup guide
                    </Link>
                  )}
                </div>
              </Card>
            </div>
          );
        })()
      )}
    </CustomerShell>
  );
};
