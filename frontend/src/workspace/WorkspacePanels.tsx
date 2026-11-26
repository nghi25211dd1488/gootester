/**
 * GOOtester V13 — Context Inspector & Structured Domain Panels
 * ------------------------------------------------------------
 * Renders rich structured panels inside the Context Inspector (desktop right rail /
 * mobile bottom sheet S30) without competing primary CTA or nested shells:
 * - Plan Comparison (S01/S05)
 * - Owned Plans (S04)
 * - Billing & Order Detail / Unbound Refund (S19, S20)
 * - Campaign Results, QA Details, Evidence Gallery, Feedback, Final Report,
 *   Production Guidance & Retest, App Settings & Binary APK Upload (S14..S18, S32)
 * - Support Inbox & New Ticket Creation (S21)
 * - Developer Tools: Signed Webhooks, 1-Click Pairing, IDE/MCP Bundle (S23)
 * - Account & Security Settings: Theme, Reduced Motion, Profile, API Keys, Logout (S24)
 * - Multi-App Directory & Keyboard Pin Reorder (S26, M12)
 */
import React, { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowDown,
  ArrowUp,
  BellRing,
  Code2,
  CreditCard,
  Download,
  FileText,
  HelpCircle,
  Image as ImageIcon,
  KeyRound,
  Link2,
  LogOut,
  Settings,
  ShieldCheck,
  Smartphone,
  Trash2,
  Upload,
  X
} from "lucide-react";
import { apiClient } from "../api/client";
import { ApiClientError, type PlanTier, type UserProfile } from "../api/types";
import { parseApkFileLocally, type ParsedApkManifest } from "../features/customer/apkParser";
import { WORKSPACE_ASSETS } from "./assets";
import { CopyButton } from "./CopyButton";
import {
  formatExactMinorUsd,
  formatMeasuredMetric,
  formatMinorUsd,
  formatShortDate,
  type WorkspaceStrings
} from "./i18n";
import { WaapiProgressBar } from "./motion";
import {
  detectClientSecretMaterial,
  makeStableIdempotencyKey,
  validateClientApkFile
} from "./security";
import type {
  WorkspaceInspectorState,
  WorkspaceLocale,
  WorkspacePreferences,
  WorkspaceTheme,
  WorkspaceThread
} from "./types";

export interface WorkspacePanelsProps {
  inspector: WorkspaceInspectorState;
  user: UserProfile | null;
  threads: WorkspaceThread[];
  preferences: WorkspacePreferences;
  aiAdapterAvailable: boolean;
  isOffline: boolean;
  locale?: WorkspaceLocale;
  strings: WorkspaceStrings;
  onClose: () => void;
  onNavigateInspector: (next: Partial<WorkspaceInspectorState>) => void;
  onSelectThread: (threadId: string) => void;
  onSelectPlan: (tier: PlanTier) => void;
  onOpenConnectEntitlement: (entitlementId: string) => void;
  onOpenAutoSync: (campaignId: string) => void;
  onOpenLightbox: (artifactId: string, caseId?: string | null, sha256?: string | null) => void;
  onUpdatePreferences: (patch: Partial<Pick<WorkspacePreferences, "theme" | "reduced_motion" | "inspector_open" | "sidebar_pins" | "ai_opt_in">>) => Promise<void>;
  onRevealOneTimeSecret: (title: string, secret: string) => void;
  onLogout: (allDevices: boolean) => Promise<void>;
  onRefreshWorkspace: () => Promise<void>;
  onOpenClassicView: () => void;
  onToast?: (message: string) => void;
  onChangeLocale?: (nextLocale: WorkspaceLocale) => void;
}

