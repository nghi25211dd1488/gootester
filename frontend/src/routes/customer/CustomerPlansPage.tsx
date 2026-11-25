import React, { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowRight, CheckCircle2, RefreshCw } from "lucide-react";
import {
  AlertBanner,
  Button,
  Card,
  CommerceShell,
  Skeleton,
  StatusChip
} from "../../components";
import { apiClient } from "../../api/client";
import { ApiClientError, type PlanQuoteV122, type PlanTier } from "../../api/types";
import { formatMoneyMinor } from "../../design/tokens";
import { useCustomerPlans } from "../../features/customer/hooks";
import "../../features/customer/customer.css";

const VALID_TIERS = new Set<PlanTier>(["basic", "standard", "premium"]);

function parseTierParam(raw: string | null): PlanTier | null {
  const norm = (raw || "").trim().toLowerCase() as PlanTier;
  return VALID_TIERS.has(norm) ? norm : null;
}

/**
 * S03 — Buy a Plan (/app/plans)
 * - Authoritative server prices & availability via GET /api/app/plans
 * - Zero app name / package ID / config / opt-in URL fields before payment (I01)
 * - Select plan ONCE: if ?tier=<tier>&start=1 arrives from /pricing or auth resume,
 *   creates server purchase intent immediately and navigates directly to /app/purchases/checkout?intent=...
 */
