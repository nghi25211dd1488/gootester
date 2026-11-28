import React, { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, CreditCard, Gift, Layers, Plus, Sparkles, Wallet } from "lucide-react";
import { ConsoleShell } from "../components/ConsoleShell";
import {
  Alert,
  Button,
  ButtonLink,
  Card,
  CopyBox,
  Drawer,
  EmptyState,
  FormField,
  ProgressBar,
  Skeleton,
  StatusBadge,
  useToast
} from "../components/Primitives";
import { consoleApi } from "../lib/api";
import {
  createIdempotencyKey,
  formatDate,
  formatDateTime,
  formatMoney,
  formatPlanName,
  formatWalletMoney,
  getPlainOrderStatus,
  isUnpaidPendingOrder,
  resolveShareUrl,
  type BadgeTone
} from "../lib/format";
import { ConsoleApiError, type OwnedBundleItem, type PlanTier } from "../lib/types";

function getBundleStatusBadge(status: OwnedBundleItem["status"]): { label: string; tone: BadgeTone } {
  switch (status) {
    case "active":
      return { label: "Active", tone: "success" };
    case "pending_payment":
      return { label: "Payment Pending", tone: "warning" };
    case "exhausted":
      return { label: "All Slots Used", tone: "neutral" };
    case "refunded":
      return { label: "Refunded", tone: "neutral" };
    case "canceled":
    default:
      return { label: "Canceled", tone: "neutral" };
  }
}