export const WorkspacePanels: React.FC<WorkspacePanelsProps> = ({
  inspector,
  user,
  threads,
  preferences,
  aiAdapterAvailable,
  isOffline,
  locale = "en",
  strings,
  onClose,
  onNavigateInspector,
  onSelectThread,
  onSelectPlan,
  onOpenConnectEntitlement,
  onOpenAutoSync,
  onOpenLightbox,
  onUpdatePreferences,
  onRevealOneTimeSecret,
  onLogout,
  onRefreshWorkspace,
  onOpenClassicView,
  onToast,
  onChangeLocale
}) => {
  const queryClient = useQueryClient();

  // Shared queries enabled only for the active inspector tab (zero unnecessary D1 churn!)
  const plansQuery = useQuery({
    queryKey: ["v13", "plans"],
    queryFn: ({ signal }) => apiClient.getCustomerPlans(undefined, signal),
    enabled: inspector.open && inspector.tab === "plan_compare"
  });

  const entitlementsQuery = useQuery({
    queryKey: ["v13", "entitlements"],
    queryFn: ({ signal }) => apiClient.listCustomerEntitlements({ limit: 50 }, signal),
    enabled: inspector.open && (inspector.tab === "owned_plans" || inspector.tab === "billing")
  });

  const purchasesQuery = useQuery({
    queryKey: ["v13", "purchases"],
    queryFn: ({ signal }) => apiClient.listCustomerPurchases({ limit: 50 }, signal),
    enabled: inspector.open && inspector.tab === "billing"
  });

  const orderDetailQuery = useQuery({
    queryKey: ["v13", "order", inspector.orderId],
    queryFn: ({ signal }) => apiClient.getCustomerPurchaseDetail(inspector.orderId!, signal),
    enabled: inspector.open && inspector.tab === "order_detail" && Boolean(inspector.orderId)
  });

  const activeCampaignId =
    inspector.campaignId ||
    threads.find((t) => t.kind === "campaign")?.scope_id ||
    null;

  const isCampaignTab = [
    "campaign_results",
    "campaign_gallery",
    "campaign_feedback",
    "campaign_report",
    "campaign_production",
    "campaign_retest",
    "campaign_upload",
    "campaign_settings"
  ].includes(inspector.tab);

  const campaignDetailQuery = useQuery({
    queryKey: ["v13", "campaign", activeCampaignId],
    queryFn: ({ signal }) => apiClient.getCustomerCampaignDetail(activeCampaignId!, signal),
    enabled: inspector.open && isCampaignTab && Boolean(activeCampaignId)
  });

  const artifactsQuery = useQuery({
    queryKey: ["v13", "artifacts", activeCampaignId],
    queryFn: ({ signal }) => apiClient.getCampaignArtifacts(activeCampaignId!, undefined, signal),
    enabled:
      inspector.open &&
      (inspector.tab === "campaign_gallery" ||
        inspector.tab === "campaign_results" ||
        inspector.tab === "campaign_feedback") &&
      Boolean(activeCampaignId)
  });

  const productionQuery = useQuery({
    queryKey: ["v13", "production", activeCampaignId],
    queryFn: ({ signal }) => apiClient.getCampaignProductionAnswers(activeCampaignId!, signal),
    enabled: inspector.open && inspector.tab === "campaign_production" && Boolean(activeCampaignId)
  });

  const retestQuery = useQuery({
    queryKey: ["v13", "retest", activeCampaignId],
    queryFn: ({ signal }) => apiClient.getRetestRefundRequests(activeCampaignId!, signal),
    enabled: inspector.open && inspector.tab === "campaign_retest" && Boolean(activeCampaignId)
  });

  const supportQuery = useQuery({
    queryKey: ["v13", "support"],
    queryFn: ({ signal }) => apiClient.getCustomerSupportTickets(signal),
    enabled: inspector.open && inspector.tab === "support_inbox"
  });

  const webhooksQuery = useQuery({
    queryKey: ["v13", "webhooks"],
    queryFn: ({ signal }) => apiClient.listCustomerWebhooks(undefined, signal),
    enabled: inspector.open && inspector.tab === "tools"
  });

  const dashboardQuery = useQuery({
    queryKey: ["v13", "dashboard-keys"],
    queryFn: ({ signal }) => apiClient.getCustomerDashboard({ limit: 50 }, signal),
    enabled: inspector.open && (inspector.tab === "settings" || inspector.tab === "tools")
  });

  const ideBundleQuery = useQuery({
    queryKey: ["v13", "ide-bundle", activeCampaignId],
    queryFn: ({ signal }) => apiClient.getCampaignIdeBundle(activeCampaignId!, "kotlin_compose", signal),
    enabled: inspector.open && inspector.tab === "tools" && Boolean(activeCampaignId)
  });

  // Panel-local interactive states
  const [billingFilter, setBillingFilter] = useState<"all" | "paid" | "pending" | "review" | "refunded">("all");
  const [entFilter, setEntFilter] = useState<"all" | "available" | "bound" | "held">("all");
  const [feedbackFilter, setFeedbackFilter] = useState<"all" | "open" | "acknowledged" | "resolved">("all");

  // S20 Unbound Refund state
  const [refundReason, setRefundReason] = useState("");
  const [refundConfirm, setRefundConfirm] = useState(false);
  const [refundBusy, setRefundBusy] = useState(false);
  const [refundMsg, setRefundMsg] = useState<string | null>(null);
  const [refundErr, setRefundErr] = useState<string | null>(null);

  // S18 APK Upload state (real XHR byte progress + AbortController cancel)
  const [selectedApk, setSelectedApk] = useState<File | null>(null);
  const [apkMeta, setApkMeta] = useState<ParsedApkManifest | null>(null);
  const [apkConsent, setApkConsent] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [uploadIndeterminate, setUploadIndeterminate] = useState(false);
  const [uploadingApk, setUploadingApk] = useState(false);
  const [uploadErr, setUploadErr] = useState<string | null>(null);
  const [uploadDoneMsg, setUploadDoneMsg] = useState<string | null>(null);
  const uploadAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      uploadAbortRef.current?.abort();
    };
  }, []);

  // S21 Support Ticket creation state
  const [showNewTicketForm, setShowNewTicketForm] = useState(false);
  const [ticketCat, setTicketCat] = useState<"setup" | "testing" | "billing" | "retest" | "technical" | "other">("setup");
  const [ticketSubject, setTicketSubject] = useState("");
  const [ticketBody, setTicketBody] = useState("");
  const [ticketBusy, setTicketBusy] = useState(false);
  const [ticketErr, setTicketErr] = useState<string | null>(null);

  // S23 Developer Tools state (Webhooks + Pairing)
  const [pairCode, setPairCode] = useState("");
  const [pairMsg, setPairMsg] = useState<string | null>(null);
  const [pairErr, setPairErr] = useState<string | null>(null);
  const [whLabel, setWhLabel] = useState("");
  const [whUrl, setWhUrl] = useState("");
  const [whErr, setWhErr] = useState<string | null>(null);
  const [whBusy, setWhBusy] = useState(false);

  // S24 Settings & API Key creation state
  const [displayName, setDisplayName] = useState(user?.name || "");
  const [profileMsg, setProfileMsg] = useState<string | null>(null);
  const [apiKeyLabel, setApiKeyLabel] = useState("");
  const [apiKeyBusy, setApiKeyBusy] = useState(false);
  const [apiKeyErr, setApiKeyErr] = useState<string | null>(null);

  // S32 Production outcome + Retest form state
  const [googleDecision, setGoogleDecision] = useState<"reported_submitted" | "reported_approved" | "reported_rejected">("reported_submitted");
  const [googleDays, setGoogleDays] = useState("");
  const [prodMsg, setProdMsg] = useState<string | null>(null);
  const [retestType, setRetestType] = useState<"retest" | "refund">("retest");
  const [retestReason, setRetestReason] = useState("");
  const [retestMsg, setRetestMsg] = useState<string | null>(null);
  const [retestErr, setRetestErr] = useState<string | null>(null);

  useEffect(() => {
    if (user?.name !== undefined) setDisplayName(user.name || "");
  }, [user?.name]);

  const handleSelectApkFile = async (file: File | null | undefined) => {
    setUploadErr(null);
    setUploadDoneMsg(null);
    setApkMeta(null);
    setSelectedApk(null);
    if (!file) return;

    const valid = validateClientApkFile(file);
    if (!valid.ok) {
      setUploadErr(valid.error);
      return;
    }
    setSelectedApk(file);
    try {
      const parsed = await parseApkFileLocally(file);
      setApkMeta(parsed);
      const expectedPkg = campaignDetailQuery.data?.campaign.app_package;
      if (parsed.is_valid && expectedPkg && parsed.app_package && parsed.app_package !== expectedPkg) {
        setUploadErr(`APK package '${parsed.app_package}' does not match bound app '${expectedPkg}'.`);
      }
    } catch {
      // Server performs authoritative validation if local AXML parser cannot decode custom packing
    }
  };

  const handleUploadApk = async () => {
    if (!selectedApk || !activeCampaignId || uploadingApk || !apkConsent) return;
    setUploadErr(null);
    setUploadDoneMsg(null);
    setUploadProgress(0);
    setUploadIndeterminate(false);
    setUploadingApk(true);

    const ctrl = new AbortController();
    uploadAbortRef.current = ctrl;

    try {
      const res = await apiClient.uploadCampaignReleaseBinaryWithProgress(activeCampaignId, selectedApk, {
        version_code: apkMeta?.version_code ?? undefined,
        version_name: apkMeta?.version_name || undefined,
        apk_sha256: apkMeta?.apk_sha256 || undefined,
        signal: ctrl.signal,
        onProgress: (loaded, total) => {
          if (total && total > 0) {
            setUploadIndeterminate(false);
            setUploadProgress(Math.min(1, loaded / total));
          } else {
            setUploadIndeterminate(true);
          }
        }
      });
      setUploadProgress(1);
      setUploadDoneMsg(
        `Uploaded v${res.release.version_name} (code ${res.release.version_code}) · SHA-256 ${(res.release.apk_sha256 || "").slice(0, 12)}…`
      );
      setSelectedApk(null);
      setApkMeta(null);
      setApkConsent(false);
      await queryClient.invalidateQueries({ queryKey: ["v13", "campaign", activeCampaignId] });
      await onRefreshWorkspace();
    } catch (err) {
      if (err instanceof ApiClientError) {
        setUploadErr(`${err.message} (${err.requestId})`);
      } else {
        setUploadErr("Upload could not complete. Check Releases before retrying.");
      }
    } finally {
      setUploadingApk(false);
      uploadAbortRef.current = null;
    }
  };

  const handleDownloadReport = () => {
    const detail = campaignDetailQuery.data;
    if (!detail) return;
    const blob = new Blob([JSON.stringify(detail.honest_report_draft, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `gootester-report-${detail.campaign.app_package}.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handlePinMove = async (threadId: string, dir: -1 | 1) => {
    const appThreads = threads.filter((t) => t.kind === "campaign").map((t) => t.id);
    const currentOrder = [
      ...preferences.sidebar_pins.filter((id) => appThreads.includes(id)),
      ...appThreads.filter((id) => !preferences.sidebar_pins.includes(id))
    ];
    const idx = currentOrder.indexOf(threadId);
    const nextIdx = idx + dir;
    if (idx < 0 || nextIdx < 0 || nextIdx >= currentOrder.length) return;
    const copy = [...currentOrder];
    const [moved] = copy.splice(idx, 1);
    if (moved) copy.splice(nextIdx, 0, moved);
    await onUpdatePreferences({ sidebar_pins: copy });
  };

  const panelTitleMap: Record<WorkspaceInspectorState["tab"], string> = {
    overview: strings.navHub,
    plan_compare: "Testing plans",
    owned_plans: "Owned plans",
    billing: "Billing & orders",
    order_detail: "Order details",
    campaign_results: strings.hubTabQaStatus,
    campaign_gallery: strings.hubTabEvidence,
    campaign_feedback: strings.hubTabEvidence,
    campaign_report: strings.hubTabReportSettings,
    campaign_production: strings.hubTabProductionKit,
    campaign_retest: strings.hubTabReportSettings,
    campaign_upload: strings.hubTabUploadApk,
    campaign_settings: strings.hubTabReportSettings,
    support_inbox: "Support inbox",
    tools: "Developer tools",
    settings: "Account & security",
    apps: strings.navMyApps
  };

  const isPlansTab = inspector.tab === "plan_compare" || inspector.tab === "owned_plans";

  return (
    <>
      <div className="ws-sheet-handle" aria-hidden="true">
        <span />
      </div>
      <div className="ws-inspect-head">
        <h2>{panelTitleMap[inspector.tab] || strings.detailsHeading}</h2>
        <button type="button" className="ws-icon-btn" aria-label="Close details panel" onClick={onClose}>
          <X size={20} aria-hidden="true" />
        </button>
      </div>

      {/* Plans & Owned Plans Clean Switcher (zero chat card spam!) */}
      {isPlansTab ? (
        <nav className="ws-hub-tabs" aria-label="Plans navigation">
          <button
            type="button"
            className={`ws-hub-tab${inspector.tab === "plan_compare" ? " active" : ""}`}
            aria-current={inspector.tab === "plan_compare" ? "page" : undefined}
            onClick={() => onNavigateInspector({ tab: "plan_compare" })}
          >
            Available Plans
          </button>
          <button
            type="button"
            className={`ws-hub-tab${inspector.tab === "owned_plans" ? " active" : ""}`}
            aria-current={inspector.tab === "owned_plans" ? "page" : undefined}
            onClick={() => onNavigateInspector({ tab: "owned_plans" })}
          >
            Owned Plans
          </button>
        </nav>
      ) : null}

      {/* S01 / S05 PLAN COMPARISON */}
      {inspector.tab === "plan_compare" ? (
        <div className="ws-stack" data-screen="S05">
          {plansQuery.isLoading ? (
            <div className="ws-skeleton-card">
              <div className="ws-skeleton-line" />
              <div className="ws-skeleton-line ws-skeleton-short" />
            </div>
          ) : plansQuery.isError ? (
            <div className="ws-error-box">
              Live server pricing could not be loaded.
              <button type="button" className="ws-btn-secondary ws-btn-sm" onClick={() => void plansQuery.refetch()}>
                {strings.retry}
              </button>
            </div>
          ) : (
            (plansQuery.data?.plans || []).map((p) => (
              <div key={p.tier} className="ws-card ws-stack-sm">
                <div className="ws-row">
                  <strong>{p.name}</strong>
                  <strong>{formatMinorUsd(p.amount_cents, p.currency)}</strong>
                </div>
                <small>
                  {p.target_testers} human testers target · {p.service_days} service days · +{p.buffer_days} buffer days
                </small>
                <small>Terms: {p.terms_version}</small>
                <button
                  type="button"
                  className="ws-btn-secondary ws-btn-sm"
                  disabled={isOffline || !p.available}
                  onClick={() => onSelectPlan(p.tier)}
                >
                  {p.available ? `Select ${p.name}` : "Currently unavailable"}
                </button>
              </div>
            ))
          )}
        </div>
      ) : null}

      {/* S04 OWNED PLANS */}
      {inspector.tab === "owned_plans" ? (
        <div className="ws-stack" data-screen="S04">
          <div className="ws-row-start">
            {(["all", "available", "bound", "held"] as const).map((f) => (
              <button
                key={f}
                type="button"
                className={`ws-chip${entFilter === f ? " active" : ""}`}
                onClick={() => setEntFilter(f)}
              >
                {f.charAt(0).toUpperCase() + f.slice(1)}
              </button>
            ))}
          </div>

          {entitlementsQuery.isLoading ? (
            <div className="ws-skeleton-card">
              <div className="ws-skeleton-line" />
            </div>
          ) : entitlementsQuery.isError ? (
            <div className="ws-error-box ws-stack-sm" role="alert">
              <span>Could not load your purchased plans. No empty account state is assumed.</span>
              <button type="button" className="ws-btn-secondary ws-btn-sm" onClick={() => void entitlementsQuery.refetch()}>
                Retry
              </button>
            </div>
          ) : (entitlementsQuery.data?.items || []).length === 0 ? (
            <div className="ws-card ws-stack-sm">
              <img
                className="ws-empty-art"
                src={WORKSPACE_ASSETS.emptyApps.src}
                width={WORKSPACE_ASSETS.emptyApps.width}
                height={WORKSPACE_ASSETS.emptyApps.height}
                alt={WORKSPACE_ASSETS.emptyApps.alt}
              />
              <p>You don&apos;t have any purchased testing plans yet.</p>
              <button type="button" className="ws-btn-secondary ws-btn-sm" onClick={() => onNavigateInspector({ tab: "plan_compare" })}>
                View plans
              </button>
            </div>
          ) : (
            (entitlementsQuery.data?.items || [])
              .filter((e) => {
                if (entFilter === "all") return true;
                if (entFilter === "held") return e.hold_state !== "none";
                return e.state === entFilter;
              })
              .map((ent) => (
                <div key={ent.id} className="ws-card ws-stack-sm">
                  <div className="ws-row">
                    <strong>{ent.plan_snapshot.name}</strong>
                    <span className={`ws-badge${ent.hold_state !== "none" ? " warn" : ""}`}>
                      {ent.hold_state !== "none" ? `On hold (${ent.hold_state})` : ent.state}
                    </span>
                  </div>
                  <small>
                    {ent.plan_snapshot.target_testers} testers · {ent.plan_snapshot.service_days} days ·{" "}
                    {formatMinorUsd(ent.plan_snapshot.amount_cents, ent.plan_snapshot.currency)}
                  </small>
                  <div className="ws-row">
                    <small className="ws-mono">Plan ID: {ent.id}</small>
                    <CopyButton
                      value={ent.id}
                      label={strings.copyLabel}
                      copiedLabel={strings.copiedLabel}
                      toastText={`${strings.copiedToastPrefix} ${ent.id}`}
                      className="ws-btn-secondary ws-btn-xs"
                      onCopied={onToast}
                    />
                  </div>
                  <div className="ws-row-start">
                    {ent.state === "available" && ent.hold_state === "none" ? (
                      <button
                        type="button"
                        className="ws-btn-secondary ws-btn-sm"
                        disabled={isOffline}
                        onClick={() => onOpenConnectEntitlement(ent.id)}
                      >
                        Connect app
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="ws-btn-secondary ws-btn-sm"
                      onClick={() => onNavigateInspector({ tab: "order_detail", orderId: ent.order_id })}
                    >
                      View order
                    </button>
                  </div>
                </div>
              ))
          )}
        </div>
      ) : null}

      {/* S19 BILLING OVERVIEW */}
      {inspector.tab === "billing" ? (
        <div className="ws-stack" data-screen="S19">
          <div className="ws-row-start">
            {(["all", "paid", "pending", "review", "refunded"] as const).map((f) => (
              <button
                key={f}
                type="button"
                className={`ws-chip${billingFilter === f ? " active" : ""}`}
                onClick={() => setBillingFilter(f)}
              >
                {f.charAt(0).toUpperCase() + f.slice(1)}
              </button>
            ))}
          </div>

          {purchasesQuery.isLoading ? (
            <div className="ws-skeleton-card">
              <div className="ws-skeleton-line" />
            </div>
          ) : purchasesQuery.isError ? (
            <div className="ws-error-box">
              Could not load billing history.
              <button type="button" className="ws-btn-secondary ws-btn-sm" onClick={() => void purchasesQuery.refetch()}>
                {strings.retry}
              </button>
            </div>
          ) : (purchasesQuery.data?.items || []).length === 0 ? (
            <div className="ws-card ws-stack-sm">
              <p>No orders on your account yet.</p>
              <button
                type="button"
                className="ws-btn-secondary ws-btn-sm"
                onClick={() => onNavigateInspector({ tab: "plan_compare" })}
              >
                Choose a plan
              </button>
            </div>
          ) : (
            <div className="ws-card ws-stack-sm">
              {(purchasesQuery.data?.items || [])
                .filter((o) => {
                  if (billingFilter === "all") return true;
                  if (billingFilter === "paid") return o.payment_state === "paid";
                  if (billingFilter === "pending") return ["pending", "created", "checkout_pending"].includes(o.payment_state);
                  if (billingFilter === "review") return o.display_state.includes("review") || o.refund_state !== "none";
                  if (billingFilter === "refunded") return o.refund_state === "refunded" || o.payment_state === "refunded";
                  return true;
                })
                .map((order) => (
                  <div key={order.id} className="ws-order-row">
                    <div className="ws-item-meta">
                      <strong>
                        {order.plan_snapshot.name} · {formatMinorUsd(order.amount_cents, order.currency)}
                      </strong>
                      <small className="ws-mono">{order.id}</small>
                      <small>{order.display_label}</small>
                    </div>
                    <button
                      type="button"
                      className="ws-btn-secondary ws-btn-sm"
                      onClick={() => onNavigateInspector({ tab: "order_detail", orderId: order.id })}
                    >
                      View
                    </button>
                  </div>
                ))}
            </div>
          )}
        </div>
      ) : null}

      {/* S20 ORDER DETAIL & UNBOUND REFUND */}
      {inspector.tab === "order_detail" ? (
        <div className="ws-stack" data-screen="S20">
          {orderDetailQuery.isLoading ? (
            <div className="ws-skeleton-card">
              <div className="ws-skeleton-line" />
            </div>
          ) : orderDetailQuery.isError || !orderDetailQuery.data ? (
            <div className="ws-error-box">Order not found or unavailable.</div>
          ) : (
            <>
              <div className="ws-card ws-stack-sm">
                <div className="ws-row">
                  <strong>{orderDetailQuery.data.order.plan_snapshot.name} plan</strong>
                  <strong>
                    {formatExactMinorUsd(
                      orderDetailQuery.data.order.amount_cents,
                      orderDetailQuery.data.order.currency
                    )}
                  </strong>
                </div>
                <div className="ws-row">
                  <small className="ws-mono">Order ID: {orderDetailQuery.data.order.id}</small>
                  <CopyButton
                    value={orderDetailQuery.data.order.id}
                    label={strings.copyLabel}
                    copiedLabel={strings.copiedLabel}
                    toastText={`${strings.copiedToastPrefix} ${orderDetailQuery.data.order.id}`}
                    className="ws-btn-secondary ws-btn-xs"
                    onCopied={onToast}
                  />
                </div>
                <small>Status: {orderDetailQuery.data.order.display_label}</small>
                <small>
                  Terms snapshot: {orderDetailQuery.data.order.plan_snapshot.terms_version} · Created{" "}
                  {formatShortDate(orderDetailQuery.data.order.created_at, locale)}
                </small>
                {orderDetailQuery.data.settlement_receipt ? (
                  <small className="ws-mono">
                    Receipt: {orderDetailQuery.data.settlement_receipt.id} ({orderDetailQuery.data.settlement_receipt.provider})
                  </small>
                ) : null}
                {orderDetailQuery.data.entitlement &&
                orderDetailQuery.data.entitlement.state === "available" &&
                orderDetailQuery.data.entitlement.hold_state === "none" ? (
                  <button
                    type="button"
                    className="ws-btn-secondary ws-btn-sm"
                    onClick={() => onOpenConnectEntitlement(orderDetailQuery.data.entitlement!.id)}
                  >
                    Connect app
                  </button>
                ) : null}
              </div>

              {orderDetailQuery.data.allowed_actions.includes("request_refund") ? (
                <div className="ws-card ws-stack-sm">
                  <h3>Request refund review</h3>
                  <p>Submitting a refund request places this unused plan on hold during policy review.</p>
                  <label className="ws-field" htmlFor="ws-refund-reason">
                    Reason for refund review
                    <textarea
                      id="ws-refund-reason"
                      rows={3}
                      placeholder="Explain why you are requesting a refund review…"
                      value={refundReason}
                      onChange={(e) => setRefundReason(e.target.value)}
                    />
                  </label>
                  <label className="ws-check" htmlFor="ws-refund-confirm">
                    <input
                      id="ws-refund-confirm"
                      type="checkbox"
                      checked={refundConfirm}
                      onChange={(e) => setRefundConfirm(e.target.checked)}
                    />
                    <span>I understand refund approval follows the published Refund Policy and is not automatic.</span>
                  </label>
                  {refundErr ? (
                    <div className="ws-error-box" role="alert">
                      {refundErr}
                    </div>
                  ) : null}
                  {refundMsg ? <div className="ws-success-box">{refundMsg}</div> : null}
                  <button
                    type="button"
                    className="ws-btn-secondary ws-btn-sm"
                    disabled={isOffline || refundBusy || !refundConfirm || refundReason.trim().length < 5}
                    onClick={async () => {
                      setRefundErr(null);
                      setRefundMsg(null);
                      setRefundBusy(true);
                      try {
                        const res = await apiClient.requestOrderRefund(
                          orderDetailQuery.data.order.id,
                          { reason: refundReason.trim() },
                          makeStableIdempotencyKey("refund")
                        );
                        setRefundMsg(res.message || "Refund review request submitted.");
                        setRefundReason("");
                        setRefundConfirm(false);
                        await queryClient.invalidateQueries({ queryKey: ["v13", "order", inspector.orderId] });
                        await onRefreshWorkspace();
                      } catch (err) {
                        setRefundErr(err instanceof ApiClientError ? err.message : "Could not submit refund request.");
                      } finally {
                        setRefundBusy(false);
                      }
                    }}
                  >
                    {refundBusy ? "Submitting…" : "Request refund review"}
                  </button>
                </div>
              ) : null}
            </>
          )}
        </div>
      ) : null}

      {/* CAMPAIGN "APP OPERATIONS HUB" STICKY 5-TAB SUB-NAV + S14..S18 & S32 */}
      {isCampaignTab ? (
        <div className="ws-stack">
          <nav className="ws-hub-tabs ws-hub-tabs-sticky" aria-label="App Operations Hub">
            {(
              [
                {
                  key: "campaign_results" as const,
                  label: strings.hubTabQaStatus,
                  active: inspector.tab === "campaign_results"
                },
                {
                  key: "campaign_gallery" as const,
                  label: strings.hubTabEvidence,
                  active: inspector.tab === "campaign_gallery" || inspector.tab === "campaign_feedback"
                },
                {
                  key: "campaign_upload" as const,
                  label: strings.hubTabUploadApk,
                  active: inspector.tab === "campaign_upload"
                },
                {
                  key: "campaign_production" as const,
                  label: strings.hubTabProductionKit,
                  active: inspector.tab === "campaign_production"
                },
                {
                  key: "campaign_report" as const,
                  label: strings.hubTabReportSettings,
                  active:
                    inspector.tab === "campaign_report" ||
                    inspector.tab === "campaign_settings" ||
                    inspector.tab === "campaign_retest"
                }
              ]
            ).map((t) => (
              <button
                key={t.key}
                type="button"
                className={`ws-hub-tab${t.active ? " active" : ""}`}
                aria-current={t.active ? "page" : undefined}
                onClick={() => onNavigateInspector({ tab: t.key, campaignId: activeCampaignId })}
              >
                {t.label}
              </button>
            ))}
          </nav>

          {/* Evidence Sub-Toggle (Screenshots | Feedback) */}
          {inspector.tab === "campaign_gallery" || inspector.tab === "campaign_feedback" ? (
            <div className="ws-row-start" aria-label="Evidence sections">
              <button
                type="button"
                className={`ws-chip${inspector.tab === "campaign_gallery" ? " active" : ""}`}
                onClick={() => onNavigateInspector({ tab: "campaign_gallery", campaignId: activeCampaignId })}
              >
                Screenshots ({artifactsQuery.data?.artifacts?.length ?? 0})
              </button>
              <button
                type="button"
                className={`ws-chip${inspector.tab === "campaign_feedback" ? " active" : ""}`}
                onClick={() => onNavigateInspector({ tab: "campaign_feedback", campaignId: activeCampaignId })}
              >
                Feedback ({campaignDetailQuery.data?.feedback?.length ?? 0})
              </button>
            </div>
          ) : null}

          {/* Report & Settings Sub-Toggle (Final Report | App Settings | Retest & Refund) */}
          {inspector.tab === "campaign_report" ||
          inspector.tab === "campaign_settings" ||
          inspector.tab === "campaign_retest" ? (
            <div className="ws-row-start" aria-label="Report and settings sections">
              <button
                type="button"
                className={`ws-chip${inspector.tab === "campaign_report" ? " active" : ""}`}
                onClick={() => onNavigateInspector({ tab: "campaign_report", campaignId: activeCampaignId })}
              >
                Final Report
              </button>
              <button
                type="button"
                className={`ws-chip${inspector.tab === "campaign_settings" ? " active" : ""}`}
                onClick={() => onNavigateInspector({ tab: "campaign_settings", campaignId: activeCampaignId })}
              >
                App Settings
              </button>
              <button
                type="button"
                className={`ws-chip${inspector.tab === "campaign_retest" ? " active" : ""}`}
                onClick={() => onNavigateInspector({ tab: "campaign_retest", campaignId: activeCampaignId })}
              >
                Retest &amp; Refund
              </button>
            </div>
          ) : null}

          {!activeCampaignId ? (
            <div className="ws-card">
              <p>Connect an Android app first to view campaign results, uploads, and reports.</p>
            </div>
          ) : campaignDetailQuery.isLoading ? (
            <div className="ws-skeleton-card">
              <div className="ws-skeleton-line" />
              <div className="ws-skeleton-line ws-skeleton-short" />
            </div>
          ) : campaignDetailQuery.isError || !campaignDetailQuery.data ? (
            <div className="ws-error-box ws-stack-sm" role="alert">
              <span>Could not load campaign details.</span>
              <button type="button" className="ws-btn-secondary ws-btn-sm" onClick={() => void campaignDetailQuery.refetch()}>
                Retry
              </button>
            </div>
          ) : (
            <>
              {/* S14 QA & RESULTS */}
              {inspector.tab === "campaign_results" ? (
                <div className="ws-stack" data-screen="S14">
                  <div className="ws-card ws-stack-sm">
                    <h3>Human testing coordination</h3>
                    <div className="ws-metrics">
                      <div className="ws-metric">
                        <small>Observed days</small>
                        <strong>
                          {campaignDetailQuery.data.human_testing.observed_days === null
                            ? strings.notMeasured
                            : `${campaignDetailQuery.data.human_testing.observed_days} / ${campaignDetailQuery.data.human_testing.service_target_days}`}
                        </strong>
                      </div>
                      <div className="ws-metric">
                        <small>Confirmed opt-ins</small>
                        <strong>
                          {formatMeasuredMetric(campaignDetailQuery.data.human_testing.confirmed_opt_in_count)}
                        </strong>
                      </div>
                      <div className="ws-metric">
                        <small>Google Play</small>
                        <strong>
                          {campaignDetailQuery.data.human_testing.google_reported_consecutive_days !== null
                            ? `${campaignDetailQuery.data.human_testing.google_reported_consecutive_days}d`
                            : "Independent"}
                        </strong>
                      </div>
                    </div>
                  </div>

                  <div className="ws-card ws-stack-sm">
                    <div className="ws-row">
                      <h3>Supplemental physical-device QA</h3>
                      <span className="ws-badge neutral">Non-human</span>
                    </div>
                    <div className="ws-metrics">
                      <div className="ws-metric">
                        <small>RAM PSS</small>
                        <strong>{formatMeasuredMetric(campaignDetailQuery.data.qa_summary.measured_ram_mb, " MB")}</strong>
                      </div>
                      <div className="ws-metric">
                        <small>Crashes</small>
                        <strong>{formatMeasuredMetric(campaignDetailQuery.data.qa_summary.observed_crashes)}</strong>
                      </div>
                      <div className="ws-metric">
                        <small>ANRs</small>
                        <strong>{formatMeasuredMetric(campaignDetailQuery.data.qa_summary.observed_anrs)}</strong>
                      </div>
                      <div className="ws-metric">
                        <small>Jank</small>
                        <strong>{formatMeasuredMetric(campaignDetailQuery.data.qa_summary.measured_jank_pct, "%")}</strong>
                      </div>
                    </div>
                    <small>{strings.humanVsQaDisclaimer}</small>
                  </div>
                </div>
              ) : null}

              {/* S15 EVIDENCE GALLERY */}
              {inspector.tab === "campaign_gallery" ? (
                <div className="ws-stack" data-screen="S15">
                  {artifactsQuery.isLoading ? (
                    <div className="ws-skeleton-card">
                      <div className="ws-skeleton-line" />
                    </div>
                  ) : artifactsQuery.isError ? (
                    <div className="ws-error-box ws-stack-sm" role="alert">
                      <span>Could not load authorized evidence artifacts.</span>
                      <button type="button" className="ws-btn-secondary ws-btn-sm" onClick={() => void artifactsQuery.refetch()}>
                        Retry
                      </button>
                    </div>
                  ) : (artifactsQuery.data?.artifacts || []).length === 0 ? (
                    <div className="ws-card ws-stack-sm">
                      <img
                        className="ws-empty-art"
                        src={WORKSPACE_ASSETS.emptyResults.src}
                        width={WORKSPACE_ASSETS.emptyResults.width}
                        height={WORKSPACE_ASSETS.emptyResults.height}
                        alt={WORKSPACE_ASSETS.emptyResults.alt}
                      />
                      <p>No authorized redacted screenshots recorded yet.</p>
                    </div>
                  ) : (
                    <div className="ws-gallery">
                      {(artifactsQuery.data?.artifacts || []).map((art) => (
                        <button
                          key={art.id}
                          type="button"
                          className="ws-shot-btn"
                          onClick={() => onOpenLightbox(art.id, art.case_id, art.sha256)}
                        >
                          {art.raw_url ? (
                            <img
                              className="ws-shot-img"
                              src={art.raw_url}
                              alt={`Screenshot ${art.case_id || art.id}`}
                              loading="lazy"
                            />
                          ) : (
                            <ImageIcon size={20} aria-hidden="true" />
                          )}
                          <span>{art.case_id || "Screenshot"}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ) : null}

              {/* S16 FEEDBACK & BUGS */}
              {inspector.tab === "campaign_feedback" ? (
                <div className="ws-stack" data-screen="S16">
                  <div className="ws-row-start">
                    {(["all", "open", "acknowledged", "resolved"] as const).map((f) => (
                      <button
                        key={f}
                        type="button"
                        className={`ws-chip${feedbackFilter === f ? " active" : ""}`}
                        onClick={() => setFeedbackFilter(f)}
                      >
                        {f.charAt(0).toUpperCase() + f.slice(1)}
                      </button>
                    ))}
                  </div>
                  {campaignDetailQuery.data.feedback.filter((f) => feedbackFilter === "all" || f.status === feedbackFilter).length === 0 ? (
                    <div className="ws-card">
                      <p>No observed feedback matches this filter.</p>
                    </div>
                  ) : (
                    campaignDetailQuery.data.feedback
                      .filter((f) => feedbackFilter === "all" || f.status === feedbackFilter)
                      .map((item) => (
                        <div key={item.id} className="ws-card ws-stack-sm">
                          <div className="ws-row">
                            <span className="ws-badge neutral">
                              {item.severity} · {item.provenance === "human_attested" ? "Human tester" : "QA"}
                            </span>
                            <span className="ws-badge">{item.status}</span>
                          </div>
                          <p>{item.body}</p>
                          <small>
                            {item.participant_alias} · {formatShortDate(item.observed_at, locale)}
                          </small>
                          {item.status !== "resolved" ? (
                            <div className="ws-row-start">
                              <button
                                type="button"
                                className="ws-btn-secondary ws-btn-sm"
                                disabled={isOffline}
                                onClick={async () => {
                                  await apiClient.updateFeedbackStatus(activeCampaignId, {
                                    feedback_id: item.id,
                                    status: item.status === "open" ? "acknowledged" : "resolved"
                                  });
                                  await queryClient.invalidateQueries({ queryKey: ["v13", "campaign", activeCampaignId] });
                                }}
                              >
                                {item.status === "open" ? "Acknowledge" : "Mark resolved"}
                              </button>
                            </div>
                          ) : null}
                        </div>
                      ))
                  )}
                </div>
              ) : null}

              {/* S17 FINAL REPORT */}
              {inspector.tab === "campaign_report" ? (
                <div className="ws-stack" data-screen="S17">
                  <div className="ws-card ws-stack-sm">
                    <div className="ws-row">
                      <h3>Honest service report</h3>
                      <button type="button" className="ws-btn-secondary ws-btn-sm" onClick={handleDownloadReport}>
                        <Download size={14} aria-hidden="true" />
                        <span>Download</span>
                      </button>
                    </div>
                    <p>{campaignDetailQuery.data.honest_report_draft.observed_window}</p>
                    <p>{campaignDetailQuery.data.honest_report_draft.human_summary_line}</p>
                    <p>{campaignDetailQuery.data.honest_report_draft.qa_summary_line}</p>
                    <div className="ws-notice">{strings.googleIndependenceDisclaimer}</div>
                  </div>
                </div>
              ) : null}

              {/* S18 RELEASE BINARY APK UPLOAD */}
              {inspector.tab === "campaign_upload" ? (
                <div className="ws-stack" data-screen="S18">
                  <div className="ws-card ws-stack-sm">
                    <img
                      className="ws-empty-art"
                      src={WORKSPACE_ASSETS.apkUploadVisual.src}
                      width={WORKSPACE_ASSETS.apkUploadVisual.width}
                      height={WORKSPACE_ASSETS.apkUploadVisual.height}
                      alt={WORKSPACE_ASSETS.apkUploadVisual.alt}
                    />
                    <h3>Upload Android release (.apk)</h3>
                    <p>
                      Target app: <strong>{campaignDetailQuery.data.campaign.app_name}</strong> (
                      <span className="ws-mono">{campaignDetailQuery.data.campaign.app_package}</span>) · Max 150 MiB.
                    </p>
                    <label className="ws-field" htmlFor="ws-upload-apk-input">
                      Choose compiled .apk file
                      <input
                        id="ws-upload-apk-input"
                        type="file"
                        accept=".apk,application/vnd.android.package-archive"
                        disabled={uploadingApk || isOffline}
                        onChange={(e) => {
                          void handleSelectApkFile(e.target.files?.[0]);
                          e.target.value = "";
                        }}
                      />
                    </label>
                    {selectedApk ? (
                      <div className="ws-card ws-stack-sm">
                        <strong>{selectedApk.name}</strong>
                        <small className="ws-mono">
                          {Math.max(1, Math.round(selectedApk.size / 1024))} KB
                          {apkMeta?.app_package ? ` · ${apkMeta.app_package}` : ""}
                          {apkMeta?.version_name ? ` · v${apkMeta.version_name}` : ""}
                        </small>
                      </div>
                    ) : null}
                    <label className="ws-check" htmlFor="ws-upload-consent">
                      <input
                        id="ws-upload-consent"
                        type="checkbox"
                        checked={apkConsent}
                        onChange={(e) => setApkConsent(e.target.checked)}
                      />
                      <span>
                        Confirm uploading this APK to R2 for supplemental physical-device QA (never counts as human
                        testers).
                      </span>
                    </label>
                    {uploadingApk ? (
                      <WaapiProgressBar
                        ratio={uploadProgress}
                        indeterminate={uploadIndeterminate}
                        label="Binary APK upload progress"
                      />
                    ) : null}
                    {uploadErr ? (
                      <div className="ws-error-box" role="alert">
                        {uploadErr}
                      </div>
                    ) : null}
                    {uploadDoneMsg ? <div className="ws-success-box">{uploadDoneMsg}</div> : null}
                    <div className="ws-row-start">
                      <button
                        type="button"
                        className="ws-btn-primary ws-btn-sm"
                        disabled={isOffline || uploadingApk || !selectedApk || !apkConsent || Boolean(uploadErr)}
                        onClick={() => void handleUploadApk()}
                      >
                        <Upload size={14} aria-hidden="true" />
                        <span>{uploadingApk ? "Uploading…" : "Confirm upload"}</span>
                      </button>
                      {uploadingApk ? (
                        <button
                          type="button"
                          className="ws-btn-danger ws-btn-sm"
                          onClick={() => uploadAbortRef.current?.abort()}
                        >
                          Cancel upload
                        </button>
                      ) : null}
                    </div>
                  </div>
                </div>
              ) : null}

              {/* S32 PRODUCTION GUIDANCE */}
              {inspector.tab === "campaign_production" ? (
                <div className="ws-stack" data-screen="S32">
                  <div className="ws-notice">
                    <strong>No guarantee of Google Play approval:</strong> Review every answer against your actual
                    testing evidence and submit your own Production Access form in Google Play Console. GOOtester never
                    auto-submits forms to Google.
                  </div>
                  {(() => {
                    const apiAns = productionQuery.data?.answers;
                    const items: Array<{ title: string; body: string }> = apiAns
                      ? [
                          { title: "1. Recruitment & tester profile", body: apiAns.recruitment_and_tester_profile },
                          { title: "2. Engagement & testing methodology", body: apiAns.engagement_and_testing_methodology },
                          { title: "3. Feedback collected & iterations", body: apiAns.feedback_collected_and_iterations_shipped },
                          { title: "4. Production readiness & stability", body: apiAns.production_readiness_and_hardware_stability }
                        ]
                      : (campaignDetailQuery.data.honest_report_draft.draft_answers || []).map((a) => ({
                          title: a.question,
                          body: a.evidence_backed_draft
                        }));
                    const allAnswersText = items.map((a) => `${a.title}\n${a.body}`).join("\n\n");
                    return (
                      <>
                        {items.length > 0 ? (
                          <div className="ws-row">
                            <strong>Google Play Production Answer Kit</strong>
                            <CopyButton
                              value={allAnswersText}
                              label={strings.copyAllAnswers}
                              copiedLabel={strings.copiedLabel}
                              toastText={strings.copiedAllAnswersToast}
                              className="ws-btn-primary ws-btn-sm"
                              onCopied={onToast}
                            />
                          </div>
                        ) : null}
                        {items.map((ans, i) => (
                          <div key={i} className="ws-card ws-stack-sm">
                            <strong>{ans.title}</strong>
                            <p>{ans.body}</p>
                            <CopyButton
                              value={ans.body}
                              label="Copy draft"
                              copiedLabel={strings.copiedLabel}
                              toastText={`${strings.copiedToastPrefix}: ${ans.title}`}
                              className="ws-btn-secondary ws-btn-sm"
                              onCopied={onToast}
                            />
                          </div>
                        ))}
                      </>
                    );
                  })()}
                  <div className="ws-card ws-stack-sm">
                    <h3>Record Google Play decision</h3>
                    <label className="ws-field" htmlFor="ws-prod-decision">
                      Observed Google Play outcome
                      <select
                        id="ws-prod-decision"
                        value={googleDecision}
                        onChange={(e) => setGoogleDecision(e.target.value as typeof googleDecision)}
                      >
                        <option value="reported_submitted">Submitted application</option>
                        <option value="reported_approved">Production access approved</option>
                        <option value="reported_rejected">Production access rejected</option>
                      </select>
                    </label>
                    <label className="ws-field" htmlFor="ws-prod-days">
                      Consecutive days shown in Play Console (optional)
                      <input
                        id="ws-prod-days"
                        type="number"
                        min={0}
                        max={365}
                        value={googleDays}
                        onChange={(e) => setGoogleDays(e.target.value)}
                      />
                    </label>
                    {prodMsg ? <div className="ws-success-box">{prodMsg}</div> : null}
                    <button
                      type="button"
                      className="ws-btn-secondary ws-btn-sm"
                      disabled={isOffline}
                      onClick={async () => {
                        await apiClient.reportGoogleDecision(activeCampaignId, {
                          decision_state: googleDecision,
                          google_reported_consecutive_days: googleDays ? Number(googleDays) : null
                        });
                        setProdMsg("Outcome recorded.");
                      }}
                    >
                      Save reported outcome
                    </button>
                  </div>
                </div>
              ) : null}

              {/* S32 RETEST & BOUND REFUND */}
              {inspector.tab === "campaign_retest" ? (
                <div className="ws-stack" data-screen="S32">
                  <div className="ws-card ws-stack-sm">
                    <h3>Bound campaign retest &amp; refund</h3>
                    <p>{retestQuery.data?.eligibility_summary || "Eligibility follows published service policy."}</p>
                    <label className="ws-field" htmlFor="ws-retest-type">
                      Request type
                      <select
                        id="ws-retest-type"
                        value={retestType}
                        onChange={(e) => setRetestType(e.target.value as "retest" | "refund")}
                      >
                        <option value="retest">Retest review</option>
                        <option value="refund">Bound refund review</option>
                      </select>
                    </label>
                    <label className="ws-field" htmlFor="ws-retest-reason">
                      Details
                      <textarea
                        id="ws-retest-reason"
                        rows={3}
                        placeholder="Describe Google Play feedback or issue…"
                        value={retestReason}
                        onChange={(e) => setRetestReason(e.target.value)}
                      />
                    </label>
                    {retestErr ? <div className="ws-error-box">{retestErr}</div> : null}
                    {retestMsg ? <div className="ws-success-box">{retestMsg}</div> : null}
                    <button
                      type="button"
                      className="ws-btn-secondary ws-btn-sm"
                      disabled={isOffline || retestReason.trim().length < 10}
                      onClick={async () => {
                        setRetestErr(null);
                        setRetestMsg(null);
                        try {
                          await apiClient.submitRetestRefundRequest(
                            activeCampaignId,
                            { request_type: retestType, reason: retestReason.trim() },
                            makeStableIdempotencyKey("retest")
                          );
                          setRetestMsg("Request submitted for review.");
                          setRetestReason("");
                        } catch (err) {
                          setRetestErr(err instanceof ApiClientError ? err.message : "Could not submit request.");
                        }
                      }}
                    >
                      Submit review request
                    </button>
                  </div>
                </div>
              ) : null}

              {/* CAMPAIGN SETTINGS */}
              {inspector.tab === "campaign_settings" ? (
                <div className="ws-card ws-stack-sm">
                  <h3>{campaignDetailQuery.data.campaign.app_name}</h3>
                  <div className="ws-copy-bar">
                    <span className="ws-mono">{campaignDetailQuery.data.campaign.app_package}</span>
                    <CopyButton
                      value={campaignDetailQuery.data.campaign.app_package}
                      label={strings.copyLabel}
                      copiedLabel={strings.copiedLabel}
                      toastText={`${strings.copiedToastPrefix} ${campaignDetailQuery.data.campaign.app_package}`}
                      className="ws-btn-secondary ws-btn-xs"
                      onCopied={onToast}
                    />
                  </div>
                  <div className="ws-copy-bar">
                    <span className="ws-mono">
                      {campaignDetailQuery.data.setup?.google_group ||
                        campaignDetailQuery.data.campaign.google_group ||
                        "gootester-community@googlegroups.com"}
                    </span>
                    <CopyButton
                      value={
                        campaignDetailQuery.data.setup?.google_group ||
                        campaignDetailQuery.data.campaign.google_group ||
                        "gootester-community@googlegroups.com"
                      }
                      label="Copy group"
                      copiedLabel={strings.copiedLabel}
                      toastText={`${strings.copiedToastPrefix} ${
                        campaignDetailQuery.data.setup?.google_group ||
                        campaignDetailQuery.data.campaign.google_group ||
                        "gootester-community@googlegroups.com"
                      }`}
                      className="ws-btn-secondary ws-btn-xs"
                      onCopied={onToast}
                    />
                  </div>
                  {campaignDetailQuery.data.setup?.play_optin_url ? (
                    <div className="ws-copy-bar">
                      <span className="ws-mono">{campaignDetailQuery.data.setup.play_optin_url}</span>
                      <CopyButton
                        value={campaignDetailQuery.data.setup.play_optin_url}
                        label="Copy URL"
                        copiedLabel={strings.copiedLabel}
                        toastText={`${strings.copiedToastPrefix} Opt-in URL`}
                        className="ws-btn-secondary ws-btn-xs"
                        onCopied={onToast}
                      />
                    </div>
                  ) : null}
                  <small>Package ID is locked after plan connection.</small>
                  <div className="ws-row-start">
                    <button
                      type="button"
                      className="ws-btn-secondary ws-btn-sm"
                      disabled={isOffline}
                      onClick={() => onOpenAutoSync(activeCampaignId)}
                    >
                      <ShieldCheck size={14} aria-hidden="true" />
                      <span>Play Auto-Sync securely</span>
                    </button>
                    <button
                      type="button"
                      className="ws-btn-secondary ws-btn-sm"
                      onClick={() => onNavigateInspector({ tab: "tools" })}
                    >
                      Developer tools
                    </button>
                  </div>
                </div>
              ) : null}
            </>
          )}
        </div>
      ) : null}

      {/* S21 SUPPORT INBOX */}
      {inspector.tab === "support_inbox" ? (
        <div className="ws-stack" data-screen="S21">
          <div className="ws-row">
            <small>Support threads stay strictly separate from GOO Assistant.</small>
            <button
              type="button"
              className="ws-btn-secondary ws-btn-sm"
              onClick={() => setShowNewTicketForm((v) => !v)}
            >
              {showNewTicketForm ? "Cancel" : "New support request"}
            </button>
          </div>

          {showNewTicketForm ? (
            <form
              className="ws-card ws-stack-sm"
              onSubmit={async (e) => {
                e.preventDefault();
                setTicketErr(null);
                const sec = detectClientSecretMaterial(`${ticketSubject}\n${ticketBody}`);
                if (sec.hasSecret) {
                  setTicketErr(sec.guidance || "Remove secret credentials before sending.");
                  return;
                }
                if (ticketSubject.trim().length < 4 || ticketBody.trim().length < 10) {
                  setTicketErr("Enter a clear subject (4+ chars) and details (10+ chars).");
                  return;
                }
                setTicketBusy(true);
                try {
                  await apiClient.createSupportTicket({
                    category: ticketCat,
                    subject: ticketSubject.trim(),
                    message: ticketBody.trim(),
                    order_id: inspector.orderId || null,
                    campaign_id: inspector.campaignId || null
                  });
                  setTicketSubject("");
                  setTicketBody("");
                  setShowNewTicketForm(false);
                  await queryClient.invalidateQueries({ queryKey: ["v13", "support"] });
                  await onRefreshWorkspace();
                } catch (err) {
                  setTicketErr(err instanceof ApiClientError ? err.message : "Could not create support request.");
                } finally {
                  setTicketBusy(false);
                }
              }}
            >
              <label className="ws-field" htmlFor="ws-sup-cat">
                Topic
                <select
                  id="ws-sup-cat"
                  value={ticketCat}
                  onChange={(e) => setTicketCat(e.target.value as typeof ticketCat)}
                >
                  <option value="setup">Play setup</option>
                  <option value="billing">Billing &amp; orders</option>
                  <option value="testing">Testing progress</option>
                  <option value="retest">Retest / refund</option>
                  <option value="technical">Technical</option>
                  <option value="other">Other</option>
                </select>
              </label>
              <label className="ws-field" htmlFor="ws-sup-subj">
                Subject
                <input
                  id="ws-sup-subj"
                  type="text"
                  placeholder="How can we help?"
                  value={ticketSubject}
                  onChange={(e) => setTicketSubject(e.target.value)}
                />
              </label>
              <label className="ws-field" htmlFor="ws-sup-body">
                Details (never paste passwords or API keys)
                <textarea
                  id="ws-sup-body"
                  rows={3}
                  value={ticketBody}
                  onChange={(e) => setTicketBody(e.target.value)}
                />
              </label>
              {ticketErr ? (
                <div className="ws-error-box" role="alert">
                  {ticketErr}
                </div>
              ) : null}
              <button type="submit" className="ws-btn-primary ws-btn-sm" disabled={isOffline || ticketBusy}>
                {ticketBusy ? "Sending…" : "Send support request"}
              </button>
            </form>
          ) : null}

          {supportQuery.isLoading ? (
            <div className="ws-skeleton-card">
              <div className="ws-skeleton-line" />
            </div>
          ) : supportQuery.isError ? (
            <div className="ws-error-box ws-stack-sm" role="alert">
              <span>Could not load support tickets right now.</span>
              <button type="button" className="ws-btn-secondary ws-btn-sm" onClick={() => void supportQuery.refetch()}>
                Retry
              </button>
            </div>
          ) : (supportQuery.data?.items || []).length === 0 ? (
            <div className="ws-card">
              <p>No support tickets yet. Click &ldquo;New support request&rdquo; if you need help.</p>
            </div>
          ) : (
            (supportQuery.data?.items || []).map((t) => {
              const matchingThread = threads.find((th) => th.kind === "support" && th.scope_id === t.id);
              return (
                <div key={t.id} className="ws-card ws-stack-sm">
                  <div className="ws-row">
                    <strong>{t.subject}</strong>
                    <span className="ws-badge neutral">{t.state}</span>
                  </div>
                  <small>
                    {t.category} · Updated {formatShortDate(t.updated_at, locale)}
                  </small>
                  {matchingThread ? (
                    <button
                      type="button"
                      className="ws-btn-secondary ws-btn-sm"
                      onClick={() => onSelectThread(matchingThread.id)}
                    >
                      Open support thread
                    </button>
                  ) : null}
                </div>
              );
            })
          )}
        </div>
      ) : null}

      {/* S23 DEVELOPER TOOLS & INTEGRATIONS */}
      {inspector.tab === "tools" ? (
        <div className="ws-stack" data-screen="S23">
          <div className="ws-tools-grid">
            <button type="button" className="ws-tooltile" onClick={() => onNavigateInspector({ tab: "plan_compare" })}>
              <CreditCard size={20} aria-hidden="true" />
              <span>Plans</span>
            </button>
            <button type="button" className="ws-tooltile" onClick={() => onNavigateInspector({ tab: "owned_plans" })}>
              <Smartphone size={20} aria-hidden="true" />
              <span>Connect app</span>
            </button>
            <button
              type="button"
              className="ws-tooltile"
              onClick={() => onNavigateInspector({ tab: "campaign_upload", campaignId: activeCampaignId })}
            >
              <Upload size={20} aria-hidden="true" />
              <span>Upload APK</span>
            </button>
            <button
              type="button"
              className="ws-tooltile"
              onClick={() => onNavigateInspector({ tab: "campaign_results", campaignId: activeCampaignId })}
            >
              <FileText size={20} aria-hidden="true" />
              <span>QA Results</span>
            </button>
            <button
              type="button"
              className="ws-tooltile"
              onClick={() => onNavigateInspector({ tab: "campaign_gallery", campaignId: activeCampaignId })}
            >
              <ImageIcon size={20} aria-hidden="true" />
              <span>Evidence</span>
            </button>
            <button type="button" className="ws-tooltile" onClick={() => onNavigateInspector({ tab: "billing" })}>
              <CreditCard size={20} aria-hidden="true" />
              <span>Billing</span>
            </button>
          </div>

          {/* 1-Click Agent Pairing (A24) */}
          <div className="ws-card ws-stack-sm">
            <div className="ws-row-start">
              <Link2 size={16} aria-hidden="true" />
              <h3>1-Click AI Agent Pairing</h3>
            </div>
            <label className="ws-field" htmlFor="ws-pair-code">
              Device pairing code (GT-XXXX-XX)
              <input
                id="ws-pair-code"
                type="text"
                placeholder="GT-8492-XK"
                value={pairCode}
                onChange={(e) => setPairCode(e.target.value.toUpperCase())}
              />
            </label>
            {pairErr ? <div className="ws-error-box">{pairErr}</div> : null}
            {pairMsg ? <div className="ws-success-box">{pairMsg}</div> : null}
            <button
              type="button"
              className="ws-btn-secondary ws-btn-sm"
              disabled={isOffline || !pairCode.trim()}
              onClick={async () => {
                setPairErr(null);
                setPairMsg(null);
                try {
                  const res = await apiClient.approveAgentDevicePairing({
                    user_code: pairCode.trim(),
                    campaign_id: activeCampaignId,
                    action: "approve"
                  });
                  setPairMsg(`Approved ${res.client_name} (${res.user_code}).`);
                  setPairCode("");
                } catch (err) {
                  setPairErr(err instanceof ApiClientError ? err.message : "Invalid or expired pairing code.");
                }
              }}
            >
              Approve pairing code
            </button>
          </div>

          {/* Signed Outbound Webhooks (A25 — SSRF guarded) */}
          <div className="ws-card ws-stack-sm">
            <div className="ws-row-start">
              <BellRing size={16} aria-hidden="true" />
              <h3>Signed Webhooks (SSRF-safe)</h3>
            </div>
            <label className="ws-field" htmlFor="ws-wh-label">
              Label
              <input id="ws-wh-label" type="text" placeholder="Release bot" value={whLabel} onChange={(e) => setWhLabel(e.target.value)} />
            </label>
            <label className="ws-field" htmlFor="ws-wh-url">
              HTTPS target URL (private IPs blocked)
              <input
                id="ws-wh-url"
                type="url"
                placeholder="https://hooks.example.com/gootester"
                value={whUrl}
                onChange={(e) => setWhUrl(e.target.value)}
              />
            </label>
            {whErr ? <div className="ws-error-box">{whErr}</div> : null}
            <button
              type="button"
              className="ws-btn-secondary ws-btn-sm"
              disabled={isOffline || whBusy || !whUrl.trim()}
              onClick={async () => {
                setWhErr(null);
                setWhBusy(true);
                try {
                  const res = await apiClient.createCustomerWebhook({
                    label: whLabel.trim() || "Workspace webhook",
                    target_url: whUrl.trim(),
                    campaign_id: activeCampaignId,
                    events: ["qa.p780_run.completed", "testing.daily_milestone"]
                  });
                  setWhLabel("");
                  setWhUrl("");
                  onRevealOneTimeSecret("Webhook signing secret (shown once)", res.signing_secret);
                  await queryClient.invalidateQueries({ queryKey: ["v13", "webhooks"] });
                } catch (err) {
                  setWhErr(err instanceof ApiClientError ? err.message : "Could not create webhook.");
                } finally {
                  setWhBusy(false);
                }
              }}
            >
              Register webhook
            </button>
            {webhooksQuery.isError ? (
              <div className="ws-error-box ws-stack-sm" role="alert">
                <span>Could not load registered webhooks right now.</span>
                <button type="button" className="ws-btn-secondary ws-btn-sm" onClick={() => void webhooksQuery.refetch()}>
                  Retry
                </button>
              </div>
            ) : null}
            {(webhooksQuery.data?.webhooks || []).map((w) => (
              <div key={w.id} className="ws-order-row">
                <div className="ws-item-meta">
                  <strong>{w.label}</strong>
                  <small className="ws-mono">{w.target_url}</small>
                </div>
                <button
                  type="button"
                  className="ws-icon-btn"
                  aria-label={`Delete webhook ${w.label}`}
                  onClick={async () => {
                    await apiClient.deleteCustomerWebhook(w.id);
                    await queryClient.invalidateQueries({ queryKey: ["v13", "webhooks"] });
                  }}
                >
                  <Trash2 size={15} aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>

          {/* MCP & IDE Bundle */}
          <div className="ws-card ws-stack-sm">
            <div className="ws-row">
              <div className="ws-row-start">
                <Code2 size={16} aria-hidden="true" />
                <h3>MCP &amp; Gradle Starter</h3>
              </div>
              <CopyButton
                value={ideBundleQuery.data?.mcp_json || "/api/mcp"}
                label={ideBundleQuery.data?.mcp_json ? "Copy snippet" : "Copy endpoint"}
                copiedLabel={strings.copiedLabel}
                toastText={`${strings.copiedToastPrefix} MCP snippet`}
                className="ws-btn-secondary ws-btn-xs"
                onCopied={onToast}
              />
            </div>
            <small className="ws-mono">Endpoint: /api/mcp (customer-scoped tools only)</small>
            {ideBundleQuery.data?.mcp_json ? (
              <pre
                className="ws-code-block"
                tabIndex={0}
                aria-label="MCP and Gradle starter configuration snippet"
              >
                <code>{ideBundleQuery.data.mcp_json}</code>
              </pre>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* S24 ACCOUNT & SECURITY SETTINGS */}
      {inspector.tab === "settings" ? (
        <div className="ws-stack" data-screen="S24">
          <div className="ws-card ws-stack-sm">
            <h3>Appearance &amp; motion</h3>
            <label className="ws-field" htmlFor="ws-pref-theme">
              Color theme
              <select
                id="ws-pref-theme"
                value={preferences.theme}
                onChange={(e) => void onUpdatePreferences({ theme: e.target.value as WorkspaceTheme })}
              >
                <option value="dark">Dark (Default)</option>
                <option value="light">Light</option>
                <option value="system">System</option>
              </select>
            </label>
            {onChangeLocale ? (
              <label className="ws-field" htmlFor="ws-pref-locale">
                {strings.languageLabel}
                <select
                  id="ws-pref-locale"
                  value={locale}
                  onChange={(e) => onChangeLocale(e.target.value as WorkspaceLocale)}
                >
                  <option value="en">English (EN)</option>
                  <option value="vi">Tiếng Việt (VI)</option>
                  <option value="ja">日本語 (JA)</option>
                </select>
              </label>
            ) : null}
            <label className="ws-check" htmlFor="ws-pref-reduce">
              <input
                id="ws-pref-reduce"
                type="checkbox"
                checked={preferences.reduced_motion}
                onChange={(e) => void onUpdatePreferences({ reduced_motion: e.target.checked })}
              />
              <span>Reduce movement (disables streaming &amp; transitions immediately)</span>
            </label>
            <label className="ws-check" htmlFor="ws-pref-ai">
              <input
                id="ws-pref-ai"
                type="checkbox"
                checked={preferences.ai_opt_in}
                disabled={!aiAdapterAvailable}
                onChange={(e) => void onUpdatePreferences({ ai_opt_in: e.target.checked })}
              />
              <span>
                Optional AI command suggestions (OFF by default{!aiAdapterAvailable ? " · disabled by server" : ""})
              </span>
            </label>
          </div>

          <div className="ws-card ws-stack-sm">
            <h3>Developer profile</h3>
            <small className="ws-mono">{user?.email || "—"}</small>
            <label className="ws-field" htmlFor="ws-profile-name">
              Display name
              <input
                id="ws-profile-name"
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
              />
            </label>
            {profileMsg ? <div className="ws-success-box">{profileMsg}</div> : null}
            <button
              type="button"
              className="ws-btn-secondary ws-btn-sm"
              disabled={isOffline || !displayName.trim()}
              onClick={async () => {
                await apiClient.updateAccountProfile({ name: displayName.trim() });
                setProfileMsg("Display name saved.");
              }}
            >
              Save profile
            </button>
          </div>

          {/* Dedicated Scoped API Keys Panel — raw key shown once in secure modal, never in chat (V13-170) */}
          <div className="ws-card ws-stack-sm">
            <div className="ws-row-start">
              <KeyRound size={16} aria-hidden="true" />
              <h3>Scoped API Keys</h3>
            </div>
            <label className="ws-field" htmlFor="ws-apikey-label">
              Key label
              <input
                id="ws-apikey-label"
                type="text"
                placeholder="GitHub Actions Release Key"
                value={apiKeyLabel}
                onChange={(e) => setApiKeyLabel(e.target.value)}
              />
            </label>
            {apiKeyErr ? <div className="ws-error-box">{apiKeyErr}</div> : null}
            <button
              type="button"
              className="ws-btn-secondary ws-btn-sm"
              disabled={isOffline || apiKeyBusy || apiKeyLabel.trim().length < 2}
              onClick={async () => {
                setApiKeyErr(null);
                setApiKeyBusy(true);
                try {
                  const res = await apiClient.createApiKey({
                    label: apiKeyLabel.trim(),
                    scopes: ["ci:release:write", "ci:status:read"],
                    expires_in_days: 90
                  });
                  setApiKeyLabel("");
                  onRevealOneTimeSecret("New API Key (shown once only)", res.raw_key);
                  await queryClient.invalidateQueries({ queryKey: ["v13", "dashboard-keys"] });
                } catch (err) {
                  setApiKeyErr(err instanceof ApiClientError ? err.message : "Could not create API key.");
                } finally {
                  setApiKeyBusy(false);
                }
              }}
            >
              Create scoped API key
            </button>
            {(dashboardQuery.data?.api_keys || []).map((k) => (
              <div key={k.id} className="ws-order-row">
                <div className="ws-item-meta">
                  <strong>{k.label}</strong>
                  <small className="ws-mono">{k.key_prefix}••••</small>
                </div>
                {!k.revoked_at ? (
                  <button
                    type="button"
                    className="ws-btn-danger ws-btn-sm"
                    onClick={async () => {
                      await apiClient.revokeApiKey(k.id);
                      await queryClient.invalidateQueries({ queryKey: ["v13", "dashboard-keys"] });
                    }}
                  >
                    Revoke
                  </button>
                ) : (
                  <small>Revoked</small>
                )}
              </div>
            ))}
          </div>

          <div className="ws-card ws-stack-sm">
            <h3>Sessions &amp; view mode</h3>
            <div className="ws-row-start">
              <button type="button" className="ws-btn-secondary ws-btn-sm" onClick={() => void onLogout(false)}>
                <LogOut size={14} aria-hidden="true" />
                <span>Sign out</span>
              </button>
              <button type="button" className="ws-btn-danger ws-btn-sm" onClick={() => void onLogout(true)}>
                Sign out all devices
              </button>
            </div>
            <button type="button" className="ws-btn-secondary ws-btn-sm" onClick={onOpenClassicView}>
              Switch to classic dashboard
            </button>
          </div>
        </div>
      ) : null}

      {/* S26 MULTI-APP DIRECTORY WITH KEYBOARD PIN REORDER (M12) */}
      {inspector.tab === "apps" ? (
        <div className="ws-stack" data-screen="S26">
          {threads.filter((t) => t.kind === "campaign").length === 0 ? (
            <div className="ws-card ws-stack-sm">
              <img
                className="ws-empty-art"
                src={WORKSPACE_ASSETS.emptyApps.src}
                width={WORKSPACE_ASSETS.emptyApps.width}
                height={WORKSPACE_ASSETS.emptyApps.height}
                alt={WORKSPACE_ASSETS.emptyApps.alt}
              />
              <p>No Android apps connected yet.</p>
              <button
                type="button"
                className="ws-btn-secondary ws-btn-sm"
                onClick={() => onNavigateInspector({ tab: "owned_plans" })}
              >
                Check owned plans
              </button>
            </div>
          ) : (
            threads
              .filter((t) => t.kind === "campaign")
              .map((t) => (
                <div key={t.id} className="ws-card ws-stack-sm">
                  <div className="ws-row">
                    <div className="ws-item-meta">
                      <strong>{t.title}</strong>
                      <small className="ws-mono">{t.subtitle}</small>
                    </div>
                    <span className="ws-badge neutral">{t.status_label}</span>
                  </div>
                  <div className="ws-row-start">
                    <button
                      type="button"
                      className="ws-btn-secondary ws-btn-sm"
                      onClick={() => onSelectThread(t.id)}
                    >
                      Open app thread
                    </button>
                    <button
                      type="button"
                      className="ws-icon-btn"
                      aria-label={`Move ${t.title} up in sidebar`}
                      onClick={() => void handlePinMove(t.id, -1)}
                    >
                      <ArrowUp size={15} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="ws-icon-btn"
                      aria-label={`Move ${t.title} down in sidebar`}
                      onClick={() => void handlePinMove(t.id, 1)}
                    >
                      <ArrowDown size={15} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))
          )}
        </div>
      ) : null}

      {/* DEFAULT ACCOUNT & OPERATIONS HUB OVERVIEW */}
      {inspector.tab === "overview" ? (
        <div className="ws-stack">
          <div className="ws-tools-grid">
            <button type="button" className="ws-tooltile" onClick={() => onNavigateInspector({ tab: "billing" })}>
              <CreditCard size={20} aria-hidden="true" />
              <span>{strings.navBilling}</span>
            </button>
            <button type="button" className="ws-tooltile" onClick={() => onNavigateInspector({ tab: "owned_plans" })}>
              <Smartphone size={20} aria-hidden="true" />
              <span>Owned Plans</span>
            </button>
            <button type="button" className="ws-tooltile" onClick={() => onNavigateInspector({ tab: "tools" })}>
              <Code2 size={20} aria-hidden="true" />
              <span>{strings.navTools}</span>
            </button>
            <button type="button" className="ws-tooltile" onClick={() => onNavigateInspector({ tab: "support_inbox" })}>
              <HelpCircle size={20} aria-hidden="true" />
              <span>{strings.navSupport}</span>
            </button>
            <button type="button" className="ws-tooltile" onClick={() => onNavigateInspector({ tab: "settings" })}>
              <Settings size={20} aria-hidden="true" />
              <span>{strings.navSettings}</span>
            </button>
            <button type="button" className="ws-tooltile" onClick={() => onNavigateInspector({ tab: "apps" })}>
              <FileText size={20} aria-hidden="true" />
              <span>{strings.navMyApps}</span>
            </button>
          </div>
          <div className="ws-card ws-stack-sm">
            <h3>Workspace overview</h3>
            <p>All financial, entitlement, and QA actions run against authoritative server records.</p>
            <button type="button" className="ws-btn-secondary ws-btn-sm" onClick={onOpenClassicView}>
              {strings.openClassicView}
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
};
