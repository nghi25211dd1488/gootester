import React, { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Check, Sparkles, Tag } from "lucide-react";
import { ConsoleShell } from "../components/ConsoleShell";
import {
  Alert,
  Button,
  ButtonLink,
  Card,
  Skeleton,
  StatusBadge,
  useToast
} from "../components/Primitives";
import { consoleApi } from "../lib/api";
import { createIdempotencyKey, formatMoney, formatPlanName } from "../lib/format";
import { ConsoleApiError, type PlanQuote, type PlanTier, type PurchaseIntent } from "../lib/types";

interface AppliedPromo {
  code: string;
  codeHint: string;
  discountPct: number;
  discountCents: number;
  finalAmountCents: number;
  grantsInstant: boolean;
  tier: PlanTier;
}

const TIER_DESCRIPTIONS: Record<PlanTier, string[]> = {
  basic: [
    "12+ real human testers opted into your closed track",
    "14-day coordinated testing window",
    "Production Access questionnaire draft & summary export"
  ],
  standard: [
    "15+ real human testers for stronger retention buffer",
    "14-day testing window + built-in safety buffer days",
    "Automated real-device QA checks (separate from human testers)",
    "Priority feedback & Production Access answer co-pilot"
  ],
  premium: [
    "20+ real human testers with extended continuity buffer",
    "21-day extended coverage & faster feedback cycles",
    "Automated real-device QA checks & screenshot gallery",
    "Priority support & retest coverage support"
  ]
};

