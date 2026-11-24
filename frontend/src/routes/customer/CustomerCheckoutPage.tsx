import React, { useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { CheckCircle2, CreditCard, ExternalLink, ShieldCheck } from "lucide-react";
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
import { ApiClientError } from "../../api/types";
import {
  APPROVED_CHECKOUT_HOSTS,
  formatMoneyMinor,
  safeExternalHref
} from "../../design/tokens";
import {
  extractPricingTiers,
  isPaymentVerified,
  useCampaignDetail,
  usePublicSummary
} from "../../features/customer/hooks";
import "../../features/customer/customer.css";

export const CustomerCheckoutPage: React.FC = () => {
  const { id: campaignId } = useParams<{ id: string }>();
  const detailQuery = useCampaignDetail(campaignId);
  const summaryQuery = usePublicSummary();

  const campaign = detailQuery.data?.campaign;
  const orders = detailQuery.data?.orders ?? [];
  const tiers = extractPricingTiers(summaryQuery.data);
  const planInfo = campaign ? tiers.find((t) => t.tier === campaign.tier) ?? null : null;

  const alreadyPaid = isPaymentVerified(campaign?.payment_state);
  const policyUnapproved = summaryQuery.data?.policy_versions?.owner_approved === false;
  const livePolicyBlocked =
    summaryQuery.data?.payment_environment === "live" && policyUnapproved;
  const pendingOrder = orders.find(
    (o) => o.provider_state === "pending" || o.reconciliation_state === "pending" || o.reconciliation_state === "review_required"
  );

  const [submitting, setSubmitting] = useState(false);
  const [checkoutError, setCheckoutError] = useState<{ message: string; requestId?: string } | null>(null);
  const [createdCheckoutUrl, setCreatedCheckoutUrl] = useState<string | null>(null);
  const idempotencyKeyRef = useRef<string>(`chk_${campaignId || "c"}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);

  const handleStartCheckout = async () => {
    if (!campaign || submitting || alreadyPaid || !planInfo || !planInfo.available || livePolicyBlocked) return;
    setCheckoutError(null);
    setSubmitting(true);
    try {
      // Strictly never send client-controlled price/amount — server derives amount from tier
      const res = await apiClient.startDodoCheckout(
        { campaign_id: campaign.id, plan_tier: campaign.tier },
        idempotencyKeyRef.current
      );
      const safeUrl = safeExternalHref(res.checkout_url, APPROVED_CHECKOUT_HOSTS);
      if (!safeUrl) {
        setCheckoutError({
          message:
            "Payment redirect URL did not match an approved Dodo Payments checkout domain. Checkout has been blocked for your safety."
        });
        setSubmitting(false);
        return;
      }
      setCreatedCheckoutUrl(safeUrl);
      window.location.assign(safeUrl);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setCheckoutError({
          message:
            err.code === "REQUEST_TIMEOUT"
              ? "We couldn't confirm the checkout session result. Check your Billing page before trying again."
              : err.message,
          requestId: err.requestId
        });
      } else {
        setCheckoutError({
          message: "We couldn't confirm the checkout session result. Check Billing before trying again."
        });
      }
      setSubmitting(false);
    }
  };

  return (
    <CustomerShell
      title="Complete your order"
      subtitle="Step 3 of 4 — One-time payment processed securely by Dodo Payments."
      breadcrumbs={[
        { label: "My Apps", href: "/app" },
        { label: campaign?.app_name || "Campaign", href: campaignId ? `/app/campaigns/${encodeURIComponent(campaignId)}` : "/app" },
        { label: "Checkout" }
      ]}
    >
      <div className="gt-stack-lg">
        <StepTracker
          ariaLabel="Campaign onboarding steps"
          steps={[
            { id: "details", label: "1. App details", status: "complete" },
            { id: "plan", label: "2. Select plan", status: "complete" },
            { id: "checkout", label: "3. Payment", status: alreadyPaid ? "complete" : "current" },
            { id: "setup", label: "4. Play Console setup", status: alreadyPaid ? "current" : "pending" }
          ]}
        />

        {detailQuery.isLoading || summaryQuery.isLoading ? (
          <Card><Skeleton lines={5} /></Card>
        ) : detailQuery.isError || !campaign ? (
          <AlertBanner
            tone="error"
            title="Could not load checkout summary"
            message={
              detailQuery.error instanceof ApiClientError
                ? detailQuery.error.message
                : "Campaign could not be loaded."
            }
            requestId={detailQuery.error instanceof ApiClientError ? detailQuery.error.requestId : undefined}
          />
        ) : alreadyPaid ? (
          <Card title="Order already verified">
            <div className="gt-stack-md">
              <AlertBanner
                tone="success"
                title="Payment confirmed"
                message="This campaign already has an active verified entitlement. Duplicate checkout is disabled."
              />
              <Link
                to={`/app/campaigns/${encodeURIComponent(campaign.id)}/setup`}
                className="gt-cta-link gt-cta-primary"
              >
                Continue to Play Console setup
              </Link>
            </div>
          </Card>
        ) : (
          <div className="gt-system-wrap gt-stack-md">
            {pendingOrder ? (
              <AlertBanner
                tone="warning"
                title="Existing order awaiting verification"
                message={`Order ${pendingOrder.id} is currently "${pendingOrder.reconciliation_state.replace(/_/g, " ")}". Check its status before starting another payment to avoid duplicate charges.`}
                action={
                  <Link
                    to={`/app/checkout/return?order_id=${encodeURIComponent(pendingOrder.id)}`}
                    className="gt-cta-link gt-cta-secondary"
                  >
                    Check order status
                  </Link>
                }
              />
            ) : null}

            {livePolicyBlocked ? (
              <AlertBanner
                tone="error"
                title="Live checkout blocked pending legal policy approval"
                message="Owner-approved Terms of Service, Privacy Policy, and Retest & Refund Policy are required before accepting live production payments. Review the policy status or contact support."
                action={
                  <Link to="/legal/terms" className="gt-cta-link gt-cta-secondary">
                    Review legal terms
                  </Link>
                }
              />
            ) : policyUnapproved ? (
              <AlertBanner
                tone="info"
                title="Sandbox checkout mode · Legal terms pending production sign-off"
                message="You are in isolated Dodo sandbox test mode. Commercial legal documents remain draft-gated until owner approval before live billing."
                action={
                  <Link to="/legal/terms" className="gt-cta-link gt-cta-secondary">
                    View terms status
                  </Link>
                }
              />
            ) : null}

            {checkoutError ? (
              <AlertBanner tone="error" message={checkoutError.message} requestId={checkoutError.requestId} />
            ) : null}

            {!planInfo || !planInfo.available ? (
              <AlertBanner
                tone="warning"
                title="Selected plan is currently unavailable"
                message={
                  planInfo?.availability_note ||
                  "Verified human tester capacity for this tier is currently unavailable. Choose another plan or contact support."
                }
                action={
                  <Link
                    to={`/app/campaigns/${encodeURIComponent(campaign.id)}/plan`}
                    className="gt-cta-link gt-cta-secondary"
                  >
                    Back to plans
                  </Link>
                }
              />
            ) : (
              <Card>
                <div className="gt-stack-md">
                  <div className="gt-row-between">
                    <div className="gt-row">
                      <span className="gt-app-monogram" aria-hidden="true">
                        {(campaign.app_name || "A").slice(0, 1).toUpperCase()}
                      </span>
                      <div>
                        <h2 className="gt-card-title">{campaign.app_name}</h2>
                        <div className="gt-small gt-mono gt-muted">{campaign.app_package}</div>
                      </div>
                    </div>
                    <div className="gt-stack-xs">
                      <strong className="gt-plan-price">
                        {formatMoneyMinor(planInfo.amount_cents, planInfo.currency)}
                      </strong>
                      <span className="gt-small gt-muted">One-time · {planInfo.currency}</span>
                    </div>
                  </div>

                  <div className="gt-row">
                    <StatusChip status={campaign.tier} label={`${planInfo.name} Plan`} tone="lime" />
                    {summaryQuery.data?.payment_environment === "test" ? (
                      <StatusChip status="sandbox" label="Dodo Sandbox / Test Mode" tone="warning" />
                    ) : null}
                  </div>

                  <ul className="gt-feature-list">
                    <li>
                      <CheckCircle2 size={16} className="gt-pill-icon" aria-hidden="true" />
                      <span>Target of {planInfo.testers_target} consented human testers</span>
                    </li>
                    <li>
                      <CheckCircle2 size={16} className="gt-pill-icon" aria-hidden="true" />
                      <span>
                        {planInfo.duration_days}-day service testing window
                        {planInfo.buffer_days > 0 ? ` (+${planInfo.buffer_days} buffer days)` : ""}
                      </span>
                    </li>
                    <li>
                      <CheckCircle2 size={16} className="gt-pill-icon" aria-hidden="true" />
                      <span>One-time payment per app (no subscription)</span>
                    </li>
                  </ul>

                  <div className="gt-row-between gt-card-actions-bar">
                    <strong>Total (before provider taxes)</strong>
                    <strong>
                      {formatMoneyMinor(planInfo.amount_cents, planInfo.currency)} {planInfo.currency}
                    </strong>
                  </div>

                  <Button
                    variant="primary"
                    size="lg"
                    fullWidth
                    loading={submitting}
                    disabled={submitting || livePolicyBlocked}
                    onClick={() => void handleStartCheckout()}
                  >
                    <CreditCard size={18} aria-hidden="true" />
                    <span>
                      {livePolicyBlocked
                        ? "Live checkout paused (policy approval required)"
                        : `Pay ${formatMoneyMinor(planInfo.amount_cents, planInfo.currency)} with Dodo Payments`}
                    </span>
                  </Button>

                  {createdCheckoutUrl ? (
                    <a
                      href={createdCheckoutUrl}
                      rel="noopener noreferrer"
                      className="gt-cta-link gt-cta-secondary gt-cta-full"
                    >
                      <span>Open Dodo Payments checkout</span>
                      <ExternalLink size={15} aria-hidden="true" />
                    </a>
                  ) : null}

                  <div className="gt-row">
                    <ShieldCheck size={16} className="gt-pill-icon" aria-hidden="true" />
                    <span className="gt-small gt-muted">
                      No payment card details are collected on GOOtester. Entitlements unlock only after server verification.
                    </span>
                  </div>

                  <div className="gt-row-between">
                    <Link
                      to={`/app/campaigns/${encodeURIComponent(campaign.id)}/plan`}
                      className="gt-small"
                    >
                      Change plan before paying
                    </Link>
                    <span className="gt-small gt-muted">
                      <Link to="/legal/terms">Terms</Link> · <Link to="/legal/refunds">Refund Policy</Link>
                    </span>
                  </div>
                </div>
              </Card>
            )}
          </div>
        )}
      </div>
    </CustomerShell>
  );
};
