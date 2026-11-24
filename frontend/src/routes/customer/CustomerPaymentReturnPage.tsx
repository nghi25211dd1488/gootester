import React, { useCallback, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowRight, RefreshCw } from "lucide-react";
import {
  AlertBanner,
  Button,
  Card,
  CustomerShell,
  StatusChip
} from "../../components";
import { apiClient } from "../../api/client";
import { ApiClientError } from "../../api/types";
import "../../features/customer/customer.css";

const BACKOFF_MS = [2000, 4000, 8000, 15000, 30000, 30000];

const PENDING_STATES = new Set(["pending", "awaiting_payment", "checkout_pending", "created"]);
const PAID_STATES = new Set(["paid", "paid_verified", "fulfilled"]);
const RETRYABLE_FAILURE_STATES = new Set(["failed", "cancelled", "canceled", "expired"]);
const REVIEW_OR_DISPUTE_STATES = new Set(["review_required", "disputed", "refunded", "partially_refunded", "refund_pending"]);

export const CustomerPaymentReturnPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();

  const orderId = (searchParams.get("order_id") || "").trim();
  const sessionId = (searchParams.get("session_id") || "").trim();
  const paymentId = (searchParams.get("payment_id") || "").trim();

  const [lifecycleState, setLifecycleState] = useState<string>(orderId || sessionId || paymentId ? "awaiting_payment" : "unknown");
  const [resolvedOrderId, setResolvedOrderId] = useState<string>(orderId);
  const [campaignId, setCampaignId] = useState<string | null>(null);
  const [reviewReason, setReviewReason] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [pollAttempt, setPollAttempt] = useState(0);
  const [error, setError] = useState<{ message: string; requestId?: string } | null>(null);
  const timerRef = useRef<number | null>(null);

  const checkStatus = useCallback(async () => {
    if (!orderId && !sessionId && !paymentId) {
      setLifecycleState("unknown");
      return;
    }
    setChecking(true);
    setError(null);
    try {
      const res = await apiClient.verifyDodoCheckout({
        order_id: orderId || undefined,
        session_id: sessionId || undefined,
        payment_id: paymentId || undefined
      });
      const nextState = (res.lifecycle_state || res.status || "pending").toLowerCase();
      setLifecycleState(nextState);
      if (res.order_id) setResolvedOrderId(res.order_id);
      if (res.campaign_id) setCampaignId(res.campaign_id);
      setReviewReason(res.review_reason ?? null);
      if (PAID_STATES.has(nextState)) {
        await queryClient.invalidateQueries({ queryKey: ["customer"] });
      }
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError({ message: err.message, requestId: err.requestId });
      } else {
        setError({ message: "We couldn't confirm payment status right now. Check status again in a moment." });
      }
    } finally {
      setChecking(false);
    }
  }, [orderId, sessionId, paymentId, queryClient]);

  // Initial check on mount
  useEffect(() => {
    void checkStatus();
  }, [checkStatus]);

  // Bounded exponential backoff polling while awaiting_payment / pending
  useEffect(() => {
    if (!PENDING_STATES.has(lifecycleState)) return;
    if (pollAttempt >= BACKOFF_MS.length) return;
    if (!orderId && !sessionId && !paymentId) return;

    const delay = BACKOFF_MS[pollAttempt] ?? 30000;
    timerRef.current = window.setTimeout(() => {
      setPollAttempt((n) => n + 1);
      void checkStatus();
    }, delay);

    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, [lifecycleState, pollAttempt, orderId, sessionId, paymentId, checkStatus]);

  const isPaid = PAID_STATES.has(lifecycleState);
  const isPending = PENDING_STATES.has(lifecycleState);
  const isFailed = RETRYABLE_FAILURE_STATES.has(lifecycleState);
  const isReviewOrDispute = REVIEW_OR_DISPUTE_STATES.has(lifecycleState);

  return (
    <CustomerShell
      title="Payment verification"
      subtitle="Return pages never unlock access directly — entitlements activate only after authoritative server verification."
      breadcrumbs={[
        { label: "My Apps", href: "/app" },
        { label: "Billing", href: "/app/billing" },
        { label: "Payment Verification" }
      ]}
    >
      <div className="gt-system-wrap gt-stack-md">
        <Card>
          <div className="gt-stack-md">
            <div className="gt-row-between">
              <h2 className="gt-card-title">Order status</h2>
              <StatusChip status={lifecycleState} />
            </div>

            {resolvedOrderId ? (
              <p className="gt-small gt-muted gt-m-0">
                Order reference: <span className="gt-mono">{resolvedOrderId}</span>
              </p>
            ) : null}

            {error ? (
              <AlertBanner tone="error" message={error.message} requestId={error.requestId} />
            ) : null}

            {isPending ? (
              <AlertBanner
                tone="info"
                title="Awaiting payment confirmation"
                message={
                  pollAttempt < BACKOFF_MS.length
                    ? `Confirming payment directly with Dodo Payments (automatic check ${pollAttempt + 1} of ${BACKOFF_MS.length}). Do not pay again while verification is in progress.`
                    : "Payment confirmation is still pending from Dodo Payments. Use Check status below or check Billing later."
                }
              />
            ) : null}

            {isPaid ? (
              <AlertBanner
                tone="success"
                title="Payment verified"
                message="Your one-time campaign entitlement is active. Proceed to Play Console setup to connect your closed testing track."
              />
            ) : null}

            {isFailed ? (
              <AlertBanner
                tone="warning"
                title={`Payment ${lifecycleState.replace(/_/g, " ")}`}
                message="This checkout session did not complete and no entitlement was granted. You can safely start a new checkout session from your campaign."
              />
            ) : null}

            {isReviewOrDispute ? (
              <AlertBanner
                tone="warning"
                title={`Billing status: ${lifecycleState.replace(/_/g, " ")}`}
                message={
                  reviewReason ||
                  "This order requires billing reconciliation or has an active refund/dispute record. Do not pay twice — contact support with your order ID."
                }
              />
            ) : null}

            {lifecycleState === "unknown" ? (
              <AlertBanner
                tone="warning"
                title="Order reference missing"
                message="No order reference was found in this return link. Open Billing to inspect your recent orders."
              />
            ) : null}

            <div className="gt-row">
              {isPaid ? (
                <Link
                  to={campaignId ? `/app/campaigns/${encodeURIComponent(campaignId)}/setup` : "/app"}
                  className="gt-cta-link gt-cta-primary"
                >
                  <span>Continue to Play Console setup</span>
                  <ArrowRight size={16} aria-hidden="true" />
                </Link>
              ) : null}

              {isPending ? (
                <Button
                  variant="primary"
                  loading={checking}
                  disabled={checking}
                  onClick={() => void checkStatus()}
                >
                  <RefreshCw size={15} aria-hidden="true" />
                  <span>Check payment status</span>
                </Button>
              ) : null}

              {isFailed && campaignId ? (
                <Link
                  to={`/app/campaigns/${encodeURIComponent(campaignId)}/checkout`}
                  className="gt-cta-link gt-cta-primary"
                >
                  Return to checkout
                </Link>
              ) : null}

              <Link to="/app/billing" className="gt-cta-link gt-cta-secondary">
                View Billing
              </Link>

              {isReviewOrDispute || isFailed ? (
                <Link to="/app/support?category=billing" className="gt-cta-link gt-cta-secondary">
                  Billing support
                </Link>
              ) : null}
            </div>
          </div>
        </Card>
      </div>
    </CustomerShell>
  );
};