export const CustomerPlansPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const urlTier = parseTierParam(searchParams.get("tier") || searchParams.get("plan"));
  const autoStart = searchParams.get("start") === "1";

  const plansQuery = useCustomerPlans();
  const plans = plansQuery.data?.plans ?? [];

  const [selectedTier, setSelectedTier] = useState<PlanTier>(urlTier ?? "standard");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<{ message: string; requestId?: string } | null>(null);
  const autoStartedRef = useRef(false);

  // Sync URL tier if explicitly provided without clobbering user's choice on async refetch
  useEffect(() => {
    if (urlTier) {
      setSelectedTier(urlTier);
    }
  }, [urlTier]);

  const startCheckoutForTier = async (plan: PlanQuoteV122) => {
    if (!plan.available) {
      setSubmitError({
        message: plan.customer_disclosure || "This plan is currently unavailable for purchase."
      });
      return;
    }
    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await apiClient.createPurchaseIntent({
        tier: plan.tier,
        quote_id: plan.quote_id,
        terms_version: plan.terms_version
      });
      navigate(`/app/purchases/checkout?intent=${encodeURIComponent(res.intent.id)}`, { replace: autoStart });
    } catch (err) {
      if (err instanceof ApiClientError) {
        setSubmitError({ message: err.message, requestId: err.requestId });
      } else {
        setSubmitError({ message: "Unable to prepare checkout right now. Please try again." });
      }
    } finally {
      setSubmitting(false);
    }
  };

  // UX-001 / UX-002: When arriving from public /pricing or post-auth resume with ?tier=...&start=1,
  // skip repeated plan selection and open checkout directly with the selected server quote.
  useEffect(() => {
    if (!autoStart || !urlTier || autoStartedRef.current) return;
    if (plansQuery.isLoading || plans.length === 0) return;
    const match = plans.find((p) => p.tier === urlTier);
    if (!match) return;
    autoStartedRef.current = true;
    if (match.available) {
      void startCheckoutForTier(match);
    } else {
      setSubmitError({
        message: match.customer_disclosure || `The ${match.name} plan is currently unavailable.`
      });
    }
  }, [autoStart, urlTier, plansQuery.isLoading, plans]);

  const activePlan = plans.find((p) => p.tier === selectedTier) ?? plans[0] ?? null;

  return (
    <CommerceShell
      title="Choose your testing plan"
      subtitle="One-time payment per Android app. Connect your app after payment — no app details needed now."
      backHref="/app"
      backLabel="Back to workspace"
      width="wide"
    >
      <div className="gt-stack-lg">
        {plansQuery.isError ? (
          <AlertBanner
            tone="error"
            title="Plans temporarily unavailable"
            message={
              plansQuery.error instanceof ApiClientError
                ? plansQuery.error.message
                : "Could not load authoritative plan prices from the server. Retry before continuing."
            }
            requestId={plansQuery.error instanceof ApiClientError ? plansQuery.error.requestId : undefined}
            action={
              <Button variant="secondary" onClick={() => void plansQuery.refetch()}>
                <RefreshCw size={15} aria-hidden="true" />
                <span>Try again</span>
              </Button>
            }
          />
        ) : null}

        {submitError ? (
          <AlertBanner
            tone="error"
            title="Could not start checkout"
            message={submitError.message}
            requestId={submitError.requestId}
          />
        ) : null}

        {plansQuery.isLoading ? (
          <div className="gt-grid-3">
            <Card><Skeleton lines={5} /></Card>
            <Card><Skeleton lines={5} /></Card>
            <Card><Skeleton lines={5} /></Card>
          </div>
        ) : plans.length > 0 ? (
          <>
            <fieldset className="gt-fieldset-clean">
              <legend className="gt-sr-only">Select a one-time testing plan</legend>
              <div className="gt-grid-3">
                {plans.map((plan) => {
                  const isSelected = activePlan?.tier === plan.tier;
                  const radioId = `plan-choice-${plan.tier}`;
                  return (
                    <label
                      key={plan.tier}
                      htmlFor={radioId}
                      className={`gt-plan-radio-card ${
                        isSelected ? "gt-plan-radio-card--selected" : ""
                      } ${!plan.available ? "gt-plan-radio-card--disabled" : ""}`}
                    >
                      <div className="gt-stack-sm">
                        <div className="gt-row-between">
                          <div className="gt-row">
                            <input
                              id={radioId}
                              type="radio"
                              name="plan_tier"
                              value={plan.tier}
                              checked={isSelected}
                              disabled={!plan.available || submitting}
                              onChange={() => setSelectedTier(plan.tier)}
                            />
                            <h2 className="gt-card-title">{plan.name}</h2>
                          </div>
                          <StatusChip
                            status={plan.available ? (isSelected ? "selected" : "available") : "unavailable"}
                            label={plan.available ? (isSelected ? "Selected" : "Available") : "Unavailable"}
                            tone={plan.available ? (isSelected ? "lime" : "neutral") : "warning"}
                          />
                        </div>

                        <div>
                          <span className="gt-plan-price">
                            {formatMoneyMinor(plan.amount_cents, plan.currency)}
                          </span>{" "}
                          <span className="gt-plan-unit">{plan.currency} / app</span>
                        </div>

                        <ul className="gt-feature-list">
                          <li>
                            <CheckCircle2 size={15} className="gt-pill-icon" aria-hidden="true" />
                            <span>Target {plan.target_testers} consented human testers</span>
                          </li>
                          <li>
                            <CheckCircle2 size={15} className="gt-pill-icon" aria-hidden="true" />
                            <span>
                              {plan.service_days}-day service window
                              {plan.buffer_days > 0 ? ` (+${plan.buffer_days}-day buffer)` : ""}
                            </span>
                          </li>
                          <li>
                            <CheckCircle2 size={15} className="gt-pill-icon" aria-hidden="true" />
                            <span>Play Console setup guide &amp; honest results report</span>
                          </li>
                        </ul>

                        <p className="gt-small gt-muted gt-m-0">{plan.customer_disclosure}</p>
                      </div>
                    </label>
                  );
                })}
              </div>
            </fieldset>

            <Card>
              <div className="gt-row-between">
                <div className="gt-stack-xs">
                  <span className="gt-small gt-muted">
                    {activePlan ? `${activePlan.name} plan · One-time payment` : "Order total"}
                  </span>
                  <strong className="gt-plan-price">
                    {activePlan ? formatMoneyMinor(activePlan.amount_cents, activePlan.currency) : "—"}
                  </strong>
                </div>

                <Button
                  variant="primary"
                  size="lg"
                  loading={submitting}
                  disabled={!activePlan || !activePlan.available || submitting}
                  onClick={() => activePlan && void startCheckoutForTier(activePlan)}
                >
                  <span>Continue to payment</span>
                  <ArrowRight size={17} aria-hidden="true" />
                </Button>
              </div>
            </Card>

            <p className="gt-small gt-muted gt-m-0">
              Service clock begins only after Play Console setup is reviewed and testing begins. GOOtester does not guarantee Google Play Production Access.{" "}
              <Link to="/legal/terms">Terms</Link> · <Link to="/legal/refunds">Refund policy</Link> ·{" "}
              <Link to="/app/support">Need help?</Link>
            </p>
          </>
        ) : null}
      </div>
    </CommerceShell>
  );
};
