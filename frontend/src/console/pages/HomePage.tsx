import React, { Suspense, lazy, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  ArrowRight,
  Cpu,
  FileArchive,
  GitBranch,
  Rocket,
  Search,
  ShieldCheck,
  Terminal,
  Users,
  Wallet
} from "lucide-react";
import { ConsoleShell } from "../components/ConsoleShell";
import { Alert, Button, ButtonLink, Card, EmptyState, Skeleton, StatusBadge, useToast } from "../components/Primitives";
import { consoleApi } from "../lib/api";

const ApkPolicyAuditCard = lazy(() =>
  import("../components/ApkPolicyAuditCard").then((m) => ({ default: m.ApkPolicyAuditCard }))
);
import type { ApkPlayPolicyAudit } from "../lib/apkParser";
import {
  formatMoney,
  formatPlanName,
  formatWalletMoney,
  getAppMonogram,
  getAppProgressInfo,
  getPlainAppStatus,
  isUnpaidPendingOrder
} from "../lib/format";
import { ConsoleApiError, type OverviewAppSummary } from "../lib/types";

type StatusFilter = "all" | "action_needed" | "testing" | "ready";

function categorizeApp(app: OverviewAppSummary): Exclude<StatusFilter, "all"> {
  if (
    app.service_state === "setup_incomplete" ||
    app.service_state === "awaiting_payment" ||
    app.service_state === "review_hold" ||
    app.setup_state === "missing" ||
    app.setup_state === "draft" ||
    app.setup_state === "review_required"
  ) {
    return "action_needed";
  }
  if (app.service_state === "ready_for_play_apply" || app.service_state === "completed") {
    return "ready";
  }
  return "testing";
}

