import React, { useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, CreditCard, ExternalLink, ShieldCheck, Tag } from "lucide-react";
import {
  AlertBanner,
  Button,
  Card,
  CustomerShell,
  Skeleton,
  StatusChip
} from "../../components";
import { apiClient } from "../../api/client";
import { ApiClientError, type PromoPreviewResponse } from "../../api/types";
import {
  APPROVED_CHECKOUT_HOSTS,
  formatMoneyMinor,
  safeExternalHref,
  safeLocalNextPath
} from "../../design/tokens";
import { JourneyStepper } from "../../features/customer/JourneyStepper";
import {
  extractPricingTiers,
  isPaymentVerified,
  useCampaignDetail,
  usePublicSummary
} from "../../features/customer/hooks";
import { getHumanStatus } from "../../lib/statusLabels";
import "../../features/customer/customer.css";

export const CustomerCheckoutPage: React.FC = () => {
  const { id: campaignId } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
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

  // 100% Promo Code redemption state
  const [promoCode, setPromoCode] = useState("");
  const [promoPreview, setPromoPreview] = useState<PromoPreviewResponse | null>(null);
  const [promoPreviewing, setPromoPreviewing] = useState(false);
  const [promoRedeeming, setPromoRedeeming] = useState(false);
  const [promoError, setPromoError] = useState<{ message: string; requestId?: string } | null>(null);
  const promoIdempotencyKeyRef = useRef<string>(`prm_${campaignId || "c"}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);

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

  const handleApplyPromo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!campaign || promoPreviewing || promoRedeeming) return;
    const trimmed = promoCode.trim();
    if (!trimmed) {
      setPromoError({ message: "Enter a promo code before applying." });
      setPromoPreview(null);
      return;
    }
    setPromoError(null);
    setPromoPreviewing(true);
    try {
      const res = await apiClient.previewPromo({
        campaign_id: campaign.id,
        plan_tier: campaign.tier,
        promo_code: trimmed
      });
      if (!res.valid) {
        setPromoPreview(null);
        setPromoError({ message: "Promo code is not valid for this plan." });
      } else {
        setPromoPreview(res);
      }
    } catch (err) {
      setPromoPreview(null);
      if (err instanceof ApiClientError) {
        setPromoError({ message: err.message, requestId: err.requestId });
      } else {
        setPromoError({ message: "Could not verify promo code right now. Please retry." });
      }
    } finally {
      setPromoPreviewing(false);
    }
  };

  const handleRedeemPromo = async () => {
    if (!campaign || !promoPreview?.valid || promoRedeeming) return;
    setPromoError(null);
    setPromoRedeeming(true);
    try {
      const res = await apiClient.redeemPromo(
        {
          campaign_id: campaign.id,
          plan_tier: campaign.tier,
          promo_code: promoCode.trim(),
          idempotency_key: promoIdempotencyKeyRef.current
        },
        promoIdempotencyKeyRef.current
      );
      await queryClient.invalidateQueries({ queryKey: ["customer"] });
      const setupHref = safeLocalNextPath(
        res.next_url,
        `/app/campaigns/${encodeURIComponent(campaign.id)}/setup`
      );
      navigate(setupHref, { replace: true });
    } catch (err) {
      if (err instanceof ApiClientError) {
        setPromoError({ message: err.message, requestId: err.requestId });
      } else {
        setPromoError({ message: "We couldn't confirm promo redemption. Check My Apps before retrying." });
      }
      setPromoRedeeming(false);
    }
  };

  return (
    <CustomerShell
      title="Complete your order"
      subtitle="Step 2 of 4 — Pay once securely with Dodo Payments or redeem an authorized 100% promo code."
      breadcrumbs={[
        { label: "My Apps", href: "/app" },
        { label: campaign?.app_name || "Campaign", href: campaignId ? `/app/campaigns/${encodeURIComponent(campaignId)}` : "/app" },
        { label: "Checkout" }
      ]}
    >
      <div className="gt-stack-lg">
        <JourneyStepper
          currentStep={alreadyPaid ? 3 : 2}
          completedUpTo={alreadyPaid ? 2 : 1}
          campaignId={campaign?.id}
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
                message={`Order ${pendingOrder.id} is currently "${getHumanStatus(pendingOrder.reconciliation_state).label}". Check its status before starting another payment to avoid duplicate charges.`}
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

                  {planInfo.availability_note ? (
                    <p className="gt-availability-helper">{planInfo.availability_note}</p>
                  ) : null}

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
                    disabled={submitting || promoRedeeming || livePolicyBlocked}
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

                  <div className="gt-divider-or">or redeem a 100% promo code</div>

                  {/* 100% PROMO CODE REDEMPTION */}
                  <div className="gt-promo-box">
                    <div className="gt-row">
                      <Tag size={16} aria-hidden="true" />
                      <strong className="gt-small">Have a 100% promo code?</strong>
                    </div>
                    <form onSubmit={handleApplyPromo} noValidate className="gt-stack-sm">
                      <label htmlFor="checkout-promo-code" className="gt-sr-only">
                        Promo code
                      </label>
                      <div className="gt-promo-row">
                        <input
                          id="checkout-promo-code"
                          type="text"
                          className="gt-input gt-mono"
                          placeholder="Enter promo code (e.g. LAUNCH-XXXX-YYYY)"
                          value={promoCode}
                          onChange={(e) => {
                            setPromoCode(e.target.value);
                            if (promoPreview) setPromoPreview(null);
                            if (promoError) setPromoError(null);
                          }}
                          autoComplete="off"
                          disabled={promoPreviewing || promoRedeeming}
                        />
                        <Button
                          type="submit"
                          variant="secondary"
                          loading={promoPreviewing}
                          disabled={promoPreviewing || promoRedeeming || !promoCode.trim()}
                        >
                          Apply
                        </Button>
                      </div>
                    </form>

                    {promoError ? (
                      <AlertBanner tone="error" message={promoError.message} requestId={promoError.requestId} />
                    ) : null}

                    {promoPreview?.valid ? (
                      <div className="gt-promo-breakdown">
                        <div className="gt-row-between">
                          <span className="gt-small">
                            Promo <strong>{promoPreview.code_hint}</strong> ({promoPreview.discount_pct ?? 100}% off)
                          </span>
                          <StatusChip status="promo_100" label="100% Promo" tone="success" />
                        </div>
                        <div className="gt-row-between gt-small">
                          <span>Original {planInfo.name} plan</span>
                          <span>{formatMoneyMinor(promoPreview.original_amount_cents ?? planInfo.amount_cents, planInfo.currency)}</span>
                        </div>
                        <div className="gt-row-between gt-small">
                          <span>Promo discount</span>
                          <span>-{formatMoneyMinor(promoPreview.discount_cents ?? planInfo.amount_cents, planInfo.currency)}</span>
                        </div>
                        <div className="gt-row-between">
                          <strong>Due today</strong>
                          <strong>$0.00 {planInfo.currency}</strong>
                        </div>
                        <Button
                          variant="primary"
                          fullWidth
                          loading={promoRedeeming}
                          disabled={promoRedeeming || submitting}
                          onClick={() => void handleRedeemPromo()}
                        >
                          Activate Now ($0.00)
                        </Button>
                      </div>
                    ) : null}
                  </div>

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
