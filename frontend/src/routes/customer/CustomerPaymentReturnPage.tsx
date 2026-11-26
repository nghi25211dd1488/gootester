import React, { useCallback, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Check, RefreshCw } from "lucide-react";
import {
  AlertBanner,
  Button,
  Card,
  CommerceShell,
  StatusChip
} from "../../components";
import { apiClient } from "../../api/client";
import { ApiClientError, type EntitlementSummaryV122, type OrderSummaryV122 } from "../../api/types";
import { formatMoneyMinor } from "../../design/tokens";
import "../../features/customer/customer.css";

const BACKOFF_MS = [2000, 4000, 8000, 15000, 30000, 30000];
const PENDING_STATES = new Set(["pending", "awaiting_payment", "checkout_pending", "created"]);
const FAILED_STATES = new Set(["failed", "cancelled", "canceled", "expired"]);
const REVIEW_STATES = new Set(["review_required", "disputed", "refunded", "partially_refunded", "refund_pending"]);

/**
 * S05 — Payment Return & Authoritative Verification (/app/checkout/return)
 * - Uses focused CommerceShell
 * - NEVER unlocks access from query parameters alone; strictly polls POST /api/app/purchases/:id/verify
 * - Unbound verified grant -> "You're all set!" + primary "Connect my Android app" + secondary "I'll do this later"
 * - Legacy campaign paid -> "Continue to Play Console setup"
 * - Verified payment awaiting grant repair -> "Payment received — preparing your plan" (NO pay again, NO connect yet)
 */