export const HomePage: React.FC = () => {
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [cancelingOrderId, setCancelingOrderId] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);

  // Quick Workbench local APK scanner state
  const apkInputRef = useRef<HTMLInputElement | null>(null);
  const [apkScanErr, setApkScanErr] = useState<string | null>(null);
  const [apkScan, setApkScan] = useState<{
    fileName: string;
    appPackage: string;
    targetSdk: number | null;
    minSdk: number | null;
    permissionsCount: number;
    nativeAbis: string[];
    audit: ApkPlayPolicyAudit;
  } | null>(null);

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
  const portfolio = data?.portfolio_summary ?? null;

  const filterCounts = useMemo(() => {
    const counts = { all: apps.length, action_needed: 0, testing: 0, ready: 0 };
    for (const app of apps) {
      counts[categorizeApp(app)] += 1;
    }
    return counts;
  }, [apps]);

  const filteredApps = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return apps.filter((a) => {
      if (statusFilter !== "all" && categorizeApp(a) !== statusFilter) return false;
      if (q && !a.name.toLowerCase().includes(q) && !a.package_id.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [apps, searchTerm, statusFilter]);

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

  const handleQuickApkScan = async (file: File | null | undefined) => {
    if (!file) return;
    setApkScanErr(null);
    try {
      const { parseApkFileLocally } = await import("../lib/apkParser");
      const parsed = await parseApkFileLocally(file);
      if (parsed.is_aab) {
        setApkScan(null);
        setApkScanErr(
          parsed.error || "Detected an .aab bundle — pick a universal .apk for full local manifest checks."
        );
        return;
      }
      if (!parsed.is_valid) {
        setApkScan(null);
        setApkScanErr(parsed.error || "Could not read AndroidManifest.xml from this archive.");
        return;
      }
      setApkScan({
        fileName: file.name,
        appPackage: parsed.app_package || "",
        targetSdk: parsed.target_sdk,
        minSdk: parsed.min_sdk,
        permissionsCount: parsed.permissions.length,
        nativeAbis: parsed.native_abis,
        audit: parsed.policy_audit
      });
    } catch {
      setApkScanErr("Could not inspect this file locally. Select a valid .apk archive.");
    }
  };

  const firstReadyPlan = readyPlans[0] ?? null;
  const firstUnpaidOrder = unpaidOrders[0] ?? null;

  const activeAppsCount = data?.counts?.active_apps ?? filterCounts.testing;
  const actionNeededCount = data?.counts?.action_required ?? filterCounts.action_needed;
  const verifiedHumanTesters =
    portfolio?.total_verified_human_testers ??
    apps.reduce((sum, app) => sum + Math.max(0, app.observed_opt_ins ?? 0), 0);
  const totalQaRuns =
    portfolio?.total_qa_runs ?? apps.reduce((sum, app) => sum + Math.max(0, app.qa_summary?.verified_runs ?? 0), 0);
  const totalMeasuredCrashes =
    portfolio?.total_measured_crashes ??
    apps.reduce((sum, app) => sum + Math.max(0, app.qa_summary?.measured_crashes ?? 0), 0);
  const walletBalanceCents = portfolio?.wallet_balance_cents ?? 0;
  const walletCurrency = portfolio?.wallet_currency ?? "USD";
  const bundleSlots = portfolio?.active_bundle_slots ?? 0;

  return (
    <ConsoleShell title="My Apps" breadcrumbs={[{ label: "My Apps" }]}>
      <div className="c-stack">
        <div className="c-page-head">
          <div>
            <h1 className="c-page-title">My Apps</h1>
            <p className="c-page-subtitle">
              Track 14-day human closed testing cohorts, real-device QA health, and Play readiness.
            </p>
          </div>
          {readyPlans.length > 0 && firstReadyPlan ? (
            <div className="c-page-actions">
              <ButtonLink to={`/app/setup/${encodeURIComponent(firstReadyPlan.id)}`} variant="secondary" size="sm">
                Connect Ready Plan ({readyPlans.length})
                <ArrowRight size={14} aria-hidden="true" />
              </ButtonLink>
            </div>
          ) : null}
        </div>

        {/* Top KPI Bento Ribbon (Frame-1 from Single-RTT Boot) */}
        {!overviewQuery.isLoading ? (
          <section className="c-kpi-ribbon" aria-label="Portfolio summary">
            <div className="c-kpi-card" data-tone="sage">
              <div className="c-kpi-head">
                <span className="c-kpi-label">Active Testing</span>
                <Activity size={15} className="c-kpi-icon" aria-hidden="true" />
              </div>
              <div className="c-kpi-val">
                {activeAppsCount} <span className="c-kpi-sub">/ {data?.total_apps ?? apps.length} apps</span>
              </div>
              <div className="c-kpi-foot">
                {actionNeededCount > 0 ? (
                  <span className="c-kpi-pill" data-tone="warning">
                    {actionNeededCount} action needed
                  </span>
                ) : (
                  <span className="c-subtle">All cohorts on schedule</span>
                )}
              </div>
            </div>

            <div className="c-kpi-card">
              <div className="c-kpi-head">
                <span className="c-kpi-label">Verified Human Testers</span>
                <Users size={15} className="c-kpi-icon" aria-hidden="true" />
              </div>
              <div className="c-kpi-val">{verifiedHumanTesters}</div>
              <div className="c-kpi-foot">
                <span className="c-subtle">Real human opt-ins (separate from QA)</span>
              </div>
            </div>

            <div className="c-kpi-card">
              <div className="c-kpi-head">
                <span className="c-kpi-label">Plans &amp; Credit Wallet</span>
                <Wallet size={15} className="c-kpi-icon" aria-hidden="true" />
              </div>
              <div className="c-kpi-val">{formatWalletMoney(walletBalanceCents, walletCurrency)}</div>
              <div className="c-kpi-foot">
                {readyPlans.length > 0 ? (
                  <Link to={`/app/setup/${encodeURIComponent(readyPlans[0]!.id)}`} className="c-kpi-link">
                    {readyPlans.length} ready plan — Connect
                  </Link>
                ) : bundleSlots > 0 ? (
                  <Link to="/app/billing" className="c-kpi-link">
                    {bundleSlots} bundle {bundleSlots === 1 ? "slot" : "slots"} left
                  </Link>
                ) : (
                  <Link to="/app/billing" className="c-kpi-link">
                    View wallet &amp; bundles
                  </Link>
                )}
              </div>
            </div>

            <div className="c-kpi-card" data-tone="lavender">
              <div className="c-kpi-head">
                <span className="c-kpi-label">ARM64 Device Lab</span>
                <Cpu size={15} className="c-kpi-icon" aria-hidden="true" />
              </div>
              <div className="c-kpi-val">
                <span
                  className="c-sidebar-lab-state"
                  data-online={portfolio?.device_lab_online ? "true" : "false"}
                >
                  <span className="c-pulse-dot" aria-hidden="true" />
                  {portfolio?.device_lab_online ? "Online" : "Standby"}
                </span>
              </div>
              <div className="c-kpi-foot">
                <span className="c-subtle">
                  {totalQaRuns} {totalQaRuns === 1 ? "run" : "runs"} · {totalMeasuredCrashes} crashes
                </span>
              </div>
            </div>
          </section>
        ) : null}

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
                days, {firstReadyPlan.plan_snapshot.target_testers} human testers) is paid and ready to set up.
              </p>
            </div>
            <ButtonLink to={`/app/setup/${encodeURIComponent(firstReadyPlan.id)}`} variant="primary">
              Connect app
              <ArrowRight size={15} aria-hidden="true" />
            </ButtonLink>
          </div>
        ) : null}

        {/* Contextual Banner 2: Unfinished unpaid checkout (dismissible) */}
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

        {/* Always-Visible Status Filter Pills + Instant Search (whenever >= 1 app) */}
        {!overviewQuery.isLoading && apps.length >= 1 ? (
          <div className="c-filter-bar">
            <div className="c-filter-pills" role="group" aria-label="Filter apps by status">
              {(
                [
                  { id: "all", label: "All", count: filterCounts.all },
                  { id: "action_needed", label: "Action Needed", count: filterCounts.action_needed },
                  { id: "testing", label: "In Testing", count: filterCounts.testing },
                  { id: "ready", label: "Ready for Play", count: filterCounts.ready }
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={statusFilter === tab.id}
                  className="c-filter-pill"
                  onClick={() => setStatusFilter(tab.id)}
                >
                  <span>{tab.label}</span>
                  <span className="c-filter-count">{tab.count}</span>
                </button>
              ))}
            </div>

            <div className="c-filter-search">
              <label htmlFor="console-app-search" className="c-sr-only">
                Search your apps
              </label>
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

        {/* Rich App Cards */}
        {!overviewQuery.isLoading && filteredApps.length > 0 ? (
          <div className="c-app-list">
            {filteredApps.map((app) => {
              const badge = getPlainAppStatus(app.service_state, app.setup_state);
              const progress = getAppProgressInfo(app);
              const pctStep = Math.max(0, Math.min(100, Math.round(progress.pct)));
              const targetTesters = app.plan_snapshot.target_testers || 12;
              const optedIn = app.observed_opt_ins ?? 0;
              const qaRuns = app.qa_summary?.verified_runs ?? 0;
              const qaCrashes = app.qa_summary?.measured_crashes ?? 0;

              return (
                <article key={app.campaign_id} className="c-app-card">
                  <Link to={`/app/campaigns/${encodeURIComponent(app.campaign_id)}`} className="c-app-identity">
                    <span className="c-monogram" aria-hidden="true">
                      {getAppMonogram(app.name, app.package_id)}
                    </span>
                    <div className="c-app-meta">
                      <div className="c-row">
                        <span className="c-app-name">{app.name}</span>
                        <StatusBadge label={badge.label} tone={badge.tone} />
                        <span className="c-plan-pill">{formatPlanName(app.plan_snapshot.tier)}</span>
                      </div>
                      <div className="c-app-pkg">{app.package_id}</div>
                    </div>
                  </Link>

                  <div className="c-app-metrics">
                    <div
                      className="c-app-ring-cell"
                      role="progressbar"
                      aria-valuenow={pctStep}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label={`${app.name}: ${progress.label}`}
                    >
                      <svg viewBox="0 0 96 96" className="c-ring c-ring--sm" aria-hidden="true">
                        <circle className="c-ring-track" cx="48" cy="48" r="40" />
                        <circle className={`c-ring-arc c-ring-arc--${pctStep}`} cx="48" cy="48" r="40" />
                      </svg>
                      <div className="c-app-ring-copy">
                        <span className="c-app-metric-label">Window</span>
                        <strong className="c-app-metric-val">{progress.label}</strong>
                      </div>
                    </div>

                    <div className="c-app-stat-chip">
                      <span className="c-app-metric-label">Human Testers</span>
                      <strong className="c-app-metric-val">
                        {optedIn} / {targetTesters}
                      </strong>
                    </div>

                    <div className="c-app-stat-chip">
                      <span className="c-app-metric-label">Device QA</span>
                      <strong className="c-app-metric-val" data-alert={qaCrashes > 0 ? "true" : undefined}>
                        {qaRuns > 0 ? `${qaCrashes} crashes · ${qaRuns} runs` : "Ready"}
                      </strong>
                    </div>
                  </div>

                  <div className="c-app-cta">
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
            description={
              searchTerm
                ? `No apps matched "${searchTerm}".`
                : "No apps are currently in this filter view."
            }
            action={
              <Button
                variant="secondary"
                onClick={() => {
                  setSearchTerm("");
                  setStatusFilter("all");
                }}
              >
                Clear filter
              </Button>
            }
          />
        ) : null}

        {/* Warm Editorial Empty State with 3D Clay Goo Mascot */}
        {!overviewQuery.isLoading && apps.length === 0 && readyPlans.length === 0 ? (
          <div className="c-empty c-empty-mascot-wrap">
            <img
              src="/assets/brand/mascot-goo-3d.png"
              alt="GOOtester 3D mascot"
              className="c-empty-mascot"
              width={88}
              height={88}
            />
            <h2 className="c-section-title">Ready to test your Android app?</h2>
            <p className="c-muted">
              Coordinate 12+ real human testers for 14 consecutive days, collect actionable feedback, and prepare your
              Google Play Production Access application.
            </p>
            <div className="c-row">
              <ButtonLink to="/app/start" variant="primary" size="lg">
                <Rocket size={16} aria-hidden="true" />
                Test Your First App
                <ArrowRight size={15} aria-hidden="true" />
              </ButtonLink>
              <ButtonLink to="/app/tools" variant="secondary" size="lg">
                <ShieldCheck size={16} aria-hidden="true" />
                Scan APK Locally
              </ButtonLink>
            </div>
          </div>
        ) : null}

        {/* Quick Developer Workbench (Eliminates Bottom Whitespace with Practical Tools) */}
        {!overviewQuery.isLoading && apps.length > 0 ? (
          <section className="c-workbench-grid" aria-label="Quick developer workbench">
            <Card tight className="c-workbench-card">
              <div className="c-stack-sm">
                <div className="c-row-between">
                  <div className="c-row">
                    <ShieldCheck size={16} aria-hidden="true" />
                    <h2 className="c-section-title">Quick Local APK 2026 Policy Check</h2>
                  </div>
                  <Link to="/app/tools" className="c-kpi-link">
                    Open full scanner
                  </Link>
                </div>
                <p className="c-subtle">
                  Drop an .apk to check Target API 36, 64-bit arm64-v8a support, and restricted permissions 100% locally.
                </p>
                <div className="c-dropzone c-dropzone-compact">
                  <input
                    ref={apkInputRef}
                    type="file"
                    accept=".apk,.aab"
                    className="c-file-input"
                    aria-label="Quick scan an APK file locally"
                    onChange={(e) => void handleQuickApkScan(e.target.files?.[0])}
                  />
                  <div className="c-row">
                    <FileArchive size={15} aria-hidden="true" />
                    <span className="c-subtle">
                      {apkScan ? `${apkScan.fileName} scanned — drop another to recheck` : "Drop .apk here — zero upload"}
                    </span>
                  </div>
                </div>
                {apkScanErr ? <Alert tone="warning">{apkScanErr}</Alert> : null}
                {apkScan ? (
                  <Suspense fallback={<Skeleton variant="card" />}>
                    <ApkPolicyAuditCard
                      audit={apkScan.audit}
                      targetSdk={apkScan.targetSdk}
                      minSdk={apkScan.minSdk}
                      permissionsCount={apkScan.permissionsCount}
                      nativeAbis={apkScan.nativeAbis}
                      fileName={apkScan.fileName}
                    />
                  </Suspense>
                ) : null}
              </div>
            </Card>

            <Card tight className="c-workbench-card c-workbench-sage">
              <div className="c-stack-sm">
                <div className="c-row">
                  <Terminal size={16} aria-hidden="true" />
                  <h2 className="c-section-title">CI/CD Auto-Push &amp; MCP Automation</h2>
                </div>
                <p className="c-muted">
                  Push builds straight from GitHub Actions or Gradle to queue real-device smoke checks and capture fresh
                  screenshots automatically.
                </p>
                <div className="c-row">
                  <ButtonLink to="/app/tools?tab=cicd" variant="primary" size="sm">
                    <GitBranch size={14} aria-hidden="true" />
                    Get GitHub Actions YAML
                  </ButtonLink>
                  <ButtonLink to="/app/settings?tab=api" variant="secondary" size="sm">
                    API Keys &amp; Webhooks
                  </ButtonLink>
                </div>
              </div>
            </Card>
          </section>
        ) : null}
      </div>
    </ConsoleShell>
  );
};
