import React, { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Check, Layers, Sparkles, Tag, Wallet } from "lucide-react";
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
import { createIdempotencyKey, formatMoney, formatPlanName, formatWalletMoney } from "../lib/format";
import {
  ConsoleApiError,
  type BundleCatalogItem,
  type PlanQuote,
  type PlanTier,
  type PurchaseIntent
} from "../lib/types";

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
  const initialMode = (searchParams.get("mode") || "").toLowerCase() === "bundles" ? "bundles" : "single";

  const [purchaseMode, setPurchaseMode] = useState<"single" | "bundles">(initialMode);
  const [selectedTier, setSelectedTier] = useState<PlanTier>(initialTier);
  const [selectedBundleCode, setSelectedBundleCode] = useState<string>("");
  const [intentByTier, setIntentByTier] = useState<Partial<Record<PlanTier, PurchaseIntent>>>({});
  const [promoInput, setPromoInput] = useState("");
  const [appliedPromo, setAppliedPromo] = useState<AppliedPromo | null>(null);
  const [promoLoading, setPromoLoading] = useState(false);
  const [promoError, setPromoError] = useState<string | null>(null);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [redeemingWallet, setRedeemingWallet] = useState(false);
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

  const referralsQuery = useQuery({
    queryKey: ["console", "referrals"],
    queryFn: ({ signal }) => consoleApi.getReferralsAndWallet(signal),
    staleTime: 30_000,
    retry: false
  });

  const bundlesQuery = useQuery({
    queryKey: ["console", "bundles"],
    queryFn: ({ signal }) => consoleApi.getBundles(signal),
    staleTime: 60_000,
    retry: false
  });

  const plans: PlanQuote[] = plansQuery.data?.plans ?? [];
  const bundleCatalog: BundleCatalogItem[] = bundlesQuery.data?.catalog ?? [];
  const selectedPlan = useMemo(
    () => plans.find((p) => p.tier === selectedTier) ?? plans[0] ?? null,
    [plans, selectedTier]
  );

  const selectedBundle = useMemo(() => {
    if (bundleCatalog.length === 0) return null;
    return (
      bundleCatalog.find((b) => b.bundle_code === selectedBundleCode) ??
      bundleCatalog.find((b) => Boolean(b.highlight_badge)) ??
      bundleCatalog[0] ??
      null
    );
  }, [bundleCatalog, selectedBundleCode]);

  const walletBalanceCents =
    referralsQuery.data?.wallet.balance_cents ?? bundlesQuery.data?.wallet_balance_cents ?? 0;
  const walletCurrency = referralsQuery.data?.wallet.currency ?? selectedPlan?.currency ?? "USD";

  const bestAffordableWalletTier = useMemo<{ tier: PlanTier; name: string; amount_cents: number } | null>(() => {
    if (walletBalanceCents < 600) return null;
    const tiers = referralsQuery.data?.wallet.redeemable_tiers ?? [];
    if (tiers.length > 0) {
      const selectedMatch = tiers.find(
        (t) => t.tier === selectedTier && t.affordable && walletBalanceCents >= t.amount_cents
      );
      if (selectedMatch) return selectedMatch;
      const affordableList = tiers.filter((t) => t.affordable && walletBalanceCents >= t.amount_cents);
      if (affordableList.length > 0) {
        return affordableList.sort((a, b) => b.amount_cents - a.amount_cents)[0] ?? null;
      }
      return null;
    }
    if (selectedPlan && walletBalanceCents >= selectedPlan.amount_cents) {
      return {
        tier: selectedPlan.tier,
        name: selectedPlan.name || formatPlanName(selectedPlan.tier),
        amount_cents: selectedPlan.amount_cents
      };
    }
    const fallbackPlans = [...plans]
      .filter((p) => p.available && walletBalanceCents >= p.amount_cents)
      .sort((a, b) => b.amount_cents - a.amount_cents);
    if (fallbackPlans[0]) {
      return {
        tier: fallbackPlans[0].tier,
        name: fallbackPlans[0].name || formatPlanName(fallbackPlans[0].tier),
        amount_cents: fallbackPlans[0].amount_cents
      };
    }
    return { tier: "basic", name: "Basic", amount_cents: 600 };
  }, [walletBalanceCents, referralsQuery.data?.wallet.redeemable_tiers, selectedTier, selectedPlan, plans]);

  // Sync selected tier if query loaded and current selection isn't available
  useEffect(() => {
    if (plans.length > 0 && !plans.some((p) => p.tier === selectedTier)) {
      const firstAvail = plans.find((p) => p.available) ?? plans[0];
      if (firstAvail) setSelectedTier(firstAvail.tier);
    }
  }, [plans, selectedTier]);

  useEffect(() => {
    if (bundleCatalog.length > 0 && !selectedBundleCode) {
      const highlighted = bundleCatalog.find((b) => Boolean(b.highlight_badge)) ?? bundleCatalog[0];
      if (highlighted) setSelectedBundleCode(highlighted.bundle_code);
    }
  }, [bundleCatalog, selectedBundleCode]);

  useEffect(() => {
    if (purchaseMode === "bundles" && !bundlesQuery.isLoading && bundleCatalog.length === 0) {
      setPurchaseMode("single");
    }
  }, [purchaseMode, bundlesQuery.isLoading, bundleCatalog.length]);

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

  const handleWalletInstantActivate = async () => {
    if (!bestAffordableWalletTier) return;
    setRedeemingWallet(true);
    setSubmitError(null);
    try {
      const idem = createIdempotencyKey("wal");
      const res = await consoleApi.redeemWalletPlan(
        { tier: bestAffordableWalletTier.tier, idempotency_key: idem },
        idem
      );
      await queryClient.invalidateQueries({ queryKey: ["console"] });
      pushToast({
        title: `${formatPlanName(res.tier)} Plan activated with Wallet Credit!`,
        description: "Now connect your Android app.",
        tone: "success"
      });
      const dest =
        res.next_url && res.next_url.startsWith("/")
          ? res.next_url
          : `/app/setup/${encodeURIComponent(res.entitlement_id)}`;
      navigate(dest, { replace: true });
    } catch (err) {
      if (err instanceof ConsoleApiError) {
        setSubmitError({ message: err.message, requestId: err.requestId });
      } else {
        setSubmitError({ message: "Could not activate with wallet credit right now." });
      }
      setRedeemingWallet(false);
    }
  };

  const handleBundleCheckout = async () => {
    if (!selectedBundle) return;
    if (!acceptedTerms) {
      setSubmitError({ message: "Please confirm the Terms of Service and Refund Policy before continuing." });
      return;
    }
    setSubmitting(true);
    setSubmitError(null);
    try {
      const idem = createIdempotencyKey("bnd");
      const res = await consoleApi.createBundleCheckout(
        {
          bundle_code: selectedBundle.bundle_code,
          accepted_terms: true,
          idempotency_key: idem
        },
        idem
      );
      if (res.checkout_url && /^https?:\/\//i.test(res.checkout_url)) {
        window.location.assign(res.checkout_url);
        return;
      }
      navigate(`/app/checkout/return?bundle_id=${encodeURIComponent(res.bundle_id)}`, { replace: true });
    } catch (err) {
      if (err instanceof ConsoleApiError) {
        setSubmitError({ message: err.message, requestId: err.requestId });
      } else {
        setSubmitError({ message: "Unable to start bundle checkout right now. Please try again." });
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
        <div className="c-page-head">
          <div>
            <h1 className="c-page-title">Choose your testing plan</h1>
            <p className="c-page-subtitle">
              One-time payment per Android app. No subscription. Connect your app right after checkout.
            </p>
          </div>

          {/* Single App vs Multi-App Bundles Mode Toggle */}
          {bundleCatalog.length > 0 ? (
            <div className="c-segmented-wrap">
              <div className="c-segmented" role="tablist" aria-label="Plan purchase mode">
                <button
                  type="button"
                  role="tab"
                  aria-selected={purchaseMode === "single"}
                  className="c-segmented-btn"
                  onClick={() => {
                    setPurchaseMode("single");
                    setSubmitError(null);
                  }}
                >
                  Single App
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={purchaseMode === "bundles"}
                  className="c-segmented-btn"
                  onClick={() => {
                    setPurchaseMode("bundles");
                    setSubmitError(null);
                  }}
                >
                  <Layers size={14} aria-hidden="true" />
                  Multi-App Bundles
                  <span className="c-segmented-pill">+15%–20% Credit</span>
                </button>
              </div>
            </div>
          ) : null}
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

        {/* Wallet Credit Ready Banner (when balance >= $6.00) */}
        {walletBalanceCents >= 600 && bestAffordableWalletTier ? (
          <div className="c-banner" data-tone="brand">
            <div className="c-stack-xs">
              <div className="c-row">
                <Wallet size={16} aria-hidden="true" />
                <p className="c-alert-title">
                  Wallet Credit Ready — {formatWalletMoney(walletBalanceCents, walletCurrency)} available
                </p>
              </div>
              <p className="c-muted">
                Activate {bestAffordableWalletTier.name} (
                {formatMoney(bestAffordableWalletTier.amount_cents, walletCurrency)}) immediately with your wallet
                balance — no card checkout required.
              </p>
            </div>
            <Button
              variant="primary"
              size="sm"
              loading={redeemingWallet}
              disabled={submitting || redeemingWallet}
              onClick={() => void handleWalletInstantActivate()}
            >
              <Sparkles size={14} aria-hidden="true" />
              Activate {formatPlanName(bestAffordableWalletTier.tier)} with Wallet
              <ArrowRight size={14} aria-hidden="true" />
            </Button>
          </div>
        ) : null}

        {plansQuery.isError && purchaseMode === "single" ? (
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

        {/* ==================== MODE A: SINGLE APP ==================== */}
        {purchaseMode === "single" ? (
          <>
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

            {/* Order Summary & Inline Promo Panel (2-Column on Desktop) */}
            {selectedPlan ? (
              <Card>
                <div className="c-stack-sm">
                  <div className="c-row-between">
                    <h2 className="c-section-title">Order summary</h2>
                    <span className="c-subtle">
                      {selectedPlan.name || formatPlanName(selectedPlan.tier)} · {selectedPlan.service_days}-day window
                    </span>
                  </div>

                  <div className="c-bento-2">
                    {/* Left: Directly visible Promo / Voucher Code form */}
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

                    {/* Right: Price Breakdown + Terms + Primary CTA */}
                    <div className="c-stack-sm">
                      <div className="c-stack-xs">
                        <div className="c-summary-line">
                          <span className="c-muted">
                            {selectedPlan.name || formatPlanName(selectedPlan.tier)} Plan ({selectedPlan.target_testers}+
                            real human testers)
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
                          . I understand GOOtester coordinates real human testers and automated device checks, and Google
                          Play makes final Production Access approval decisions independently.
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
                  </div>
                </div>
              </Card>
            ) : null}
          </>
        ) : (
          /* ==================== MODE B: MULTI-APP INDIE CREDIT BUNDLES ==================== */
          <>
            <Alert tone="info" title="Built for indie studios & multi-app publishers">
              Buy 3 or 5 app testing slots upfront (claim each app whenever you&apos;re ready) and receive an instant{" "}
              <strong>+15% (3-Pack)</strong> or <strong>+20% (5-Pack)</strong> cashback bonus directly into your Credit
              Wallet.
            </Alert>

            <div className="c-bundle-grid" role="radiogroup" aria-label="Multi-App Credit Bundles">
              {bundleCatalog.map((bundle) => {
                const selected = selectedBundle?.bundle_code === bundle.bundle_code;
                const coversExtraApp = bundle.wallet_bonus_cents >= bundle.unit_price_cents;
                return (
                  <button
                    key={bundle.bundle_code}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    className="c-plan-card c-bundle-card"
                    data-selected={selected}
                    onClick={() => {
                      setSelectedBundleCode(bundle.bundle_code);
                      setSubmitError(null);
                    }}
                  >
                    <div className="c-row-between">
                      <span className="c-section-title">{bundle.name}</span>
                      {bundle.highlight_badge ? (
                        <StatusBadge label={bundle.highlight_badge} tone="success" />
                      ) : (
                        <StatusBadge label={`${bundle.pack_size}-Pack`} tone="neutral" />
                      )}
                    </div>

                    <div>
                      <div className="c-plan-price">{formatMoney(bundle.total_amount_cents, bundle.currency)}</div>
                      <div className="c-subtle">
                        {bundle.pack_size} {formatPlanName(bundle.plan_tier)} app slots · Effective{" "}
                        <strong>{formatMoney(bundle.effective_per_app_cents, bundle.currency)}</strong>/app
                      </div>
                    </div>

                    <div className="c-bundle-bonus-pill">
                      <Sparkles size={13} aria-hidden="true" />
                      <span>
                        +{formatMoney(bundle.wallet_bonus_cents, bundle.currency)} instant wallet credit (+
                        {bundle.bonus_pct}%)
                        {coversExtraApp ? ` (= 1 extra ${formatPlanName(bundle.plan_tier)} app free!)` : ""}
                      </span>
                    </div>

                    <ul className="c-plan-features">
                      <li>
                        <Check size={14} aria-hidden="true" />
                        <span>Claim app slots on demand — no expiration pressure</span>
                      </li>
                      <li>
                        <Check size={14} aria-hidden="true" />
                        <span>Real human closed testers + automated device QA</span>
                      </li>
                    </ul>
                  </button>
                );
              })}
            </div>

            {selectedBundle ? (
              <Card>
                <div className="c-stack-sm">
                  <div className="c-row-between">
                    <h2 className="c-section-title">Bundle order summary</h2>
                    <span className="c-subtle">
                      {selectedBundle.pack_size} {formatPlanName(selectedBundle.plan_tier)} slots
                    </span>
                  </div>

                  <div className="c-bento-2">
                    <div className="c-stack-xs">
                      <div className="c-summary-line">
                        <span className="c-muted">
                          {selectedBundle.name} ({selectedBundle.pack_size} ×{" "}
                          {formatMoney(selectedBundle.unit_price_cents, selectedBundle.currency)})
                        </span>
                        <span>{formatMoney(selectedBundle.total_amount_cents, selectedBundle.currency)}</span>
                      </div>
                      <div className="c-summary-line">
                        <span className="c-muted">Instant Credit Wallet cashback (+{selectedBundle.bonus_pct}%)</span>
                        <strong className="c-bundle-credit-highlight">
                          +{formatMoney(selectedBundle.wallet_bonus_cents, selectedBundle.currency)} credit
                        </strong>
                      </div>
                      <div className="c-summary-line c-summary-total">
                        <span>Total due today</span>
                        <span>{formatMoney(selectedBundle.total_amount_cents, selectedBundle.currency)}</span>
                      </div>
                    </div>

                    <div className="c-stack-sm">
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
                          . I understand GOOtester coordinates real human testers and automated device checks, and Google
                          Play makes final Production Access approval decisions independently.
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
                        disabled={submitting}
                        onClick={() => void handleBundleCheckout()}
                      >
                        Checkout Bundle — {formatMoney(selectedBundle.total_amount_cents, selectedBundle.currency)}
                        <ArrowRight size={15} aria-hidden="true" />
                      </Button>
                    </div>
                  </div>
                </div>
              </Card>
            ) : null}
          </>
        )}
      </div>
    </ConsoleShell>
  );
};