export const CustomerPaymentReturnPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();

  const orderId = (searchParams.get("order_id") || "").trim();
  const sessionId = (searchParams.get("session_id") || "").trim();
  const paymentId = (searchParams.get("payment_id") || "").trim();

  const [displayState, setDisplayState] = useState<string>(orderId || sessionId || paymentId ? "pending" : "missing");
  const [orderDto, setOrderDto] = useState<OrderSummaryV122 | null>(null);
  const [entitlementDto, setEntitlementDto] = useState<EntitlementSummaryV122 | null>(null);
  const [legacyCampaignId, setLegacyCampaignId] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [pollAttempt, setPollAttempt] = useState(0);
  const [error, setError] = useState<{ message: string; requestId?: string; status?: number; code?: string } | null>(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState("");
  const lastAnnouncedStateRef = useRef<string>("");
  const timerRef = useRef<number | null>(null);

  const announceTransition = useCallback((stateKey: string, text: string) => {
    if (lastAnnouncedStateRef.current !== stateKey) {
      lastAnnouncedStateRef.current = stateKey;
      setLiveAnnouncement(text);
    }
  }, []);

  const checkStatus = useCallback(async () => {
    if (!orderId && !sessionId && !paymentId) {
      setDisplayState("missing");
      return;
    }
    setChecking(true);
    setError(null);
    try {
      if (orderId) {
        const res = await apiClient.verifyPurchase(orderId);
        setOrderDto(res.order);
        setEntitlementDto(res.entitlement);
        setLegacyCampaignId(res.order.campaign_id);
        const nextDisplay = res.order.display_state;
        setDisplayState(nextDisplay);
        if (nextDisplay === "ready_to_connect") {
          announceTransition(nextDisplay, "Payment confirmed. Your testing plan is ready to connect.");
          await queryClient.invalidateQueries({ queryKey: ["customer"] });
        } else if (nextDisplay === "connected") {
          announceTransition(nextDisplay, "Payment confirmed. Continue to Play Console setup.");
          await queryClient.invalidateQueries({ queryKey: ["customer"] });
        } else if (nextDisplay === "grant_pending") {
          announceTransition(nextDisplay, "Payment received. We are preparing your plan.");
        } else if (FAILED_STATES.has(nextDisplay)) {
          announceTransition(nextDisplay, "Payment did not complete.");
        } else if (REVIEW_STATES.has(nextDisplay)) {
          announceTransition(nextDisplay, "Your order is under review.");
        }
        return;
      }

      // Legacy fallback when only session_id/payment_id query params were provided
      const legacyRes = await apiClient.verifyDodoCheckout({
        session_id: sessionId || undefined,
        payment_id: paymentId || undefined
      });
      const ls = (legacyRes.lifecycle_state || legacyRes.status || "pending").toLowerCase();
      if (legacyRes.campaign_id) setLegacyCampaignId(legacyRes.campaign_id);
      if (ls === "paid" || ls === "paid_verified" || ls === "fulfilled") {
        setDisplayState("connected");
        announceTransition("connected", "Payment verified.");
        await queryClient.invalidateQueries({ queryKey: ["customer"] });
      } else {
        setDisplayState(ls);
      }
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError({ message: err.message, requestId: err.requestId, status: err.status, code: err.code });
        if (err.status === 404 || err.code === "ORDER_NOT_FOUND" || err.code === "HTTP_404") {
          setDisplayState("not_found");
        }
      } else {
        setError({ message: "We couldn't confirm payment status right now. Check status again in a moment." });
      }
    } finally {
      setChecking(false);
    }
  }, [orderId, sessionId, paymentId, queryClient, announceTransition]);

  useEffect(() => {
    void checkStatus();
  }, [checkStatus]);

  useEffect(() => {
    if (!PENDING_STATES.has(displayState) && displayState !== "grant_pending") return;
    if (pollAttempt >= BACKOFF_MS.length) return;
    if (!orderId && !sessionId && !paymentId) return;

    const delay = BACKOFF_MS[pollAttempt] ?? 30000;
    timerRef.current = window.setTimeout(() => {
      setPollAttempt((n) => n + 1);
      void checkStatus();
    }, delay);

    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, [displayState, pollAttempt, orderId, sessionId, paymentId, checkStatus]);

  const isReadyToConnect = displayState === "ready_to_connect" && Boolean(entitlementDto?.id);
  const isLegacyConnected = displayState === "connected" && Boolean(legacyCampaignId);
  const isGrantPending = displayState === "grant_pending";
  const isPending = PENDING_STATES.has(displayState);
  const isFailed = FAILED_STATES.has(displayState);
  const isReview = REVIEW_STATES.has(displayState);
  const isOrderNotFound = Boolean(
    error &&
      (error.status === 404 ||
        error.code === "ORDER_NOT_FOUND" ||
        error.code === "HTTP_404" ||
        /not found/i.test(error.message))
  );

  return (
    <CommerceShell backHref="/app/billing" backLabel="Billing" width="narrow">
      <div className="gt-sr-only" role="status" aria-live="polite">
        {liveAnnouncement}
      </div>

      {error ? (
        <div className="gt-stack-sm">
          <AlertBanner tone="error" message={error.message} requestId={error.requestId} />
          {isOrderNotFound ? (
            <AlertBanner
              tone="info"
              title="Order not found on this account?"
              message="Signed in with a different email or Google/GitHub account than the one used at checkout? Switch accounts or check your confirmation email."
              action={
                <Link to="/login" className="gt-cta-link gt-cta-secondary">
                  Switch account
                </Link>
              }
            />
          ) : null}
        </div>
      ) : null}

      {isReadyToConnect && entitlementDto ? (
        <Card>
          <div className="gt-center-stack">
            <div className="gt-success-badge" aria-hidden="true">
              <Check size={32} />
            </div>
            <div className="gt-stack-xs">
              <h1 className="gt-page-title">You&apos;re all set!</h1>
              <p className="gt-muted gt-m-0">
                Your payment has been confirmed. Your testing plan is ready to use.
              </p>
            </div>

            <div className="gt-subtle-box gt-stack-xs gt-cta-full">
              <div className="gt-row-between">
                <span className="gt-muted">Purchased plan</span>
                <strong>{entitlementDto.plan_snapshot.name}</strong>
              </div>
              <div className="gt-row-between">
                <span className="gt-muted">Total</span>
                <strong>
                  {entitlementDto.source_type === "promo_100"
                    ? "$0.00 (Promo)"
                    : formatMoneyMinor(entitlementDto.plan_snapshot.amount_cents, entitlementDto.plan_snapshot.currency)}
                </strong>
              </div>
              <div className="gt-row-between">
                <span className="gt-muted">Status</span>
                <StatusChip status="available" label="Ready to connect" tone="success" />
              </div>
            </div>

            <Link
              to={`/app/entitlements/${encodeURIComponent(entitlementDto.id)}/connect`}
              className="gt-cta-link gt-cta-primary gt-cta-full"
            >
              <span>Connect my Android app</span>
              <ArrowRight size={17} aria-hidden="true" />
            </Link>

            <Link to="/app" className="gt-small">
              I&apos;ll do this later
            </Link>
          </div>
        </Card>
      ) : isLegacyConnected && legacyCampaignId ? (
        <Card>
          <div className="gt-center-stack">
            <div className="gt-success-badge" aria-hidden="true">
              <Check size={32} />
            </div>
            <div className="gt-stack-xs">
              <h1 className="gt-page-title">Payment verified</h1>
              <p className="gt-muted gt-m-0">
                Your one-time campaign plan is active. Continue to Play Console setup.
              </p>
            </div>
            <Link
              to={`/app/campaigns/${encodeURIComponent(legacyCampaignId)}/setup`}
              className="gt-cta-link gt-cta-primary gt-cta-full"
            >
              <span>Continue to Play Console setup</span>
              <ArrowRight size={17} aria-hidden="true" />
            </Link>
            <Link to="/app" className="gt-small">
              Return to Overview
            </Link>
          </div>
        </Card>
      ) : (
        <Card>
          <div className="gt-stack-md">
            <div className="gt-row-between">
              <h1 className="gt-page-title">
                {isGrantPending
                  ? "Payment received — preparing your plan"
                  : isPending
                    ? "Confirming your payment"
                    : isFailed
                      ? "Payment did not complete"
                      : isReview
                        ? "We are reviewing your order"
                        : "Order status"}
              </h1>
              <StatusChip status={displayState} label={orderDto?.display_label} />
            </div>

            {orderDto?.support_ref ? (
              <p className="gt-small gt-muted gt-m-0">
                Support reference: <span className="gt-mono">{orderDto.support_ref}</span>
              </p>
            ) : null}

            {isPending ? (
              <AlertBanner
                tone="info"
                title="Confirming with Dodo Payments"
                message="Do not pay again while verification is in progress. Your plan will appear here and in Overview as soon as confirmation completes."
              />
            ) : null}

            {isGrantPending ? (
              <AlertBanner
                tone="info"
                title="Payment received — preparing plan"
                message="Your payment receipt was recorded safely. Your testing plan is being finalized; do not pay again."
              />
            ) : null}

            {isFailed ? (
              <AlertBanner
                tone="warning"
                title="Checkout did not complete"
                message="No payment was captured and no plan was issued. You can safely choose a plan again when ready."
              />
            ) : null}

            {isReview ? (
              <AlertBanner
                tone="warning"
                title="Manual billing review"
                message={
                  orderDto?.review_reason ||
                  "This order is under billing or refund review. Do not pay twice — contact support with your reference."
                }
              />
            ) : null}

            {displayState === "missing" ? (
              <AlertBanner
                tone="warning"
                title="Order reference missing"
                message="No order reference was included in this link. Open Billing to view your orders and available plans."
              />
            ) : null}

            <div className="gt-row">
              {isPending || isGrantPending ? (
                <Button variant="primary" loading={checking} disabled={checking} onClick={() => void checkStatus()}>
                  <RefreshCw size={15} aria-hidden="true" />
                  <span>Check status</span>
                </Button>
              ) : null}

              {isFailed ? (
                <Link to="/app/plans" className="gt-cta-link gt-cta-primary">
                  Choose a plan
                </Link>
              ) : null}

              <Link to="/app/billing" className="gt-cta-link gt-cta-secondary">
                View Billing
              </Link>

              {isReview || isGrantPending ? (
                <Link
                  to={`/app/support?category=billing${orderId ? `&order_id=${encodeURIComponent(orderId)}` : ""}`}
                  className="gt-cta-link gt-cta-secondary"
                >
                  Contact support
                </Link>
              ) : null}
            </div>
          </div>
        </Card>
      )}
    </CommerceShell>
  );
};
