import React, { useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { ExternalLink, RefreshCw, ShieldCheck, Tag } from "lucide-react";
import {
  AlertBanner,
  Button,
  Card,
  CommerceShell,
  FormField,
  Skeleton,
  StatusChip
} from "../../components";
import { apiClient } from "../../api/client";
import { ApiClientError } from "../../api/types";
import { formatMoneyMinor } from "../../design/tokens";
import { usePurchaseIntent } from "../../features/customer/hooks";
import "../../features/customer/customer.css";

interface AppliedPromoPreview {
  code: string;
  code_hint: string;
  original_amount_cents: number;
  discount_pct: number;
  discount_cents: number;
  final_amount_cents: number;
  grants_instant_entitlement: boolean;
}

/**
 * S04 — Focused Purchase-First Checkout (/app/purchases/checkout?intent=...)
 * - Uses narrow 640px CommerceShell (no workspace sidebar chrome)
 * - ZERO app metadata, package ID, version, opt-in URL, or config importer fields (I01, UX-007)
 * - Promo code collapsed by default in native <details> (UX-007, UX-008)
 * - Single primary action: "Pay securely — $XX.XX" OR "Redeem plan — $0.00" (valid 100% promo)
 */
export const CustomerPurchaseCheckoutPage: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const intentId = (searchParams.get("intent") || "").trim();

  const intentQuery = usePurchaseIntent(intentId);
  const intent = intentQuery.data?.intent ?? null;
  const existingOrder = intentQuery.data?.order ?? null;

  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<{ message: string; code?: string; requestId?: string } | null>(null);

  // Collapsed promo disclosure state
  const [promoInput, setPromoInput] = useState("");
  const [promoPreviewing, setPromoPreviewing] = useState(false);
  const [promoError, setPromoError] = useState<string | null>(null);
  const [appliedPromo, setAppliedPromo] = useState<AppliedPromoPreview | null>(null);

  // Stable idempotency key per intent+revision in component lifecycle (server enforces intent uniqueness too!)
  const idemKeyRef = useRef<string>("");
  const getIdemKey = (id: string, rev: number, kind: "pay" | "promo") => {
    const prefix = `${kind}_${id}_r${rev}`;
    if (!idemKeyRef.current.startsWith(prefix)) {
      idemKeyRef.current = `${prefix}_${Date.now().toString(36)}`;
    }
    return idemKeyRef.current;
  };

  const handleApplyPromo = async () => {
    if (!intent) return;
    const code = promoInput.trim();
    if (!code) {
      setPromoError("Enter a promo code to check eligibility.");
      return;
    }
    setPromoPreviewing(true);
    setPromoError(null);
    try {
      const res = await apiClient.previewUnboundPromo({ intent_id: intent.id, code });
      if (!res.grants_instant_entitlement) {
        setPromoError("Only 100% promo codes are supported for direct redemption.");
        setAppliedPromo(null);
        return;
      }
      setAppliedPromo({
        code,
        code_hint: res.code_hint,
        original_amount_cents: res.original_amount_cents,
        discount_pct: res.discount_pct,
        discount_cents: res.discount_cents,
        final_amount_cents: res.final_amount_cents,
        grants_instant_entitlement: res.grants_instant_entitlement
      });
    } catch (err) {
      setAppliedPromo(null);
      if (err instanceof ApiClientError) {
        setPromoError(err.message);
      } else {
        setPromoError("Could not validate promo code right now.");
      }
    } finally {
      setPromoPreviewing(false);
    }
  };

  const handleRefreshStaleQuote = async () => {
    if (!intent) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiClient.createPurchaseIntent({ tier: intent.quote.tier });
      navigate(`/app/purchases/checkout?intent=${encodeURIComponent(res.intent.id)}`, { replace: true });
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError({ message: err.message, code: err.code, requestId: err.requestId });
      } else {
        setError({ message: "Unable to refresh quote right now." });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handlePrimarySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!intent) return;
    setError(null);

    if (!acceptedTerms) {
      setError({ message: "Please confirm the service terms and refund policy before continuing." });
      return;
    }

    setSubmitting(true);
    try {
      if (appliedPromo && appliedPromo.grants_instant_entitlement && appliedPromo.final_amount_cents === 0) {
        const res = await apiClient.redeemUnboundPromo(
          {
            intent_id: intent.id,
            code: appliedPromo.code,
            revision: intent.revision,
            terms_version: intent.quote.terms_version,
            accepted_terms: true,
            idempotency_key: getIdemKey(intent.id, intent.revision, "promo")
          },
          getIdemKey(intent.id, intent.revision, "promo")
        );
        await queryClient.invalidateQueries({ queryKey: ["customer"] });
        navigate(`/app/checkout/return?order_id=${encodeURIComponent(res.order_id)}`, { replace: true });
        return;
      }

      const key = getIdemKey(intent.id, intent.revision, "pay");
      const res = await apiClient.createPurchaseCheckout(
        {
          intent_id: intent.id,
          revision: intent.revision,
          terms_version: intent.quote.terms_version,
          accepted_terms: true,
          idempotency_key: key
        },
        key
      );
      await queryClient.invalidateQueries({ queryKey: ["customer"] });
      if (res.checkout_url && res.checkout_url.startsWith("https://")) {
        window.location.assign(res.checkout_url);
      } else {
        navigate(`/app/checkout/return?order_id=${encodeURIComponent(res.order_id)}`, { replace: true });
      }
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError({ message: err.message, code: err.code, requestId: err.requestId });
        if (err.code === "QUOTE_EXPIRED" || err.code === "TERMS_VERSION_MISMATCH" || err.code === "STALE_INTENT_REVISION") {
          void intentQuery.refetch();
        }
      } else {
        setError({
          message: "We could not confirm checkout initialization. Check Billing before attempting payment again."
        });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const subtotalCents = intent?.quote?.amount_cents ?? 0;
  const discountCents = appliedPromo ? appliedPromo.discount_cents : 0;
  const totalCents = Math.max(0, subtotalCents - discountCents);
  const currency = intent?.quote?.currency || "USD";
  const isZeroPromo = Boolean(appliedPromo?.grants_instant_entitlement && totalCents === 0);

  return (
    <CommerceShell
      title="Complete your purchase"
      subtitle="Connect your Android app after payment."
      backHref={intent ? `/app/plans?tier=${intent.quote.tier}` : "/app/plans"}
      backLabel="Change plan"
      width="narrow"
    >
      {!intentId ? (
        <AlertBanner
          tone="warning"
          title="No plan selected"
          message="Select a testing plan to start checkout."
          action={
            <Link to="/app/plans" className="gt-cta-link gt-cta-primary">
              Choose a plan
            </Link>
          }
        />
      ) : intentQuery.isLoading ? (
        <Card><Skeleton lines={6} /></Card>
      ) : intentQuery.isError || !intent ? (
        <AlertBanner
          tone="error"
          title="Could not load checkout summary"
          message={
            intentQuery.error instanceof ApiClientError
              ? intentQuery.error.message
              : "This purchase session was not found or has expired."
          }
          requestId={intentQuery.error instanceof ApiClientError ? intentQuery.error.requestId : undefined}
          action={
            <Link to="/app/plans" className="gt-cta-link gt-cta-secondary">
              Back to plans
            </Link>
          }
        />
      ) : existingOrder ? (
        <Card title="Order already created">
          <div className="gt-stack-md">
            <div className="gt-row-between">
              <div>
                <strong>{existingOrder.plan_snapshot.name} plan</strong>
                <p className="gt-small gt-muted gt-m-0">Reference: {existingOrder.support_ref}</p>
              </div>
              <StatusChip status={existingOrder.display_state} label={existingOrder.display_label} />
            </div>
            <div className="gt-row">
              {existingOrder.checkout_url ? (
                <a href={existingOrder.checkout_url} className="gt-cta-link gt-cta-dark">
                  <span>Continue hosted payment</span>
                  <ExternalLink size={15} aria-hidden="true" />
                </a>
              ) : null}
              <Link
                to={`/app/checkout/return?order_id=${encodeURIComponent(existingOrder.id)}`}
                className="gt-cta-link gt-cta-secondary"
              >
                Check order status
              </Link>
            </div>
          </div>
        </Card>
      ) : (
        <form onSubmit={handlePrimarySubmit} className="gt-stack-md" noValidate>
          {intent.stale ? (
            <AlertBanner
              tone="warning"
              title="Quote expired or terms updated"
              message="Refresh your plan quote and review the latest terms before continuing. No payment has been started."
              action={
                <Button variant="secondary" loading={submitting} onClick={() => void handleRefreshStaleQuote()}>
                  <RefreshCw size={15} aria-hidden="true" />
                  <span>Refresh quote</span>
                </Button>
              }
            />
          ) : null}

          {!intent.quote.available ? (
            <AlertBanner
              tone="warning"
              title="Selected plan is currently unavailable"
              message={intent.quote.block_reason || intent.quote.customer_disclosure}
              action={
                <Link to="/app/plans" className="gt-cta-link gt-cta-secondary">
                  View available plans
                </Link>
              }
            />
          ) : null}

          {error ? (
            <AlertBanner
              tone="error"
              title="Unable to continue"
              message={error.message}
              requestId={error.requestId}
            />
          ) : null}

          <Card>
            <div className="gt-stack-md">
              <div className="gt-row-between">
                <div>
                  <h2 className="gt-card-title">{intent.quote.name} plan</h2>
                  <p className="gt-small gt-muted gt-m-0">
                    One-time Android testing service · {intent.quote.target_testers} target testers ·{" "}
                    {intent.quote.service_days} days
                    {intent.quote.buffer_days > 0 ? ` (+${intent.quote.buffer_days}d buffer)` : ""}
                  </p>
                </div>
                <strong className="gt-plan-price">
                  {formatMoneyMinor(subtotalCents, currency)}
                </strong>
              </div>

              <hr className="gt-customer-nav__divider" />

              <div className="gt-stack-xs">
                <div className="gt-row-between">
                  <span className="gt-muted">Subtotal</span>
                  <strong>{formatMoneyMinor(subtotalCents, currency)}</strong>
                </div>
                <div className="gt-row-between">
                  <span className="gt-muted">
                    Discount {appliedPromo ? `(${appliedPromo.code_hint})` : ""}
                  </span>
                  <span>
                    {discountCents > 0 ? `-${formatMoneyMinor(discountCents, currency)}` : formatMoneyMinor(0, currency)}
                  </span>
                </div>
              </div>

              {/* UX-007 / UX-008: Promo code collapsed by default in accessible native <details> */}
              <details className="gt-disclosure">
                <summary className="gt-disclosure__summary">
                  <span className="gt-row">
                    <Tag size={15} aria-hidden="true" />
                    <span>Have a promo code?</span>
                  </span>
                </summary>
                <div className="gt-disclosure__body gt-stack-sm">
                  <FormField
                    id="checkout-promo-code"
                    label="Promo code"
                    error={promoError || undefined}
                  >
                    <div className="gt-row">
                      <input
                        id="checkout-promo-code"
                        type="text"
                        className="gt-input"
                        placeholder="Enter promo code"
                        autoComplete="off"
                        value={promoInput}
                        onChange={(e) => setPromoInput(e.target.value)}
                      />
                      <Button
                        variant="secondary"
                        loading={promoPreviewing}
                        disabled={promoPreviewing || submitting}
                        onClick={() => void handleApplyPromo()}
                      >
                        Apply
                      </Button>
                    </div>
                  </FormField>

                  {appliedPromo ? (
                    <div className="gt-row-between gt-subtle-box">
                      <span className="gt-small">
                        <strong>{appliedPromo.code_hint}</strong> applied ({appliedPromo.discount_pct}% off · $0.00 total)
                      </span>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setAppliedPromo(null);
                          setPromoInput("");
                          setPromoError(null);
                        }}
                      >
                        Remove
                      </Button>
                    </div>
                  ) : null}
                </div>
              </details>

              <hr className="gt-customer-nav__divider" />

              <div className="gt-row-between">
                <h2 className="gt-card-title">Total</h2>
                <strong className="gt-plan-price">
                  {formatMoneyMinor(totalCents, currency)}
                </strong>
              </div>

              <label htmlFor="checkout-accept-terms" className="gt-checkbox-row">
                <input
                  id="checkout-accept-terms"
                  type="checkbox"
                  className="gt-checkbox-input"
                  checked={acceptedTerms}
                  onChange={(e) => setAcceptedTerms(e.target.checked)}
                />
                <span className="gt-small">
                  I agree to the{" "}
                  <Link to="/legal/terms">Terms of Service</Link>,{" "}
                  <Link to="/legal/privacy">Privacy Policy</Link>, and{" "}
                  <Link to="/legal/refunds">Refund Policy</Link> (version{" "}
                  <span className="gt-mono">{intent.quote.terms_version}</span>), and understand that Google Play makes all approval decisions independently.
                </span>
              </label>

              <Button
                type="submit"
                variant="primary"
                size="lg"
                fullWidth
                loading={submitting}
                disabled={submitting || intent.stale || !intent.quote.available}
              >
                {isZeroPromo
                  ? `Redeem plan — ${formatMoneyMinor(0, currency)}`
                  : `Pay securely — ${formatMoneyMinor(totalCents, currency)}`}
              </Button>

              <p className="gt-small gt-muted gt-m-0 gt-row">
                <ShieldCheck size={15} aria-hidden="true" />
                <span>
                  {isZeroPromo
                    ? "100% promo redemption grants an available plan directly with zero card charge."
                    : "Hosted payment by Dodo Payments. Card details never touch GOOtester servers."}
                </span>
              </p>
            </div>
          </Card>
        </form>
      )}
    </CommerceShell>
  );
};
