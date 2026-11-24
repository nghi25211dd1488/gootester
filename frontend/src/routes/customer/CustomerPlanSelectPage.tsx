import React, { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowRight, CheckCircle2, Lock } from "lucide-react";
import {
  AlertBanner,
  Button,
  Card,
  CustomerShell,
  Skeleton,
  StatusChip,
  StepTracker
} from "../../components";
import { apiClient } from "../../api/client";
import { ApiClientError, type PlanTier } from "../../api/types";
import { TIER_DESCRIPTIONS } from "../../content/copy";
import { formatMoneyMinor } from "../../design/tokens";
import {
  extractPricingTiers,
  isPaymentVerified,
  useCampaignDetail,
  usePublicSummary
} from "../../features/customer/hooks";
import "../../features/customer/customer.css";

export const CustomerPlanSelectPage: React.FC = () => {
  const { id: campaignId } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const detailQuery = useCampaignDetail(campaignId);
  const summaryQuery = usePublicSummary();
  const tiers = extractPricingTiers(summaryQuery.data);

  const campaign = detailQuery.data?.campaign;
  const alreadyPaid = isPaymentVerified(campaign?.payment_state);

  const [selectedTier, setSelectedTier] = useState<PlanTier>("standard");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<{ message: string; requestId?: string } | null>(null);

  useEffect(() => {
    if (campaign?.tier) {
      setSelectedTier(campaign.tier);
    }
  }, [campaign?.tier]);

  const activePlan = tiers.find((t) => t.tier === selectedTier) ?? null;

  const handleProceed = async () => {
    if (!campaign || alreadyPaid || !activePlan || !activePlan.available) return;
    setError(null);
    setSaving(true);
    try {
      if (campaign.tier !== selectedTier) {
        await apiClient.createOrUpdateCampaign({
          id: campaign.id,
          app_name: campaign.app_name,
          app_package: campaign.app_package,
          plan_tier: selectedTier
        });
        await queryClient.invalidateQueries({ queryKey: ["customer"] });
      }
      navigate(`/app/campaigns/${encodeURIComponent(campaign.id)}/checkout`);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError({ message: err.message, requestId: err.requestId });
      } else {
        setError({ message: "Could not save your selected plan. Please retry." });
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <CustomerShell
      title="Select your per-app plan"
      subtitle="Step 2 of 4 — Server-verified USD pricing and real tester availability."
      breadcrumbs={[
        { label: "My Apps", href: "/app" },
        { label: campaign?.app_name || "Campaign", href: campaignId ? `/app/campaigns/${encodeURIComponent(campaignId)}` : "/app" },
        { label: "Select Plan" }
      ]}
    >
      <div className="gt-stack-lg">
        <StepTracker
          ariaLabel="Campaign onboarding steps"
          steps={[
            { id: "details", label: "1. App details", status: "complete" },
            { id: "plan", label: "2. Select plan", status: alreadyPaid ? "complete" : "current" },
            { id: "checkout", label: "3. Payment", status: alreadyPaid ? "complete" : "pending" },
            { id: "setup", label: "4. Play Console setup", status: alreadyPaid ? "current" : "pending" }
          ]}
        />

        {detailQuery.isLoading || summaryQuery.isLoading ? (
          <Card><Skeleton lines={6} /></Card>
        ) : detailQuery.isError || !campaign ? (
          <AlertBanner
            tone="error"
            title="Campaign not available"
            message={
              detailQuery.error instanceof ApiClientError
                ? detailQuery.error.message
                : "Could not load this campaign."
            }
            requestId={detailQuery.error instanceof ApiClientError ? detailQuery.error.requestId : undefined}
            action={<Link to="/app" className="gt-cta-link gt-cta-secondary">Back to My Apps</Link>}
          />
        ) : alreadyPaid ? (
          <Card title="Plan locked after verified entitlement">
            <div className="gt-stack-md">
              <AlertBanner
                tone="success"
                title="Payment or authorized entitlement confirmed"
                message={`This campaign (${campaign.app_name}) already has a confirmed ${campaign.tier.toUpperCase()} entitlement. Paid entitlements cannot be changed from the UI.`}
              />
              <div className="gt-row">
                <Lock size={16} aria-hidden="true" />
                <span className="gt-small gt-muted">
                  Need a plan adjustment or support? Contact our support desk.
                </span>
              </div>
              <div className="gt-row">
                <Link
                  to={`/app/campaigns/${encodeURIComponent(campaign.id)}/setup`}
                  className="gt-cta-link gt-cta-primary"
                >
                  Continue to Play Console setup
                </Link>
                <Link
                  to={`/app/campaigns/${encodeURIComponent(campaign.id)}`}
                  className="gt-cta-link gt-cta-secondary"
                >
                  Open Campaign Overview
                </Link>
              </div>
            </div>
          </Card>
        ) : (
          <div className="gt-split-layout">
            <div className="gt-stack-md">
              {summaryQuery.isError || tiers.length === 0 ? (
                <AlertBanner
                  tone="error"
                  title="Server pricing unavailable"
                  message="We cannot proceed to checkout without verified live pricing and tester capacity from the server."
                  action={
                    <Button variant="secondary" onClick={() => void summaryQuery.refetch()}>
                      Retry loading plans
                    </Button>
                  }
                />
              ) : null}

              {error ? (
                <AlertBanner tone="error" message={error.message} requestId={error.requestId} />
              ) : null}

              <div className="gt-grid-3">
                {tiers.map((plan) => {
                  const desc = TIER_DESCRIPTIONS[plan.tier];
                  const isSelected = selectedTier === plan.tier;
                  return (
                    <article
                      key={plan.tier}
                      className={`gt-plan-card ${isSelected ? "gt-plan-card-selected" : ""}`}
                    >
                      <div className="gt-stack-sm">
                        <div className="gt-row-between">
                          <h2 className="gt-card-title">{plan.name}</h2>
                          <StatusChip
                            status={plan.available ? "available" : "unavailable"}
                            label={plan.available ? desc.badge : "Capacity full"}
                            tone={plan.available ? "lime" : "neutral"}
                          />
                        </div>
                        <div>
                          <span className="gt-plan-price">
                            {formatMoneyMinor(plan.amount_cents, plan.currency)}
                          </span>{" "}
                          <span className="gt-plan-unit">{plan.currency}</span>
                        </div>
                        <p className="gt-small gt-muted">{desc.subtitle}</p>
                        <ul className="gt-feature-list">
                          {desc
                            .highlights(plan.testers_target, plan.duration_days, plan.buffer_days)
                            .map((bullet) => (
                              <li key={bullet}>
                                <CheckCircle2 size={15} className="gt-pill-icon" aria-hidden="true" />
                                <span>{bullet}</span>
                              </li>
                            ))}
                        </ul>
                      </div>

                      <div className="gt-stack-xs">
                        <Button
                          variant={isSelected ? "primary" : "secondary"}
                          fullWidth
                          disabled={!plan.available}
                          aria-pressed={isSelected}
                          onClick={() => setSelectedTier(plan.tier)}
                        >
                          {!plan.available
                            ? "Capacity unavailable"
                            : isSelected
                              ? `Selected: ${plan.name}`
                              : `Choose ${plan.name}`}
                        </Button>
                        {!plan.available && plan.availability_note ? (
                          <p className="gt-small gt-muted">{plan.availability_note}</p>
                        ) : null}
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>

            <aside className="gt-sticky-panel" aria-label="Order summary">
              <Card title="Order summary" subtitle={campaign.app_name}>
                <div className="gt-stack-md">
                  <div className="gt-small gt-mono gt-muted">{campaign.app_package}</div>
                  {activePlan ? (
                    <dl className="gt-meta-list">
                      <div>
                        <dt>Selected plan</dt>
                        <dd>{activePlan.name}</dd>
                      </div>
                      <div>
                        <dt>One-time total</dt>
                        <dd>{formatMoneyMinor(activePlan.amount_cents, activePlan.currency)} {activePlan.currency}</dd>
                      </div>
                      <div>
                        <dt>Target humans</dt>
                        <dd>{activePlan.testers_target} testers</dd>
                      </div>
                      <div>
                        <dt>Service window</dt>
                        <dd>
                          {activePlan.duration_days}d{activePlan.buffer_days > 0 ? ` + ${activePlan.buffer_days}d buffer` : ""}
                        </dd>
                      </div>
                    </dl>
                  ) : (
                    <p className="gt-small gt-muted">Select an available plan to continue.</p>
                  )}

                  <p className="gt-small gt-muted gt-m-0">
                    Price is authoritative from the server. Applicable taxes are computed at Dodo Payments checkout.{" "}
                    <Link to="/legal/terms">Terms</Link> · <Link to="/legal/refunds">Retest &amp; Refund Policy</Link>.
                  </p>

                  <Button
                    variant="primary"
                    fullWidth
                    loading={saving}
                    disabled={saving || !activePlan || !activePlan.available}
                    onClick={() => void handleProceed()}
                  >
                    <span>Continue to checkout</span>
                    <ArrowRight size={16} aria-hidden="true" />
                  </Button>
                </div>
              </Card>
            </aside>
          </div>
        )}
      </div>
    </CustomerShell>
  );
};
