import React, { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Plus, Rocket, Search, Smartphone } from "lucide-react";
import { ConsoleShell } from "../components/ConsoleShell";
import {
  Alert,
  Button,
  ButtonLink,
  EmptyState,
  ProgressBar,
  Skeleton,
  StatusBadge,
  useToast
} from "../components/Primitives";
import { consoleApi } from "../lib/api";
import {
  formatMoney,
  formatPlanName,
  getAppMonogram,
  getAppProgressInfo,
  getPlainAppStatus,
  isUnpaidPendingOrder
} from "../lib/format";
import { ConsoleApiError } from "../lib/types";

export const HomePage: React.FC = () => {
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const [searchTerm, setSearchTerm] = useState("");
  const [cancelingOrderId, setCancelingOrderId] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);

  const overviewQuery = useQuery({
    queryKey: ["console", "overview"],
    queryFn: ({ signal }) => consoleApi.getOverview(signal),
    staleTime: 30_000
  });

  const data = overviewQuery.data;
  const readyPlans = useMemo(
    () => (data?.available_entitlements ?? []).filter((p) => p.can_bind && p.state === "available"),
    [data?.available_entitlements]
  );
  const unpaidOrders = useMemo(
    () => (data?.pending_orders ?? []).filter(isUnpaidPendingOrder),
    [data?.pending_orders]
  );
  const apps = data?.recent_apps ?? [];

  const filteredApps = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return apps;
    return apps.filter(
      (a) => a.name.toLowerCase().includes(q) || a.package_id.toLowerCase().includes(q)
    );
  }, [apps, searchTerm]);

  const handleDismissUnpaid = async (orderId: string) => {
    setCancelingOrderId(orderId);
    setBannerError(null);
    try {
      await consoleApi.cancelPurchase(orderId);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["console", "overview"] }),
        queryClient.invalidateQueries({ queryKey: ["console", "purchases"] })
      ]);
      pushToast({ title: "Unfinished checkout dismissed", tone: "success" });
    } catch (err) {
      const msg =
        err instanceof ConsoleApiError
          ? err.message
          : "Could not dismiss this checkout right now. Please try again.";
      setBannerError(msg);
      pushToast({ title: "Could not dismiss checkout", description: msg, tone: "danger" });
    } finally {
      setCancelingOrderId(null);
    }
  };

  const firstReadyPlan = readyPlans[0] ?? null;
  const firstUnpaidOrder = unpaidOrders[0] ?? null;

  return (
    <ConsoleShell title="My Apps" breadcrumbs={[{ label: "My Apps" }]}>
      <div className="c-stack">
        <div className="c-page-head">
          <div>
            <h1 className="c-page-title">My Apps</h1>
            <p className="c-page-subtitle">
              Track your 14-day Google Play closed testing progress and production access readiness.
            </p>
          </div>
          <div className="c-page-actions">
            <ButtonLink to="/app/start" variant="primary">
              <Plus size={15} aria-hidden="true" />
              New App
            </ButtonLink>
          </div>
        </div>

        {overviewQuery.isError ? (
          <Alert
            tone="danger"
            title="Could not load your apps"
            requestId={overviewQuery.error instanceof ConsoleApiError ? overviewQuery.error.requestId : undefined}
          >
            <div className="c-stack-xs">
              <span>
                {overviewQuery.error instanceof ConsoleApiError
                  ? overviewQuery.error.message
                  : "Something went wrong loading your console overview."}
              </span>
              <div>
                <Button size="sm" variant="secondary" onClick={() => void overviewQuery.refetch()}>
                  Try again
                </Button>
              </div>
            </div>
          </Alert>
        ) : null}

        {bannerError ? (
          <Alert tone="danger" title="Action failed" onDismiss={() => setBannerError(null)}>
            {bannerError}
          </Alert>
        ) : null}

        {/* Contextual Banner 1: Ready paid plans waiting for an app */}
        {firstReadyPlan ? (
          <div className="c-banner" data-tone="brand" role="region" aria-label="Ready testing plans">
            <div>
              <p className="c-alert-title">
                You have {readyPlans.length} ready {readyPlans.length === 1 ? "plan" : "plans"} — Connect your app now
              </p>
              <p className="c-muted">
                {formatPlanName(firstReadyPlan.plan_snapshot.tier)} plan ({firstReadyPlan.plan_snapshot.service_days}{" "}
                days, {firstReadyPlan.plan_snapshot.target_testers}+ human testers) is paid and ready to set up.
              </p>
            </div>
            <ButtonLink to={`/app/setup/${encodeURIComponent(firstReadyPlan.id)}`} variant="primary">
              Connect app
              <ArrowRight size={15} aria-hidden="true" />
            </ButtonLink>
          </div>
        ) : null}

        {/* Contextual Banner 2: Unfinished unpaid checkout (dismissible!) */}
        {firstUnpaidOrder ? (
          <div className="c-banner" data-tone="warning" role="region" aria-label="Unfinished checkout">
            <div>
              <p className="c-alert-title">
                Unfinished checkout — {formatPlanName(firstUnpaidOrder.plan_snapshot.tier)} plan (
                {formatMoney(firstUnpaidOrder.amount_cents, firstUnpaidOrder.currency)})
              </p>
              <p className="c-muted">
                Complete payment to activate your plan, or dismiss this order to start fresh.
              </p>
            </div>
            <div className="c-row">
              {firstUnpaidOrder.checkout_url && firstUnpaidOrder.checkout_url.startsWith("https://") ? (
                <a href={firstUnpaidOrder.checkout_url} className="c-btn c-btn-primary c-btn-sm">
                  Resume payment
                </a>
              ) : (
                <ButtonLink
                  to={`/app/billing/orders/${encodeURIComponent(firstUnpaidOrder.id)}`}
                  variant="primary"
                  size="sm"
                >
                  Resume payment
                </ButtonLink>
              )}
              <Button
                variant="secondary"
                size="sm"
                loading={cancelingOrderId === firstUnpaidOrder.id}
                onClick={() => void handleDismissUnpaid(firstUnpaidOrder.id)}
              >
                Dismiss
              </Button>
            </div>
          </div>
        ) : null}

        {/* Loading state */}
        {overviewQuery.isLoading ? (
          <div className="c-stack-sm" aria-label="Loading apps">
            <Skeleton variant="card" />
            <Skeleton variant="card" />
          </div>
        ) : null}

        {/* Search bar when >= 4 apps */}
        {!overviewQuery.isLoading && apps.length >= 4 ? (
          <div className="c-field">
            <label htmlFor="console-app-search" className="c-sr-only">
              Search your apps
            </label>
            <div className="c-inline-form">
              <input
                id="console-app-search"
                type="search"
                className="c-input"
                placeholder="Filter by app name or package ID..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
          </div>
        ) : null}

        {/* Apps List */}
        {!overviewQuery.isLoading && filteredApps.length > 0 ? (
          <div className="c-app-list">
            {filteredApps.map((app) => {
              const badge = getPlainAppStatus(app.service_state, app.setup_state);
              const progress = getAppProgressInfo(app);
              return (
                <article key={app.campaign_id} className="c-app-row">
                  <Link to={`/app/campaigns/${encodeURIComponent(app.campaign_id)}`} className="c-app-identity">
                    <span className="c-monogram" aria-hidden="true">
                      {getAppMonogram(app.name, app.package_id)}
                    </span>
                    <div className="c-app-meta">
                      <div className="c-row">
                        <span className="c-app-name">{app.name}</span>
                        <StatusBadge label={badge.label} tone={badge.tone} />
                      </div>
                      <div className="c-app-pkg">{app.package_id}</div>
                    </div>
                  </Link>

                  <div className="c-app-progress">
                    <div className="c-row-between">
                      <span className="c-subtle">{progress.label}</span>
                      <span className="c-subtle">{formatPlanName(app.plan_snapshot.tier)}</span>
                    </div>
                    <ProgressBar value={progress.pct} label={`${app.name}: ${progress.label}`} />
                  </div>

                  <div>
                    <ButtonLink to={progress.ctaHref} variant="secondary" size="sm">
                      {progress.ctaLabel}
                      <ArrowRight size={14} aria-hidden="true" />
                    </ButtonLink>
                  </div>
                </article>
              );
            })}
          </div>
        ) : null}

        {/* Filtered zero-match state */}
        {!overviewQuery.isLoading && apps.length > 0 && filteredApps.length === 0 ? (
          <EmptyState
            icon={<Search size={20} aria-hidden="true" />}
            title="No matching apps"
            description={`No apps matched "${searchTerm}".`}
            action={
              <Button variant="secondary" onClick={() => setSearchTerm("")}>
                Clear filter
              </Button>
            }
          />
        ) : null}

        {/* Calm empty state when 0 apps & 0 ready plans */}
        {!overviewQuery.isLoading && apps.length === 0 && readyPlans.length === 0 ? (
          <EmptyState
            icon={<Smartphone size={22} aria-hidden="true" />}
            title="Ready to test your Android app?"
            description="Coordinate 12+ real human testers for 14 consecutive days, collect actionable feedback, and prepare your Google Play Production Access application."
            action={
              <ButtonLink to="/app/start" variant="primary" size="lg">
                <Rocket size={16} aria-hidden="true" />
                Test Your First App
                <ArrowRight size={15} aria-hidden="true" />
              </ButtonLink>
            }
          />
        ) : null}
      </div>
    </ConsoleShell>
  );
};