export const CheckoutPage: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const [searchParams] = useSearchParams();

  const initialTierParam = (searchParams.get("tier") || searchParams.get("plan") || "standard").toLowerCase();
  const initialTier: PlanTier =
    initialTierParam === "basic" || initialTierParam === "premium" ? initialTierParam : "standard";

  const [selectedTier, setSelectedTier] = useState<PlanTier>(initialTier);
  const [intentByTier, setIntentByTier] = useState<Partial<Record<PlanTier, PurchaseIntent>>>({});
  const [promoInput, setPromoInput] = useState("");
  const [appliedPromo, setAppliedPromo] = useState<AppliedPromo | null>(null);
  const [promoLoading, setPromoLoading] = useState(false);
  const [promoError, setPromoError] = useState<string | null>(null);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<{ message: string; requestId?: string } | null>(null);

  const plansQuery = useQuery({
    queryKey: ["console", "plans"],
    queryFn: ({ signal }) => consoleApi.getPlans(signal),
    staleTime: 60_000
  });

  const overviewQuery = useQuery({
    queryKey: ["console", "overview"],
    queryFn: ({ signal }) => consoleApi.getOverview(signal),
    staleTime: 30_000
  });

  const plans: PlanQuote[] = plansQuery.data?.plans ?? [];
  const selectedPlan = useMemo(
    () => plans.find((p) => p.tier === selectedTier) ?? plans[0] ?? null,
    [plans, selectedTier]
  );

  // Sync selected tier if query loaded and current selection isn't available
  useEffect(() => {
    if (plans.length > 0 && !plans.some((p) => p.tier === selectedTier)) {
      const firstAvail = plans.find((p) => p.available) ?? plans[0];
      if (firstAvail) setSelectedTier(firstAvail.tier);
    }
  }, [plans, selectedTier]);

  // Clear applied promo if user switches to a different plan tier
  useEffect(() => {
    if (appliedPromo && appliedPromo.tier !== selectedTier) {
      setAppliedPromo(null);
      setPromoError(null);
    }
  }, [selectedTier, appliedPromo]);

  const readyPlans = useMemo(
    () => (overviewQuery.data?.available_entitlements ?? []).filter((p) => p.can_bind && p.state === "available"),
    [overviewQuery.data?.available_entitlements]
  );

  const ensureIntentForPlan = async (plan: PlanQuote): Promise<PurchaseIntent> => {
    const existing = intentByTier[plan.tier];
    if (existing && existing.status === "open" && !existing.stale) {
      return existing;
    }
    const created = await consoleApi.createPurchaseIntent({
      tier: plan.tier,
      quote_id: plan.quote_id,
      terms_version: plan.terms_version
    });
    setIntentByTier((prev) => ({ ...prev, [plan.tier]: created.intent }));
    return created.intent;
  };

  const handleApplyPromo = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!selectedPlan) return;
    const cleanCode = promoInput.trim();
    if (!cleanCode) {
      setPromoError("Enter a promo or voucher code first.");
      return;
    }
    setPromoLoading(true);
    setPromoError(null);
    setSubmitError(null);
    try {
      const intent = await ensureIntentForPlan(selectedPlan);
      const preview = await consoleApi.previewPromo({
        intent_id: intent.id,
        code: cleanCode
      });
      setAppliedPromo({
        code: cleanCode,
        codeHint: preview.code_hint || cleanCode.toUpperCase(),
        discountPct: preview.discount_pct,
        discountCents: preview.discount_cents,
        finalAmountCents: preview.final_amount_cents,
        grantsInstant: Boolean(preview.grants_instant_entitlement || preview.final_amount_cents === 0),
        tier: selectedPlan.tier
      });
      pushToast({
        title: `Promo applied (${preview.discount_pct}% off)`,
        tone: "success"
      });
    } catch (err) {
      setAppliedPromo(null);
      setPromoError(err instanceof ConsoleApiError ? err.message : "This promo code could not be applied.");
    } finally {
      setPromoLoading(false);
    }
  };

  const handlePrimaryCheckout = async () => {
    if (!selectedPlan) return;
    if (!acceptedTerms) {
      setSubmitError({ message: "Please confirm the Terms of Service and Refund Policy before continuing." });
      return;
    }
    setSubmitting(true);
    setSubmitError(null);

    try {
      const intent = await ensureIntentForPlan(selectedPlan);
      const idemKey = createIdempotencyKey("chk");

      if (appliedPromo && appliedPromo.grantsInstant) {
        const res = await consoleApi.redeemPromo(
          {
            intent_id: intent.id,
            code: appliedPromo.code,
            revision: intent.revision,
            terms_version: intent.quote.terms_version || selectedPlan.terms_version,
            accepted_terms: true,
            idempotency_key: idemKey
          },
          idemKey
        );
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ["console", "overview"] }),
          queryClient.invalidateQueries({ queryKey: ["console", "purchases"] })
        ]);
        pushToast({ title: "Plan activated!", description: "Now connect your Android app.", tone: "success" });
        if (res.entitlement_id) {
          navigate(`/app/setup/${encodeURIComponent(res.entitlement_id)}`, { replace: true });
        } else {
          navigate("/app", { replace: true });
        }
        return;
      }

      const res = await consoleApi.createCheckout(
        {
          intent_id: intent.id,
          revision: intent.revision,
          terms_version: intent.quote.terms_version || selectedPlan.terms_version,
          accepted_terms: true,
          idempotency_key: idemKey
        },
        idemKey
      );

      if (res.checkout_url && /^https?:\/\//i.test(res.checkout_url)) {
        window.location.assign(res.checkout_url);
        return;
      }

      navigate(`/app/checkout/return?order_id=${encodeURIComponent(res.order_id)}`, { replace: true });
    } catch (err) {
      if (err instanceof ConsoleApiError) {
        setSubmitError({ message: err.message, requestId: err.requestId });
      } else {
        setSubmitError({ message: "Unable to start checkout right now. Please try again." });
      }
      setSubmitting(false);
    }
  };

  const baseCents = selectedPlan?.amount_cents ?? 0;
  const discountCents = appliedPromo ? appliedPromo.discountCents : 0;
  const finalCents = appliedPromo ? appliedPromo.finalAmountCents : baseCents;
  const currency = selectedPlan?.currency || "USD";
  const isFreePromo = Boolean(appliedPromo && appliedPromo.grantsInstant);

  return (
    <ConsoleShell mode="focus" activeStep={1} title="Choose a Plan">
      <div className="c-stack">
        <div>
          <h1 className="c-page-title">Choose your testing plan</h1>
          <p className="c-page-subtitle">
            One-time payment per Android app. No subscription. Connect your app right after checkout.
          </p>
        </div>

        {/* Notice if user already has an unused ready plan */}
        {readyPlans.length > 0 ? (
          <div className="c-banner" data-tone="brand">
            <div>
              <p className="c-alert-title">You already have an unused plan ready</p>
              <p className="c-muted">
                No need to pay again — connect your {formatPlanName(readyPlans[0]!.plan_snapshot.tier)} plan to an app
                right now.
              </p>
            </div>
            <ButtonLink to={`/app/setup/${encodeURIComponent(readyPlans[0]!.id)}`} variant="primary" size="sm">
              Connect it to an app now
              <ArrowRight size={14} aria-hidden="true" />
            </ButtonLink>
          </div>
        ) : null}

        {plansQuery.isError ? (
          <Alert tone="danger" title="Could not load plans">
            <div className="c-stack-xs">
              <span>
                {plansQuery.error instanceof ConsoleApiError
                  ? plansQuery.error.message
                  : "Unable to load available plans."}
              </span>
              <div>
                <Button size="sm" variant="secondary" onClick={() => void plansQuery.refetch()}>
                  Retry
                </Button>
              </div>
            </div>
          </Alert>
        ) : null}

        {/* 3-Column Tier Selection */}
        {plansQuery.isLoading ? (
          <div className="c-plans-grid">
            <Skeleton variant="card" />
            <Skeleton variant="card" />
            <Skeleton variant="card" />
          </div>
        ) : (
          <div className="c-plans-grid" role="radiogroup" aria-label="Testing plans">
            {plans.map((plan) => {
              const selected = selectedPlan?.tier === plan.tier;
              const features = TIER_DESCRIPTIONS[plan.tier] ?? [];
              return (
                <button
                  key={plan.tier}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  disabled={!plan.available}
                  className="c-plan-card"
                  data-selected={selected}
                  onClick={() => {
                    setSelectedTier(plan.tier);
                    setSubmitError(null);
                  }}
                >
                  <div className="c-row-between">
                    <span className="c-section-title">{plan.name || formatPlanName(plan.tier)}</span>
                    {plan.tier === "standard" ? (
                      <StatusBadge label="Popular" tone="success" />
                    ) : !plan.available ? (
                      <StatusBadge label="Paused" tone="warning" />
                    ) : null}
                  </div>

                  <div>
                    <div className="c-plan-price">{formatMoney(plan.amount_cents, plan.currency)}</div>
                    <div className="c-subtle">
                      One-time · {plan.target_testers}+ testers · {plan.service_days} days
                    </div>
                  </div>

                  <ul className="c-plan-features">
                    {features.map((feat) => (
                      <li key={feat}>
                        <Check size={14} aria-hidden="true" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>

                  {!plan.available && plan.block_reason ? (
                    <p className="c-error-text">{plan.block_reason}</p>
                  ) : null}
                </button>
              );
            })}
          </div>
        )}

        {/* Order Summary & Inline Promo Panel */}
        {selectedPlan ? (
          <Card>
            <div className="c-stack">
              <div className="c-row-between">
                <h2 className="c-section-title">Order summary</h2>
                <span className="c-subtle">
                  {selectedPlan.name || formatPlanName(selectedPlan.tier)} · {selectedPlan.service_days}-day window
                </span>
              </div>

              {/* Directly visible Promo / Voucher Code form */}
              <form className="c-stack-xs" onSubmit={(ev) => void handleApplyPromo(ev)}>
                <label htmlFor="console-promo-input" className="c-label">
                  <span>Promo or voucher code (optional)</span>
                </label>
                <div className="c-inline-form">
                  <input
                    id="console-promo-input"
                    type="text"
                    className="c-input"
                    placeholder="Enter promo code"
                    value={promoInput}
                    disabled={promoLoading || submitting}
                    onChange={(e) => {
                      setPromoInput(e.target.value);
                      if (promoError) setPromoError(null);
                    }}
                  />
                  <Button type="submit" variant="secondary" loading={promoLoading} disabled={submitting}>
                    <Tag size={14} aria-hidden="true" />
                    Apply
                  </Button>
                </div>
                {promoError ? (
                  <span className="c-error-text" role="alert">
                    {promoError}
                  </span>
                ) : null}
                {appliedPromo ? (
                  <div className="c-row-between">
                    <StatusBadge
                      label={`Code ${appliedPromo.codeHint} applied (${appliedPromo.discountPct}% off)`}
                      tone="success"
                    />
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setAppliedPromo(null);
                        setPromoInput("");
                      }}
                    >
                      Remove
                    </Button>
                  </div>
                ) : null}
              </form>

              <div className="c-divider" />

              <div className="c-stack-xs">
                <div className="c-summary-line">
                  <span className="c-muted">
                    {selectedPlan.name || formatPlanName(selectedPlan.tier)} Plan ({selectedPlan.target_testers}+ real
                    human testers)
                  </span>
                  <span>{formatMoney(baseCents, currency)}</span>
                </div>
                {discountCents > 0 ? (
                  <div className="c-summary-line">
                    <span className="c-muted">Promo discount</span>
                    <span>-{formatMoney(discountCents, currency)}</span>
                  </div>
                ) : null}
                <div className="c-summary-line c-summary-total">
                  <span>Total due today</span>
                  <span>{formatMoney(finalCents, currency)}</span>
                </div>
              </div>

              <label className="c-checkbox-row">
                <input
                  type="checkbox"
                  checked={acceptedTerms}
                  onChange={(e) => {
                    setAcceptedTerms(e.target.checked);
                    if (submitError) setSubmitError(null);
                  }}
                />
                <span>
                  I agree to the{" "}
                  <a href="/legal/terms" target="_blank" rel="noreferrer" className="c-muted">
                    <u>Terms of Service</u>
                  </a>{" "}
                  and{" "}
                  <a href="/legal/refund" target="_blank" rel="noreferrer" className="c-muted">
                    <u>Refund Policy</u>
                  </a>
                  . I understand GOOtester coordinates real human testers and automated device checks, and Google Play
                  makes final Production Access approval decisions independently.
                </span>
              </label>

              {submitError ? (
                <Alert tone="danger" title="Could not continue" requestId={submitError.requestId}>
                  {submitError.message}
                </Alert>
              ) : null}

              <Button
                variant="primary"
                size="lg"
                block
                loading={submitting}
                disabled={!selectedPlan.available || submitting}
                onClick={() => void handlePrimaryCheckout()}
              >
                {isFreePromo ? (
                  <>
                    <Sparkles size={16} aria-hidden="true" />
                    Activate free with promo
                    <ArrowRight size={15} aria-hidden="true" />
                  </>
                ) : (
                  <>
                    Pay securely — {formatMoney(finalCents, currency)}
                    <ArrowRight size={15} aria-hidden="true" />
                  </>
                )}
              </Button>
            </div>
          </Card>
        ) : null}
      </div>
    </ConsoleShell>
  );
};
