import React, { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowRight, CheckCircle2, Layers, Loader2, RefreshCw, Sparkles } from "lucide-react";
import { ConsoleShell } from "../components/ConsoleShell";
import { Alert, Button, ButtonLink, Card, StatusBadge, useToast } from "../components/Primitives";
import { consoleApi } from "../lib/api";
import { useConsoleAuth } from "../lib/auth";
import {
  createIdempotencyKey,
  formatMoney,
  formatPlanName,
  formatWalletMoney,
  getPlainOrderStatus
} from "../lib/format";
import { ConsoleApiError, type OrderSummary, type OwnedBundleItem, type ReadyPlanCredit } from "../lib/types";

const POLL_BACKOFF_MS = [1500, 2500, 4000, 6000, 10000, 15000];
const PENDING_STATES = new Set([
  "pending",
  "pending_payment",
  "awaiting_payment",
  "checkout_pending",
  "created",
  "grant_pending"
]);
const FAILED_STATES = new Set(["failed", "canceled", "cancelled", "expired", "refunded"]);

export const PaymentReturnPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user, switchAccount } = useConsoleAuth();
  const { pushToast } = useToast();

  const orderId = (searchParams.get("order_id") || "").trim();
  const bundleId = (searchParams.get("bundle_id") || "").trim();
  const sessionId = (searchParams.get("session_id") || "").trim();
  const paymentId = (searchParams.get("payment_id") || "").trim();
  const hasParams = Boolean(orderId || bundleId || sessionId || paymentId);

  const [state, setState] = useState<string>(hasParams ? "pending" : "missing");
  const [order, setOrder] = useState<OrderSummary | null>(null);
  const [readyPlan, setReadyPlan] = useState<ReadyPlanCredit | null>(null);
  const [campaignId, setCampaignId] = useState<string | null>(null);
  const [bundle, setBundle] = useState<OwnedBundleItem | null>(null);
  const [walletBonusCredited, setWalletBonusCredited] = useState<number>(0);
  const [walletBalanceAfter, setWalletBalanceAfter] = useState<number | null>(null);
  const [claimingSlot, setClaimingSlot] = useState(false);
  const [claimErr, setClaimErr] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [pollStep, setPollStep] = useState(0);
  const [canceling, setCanceling] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [error, setError] = useState<{ message: string; status?: number; requestId?: string } | null>(null);

  const redirectedRef = useRef(false);
  const timerRef = useRef<number | null>(null);

  const advanceIfReady = useCallback(
    async (planId: string | null | undefined, boundCampId: string | null | undefined) => {
      if (redirectedRef.current) return;
      if (boundCampId) {
        redirectedRef.current = true;
        await queryClient.invalidateQueries({ queryKey: ["console"] });
        navigate(`/app/campaigns/${encodeURIComponent(boundCampId)}`, { replace: true });
        return;
      }
      if (planId) {
        redirectedRef.current = true;
        await queryClient.invalidateQueries({ queryKey: ["console"] });
        navigate(`/app/setup/${encodeURIComponent(planId)}`, { replace: true });
      }
    },
    [navigate, queryClient]
  );

  const verifyNow = useCallback(async () => {
    if (!hasParams) {
      setState("missing");
      return;
    }
    setChecking(true);
    setError(null);
    try {
      if (bundleId) {
        const res = await consoleApi.verifyBundlePurchase(bundleId);
        setBundle(res.bundle);
        setWalletBonusCredited(res.wallet_bonus_credited_cents || res.bundle.wallet_bonus_cents || 0);
        setWalletBalanceAfter(typeof res.wallet_balance_cents === "number" ? res.wallet_balance_cents : null);
        const nextStatus = String(res.status || res.bundle?.status || "pending_payment").toLowerCase();
        if (res.verified || nextStatus === "active") {
          setState("bundle_active");
          await queryClient.invalidateQueries({ queryKey: ["console"] });
        } else {
          setState(nextStatus);
        }
        return;
      }

      if (orderId) {
        const res = await consoleApi.verifyPurchase(orderId);
        setOrder(res.order);
        setReadyPlan(res.entitlement);
        setCampaignId(res.order.campaign_id);
        const nextState = res.order.display_state || res.order.payment_state || "pending";
        setState(nextState);

        if (res.grant_ready || nextState === "ready_to_connect" || nextState === "connected") {
          const targetPlanId = res.entitlement?.id || res.order.entitlement_id;
          const targetCampId = res.entitlement?.bound_campaign_id || res.order.campaign_id;
          await advanceIfReady(targetPlanId, targetCampId);
        }
        return;
      }

      // session_id or payment_id return
      const res = await consoleApi.verifyDodoCheckout({
        session_id: sessionId || undefined,
        payment_id: paymentId || undefined
      });
      const ls = String(res.lifecycle_state || res.status || "pending").toLowerCase();
      if (res.campaign_id) setCampaignId(res.campaign_id);
      if (ls === "paid" || ls === "paid_verified" || ls === "fulfilled") {
        setState("connected");
        await advanceIfReady(res.entitlement_id, res.campaign_id);
      } else {
        setState(ls);
      }
    } catch (err) {
      if (err instanceof ConsoleApiError) {
        setError({ message: err.message, status: err.status, requestId: err.requestId });
        if (err.status === 403 || err.status === 404) {
          setState("wrong_account");
        }
      } else {
        setError({ message: "Could not confirm payment status right now. Please try checking again." });
      }
    } finally {
      setChecking(false);
    }
  }, [hasParams, bundleId, orderId, sessionId, paymentId, advanceIfReady, queryClient]);

  useEffect(() => {
    void verifyNow();
  }, [verifyNow]);

  // Automatic smooth backoff polling while pending
  useEffect(() => {
    if (!PENDING_STATES.has(state) || pollStep >= POLL_BACKOFF_MS.length || redirectedRef.current) {
      return;
    }
    const waitMs = POLL_BACKOFF_MS[pollStep] ?? 10000;
    timerRef.current = window.setTimeout(() => {
      setPollStep((s) => s + 1);
      void verifyNow();
    }, waitMs);

    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, [state, pollStep, verifyNow]);

  const handleCancelUnpaid = async () => {
    if (!orderId) return;
    setCanceling(true);
    try {
      await consoleApi.cancelPurchase(orderId);
      setState("canceled");
      await queryClient.invalidateQueries({ queryKey: ["console"] });
      pushToast({ title: "Unpaid order canceled", tone: "success" });
    } catch (err) {
      pushToast({
        title: "Could not cancel order",
        description: err instanceof ConsoleApiError ? err.message : "Please try again.",
        tone: "danger"
      });
    } finally {
      setCanceling(false);
    }
  };

  const handleSwitchAccount = async () => {
    setSwitching(true);
    const returnTarget = `${location.pathname}${location.search}`;
    const res = await switchAccount(returnTarget);
    if (!res.ok) {
      setSwitching(false);
      pushToast({ title: "Could not switch account", description: res.error, tone: "danger" });
    }
  };

  const handleClaimFirstBundleSlot = async () => {
    if (!bundle) return;
    setClaimErr(null);
    setClaimingSlot(true);
    try {
      const idem = createIdempotencyKey("bsl");
      const res = await consoleApi.claimBundleSlot(bundle.id, { idempotency_key: idem }, idem);
      await queryClient.invalidateQueries({ queryKey: ["console"] });
      pushToast({
        title: "Slot #1 claimed!",
        description: "Now connect your Android app to begin closed testing.",
        tone: "success"
      });
      const dest =
        res.next_url && res.next_url.startsWith("/")
          ? res.next_url
          : `/app/setup/${encodeURIComponent(res.entitlement_id)}`;
      navigate(dest, { replace: true });
    } catch (err) {
      setClaimErr(err instanceof ConsoleApiError ? err.message : "Could not claim a bundle slot right now.");
      setClaimingSlot(false);
    }
  };

  const badge = order ? getPlainOrderStatus(order) : null;

  return (
    <ConsoleShell mode="focus" activeStep={1} title="Confirming Payment">
      <div className="c-stack">
        {/* Missing params recovery */}
        {state === "missing" ? (
          <Card>
            <div className="c-stack">
              <h1 className="c-page-title">No payment reference found</h1>
              <p className="c-muted">
                If you just completed a checkout, check your recent orders in Billing or return to My Apps.
              </p>
              <div className="c-row">
                <ButtonLink to="/app/billing" variant="primary">
                  View Billing
                </ButtonLink>
                <ButtonLink to="/app" variant="secondary">
                  Back to My Apps
                </ButtonLink>
              </div>
            </div>
          </Card>
        ) : null}

        {/* Wrong account (403/404) */}
        {state === "wrong_account" ? (
          <Card>
            <div className="c-stack">
              <h1 className="c-page-title">This order belongs to a different account</h1>
              <p className="c-muted">
                Currently signed in as <strong>{user?.email || "another user"}</strong>. Sign into the account that
                started this checkout to continue.
              </p>
              {error ? (
                <Alert tone="warning" requestId={error.requestId}>
                  {error.message}
                </Alert>
              ) : null}
              <div className="c-row">
                <Button variant="primary" loading={switching} onClick={() => void handleSwitchAccount()}>
                  <RefreshCw size={15} aria-hidden="true" />
                  Switch account
                </Button>
                <ButtonLink to="/app" variant="secondary">
                  Back to My Apps
                </ButtonLink>
              </div>
            </div>
          </Card>
        ) : null}

        {/* Pending / Checking */}
        {PENDING_STATES.has(state) ? (
          <Card>
            <div className="c-stack">
              <div className="c-row">
                <Loader2 size={20} className="c-spin" aria-hidden="true" />
                <h1 className="c-page-title">
                  {state === "grant_pending" ? "Payment received — preparing your plan" : "Confirming your payment..."}
                </h1>
              </div>
              <p className="c-muted">
                We are verifying your checkout with our payment provider. This usually takes a few seconds and will
                automatically advance you to app setup.
              </p>

              {order ? (
                <div className="c-card c-card-subtle c-card-tight c-row-between">
                  <div>
                    <div className="c-section-title">{formatPlanName(order.plan_snapshot.tier)} Plan</div>
                    <div className="c-subtle">{formatMoney(order.amount_cents, order.currency)}</div>
                  </div>
                  {badge ? <StatusBadge label={badge.label} tone={badge.tone} /> : null}
                </div>
              ) : null}

              {error ? (
                <Alert tone="warning" requestId={error.requestId}>
                  {error.message}
                </Alert>
              ) : null}

              <div className="c-row">
                <Button variant="primary" loading={checking} onClick={() => void verifyNow()}>
                  Check again
                </Button>
                {orderId && state !== "grant_pending" ? (
                  <Button variant="secondary" loading={canceling} onClick={() => void handleCancelUnpaid()}>
                    Cancel unpaid order
                  </Button>
                ) : null}
                <ButtonLink to="/app/start" variant="ghost">
                  Choose another plan
                </ButtonLink>
              </div>
            </div>
          </Card>
        ) : null}

        {/* Multi-App Bundle Verified & Activated */}
        {state === "bundle_active" && bundle ? (
          <Card>
            <div className="c-stack">
              <div className="c-row">
                <CheckCircle2 size={22} aria-hidden="true" />
                <h1 className="c-page-title">Multi-App Bundle activated!</h1>
              </div>
              <p className="c-muted">
                Your <strong>{formatPlanName(bundle.plan_tier)} {bundle.total_slots}-App Bundle</strong> is active and
                ready to claim whenever you launch each Android app.
              </p>

              <div className="c-card c-card-subtle c-card-tight c-stack-xs">
                <div className="c-summary-line">
                  <span className="c-row">
                    <Layers size={15} aria-hidden="true" />
                    <span className="c-muted">Activated app slots</span>
                  </span>
                  <strong>
                    {bundle.remaining_slots} of {bundle.total_slots} slots ready
                  </strong>
                </div>

                {walletBonusCredited > 0 ? (
                  <div className="c-summary-line">
                    <span className="c-row">
                      <Sparkles size={15} aria-hidden="true" />
                      <span className="c-muted">Instant Credit Wallet bonus credited</span>
                    </span>
                    <strong className="c-bundle-credit-highlight">
                      +{formatWalletMoney(walletBonusCredited, bundle.currency)}
                    </strong>
                  </div>
                ) : null}

                {walletBalanceAfter !== null ? (
                  <div className="c-summary-line">
                    <span className="c-muted">Updated Credit Wallet balance</span>
                    <strong>{formatWalletMoney(walletBalanceAfter, bundle.currency)}</strong>
                  </div>
                ) : null}
              </div>

              {claimErr ? <Alert tone="danger">{claimErr}</Alert> : null}

              <div className="c-row">
                {bundle.remaining_slots > 0 ? (
                  <Button
                    variant="primary"
                    loading={claimingSlot}
                    disabled={claimingSlot}
                    onClick={() => void handleClaimFirstBundleSlot()}
                  >
                    Claim Slot #1 &amp; Connect App
                    <ArrowRight size={15} aria-hidden="true" />
                  </Button>
                ) : null}
                <ButtonLink to="/app/billing" variant="secondary">
                  View in Billing
                </ButtonLink>
              </div>
            </div>
          </Card>
        ) : null}

        {/* Confirmed / Ready */}
        {state === "ready_to_connect" || state === "connected" ? (
          <Card>
            <div className="c-stack">
              <div className="c-row">
                <CheckCircle2 size={22} aria-hidden="true" />
                <h1 className="c-page-title">Payment confirmed!</h1>
              </div>
              <p className="c-muted">Your testing plan is active. Taking you to app setup now.</p>
              <div className="c-row">
                {campaignId ? (
                  <ButtonLink to={`/app/campaigns/${encodeURIComponent(campaignId)}`} variant="primary">
                    Open App Workspace
                    <ArrowRight size={15} aria-hidden="true" />
                  </ButtonLink>
                ) : readyPlan || order?.entitlement_id ? (
                  <ButtonLink
                    to={`/app/setup/${encodeURIComponent(readyPlan?.id || order?.entitlement_id || "")}`}
                    variant="primary"
                  >
                    Continue to App Setup
                    <ArrowRight size={15} aria-hidden="true" />
                  </ButtonLink>
                ) : (
                  <ButtonLink to="/app" variant="primary">
                    Go to My Apps
                  </ButtonLink>
                )}
              </div>
            </div>
          </Card>
        ) : null}

        {/* Failed / Canceled / Review */}
        {FAILED_STATES.has(state) || state === "review_required" || state === "disputed" ? (
          <Card>
            <div className="c-stack">
              <div className="c-row-between">
                <h1 className="c-page-title">
                  {state === "review_required" || state === "disputed"
                    ? "Order is under review"
                    : "Checkout was not completed"}
                </h1>
                {badge ? <StatusBadge label={badge.label} tone={badge.tone} /> : null}
              </div>
              <p className="c-muted">
                {state === "review_required" || state === "disputed"
                  ? "Our team is reviewing this payment. You do not need to pay again — check Billing or message Support if you need help."
                  : "No charge was finalized. You can choose a plan and try again whenever you are ready."}
              </p>
              <div className="c-row">
                <ButtonLink to="/app/start" variant="primary">
                  Choose another plan
                </ButtonLink>
                <ButtonLink to="/app/billing" variant="secondary">
                  View Billing
                </ButtonLink>
                <ButtonLink to="/app" variant="ghost">
                  Back to My Apps
                </ButtonLink>
              </div>
            </div>
          </Card>
        ) : null}
      </div>
    </ConsoleShell>
  );
};