export const BillingPage: React.FC = () => {
  const { orderId: routeOrderId } = useParams<{ orderId?: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { pushToast } = useToast();

  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(routeOrderId || null);
  const [refundReason, setRefundReason] = useState("");
  const [refundSubmitting, setRefundSubmitting] = useState(false);
  const [refundErr, setRefundErr] = useState<string | null>(null);
  const [canceling, setCanceling] = useState(false);
  const [cancelErr, setCancelErr] = useState<string | null>(null);

  // Wave V16: Credit Wallet, Referral Claim & Multi-App Bundle Slot Claim state
  const [claimCodeInput, setClaimCodeInput] = useState("");
  const [claimingReferral, setClaimingReferral] = useState(false);
  const [claimErr, setClaimErr] = useState<string | null>(null);
  const [redeemingTier, setRedeemingTier] = useState<PlanTier | null>(null);
  const [walletErr, setWalletErr] = useState<string | null>(null);
  const [claimingBundleId, setClaimingBundleId] = useState<string | null>(null);
  const [bundleErr, setBundleErr] = useState<string | null>(null);

  useEffect(() => {
    setSelectedOrderId(routeOrderId || null);
  }, [routeOrderId]);

  const purchasesQuery = useQuery({
    queryKey: ["console", "purchases"],
    queryFn: ({ signal }) => consoleApi.listPurchases(signal)
  });

  const referralsQuery = useQuery({
    queryKey: ["console", "referrals"],
    queryFn: ({ signal }) => consoleApi.getReferralsAndWallet(signal),
    retry: false
  });

  const bundlesQuery = useQuery({
    queryKey: ["console", "bundles"],
    queryFn: ({ signal }) => consoleApi.getBundles(signal),
    retry: false
  });

  const orderDetailQuery = useQuery({
    queryKey: ["console", "purchase-detail", selectedOrderId],
    queryFn: ({ signal }) => consoleApi.getPurchaseDetail(selectedOrderId!, signal),
    enabled: Boolean(selectedOrderId)
  });

  const openOrder = (id: string) => {
    setRefundReason("");
    setRefundErr(null);
    setCancelErr(null);
    setSelectedOrderId(id);
    navigate(`/app/billing/orders/${encodeURIComponent(id)}`, { replace: false });
  };

  const closeDrawer = () => {
    setSelectedOrderId(null);
    if (routeOrderId) {
      navigate("/app/billing", { replace: true });
    }
  };

  const handleCancelUnpaid = async (id: string) => {
    setCanceling(true);
    setCancelErr(null);
    try {
      await consoleApi.cancelPurchase(id);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["console", "purchases"] }),
        queryClient.invalidateQueries({ queryKey: ["console", "purchase-detail", id] }),
        queryClient.invalidateQueries({ queryKey: ["console", "overview"] })
      ]);
      pushToast({ title: "Unpaid order canceled", tone: "success" });
    } catch (err) {
      setCancelErr(err instanceof ConsoleApiError ? err.message : "Could not cancel this order right now.");
    } finally {
      setCanceling(false);
    }
  };

  const handleRequestRefund = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!selectedOrderId) return;
    setRefundErr(null);
    const trimmed = refundReason.trim();
    if (trimmed.length < 5) {
      setRefundErr("Enter at least 5 characters explaining your refund request.");
      return;
    }
    setRefundSubmitting(true);
    try {
      const idem = createIdempotencyKey("ref");
      await consoleApi.requestOrderRefund(
        selectedOrderId,
        { reason: trimmed, idempotency_key: idem },
        idem
      );
      setRefundReason("");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["console", "purchase-detail", selectedOrderId] }),
        queryClient.invalidateQueries({ queryKey: ["console", "purchases"] }),
        queryClient.invalidateQueries({ queryKey: ["console", "overview"] })
      ]);
      pushToast({
        title: "Refund request submitted",
        description: "Our team will review your request and update this order.",
        tone: "success"
      });
    } catch (err) {
      setRefundErr(err instanceof ConsoleApiError ? err.message : "Could not submit your refund request.");
    } finally {
      setRefundSubmitting(false);
    }
  };

  const handleClaimReferral = async (ev: React.FormEvent) => {
    ev.preventDefault();
    const cleaned = claimCodeInput.trim().toUpperCase();
    if (!cleaned) {
      setClaimErr("Enter a friend's referral code (for example, GOO-ABC123).");
      return;
    }
    setClaimErr(null);
    setClaimingReferral(true);
    try {
      const res = await consoleApi.claimReferralCode({ code: cleaned });
      setClaimCodeInput("");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["console", "referrals"] }),
        queryClient.invalidateQueries({ queryKey: ["console", "bundles"] })
      ]);
      pushToast({
        title: `+${formatWalletMoney(res.bonus_cents, referralsQuery.data?.wallet.currency)} welcome credit added!`,
        description: res.message || `Applied referral code ${res.referral_code}.`,
        tone: "success"
      });
    } catch (err) {
      setClaimErr(err instanceof ConsoleApiError ? err.message : "Could not claim this referral code.");
    } finally {
      setClaimingReferral(false);
    }
  };

  const handleRedeemWalletPlan = async (tier: PlanTier) => {
    setWalletErr(null);
    setRedeemingTier(tier);
    try {
      const idem = createIdempotencyKey("wal");
      const res = await consoleApi.redeemWalletPlan({ tier, idempotency_key: idem }, idem);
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
      navigate(dest);
    } catch (err) {
      setWalletErr(err instanceof ConsoleApiError ? err.message : "Could not redeem your wallet credit right now.");
    } finally {
      setRedeemingTier(null);
    }
  };

  const handleClaimBundleSlot = async (bundleId: string) => {
    setBundleErr(null);
    setClaimingBundleId(bundleId);
    try {
      const idem = createIdempotencyKey("bsl");
      const res = await consoleApi.claimBundleSlot(bundleId, { idempotency_key: idem }, idem);
      await queryClient.invalidateQueries({ queryKey: ["console"] });
      pushToast({
        title: "App plan slot claimed!",
        description: `${res.remaining_slots} ${res.remaining_slots === 1 ? "slot" : "slots"} remaining in your bundle.`,
        tone: "success"
      });
      const dest =
        res.next_url && res.next_url.startsWith("/")
          ? res.next_url
          : `/app/setup/${encodeURIComponent(res.entitlement_id)}`;
      navigate(dest);
    } catch (err) {
      setBundleErr(err instanceof ConsoleApiError ? err.message : "Could not claim an app slot right now.");
    } finally {
      setClaimingBundleId(null);
    }
  };

  const orders = purchasesQuery.data?.items ?? [];
  const readyPlans = (purchasesQuery.data?.available_entitlements ?? []).filter(
    (p) => p.can_bind && p.state === "available"
  );
  const referrals = referralsQuery.data ?? null;
  const ownedBundles = bundlesQuery.data?.owned_bundles ?? [];
  const referralShareUrl = referrals ? resolveShareUrl(referrals.share_url) : "";
  const rewardMajor = referrals ? formatWalletMoney(referrals.reward_amount_cents, referrals.wallet.currency) : "$2.00";

  const activeOrder = orderDetailQuery.data?.order ?? null;
  const activeBadge = activeOrder ? getPlainOrderStatus(activeOrder) : null;
  const canRequestRefund = Boolean(
    orderDetailQuery.data &&
      activeOrder &&
      activeOrder.amount_cents > 0 &&
      (orderDetailQuery.data.allowed_actions.includes("request_refund") ||
        activeOrder.payment_state === "paid" ||
        activeOrder.payment_state === "paid_verified") &&
      orderDetailQuery.data.refund_requests.length === 0
  );

  return (
    <ConsoleShell title="Billing" breadcrumbs={[{ label: "My Apps", to: "/app" }, { label: "Billing" }]}>
      <div className="c-stack">
        <div className="c-page-head">
          <div>
            <h1 className="c-page-title">Billing &amp; Plans</h1>
            <p className="c-page-subtitle">View receipts, unused ready plans, and manage refunds.</p>
          </div>
          <div className="c-page-actions">
            <ButtonLink to="/app/start" variant="primary">
              <Plus size={15} aria-hidden="true" />
              Buy Plan
            </ButtonLink>
          </div>
        </div>

        {/* Ready Unused Plans */}
        {readyPlans.length > 0 ? (
          <div className="c-stack-sm">
            {readyPlans.map((plan) => (
              <div key={plan.id} className="c-banner" data-tone="brand">
                <div>
                  <p className="c-alert-title">
                    Ready to set up: {formatPlanName(plan.plan_snapshot.tier)} Plan ({plan.plan_snapshot.service_days}{" "}
                    days)
                  </p>
                  <p className="c-muted">
                    Includes {plan.plan_snapshot.target_testers}+ real human testers · Purchased{" "}
                    {formatDate(plan.granted_at)}
                  </p>
                </div>
                <ButtonLink to={`/app/setup/${encodeURIComponent(plan.id)}`} variant="primary" size="sm">
                  Connect App
                  <ArrowRight size={14} aria-hidden="true" />
                </ButtonLink>
              </div>
            ))}
          </div>
        ) : null}

        {/* Owned Multi-App Credit Bundles */}
        {ownedBundles.length > 0 ? (
          <Card>
            <div className="c-stack-sm">
              <div className="c-row-between">
                <div className="c-stack-xs">
                  <div className="c-row">
                    <Layers size={16} aria-hidden="true" />
                    <h2 className="c-section-title">Owned Multi-App Credit Bundles</h2>
                  </div>
                  <p className="c-subtle">
                    Claim any available app slot whenever you&apos;re ready to launch another Android closed test.
                  </p>
                </div>
                <ButtonLink to="/app/start?mode=bundles" variant="secondary" size="sm">
                  Buy another bundle
                </ButtonLink>
              </div>

              {bundleErr ? <Alert tone="danger">{bundleErr}</Alert> : null}

              <div className="c-bundle-owned-list">
                {ownedBundles.map((bundle) => {
                  const statusBadge = getBundleStatusBadge(bundle.status);
                  const usedSlots = Math.max(0, bundle.total_slots - bundle.remaining_slots);
                  const canClaim = bundle.status === "active" && bundle.remaining_slots > 0;
                  return (
                    <div key={bundle.id} className="c-bundle-owned-card">
                      <div className="c-stack-xs c-bundle-owned-info">
                        <div className="c-row">
                          <strong>
                            {formatPlanName(bundle.plan_tier)} {bundle.total_slots}-App Bundle
                          </strong>
                          <StatusBadge label={statusBadge.label} tone={statusBadge.tone} />
                          {bundle.wallet_bonus_cents > 0 ? (
                            <StatusBadge
                              label={`+${formatMoney(bundle.wallet_bonus_cents, bundle.currency)} wallet bonus`}
                              tone="info"
                            />
                          ) : null}
                        </div>
                        <div className="c-muted">
                          <strong>{bundle.remaining_slots}</strong> of {bundle.total_slots} app slots left · Purchased{" "}
                          {formatDate(bundle.created_at)}
                        </div>
                        <ProgressBar
                          value={usedSlots}
                          max={Math.max(1, bundle.total_slots)}
                          label={`${usedSlots} of ${bundle.total_slots} bundle app slots claimed`}
                        />
                      </div>

                      <div className="c-bundle-owned-cta">
                        {canClaim ? (
                          <Button
                            variant="primary"
                            size="sm"
                            loading={claimingBundleId === bundle.id}
                            disabled={claimingBundleId !== null}
                            onClick={() => void handleClaimBundleSlot(bundle.id)}
                          >
                            Claim 1 App Plan
                            <ArrowRight size={14} aria-hidden="true" />
                          </Button>
                        ) : bundle.status === "pending_payment" &&
                          bundle.checkout_url &&
                          /^https?:\/\//i.test(bundle.checkout_url) ? (
                          <a href={bundle.checkout_url} className="c-btn c-btn-secondary c-btn-sm">
                            Resume checkout
                          </a>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </Card>
        ) : null}

        {/* Credit Wallet & Refer-a-Dev ($2 Give / $2 Get) */}
        {referrals ? (
          <Card className="c-wallet-card">
            <div className="c-wallet-split">
              {/* Left Column: Credit Wallet Balance + Compact 3-Row Redeem List + Collapsible Ledger */}
              <div className="c-wallet-col-left">
                <div className="c-wallet-top-row">
                  <div className="c-row">
                    <Wallet size={16} aria-hidden="true" />
                    <h2 className="c-section-title">Credit Wallet &amp; Refer-a-Dev</h2>
                  </div>

                  <div className="c-wallet-balance-pill">
                    <span className="c-sr-only">Wallet Balance</span>
                    <span className="c-wallet-balance-val">
                      {formatWalletMoney(referrals.wallet.balance_cents, referrals.wallet.currency)}
                    </span>
                    <span className="c-wallet-balance-meta">
                      Earned {formatWalletMoney(referrals.wallet.total_earned_cents, referrals.wallet.currency)} · Spent{" "}
                      {formatWalletMoney(referrals.wallet.total_spent_cents, referrals.wallet.currency)}
                    </span>
                  </div>
                </div>

                {walletErr ? <Alert tone="danger">{walletErr}</Alert> : null}

                {/* 1-Click Redeem for Free Plan */}
                {referrals.wallet.redeemable_tiers.length > 0 ? (
                  <div className="c-stack-xs">
                    <h3 className="c-label">Redeem for a Free Plan</h3>
                    <div className="c-wallet-redeem-list">
                      {referrals.wallet.redeemable_tiers.map((tierOption) => {
                        const canAfford =
                          tierOption.affordable && referrals.wallet.balance_cents >= tierOption.amount_cents;
                        const shortfallCents = Math.max(0, tierOption.amount_cents - referrals.wallet.balance_cents);
                        return (
                          <div
                            key={tierOption.tier}
                            className="c-wallet-tier-card"
                            data-affordable={canAfford}
                          >
                            <div className="c-wallet-tier-copy">
                              <span className="c-wallet-tier-name">
                                {tierOption.name || formatPlanName(tierOption.tier)} ·{" "}
                                {formatMoney(tierOption.amount_cents, referrals.wallet.currency)}
                              </span>
                              <span className="c-subtle">
                                {canAfford
                                  ? "Instant activation — $0 due"
                                  : `${formatWalletMoney(shortfallCents, referrals.wallet.currency)} more needed`}
                              </span>
                            </div>
                            <Button
                              size="sm"
                              variant={canAfford ? "primary" : "secondary"}
                              className="c-wallet-tier-btn"
                              disabled={!canAfford || redeemingTier !== null}
                              loading={redeemingTier === tierOption.tier}
                              onClick={() => void handleRedeemWalletPlan(tierOption.tier)}
                            >
                              <Sparkles size={13} aria-hidden="true" />
                              Redeem {formatPlanName(tierOption.tier)}
                            </Button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : null}

                {/* Collapsible Recent Wallet Ledger */}
                {referrals.recent_entries.length > 0 ? (
                  <details className="c-details">
                    <summary className="c-details-summary">
                      <span>Recent wallet activity ({referrals.recent_entries.length})</span>
                      <span className="c-subtle">Show history</span>
                    </summary>
                    <div className="c-details-body">
                      <ul className="c-wallet-ledger" aria-label="Recent wallet credit entries">
                        {referrals.recent_entries.map((entry) => {
                          const positive = entry.delta_cents >= 0;
                          return (
                            <li key={entry.id} className="c-wallet-ledger-row">
                              <div>
                                <strong>{entry.note || entry.entry_type.replace(/_/g, " ")}</strong>
                                <div className="c-subtle">{formatDateTime(entry.created_at)}</div>
                              </div>
                              <span className="c-wallet-ledger-delta" data-positive={positive}>
                                {positive ? "+" : "-"}
                                {formatWalletMoney(Math.abs(entry.delta_cents), referrals.wallet.currency)}
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  </details>
                ) : null}
              </div>

              {/* Right Column: Refer-a-Dev ($2 Give / $2 Get) + Referral Link + Claim Code */}
              <div className="c-wallet-col-right">
                <div className="c-wallet-referral-box">
                  <div className="c-row-between">
                    <div className="c-row">
                      <Gift size={15} aria-hidden="true" />
                      <h3 className="c-section-title">Refer-a-Dev</h3>
                      <StatusBadge label={`${rewardMajor} Give · ${rewardMajor} Get`} tone="success" />
                    </div>
                  </div>

                  <div className="c-row-between">
                    <span className="c-wallet-code-pill c-mono">{referrals.referral_code}</span>
                    <div className="c-row">
                      <StatusBadge
                        label={`${referrals.stats.total_referrals} invited`}
                        tone="neutral"
                      />
                      <StatusBadge
                        label={`${referrals.stats.rewarded_referrals} rewarded`}
                        tone={referrals.stats.rewarded_referrals > 0 ? "success" : "neutral"}
                      />
                      {referrals.stats.pending_referrals > 0 ? (
                        <StatusBadge label={`${referrals.stats.pending_referrals} pending`} tone="info" />
                      ) : null}
                    </div>
                  </div>

                  <p className="c-subtle">
                    Give fellow Android developers {rewardMajor} welcome credit and earn {rewardMajor} when they launch
                    their first closed test.
                  </p>
                  {referralShareUrl ? <CopyBox value={referralShareUrl} label="Referral link" /> : null}
                </div>

                {/* Claim a Friend's Referral Code */}
                {referrals.can_claim_referral ? (
                  <form className="c-stack-xs" onSubmit={(ev) => void handleClaimReferral(ev)}>
                    <label htmlFor="billing-referral-claim-input" className="c-label">
                      <span>Have a friend&apos;s referral code? Claim +{rewardMajor} welcome credit</span>
                    </label>
                    <div className="c-inline-form">
                      <input
                        id="billing-referral-claim-input"
                        type="text"
                        className="c-input c-mono"
                        placeholder="GOO-XXXXXX"
                        value={claimCodeInput}
                        disabled={claimingReferral}
                        onChange={(e) => {
                          setClaimCodeInput(e.target.value.toUpperCase());
                          if (claimErr) setClaimErr(null);
                        }}
                      />
                      <Button type="submit" variant="secondary" loading={claimingReferral}>
                        Claim +{rewardMajor}
                      </Button>
                    </div>
                    {claimErr ? (
                      <span className="c-error-text" role="alert">
                        {claimErr}
                      </span>
                    ) : null}
                  </form>
                ) : referrals.referred_by_code ? (
                  <p className="c-subtle">
                    Welcome credit claimed using code <strong className="c-mono">{referrals.referred_by_code}</strong>.
                  </p>
                ) : null}
              </div>
            </div>
          </Card>
        ) : null}

        {purchasesQuery.isError ? (
          <Alert tone="danger" title="Could not load orders">
            <div className="c-stack-xs">
              <span>
                {purchasesQuery.error instanceof ConsoleApiError
                  ? purchasesQuery.error.message
                  : "Unable to load your billing history."}
              </span>
              <div>
                <Button size="sm" variant="secondary" onClick={() => void purchasesQuery.refetch()}>
                  Retry
                </Button>
              </div>
            </div>
          </Alert>
        ) : null}

        {purchasesQuery.isLoading ? (
          <div className="c-stack-sm">
            <Skeleton variant="card" />
            <Skeleton variant="card" />
          </div>
        ) : null}

        {!purchasesQuery.isLoading && orders.length === 0 ? (
          <EmptyState
            icon={<CreditCard size={20} aria-hidden="true" />}
            title="No orders yet"
            description="Plans are one-time per Android app with no recurring subscription."
            action={
              <ButtonLink to="/app/start" variant="primary">
                Choose a Plan
              </ButtonLink>
            }
          />
        ) : null}

        {!purchasesQuery.isLoading && orders.length > 0 ? (
          <div className="c-stack-xs">
            <div className="c-row-between">
              <div className="c-row">
                <h2 className="c-section-title">Order History</h2>
                <StatusBadge
                  label={`${orders.length} ${orders.length === 1 ? "order" : "orders"}`}
                  tone="neutral"
                />
              </div>
              <span className="c-subtle">Select any order to view receipts or request a refund.</span>
            </div>
            <div className="c-table-wrap">
              <table className="c-table">
                <thead>
                  <tr>
                    <th>Plan</th>
                    <th>App</th>
                    <th>Date</th>
                    <th>Amount</th>
                    <th>Status</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {orders.map((order) => {
                    const badge = getPlainOrderStatus(order);
                    return (
                      <tr key={order.id}>
                        <td data-label="Plan">
                          <strong>{formatPlanName(order.plan_snapshot.tier)}</strong>
                        </td>
                        <td data-label="App">{order.app?.name || "Not connected yet"}</td>
                        <td data-label="Date">{formatDate(order.created_at)}</td>
                        <td data-label="Amount">{formatMoney(order.amount_cents, order.currency)}</td>
                        <td data-label="Status">
                          <StatusBadge label={badge.label} tone={badge.tone} />
                        </td>
                        <td data-no-label="true">
                          <Button size="sm" variant="secondary" onClick={() => openOrder(order.id)}>
                            Details
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}
      </div>

      {/* Order Detail Slide-Over Drawer */}
      <Drawer open={Boolean(selectedOrderId)} onClose={closeDrawer} title="Order Details">
        {orderDetailQuery.isLoading ? (
          <div className="c-stack-sm">
            <Skeleton variant="title" />
            <Skeleton variant="card" />
          </div>
        ) : orderDetailQuery.isError ? (
          <Alert tone="danger" title="Could not load order details">
            {orderDetailQuery.error instanceof ConsoleApiError
              ? orderDetailQuery.error.message
              : "Order not found."}
          </Alert>
        ) : activeOrder ? (
          <div className="c-stack">
            <div className="c-row-between">
              <div>
                <h3 className="c-section-title">{formatPlanName(activeOrder.plan_snapshot.tier)} Plan</h3>
                <span className="c-subtle">{formatDateTime(activeOrder.created_at)}</span>
              </div>
              {activeBadge ? <StatusBadge label={activeBadge.label} tone={activeBadge.tone} /> : null}
            </div>

            <Card subtle tight>
              <div className="c-stack-xs">
                <div className="c-summary-line">
                  <span className="c-muted">Order reference</span>
                  <span className="c-mono">{activeOrder.support_ref || activeOrder.id}</span>
                </div>
                <div className="c-summary-line">
                  <span className="c-muted">Testing window</span>
                  <span>
                    {activeOrder.plan_snapshot.service_days} days · {activeOrder.plan_snapshot.target_testers}+ testers
                  </span>
                </div>
                {activeOrder.discount_cents > 0 ? (
                  <div className="c-summary-line">
                    <span className="c-muted">Discount</span>
                    <span>-{formatMoney(activeOrder.discount_cents, activeOrder.currency)}</span>
                  </div>
                ) : null}
                <div className="c-summary-line c-summary-total">
                  <span>Total</span>
                  <span>{formatMoney(activeOrder.amount_cents, activeOrder.currency)}</span>
                </div>
              </div>
            </Card>

            {/* Quick action for ready plan */}
            {orderDetailQuery.data?.entitlement?.can_bind ? (
              <ButtonLink
                to={`/app/setup/${encodeURIComponent(orderDetailQuery.data.entitlement.id)}`}
                variant="primary"
                block
              >
                Connect this plan to an app
                <ArrowRight size={15} aria-hidden="true" />
              </ButtonLink>
            ) : activeOrder.campaign_id ? (
              <ButtonLink
                to={`/app/campaigns/${encodeURIComponent(activeOrder.campaign_id)}`}
                variant="secondary"
                block
              >
                Open connected app
              </ButtonLink>
            ) : null}

            {/* Unpaid order actions */}
            {isUnpaidPendingOrder(activeOrder) ? (
              <div className="c-stack-sm">
                {activeOrder.checkout_url && activeOrder.checkout_url.startsWith("https://") ? (
                  <a href={activeOrder.checkout_url} className="c-btn c-btn-primary c-btn-block">
                    Resume checkout
                  </a>
                ) : null}
                {cancelErr ? <Alert tone="danger">{cancelErr}</Alert> : null}
                <Button
                  variant="danger"
                  block
                  loading={canceling}
                  onClick={() => void handleCancelUnpaid(activeOrder.id)}
                >
                  Cancel unpaid order
                </Button>
              </div>
            ) : null}

            {/* Existing refund requests */}
            {(orderDetailQuery.data?.refund_requests.length ?? 0) > 0 ? (
              <div className="c-stack-xs">
                <div className="c-divider" />
                <h3 className="c-section-title">Refund request</h3>
                {orderDetailQuery.data!.refund_requests.map((rr) => (
                  <Alert key={rr.id} tone="info" title={`Status: ${rr.status}`}>
                    <div className="c-stack-xs">
                      <span>{rr.reason}</span>
                      {rr.decision_reason ? <span className="c-subtle">{rr.decision_reason}</span> : null}
                    </div>
                  </Alert>
                ))}
              </div>
            ) : null}

            {/* Request Refund form */}
            {canRequestRefund ? (
              <form className="c-stack-sm" onSubmit={(ev) => void handleRequestRefund(ev)}>
                <div className="c-divider" />
                <h3 className="c-section-title">Request a refund</h3>
                <FormField
                  label="Reason for refund"
                  rightMeta={`${refundReason.trim().length} / 5+ chars`}
                  hint="Requests are reviewed according to our Refund Policy."
                >
                  {(fp) => (
                    <textarea
                      {...fp}
                      className="c-textarea"
                      placeholder="Tell us why you need a refund..."
                      value={refundReason}
                      onChange={(e) => setRefundReason(e.target.value)}
                    />
                  )}
                </FormField>
                {refundErr ? <Alert tone="danger">{refundErr}</Alert> : null}
                <Button type="submit" variant="secondary" block loading={refundSubmitting}>
                  Submit refund request
                </Button>
              </form>
            ) : null}
          </div>
        ) : null}
      </Drawer>
    </ConsoleShell>
  );
};
