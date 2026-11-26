/**
 * GOOtester V13 — Studio Chat Conversational Operating Workspace Root (`WorkspaceApp`)
 * ------------------------------------------------------------------------------------
 * Full Studio Chat shell (64px rail + 264px sidebar + fluid 860px canvas + optional 344px
 * Context Inspector + mobile 60px header & safe-area bottom tabs), complete 28+ route parity,
 * real backend W01..W14 + V12.2/V12-E/V12-F orchestration, incremental W05 polling,
 * BroadcastChannel multi-tab sync, 10k-safe bounded message list, and CSP-safe WAAPI motion.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import {
  ArrowUp,
  Code2,
  CreditCard,
  HelpCircle,
  LayoutGrid,
  Menu,
  MessageSquare,
  Moon,
  MoreHorizontal,
  PanelRight,
  Plus,
  RefreshCw,
  Search,
  ShoppingBag,
  Smartphone,
  Sun,
  WifiOff,
  Zap
} from "lucide-react";
import { apiClient } from "../api/client";
import {
  ApiClientError,
  type EntitlementSummaryV122,
  type PlanQuoteV122,
  type PlanTier,
  type PurchaseIntentV122
} from "../api/types";
import { useAuth } from "../hooks/useAuth";
import {
  formatShortTime,
  getWorkspaceStrings,
  type LocalCommandItem
} from "./i18n";
import { MessageCardRenderer, type MessageCardHandlers } from "./MessageCardRenderer";
import { MessageList } from "./MessageList";
import { MotionProvider, useMotion } from "./motion";
import {
  detectClientSecretMaterial,
  isAllowedDodoCheckoutUrl,
  makeStableIdempotencyKey,
  registerWorkspacePurgeHandler
} from "./security";
import { useWorkspaceRealtimeSync } from "./sync";
import {
  normalizeMessageEnvelope,
  type WorkspaceActionDescriptor,
  type WorkspaceBootstrapResponse,
  type WorkspaceInspectorState,
  type WorkspaceLocale,
  type WorkspaceMessageEnvelope,
  type WorkspacePreferences,
  type WorkspaceTheme,
  type WorkspaceThread
} from "./types";
import {
  CommandPaletteModal,
  EvidenceLightboxModal,
  OneTimeSecretModal,
  PlayAutoSyncSecureModal,
  SessionExpiredModal,
  ToolsPickerModal
} from "./WorkspaceModals";
import { WorkspacePanels } from "./WorkspacePanels";
import "./workspace.css";

interface WorkspaceErrorBoundaryProps {
  onOpenClassic: () => void;
  children: React.ReactNode;
}

interface WorkspaceErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

class WorkspaceErrorBoundary extends React.Component<
  WorkspaceErrorBoundaryProps,
  WorkspaceErrorBoundaryState
> {
  constructor(props: WorkspaceErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: "" };
  }

  static getDerivedStateFromError(error: Error): WorkspaceErrorBoundaryState {
    return { hasError: true, errorMessage: error?.message || "Unexpected rendering issue." };
  }

  override render() {
    if (this.state.hasError) {
      return (
        <div className="ws-shell" data-theme="dark">
          <main className="ws-main">
            <div className="ws-content" data-screen="S29">
              <div className="ws-card ws-stack" role="alert">
                <h2>Workspace hit an unexpected error</h2>
                <p>No account or billing data was lost. You can retry or switch to the classic dashboard.</p>
                <small className="ws-mono">{this.state.errorMessage}</small>
                <div className="ws-row-start">
                  <button
                    type="button"
                    className="ws-btn-primary"
                    onClick={() => this.setState({ hasError: false, errorMessage: "" })}
                  >
                    Retry
                  </button>
                  <button type="button" className="ws-btn-secondary" onClick={this.props.onOpenClassic}>
                    Open classic dashboard
                  </button>
                </div>
              </div>
            </div>
          </main>
        </div>
      );
    }
    return this.props.children;
  }
}

export interface WorkspaceAppProps {
  classicFallback: React.ReactNode;
  /** Optional synthetic message injection for testing 10k virtualization cleanly */
  testInitialBootstrap?: WorkspaceBootstrapResponse | null;
}

function resolveEffectiveTheme(pref: WorkspaceTheme, queryOverride: string | null): "dark" | "light" {
  if (queryOverride === "light") return "light";
  if (queryOverride === "dark") return "dark";
  if (pref === "light") return "light";
  if (pref === "system") {
    if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
      return window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
    }
  }
  return "dark";
}

function groupAppThreads(threads: WorkspaceThread[], pins: string[]) {
  const apps = threads.filter((t) => t.kind === "campaign");
  const pinIndex = (id: string) => {
    const idx = pins.indexOf(id);
    return idx === -1 ? 9999 : idx;
  };
  const sorted = [...apps].sort((a, b) => pinIndex(a.id) - pinIndex(b.id));
  const actionNeeded: WorkspaceThread[] = [];
  const active: WorkspaceThread[] = [];
  const completed: WorkspaceThread[] = [];

  for (const t of sorted) {
    const label = t.status_label.toLowerCase();
    if (label.includes("setup") || label.includes("action") || label.includes("waiting")) {
      actionNeeded.push(t);
    } else if (label.includes("complete")) {
      completed.push(t);
    } else {
      active.push(t);
    }
  }
  return { actionNeeded, active, completed };
}

function mergeThreadMessages(
  existing: WorkspaceMessageEnvelope[],
  incoming: WorkspaceMessageEnvelope[]
): WorkspaceMessageEnvelope[] {
  const byId = new Map<string, WorkspaceMessageEnvelope>();
  for (const m of existing) byId.set(m.id, m);
  for (const m of incoming) byId.set(m.id, m);
  return Array.from(byId.values()).sort((a, b) => {
    if (a.seq !== b.seq) return a.seq - b.seq;
    return a.created_at.localeCompare(b.created_at);
  });
}

const DEFAULT_PREFERENCES: WorkspacePreferences = {
  theme: "dark",
  reduced_motion: false,
  inspector_open: false,
  sidebar_pins: [],
  ai_opt_in: false,
  revision: 1,
  updated_at: new Date().toISOString()
};

const WorkspaceInner: React.FC<{
  bootstrap: WorkspaceBootstrapResponse;
  environment: "test" | "live";
  onRefreshBootstrap: () => Promise<WorkspaceBootstrapResponse | null>;
  onOpenClassicView: () => void;
  onSessionExpired: () => void;
  onReducedMotionChanged: (reduced: boolean) => void;
}> = ({ bootstrap, environment, onRefreshBootstrap, onOpenClassicView, onSessionExpired, onReducedMotionChanged }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const params = useParams<{ id?: string; conversationId?: string }>();
  const queryClient = useQueryClient();
  const { user, logout, logoutAll } = useAuth();
  const { animateInspectorEnter, animateStatusPill, playFlipMorph, cancelAllAnimations } = useMotion();

  const qs = useMemo(() => new URLSearchParams(location.search), [location.search]);
  const localeParam = qs.get("lang");
  const locale: WorkspaceLocale =
    localeParam === "vi" || localeParam === "ja" ? localeParam : "en";
  const strings = useMemo(() => getWorkspaceStrings(locale), [locale]);

  // Core workspace state (in-memory only — zero localStorage/sessionStorage!)
  const [threads, setThreads] = useState<WorkspaceThread[]>(bootstrap.threads);
  const [activeThreadId, setActiveThreadId] = useState<string>(
    bootstrap.active_thread_id || bootstrap.threads[0]?.id || ""
  );
  const [messagesByThread, setMessagesByThread] = useState<Record<string, WorkspaceMessageEnvelope[]>>(() => {
    const map: Record<string, WorkspaceMessageEnvelope[]> = {};
    if (bootstrap.active_thread_id) {
      map[bootstrap.active_thread_id] = bootstrap.initial_messages.map(normalizeMessageEnvelope);
    }
    return map;
  });
  const [hasMoreByThread, setHasMoreByThread] = useState<Record<string, boolean>>({});
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [preferences, setPreferences] = useState<WorkspacePreferences>(bootstrap.preferences || DEFAULT_PREFERENCES);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [inspector, setInspector] = useState<WorkspaceInspectorState>({
    open: qs.get("panel") === "1" ? true : false,
    tab: "overview"
  });

  // Modals & transient workflow cards
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [toolsModalMode, setToolsModalMode] = useState<"tools" | "attachments" | null>(null);
  const [autoSyncCampaignId, setAutoSyncCampaignId] = useState<string | null>(null);
  const [lightboxState, setLightboxState] = useState<{
    artifactId: string;
    caseId?: string | null;
    sha256?: string | null;
  } | null>(null);
  const [oneTimeSecret, setOneTimeSecret] = useState<{ title: string; value: string } | null>(null);
  const [sessionExpired, setSessionExpired] = useState(false);

  // Interactive Commerce / Connect inline workflow state
  const [livePlans, setLivePlans] = useState<PlanQuoteV122[] | undefined>(undefined);
  const [activeIntent, setActiveIntent] = useState<PurchaseIntentV122 | null>(null);
  const [promoPreview, setPromoPreview] = useState<{
    code: string;
    original_amount_cents: number;
    discount_pct: number;
    discount_cents: number;
    final_amount_cents: number;
    currency: string;
    terms_version: string;
  } | null>(null);
  const [availableEntitlements, setAvailableEntitlements] = useState<EntitlementSummaryV122[]>([]);
  const [eligibleApps, setEligibleApps] = useState<Array<{ id: string; package_id: string; display_name: string }>>([]);
  const [eligibleDrafts, setEligibleDrafts] = useState<Array<{ id: string; app_name: string; app_package: string }>>([]);
  const [connectDraftFields, setConnectDraftFields] = useState<Record<string, unknown>>({});
  const savedDraftIdsRef = useRef<Set<string>>(new Set(bootstrap.draft_ids || []));
  const [busyActionKey, setBusyActionKey] = useState<string | null>(null);
  const [transientCards, setTransientCards] = useState<WorkspaceMessageEnvelope[]>([]);
  const [composerText, setComposerText] = useState("");
  const [composerSecretWarn, setComposerSecretWarn] = useState<string | null>(null);
  const [composerDragOver, setComposerDragOver] = useState(false);
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const inspectorRef = useRef<HTMLElement | null>(null);
  const statusStripRef = useRef<HTMLDivElement | null>(null);
  const paletteTriggerRef = useRef<HTMLElement | null>(null);
  const toolsTriggerRef = useRef<HTMLElement | null>(null);
  const composerInputRef = useRef<HTMLTextAreaElement | null>(null);
  const pendingFlipRectRef = useRef<DOMRect | null>(null);
  const checkoutIdemRef = useRef<Map<string, string>>(new Map());
  const routeHandledRef = useRef<string>("");

  const effectiveTheme = resolveEffectiveTheme(preferences.theme, qs.get("theme"));

  useEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.classList.toggle("ws-light", effectiveTheme === "light");
    }
    return () => {
      if (typeof document !== "undefined") {
        document.documentElement.classList.remove("ws-light");
      }
    };
  }, [effectiveTheme]);

  // Register full memory cache purge on logout or user switch (I11, V13-148, V13-168)
  useEffect(() => {
    return registerWorkspacePurgeHandler(() => {
      setThreads([]);
      setMessagesByThread({});
      setTransientCards([]);
      setActiveIntent(null);
      setPromoPreview(null);
      setConnectDraftFields({});
      setComposerText("");
      setOneTimeSecret(null);
      setAutoSyncCampaignId(null);
      setLightboxState(null);
      checkoutIdemRef.current.clear();
      savedDraftIdsRef.current.clear();
    });
  }, []);

  // Mobile virtual keyboard detection via visualViewport (S30, V13-195)
  useEffect(() => {
    if (typeof window === "undefined" || !window.visualViewport) return;
    const vv = window.visualViewport;
    const onResize = () => {
      const shrinkRatio = vv.height / Math.max(1, window.innerHeight);
      setKeyboardOpen(window.innerWidth <= 767 && shrinkRatio < 0.78);
    };
    vv.addEventListener("resize", onResize);
    return () => vv.removeEventListener("resize", onResize);
  }, []);

  // Animate inspector on open (M05)
  useEffect(() => {
    if (inspector.open) {
      const isMobile = typeof window !== "undefined" && window.innerWidth <= 767;
      animateInspectorEnter(inspectorRef.current, isMobile);
    }
  }, [inspector.open, inspector.tab, animateInspectorEnter]);

  // Sync updated bootstrap into local state
  useEffect(() => {
    setThreads(bootstrap.threads);
    setPreferences(bootstrap.preferences || DEFAULT_PREFERENCES);
    if (Array.isArray(bootstrap.draft_ids)) {
      savedDraftIdsRef.current = new Set(bootstrap.draft_ids);
    }
    if (bootstrap.active_thread_id && bootstrap.initial_messages.length > 0) {
      setMessagesByThread((prev) => ({
        ...prev,
        [bootstrap.active_thread_id!]: mergeThreadMessages(
          prev[bootstrap.active_thread_id!] || [],
          bootstrap.initial_messages.map(normalizeMessageEnvelope)
        )
      }));
    }
  }, [bootstrap]);

  const activeThread = useMemo(
    () => threads.find((t) => t.id === activeThreadId) || threads[0] || null,
    [threads, activeThreadId]
  );

  const loadThreadMessages = useCallback(
    async (threadId: string, opts?: { before?: number | null }) => {
      if (!threadId) return;
      try {
        const res = await apiClient.getWorkspaceThreadMessages(threadId, {
          before: opts?.before ?? undefined,
          limit: 50
        });
        const normalized = res.messages.map(normalizeMessageEnvelope);
        setMessagesByThread((prev) => ({
          ...prev,
          [threadId]: mergeThreadMessages(prev[threadId] || [], normalized)
        }));
        setHasMoreByThread((prev) => ({ ...prev, [threadId]: res.has_more }));
      } catch (err) {
        if (err instanceof ApiClientError && err.status === 401) {
          setSessionExpired(true);
          onSessionExpired();
        }
      }
    },
    [onSessionExpired]
  );

  const selectThread = useCallback(
    (threadId: string, pushUrl = true) => {
      cancelAllAnimations();
      setActiveThreadId(threadId);
      setSidebarOpen(false);
      setTransientCards([]);
      const thr = threads.find((t) => t.id === threadId);
      if (thr && thr.unread_count > 0) {
        setThreads((prev) =>
          prev.map((item) =>
            item.id === threadId ? { ...item, last_read_seq: item.last_seq, unread_count: 0 } : item
          )
        );
        void apiClient.markWorkspaceThreadRead(threadId, { last_read_seq: thr.last_seq }).catch(() => {});
      }
      if (!messagesByThread[threadId]) {
        void loadThreadMessages(threadId);
      }
      if (pushUrl && thr) {
        if (thr.kind === "campaign") {
          navigate(`/app/campaigns/${encodeURIComponent(thr.scope_id)}`);
        } else if (thr.kind === "support") {
          navigate(`/app/workspace/${encodeURIComponent(thr.id)}`);
        } else {
          navigate("/app");
        }
      }
    },
    [cancelAllAnimations, threads, messagesByThread, loadThreadMessages, navigate]
  );

  const pushTransientCard = useCallback((card: Partial<WorkspaceMessageEnvelope> & { kind: WorkspaceMessageEnvelope["kind"] }) => {
    const id = card.id || `transient_${card.kind}_${Date.now()}`;
    const envelope: WorkspaceMessageEnvelope = {
      id,
      thread_id: activeThreadId,
      seq: 9_000_000 + Math.floor(Math.random() * 100_000),
      kind: card.kind,
      author_kind: card.author_kind || "assistant",
      created_at: new Date().toISOString(),
      schema_version: 1,
      safe_text: card.safe_text || "",
      payload: card.payload || {},
      revision: 1,
      source_event_id: null,
      supersedes_id: null,
      actions: card.actions || []
    };
    setTransientCards((prev) => [...prev.filter((c) => c.kind !== card.kind), envelope]);
  }, [activeThreadId]);

  // Real-time incremental W05 sync & BroadcastChannel (V13-F)
  const sync = useWorkspaceRealtimeSync({
    enabled: !sessionExpired,
    userId: user?.id,
    initialCursor: bootstrap.watermark?.cursor || 0,
    onEvents: (events) => {
      const affectedThreads = new Set(events.map((e) => e.thread_id).filter(Boolean) as string[]);
      if (activeThreadId && (affectedThreads.size === 0 || affectedThreads.has(activeThreadId))) {
        void loadThreadMessages(activeThreadId);
      }
      void apiClient
        .listWorkspaceThreads({ limit: 50 })
        .then((res) => setThreads(res.threads))
        .catch(() => {});
    },
    onCursorResetRequired: async () => {
      const fresh = await onRefreshBootstrap();
      if (activeThreadId) {
        await loadThreadMessages(activeThreadId);
      }
      return fresh?.watermark?.cursor || 0;
    },
    onRemoteHint: (hint) => {
      if (hint.thread_id && hint.thread_id === activeThreadId) {
        void loadThreadMessages(activeThreadId);
      }
      void sync.syncNow();
    },
    onSessionExpired: () => {
      setSessionExpired(true);
      onSessionExpired();
    }
  });

  useEffect(() => {
    if (!sync.isOnline || sync.isStale) {
      animateStatusPill(statusStripRef.current);
    }
  }, [sync.isOnline, sync.isStale, animateStatusPill]);

  // Global keyboard shortcuts (Cmd/Ctrl+K Palette, Escape closes drawers/inspector)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        paletteTriggerRef.current = document.activeElement as HTMLElement | null;
        setPaletteOpen((open) => !open);
        return;
      }
      if (e.key === "Escape" && !paletteOpen && !toolsModalMode && !autoSyncCampaignId && !lightboxState) {
        if (sidebarOpen) setSidebarOpen(false);
        else if (inspector.open) setInspector((prev) => ({ ...prev, open: false }));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [paletteOpen, toolsModalMode, autoSyncCampaignId, lightboxState, sidebarOpen, inspector.open]);

  // Helper: fetch live plans for S05
  const openPlansPickerInChat = useCallback(async () => {
    const accountThread = threads.find((t) => t.kind === "account_guide");
    if (accountThread) setActiveThreadId(accountThread.id);
    try {
      const res = await apiClient.getCustomerPlans();
      setLivePlans(res.plans);
      pushTransientCard({
        kind: "plan_picker",
        safe_text: "Choose a per-app testing plan below. No app package ID is required until after payment.",
        payload: { plans: res.plans, terms_version: res.terms_version }
      });
    } catch (err) {
      pushTransientCard({
        kind: "error_recovery",
        author_kind: "system",
        safe_text:
          err instanceof ApiClientError
            ? err.message
            : "Live plan pricing couldn't be loaded. Please retry.",
        payload: { request_id: err instanceof ApiClientError ? err.requestId : "req_plans" }
      });
    }
  }, [threads, pushTransientCard]);

  // Action: A01 Select Plan -> createPurchaseIntent -> S06 Checkout Review
  const handleSelectPlan = useCallback(
    async (tier: PlanTier, sourceEl?: HTMLElement | null) => {
      if (sourceEl) pendingFlipRectRef.current = sourceEl.getBoundingClientRect();
      setBusyActionKey(`A01:${tier}`);
      setPromoPreview(null);
      try {
        const res = await apiClient.createPurchaseIntent({ tier });
        setActiveIntent(res.intent);
        const accountThread = threads.find((t) => t.kind === "account_guide");
        if (accountThread) setActiveThreadId(accountThread.id);
        pushTransientCard({
          kind: "checkout_review",
          safe_text: `Review your ${res.intent.quote.name} plan order below. No app details required yet.`,
          payload: { intent_id: res.intent.id }
        });
        requestAnimationFrame(() => {
          const reviewCard = document.querySelector<HTMLElement>('[data-screen="S06"]');
          if (reviewCard && pendingFlipRectRef.current) {
            playFlipMorph(reviewCard, pendingFlipRectRef.current);
            pendingFlipRectRef.current = null;
          }
        });
      } catch (err) {
        pushTransientCard({
          kind: "error_recovery",
          author_kind: "system",
          safe_text: err instanceof ApiClientError ? err.message : "Could not start checkout review.",
          payload: { request_id: err instanceof ApiClientError ? err.requestId : "req_intent" }
        });
      } finally {
        setBusyActionKey(null);
      }
    },
    [threads, pushTransientCard, playFlipMorph]
  );

  // Action: A07 Open Connect Form for a specific available entitlement (S09)
  const handleOpenConnectForEntitlement = useCallback(
    async (entitlementId: string) => {
      setBusyActionKey(`A07:${entitlementId}`);
      try {
        const detail = await apiClient.getCustomerEntitlementDetail(entitlementId);
        setEligibleApps(detail.eligible_apps || []);
        setEligibleDrafts(detail.eligible_drafts || []);
        const draftKey = `connect_${entitlementId}`;
        if (savedDraftIdsRef.current.has(draftKey)) {
          try {
            const savedDraft = await apiClient.getWorkspaceDraft(draftKey);
            setConnectDraftFields(savedDraft.draft.safe_fields || {});
          } catch {
            setConnectDraftFields({});
          }
        } else {
          setConnectDraftFields({});
        }
        const accountThread = threads.find((t) => t.kind === "account_guide");
        if (accountThread) setActiveThreadId(accountThread.id);
        pushTransientCard({
          kind: "connect_form",
          safe_text: "Enter your Android app name and package ID to connect your plan.",
          payload: {
            entitlement_id: detail.entitlement.id,
            entitlement_revision: detail.entitlement.revision,
            plan_label: `${detail.entitlement.plan_snapshot.name} (${detail.entitlement.plan_snapshot.service_days} days)`
          }
        });
      } catch (err) {
        pushTransientCard({
          kind: "error_recovery",
          author_kind: "system",
          safe_text: err instanceof ApiClientError ? err.message : "Purchased plan could not be loaded.",
          payload: { request_id: err instanceof ApiClientError ? err.requestId : "req_ent" }
        });
      } finally {
        setBusyActionKey(null);
      }
    },
    [threads, pushTransientCard]
  );

  // Action: A06 Verify Payment (S02 / S08)
  const handleVerifyPayment = useCallback(
    async (orderId: string) => {
      setBusyActionKey(`A06:${orderId}`);
      try {
        const res = await apiClient.verifyPurchase(orderId);
        if (res.grant_ready && res.entitlement) {
          pushTransientCard({
            kind: "entitlement_ready",
            author_kind: "system",
            safe_text: "Your plan is ready. Connect an Android app now or later.",
            payload: {
              entitlement_id: res.entitlement.id,
              order_id: res.order.id,
              plan_tier: res.entitlement.plan_snapshot.tier,
              target_testers: res.entitlement.plan_snapshot.target_testers,
              service_days: res.entitlement.plan_snapshot.service_days
            }
          });
        } else {
          pushTransientCard({
            kind: "payment_status",
            author_kind: "system",
            safe_text:
              res.order.display_state.includes("review")
                ? "Your order is under review so settlement can be verified safely."
                : "Still confirming payment with server. You can safely leave and check Billing later.",
            payload: {
              order_id: res.order.id,
              plan_tier: res.order.plan_snapshot.name,
              amount_cents: res.order.amount_cents,
              currency: res.order.currency,
              lifecycle_state: res.order.payment_state,
              status_label: res.order.display_label,
              review_state: res.order.display_state.includes("review")
            }
          });
        }
        await onRefreshBootstrap();
        sync.broadcastHint("payment_verified", activeThreadId);
      } catch (err) {
        pushTransientCard({
          kind: "error_recovery",
          author_kind: "system",
          safe_text:
            err instanceof ApiClientError && (err.status === 403 || err.status === 404)
              ? "Sign in with the account that placed this order to verify status."
              : err instanceof ApiClientError
                ? err.message
                : "Could not verify payment right now.",
          payload: { request_id: err instanceof ApiClientError ? err.requestId : "req_verify" }
        });
      } finally {
        setBusyActionKey(null);
      }
    },
    [pushTransientCard, onRefreshBootstrap, sync, activeThreadId]
  );

  // Sync URL route -> active thread / card / Inspector panel (28+ route parity!)
  useEffect(() => {
    const routeKey = `${location.pathname}${location.search}`;
    if (routeHandledRef.current === routeKey) return;
    routeHandledRef.current = routeKey;

    const path = location.pathname;
    const accountThread = threads.find((t) => t.kind === "account_guide");

    // 1. Payment return query on /app or /app/checkout/return (S08)
    const orderParam = qs.get("order_id") || qs.get("payment_id");
    if (path === "/app/checkout/return" || (path === "/app" && (qs.get("checkout") === "return" || orderParam))) {
      if (accountThread) setActiveThreadId(accountThread.id);
      if (orderParam) {
        void handleVerifyPayment(orderParam);
      }
      return;
    }

    // 2. Deep link to workspace thread /app/workspace/:conversationId
    if (path.startsWith("/app/workspace/") && params.conversationId) {
      const target = threads.find((t) => t.id === params.conversationId);
      if (target) {
        setActiveThreadId(target.id);
        if (!messagesByThread[target.id]) void loadThreadMessages(target.id);
      } else {
        pushTransientCard({
          kind: "error_recovery",
          author_kind: "system",
          safe_text: "Conversation not found for this account.",
          payload: { request_id: "thread_not_found" }
        });
      }
      return;
    }

    // 3. Plans / Checkout / Owned Plans / Connect
    if (path === "/app/plans") {
      const tierParam = (qs.get("tier") || qs.get("plan") || "").toLowerCase();
      if (qs.get("start") === "1" && (tierParam === "basic" || tierParam === "standard" || tierParam === "premium")) {
        void handleSelectPlan(tierParam);
      } else {
        void openPlansPickerInChat();
      }
      return;
    }
    if (path === "/app/plans/owned") {
      setInspector({ open: true, tab: "owned_plans" });
      return;
    }
    if (path === "/app/purchases/checkout") {
      const intentId = qs.get("intent") || qs.get("intent_id");
      if (intentId) {
        void apiClient
          .getPurchaseIntent(intentId)
          .then((res) => {
            setActiveIntent(res.intent);
            pushTransientCard({
              kind: "checkout_review",
              safe_text: `Review your ${res.intent.quote.name} plan order below.`,
              payload: { intent_id: res.intent.id }
            });
          })
          .catch(() => {
            void openPlansPickerInChat();
          });
      } else {
        void openPlansPickerInChat();
      }
      return;
    }
    if (path.startsWith("/app/entitlements/") && params.id) {
      void handleOpenConnectForEntitlement(params.id);
      return;
    }

    // 4. Billing / Order Detail / Support / Settings / Integrations / Apps
    if (path === "/app/billing") {
      setInspector({ open: true, tab: "billing" });
      return;
    }
    if (path.startsWith("/app/billing/orders/") && params.id) {
      setInspector({ open: true, tab: "order_detail", orderId: params.id });
      return;
    }
    if (path === "/app/support") {
      setInspector({ open: true, tab: "support_inbox", orderId: qs.get("order_id"), campaignId: qs.get("campaign_id") });
      return;
    }
    if (path === "/app/settings") {
      setInspector({ open: true, tab: "settings" });
      return;
    }
    if (path === "/app/integrations") {
      setInspector({ open: true, tab: "tools" });
      return;
    }
    if (path === "/app/apps") {
      setInspector({ open: true, tab: "apps" });
      return;
    }

    // 5. Campaign sub-routes (/app/campaigns/:id/*)
    if (path.startsWith("/app/campaigns/") && params.id) {
      const campId = params.id;
      const campThread = threads.find((t) => t.kind === "campaign" && t.scope_id === campId);
      if (campThread) {
        setActiveThreadId(campThread.id);
        if (!messagesByThread[campThread.id]) void loadThreadMessages(campThread.id);
      }
      if (path.endsWith("/setup")) {
        pushTransientCard({
          kind: "setup_checklist",
          safe_text: "Complete Google Play closed testing setup for your connected app.",
          payload: { campaign_id: campId, google_group: "testers@gootester.com" }
        });
      } else if (path.endsWith("/results") || path.endsWith("/testers") || path.endsWith("/activity")) {
        setInspector({ open: true, tab: "campaign_results", campaignId: campId });
      } else if (path.endsWith("/feedback")) {
        setInspector({ open: true, tab: "campaign_feedback", campaignId: campId });
      } else if (path.endsWith("/report")) {
        setInspector({ open: true, tab: "campaign_report", campaignId: campId });
      } else if (path.endsWith("/production")) {
        setInspector({ open: true, tab: "campaign_production", campaignId: campId });
      } else if (path.endsWith("/retest")) {
        setInspector({ open: true, tab: "campaign_retest", campaignId: campId });
      } else if (path.endsWith("/settings")) {
        setInspector({ open: true, tab: "campaign_settings", campaignId: campId });
      }
    }
  }, [
    location.pathname,
    location.search,
    params.id,
    params.conversationId,
    qs,
    threads,
    messagesByThread,
    loadThreadMessages,
    handleVerifyPayment,
    handleSelectPlan,
    openPlansPickerInChat,
    handleOpenConnectForEntitlement,
    pushTransientCard
  ]);

  // Fetch available entitlements list when account has > 1 available plans (S04 explicit picker)
  useEffect(() => {
    const availIds = bootstrap.next_action?.available_entitlement_ids;
    if (availIds && availIds.length > 1) {
      void apiClient
        .listCustomerEntitlements({ state: "available", limit: 20 })
        .then((res) => setAvailableEntitlements(res.items.filter((e) => e.state === "available" && e.hold_state === "none")))
        .catch(() => {});
    }
  }, [bootstrap.next_action]);

  const handleUpdatePreferences = useCallback(
    async (
      patch: Partial<
        Pick<WorkspacePreferences, "theme" | "reduced_motion" | "inspector_open" | "sidebar_pins" | "ai_opt_in">
      >
    ) => {
      const nextLocal: WorkspacePreferences = { ...preferences, ...patch };
      setPreferences(nextLocal);
      if (patch.reduced_motion !== undefined) {
        onReducedMotionChanged(Boolean(patch.reduced_motion));
        if (patch.reduced_motion) cancelAllAnimations();
      }
      try {
        const res = await apiClient.patchWorkspacePreferences({
          ...patch,
          expected_revision: preferences.revision
        });
        setPreferences(res.preferences);
        onReducedMotionChanged(Boolean(res.preferences.reduced_motion));
        sync.broadcastHint("preferences_updated");
      } catch (err) {
        if (err instanceof ApiClientError && err.status === 409) {
          const fresh = await onRefreshBootstrap();
          if (fresh?.preferences) {
            setPreferences(fresh.preferences);
            onReducedMotionChanged(Boolean(fresh.preferences.reduced_motion));
          }
        }
      }
    },
    [preferences, sync, onRefreshBootstrap, onReducedMotionChanged, cancelAllAnimations]
  );

  // Composer Send with pre-flight secret detector & IME safety (V13-165..167, V13-187)
  const sendComposerMessage = useCallback(
    async (textToSend: string, existingClientId?: string) => {
      const trimmed = textToSend.trim();
      if (!trimmed || !activeThreadId) return;

      const sec = detectClientSecretMaterial(trimmed);
      if (sec.hasSecret) {
        setComposerSecretWarn(
          sec.guidance || "Sensitive credentials, private keys, or payment card numbers cannot be sent in chat."
        );
        return;
      }
      setComposerSecretWarn(null);

      if (!sync.isOnline) {
        pushTransientCard({
          kind: "offline_notice",
          author_kind: "client",
          safe_text: strings.offlineBanner
        });
        return;
      }

      const clientMsgId = existingClientId || makeStableIdempotencyKey("cmsg");
      const tempId = `pending_${clientMsgId}`;
      const optimisticMsg: WorkspaceMessageEnvelope = {
        id: tempId,
        thread_id: activeThreadId,
        seq: (messagesByThread[activeThreadId]?.slice(-1)[0]?.seq || 0) + 1,
        kind: "user_text",
        author_kind: "customer",
        created_at: new Date().toISOString(),
        schema_version: 1,
        safe_text: trimmed,
        payload: {},
        revision: 1,
        source_event_id: null,
        supersedes_id: null,
        actions: [],
        client_pending: true,
        client_message_id: clientMsgId
      };

      setComposerText("");
      setMessagesByThread((prev) => ({
        ...prev,
        [activeThreadId]: [
          ...(prev[activeThreadId] || []).filter((m) => m.id !== tempId && m.client_message_id !== clientMsgId),
          optimisticMsg
        ]
      }));

      try {
        const res = await apiClient.postWorkspaceThreadMessage(
          activeThreadId,
          { text: trimmed, client_message_id: clientMsgId },
          clientMsgId
        );
        const committed: WorkspaceMessageEnvelope[] = [normalizeMessageEnvelope(res.message)];
        if (res.assistant_reply) committed.push(normalizeMessageEnvelope(res.assistant_reply));

        setMessagesByThread((prev) => ({
          ...prev,
          [activeThreadId]: mergeThreadMessages(
            (prev[activeThreadId] || []).filter((m) => m.id !== tempId && m.client_message_id !== clientMsgId),
            committed
          )
        }));
        sync.broadcastHint("message_sent", activeThreadId);
      } catch (err) {
        if (err instanceof ApiClientError && err.status === 401) {
          setSessionExpired(true);
          onSessionExpired();
          return;
        }
        if (err instanceof ApiClientError && err.code === "SECRET_MATERIAL_REJECTED") {
          setComposerSecretWarn(err.message);
          setMessagesByThread((prev) => ({
            ...prev,
            [activeThreadId]: (prev[activeThreadId] || []).filter((m) => m.id !== tempId)
          }));
          return;
        }
        setMessagesByThread((prev) => ({
          ...prev,
          [activeThreadId]: (prev[activeThreadId] || []).map((m) =>
            m.id === tempId ? { ...m, client_pending: false, client_failed: true } : m
          )
        }));
      }
    },
    [activeThreadId, sync, pushTransientCard, strings.offlineBanner, messagesByThread, onSessionExpired]
  );

  // Unified Command / Tool navigation helper
  const handleRunCommandTarget = useCallback(
    (
      target:
        | "plans"
        | "connect"
        | "status"
        | "report"
        | "upload"
        | "results"
        | "gallery"
        | "billing"
        | "support"
        | "tools"
        | "settings"
        | "apps"
        | "help"
    ) => {
      const currentCampId =
        activeThread?.kind === "campaign"
          ? activeThread.scope_id
          : threads.find((t) => t.kind === "campaign")?.scope_id || null;

      switch (target) {
        case "plans":
          navigate("/app/plans");
          void openPlansPickerInChat();
          break;
        case "connect":
          if (bootstrap.next_action?.entity_kind === "entitlement" && bootstrap.next_action.entity_id) {
            void handleOpenConnectForEntitlement(bootstrap.next_action.entity_id);
          } else {
            setInspector({ open: true, tab: "owned_plans" });
          }
          break;
        case "status":
        case "results":
          setInspector({ open: true, tab: "campaign_results", campaignId: currentCampId });
          break;
        case "report":
          setInspector({ open: true, tab: "campaign_report", campaignId: currentCampId });
          break;
        case "gallery":
          setInspector({ open: true, tab: "campaign_gallery", campaignId: currentCampId });
          break;
        case "upload":
          setInspector({ open: true, tab: "campaign_upload", campaignId: currentCampId });
          break;
        case "billing":
          navigate("/app/billing");
          setInspector({ open: true, tab: "billing" });
          break;
        case "support":
          navigate("/app/support");
          setInspector({ open: true, tab: "support_inbox" });
          break;
        case "tools":
          navigate("/app/integrations");
          setInspector({ open: true, tab: "tools" });
          break;
        case "settings":
          navigate("/app/settings");
          setInspector({ open: true, tab: "settings" });
          break;
        case "apps":
          navigate("/app/apps");
          setInspector({ open: true, tab: "apps" });
          break;
        case "help":
          void sendComposerMessage("/help");
          break;
      }
    },
    [
      activeThread,
      threads,
      bootstrap.next_action,
      navigate,
      openPlansPickerInChat,
      handleOpenConnectForEntitlement,
      sendComposerMessage
    ]
  );

  // Message card action handlers
  const cardHandlers = useMemo<MessageCardHandlers>(
    () => ({
      onSelectPlan: (tier, el) => void handleSelectPlan(tier, el),
      onRefreshQuote: (_intentId, tier) => void handleSelectPlan(tier),
      onStartCheckout: async (intent) => {
        setBusyActionKey("A03");
        try {
          let idem = checkoutIdemRef.current.get(intent.id);
          if (!idem) {
            idem = makeStableIdempotencyKey(`chk_${intent.id.slice(0, 12)}`);
            checkoutIdemRef.current.set(intent.id, idem);
          }
          const res = await apiClient.createPurchaseCheckout(
            {
              intent_id: intent.id,
              revision: intent.revision,
              terms_version: intent.quote.terms_version,
              accepted_terms: true,
              idempotency_key: idem
            },
            idem
          );
          if (res.checkout_url && isAllowedDodoCheckoutUrl(res.checkout_url)) {
            window.location.assign(res.checkout_url);
            return;
          }
          pushTransientCard({
            kind: "payment_status",
            author_kind: "system",
            safe_text: "Your payment session is ready. Check status below after completing payment.",
            payload: {
              order_id: res.order_id,
              plan_tier: intent.quote.name,
              amount_cents: intent.quote.amount_cents,
              currency: intent.quote.currency,
              lifecycle_state: res.lifecycle_state,
              status_label: "Checking payment"
            }
          });
        } catch (err) {
          pushTransientCard({
            kind: "error_recovery",
            author_kind: "system",
            safe_text: err instanceof ApiClientError ? err.message : "Could not start hosted checkout.",
            payload: { request_id: err instanceof ApiClientError ? err.requestId : "req_chk" }
          });
        } finally {
          setBusyActionKey(null);
        }
      },
      onPreviewPromo: async (intentId, code) => {
        try {
          const res = await apiClient.previewUnboundPromo({ intent_id: intentId, code });
          setPromoPreview({
            code,
            original_amount_cents: res.original_amount_cents,
            discount_pct: res.discount_pct,
            discount_cents: res.discount_cents,
            final_amount_cents: res.final_amount_cents,
            currency: res.currency,
            terms_version: res.terms_version
          });
          return { ok: true };
        } catch (err) {
          return { ok: false, error: err instanceof ApiClientError ? err.message : "Invalid promo code." };
        }
      },
      onRedeemPromo: async (intent, code) => {
        setBusyActionKey("A05");
        try {
          const idem = makeStableIdempotencyKey(`promo_${intent.id.slice(0, 12)}`);
          const res = await apiClient.redeemUnboundPromo(
            {
              intent_id: intent.id,
              code,
              revision: intent.revision,
              terms_version: intent.quote.terms_version,
              accepted_terms: true,
              idempotency_key: idem
            },
            idem
          );
          setPromoPreview(null);
          setActiveIntent(null);
          pushTransientCard({
            kind: "entitlement_ready",
            author_kind: "system",
            safe_text: "Promo redeemed ($0.00). Your plan is ready — connect an Android app now or later.",
            payload: {
              entitlement_id: res.entitlement_id,
              order_id: res.order_id,
              plan_tier: intent.quote.tier,
              target_testers: intent.quote.target_testers,
              service_days: intent.quote.service_days
            }
          });
          await onRefreshBootstrap();
          sync.broadcastHint("promo_redeemed");
        } catch (err) {
          pushTransientCard({
            kind: "error_recovery",
            author_kind: "system",
            safe_text: err instanceof ApiClientError ? err.message : "Promo redemption failed.",
            payload: { request_id: err instanceof ApiClientError ? err.requestId : "req_promo" }
          });
        } finally {
          setBusyActionKey(null);
        }
      },
      onRemovePromo: () => setPromoPreview(null),
      onVerifyPayment: (orderId) => void handleVerifyPayment(orderId),
      onOpenConnectForEntitlement: (entId) => void handleOpenConnectForEntitlement(entId),
      onBindEntitlement: async (entId, rev, payload) => {
        setBusyActionKey("A08");
        try {
          const idem = makeStableIdempotencyKey(`bind_${entId.slice(0, 10)}`);
          const res = await apiClient.bindEntitlementToApp(
            entId,
            {
              revision: rev,
              app_name: payload.app_name,
              app_package: payload.app_package,
              existing_app_id: payload.existing_app_id,
              existing_campaign_id: payload.existing_campaign_id,
              version_name: payload.version_name,
              version_code: payload.version_code,
              idempotency_key: idem
            },
            idem
          );
          void apiClient.deleteWorkspaceDraft(`connect_${entId}`).catch(() => {});
          setTransientCards([]);
          const fresh = await onRefreshBootstrap();
          const newThread = fresh?.threads.find((t) => t.kind === "campaign" && t.scope_id === res.campaign_id);
          if (newThread) {
            setActiveThreadId(newThread.id);
            void loadThreadMessages(newThread.id);
          }
          sync.broadcastHint("entitlement_bound", newThread?.id);
          return { ok: true };
        } catch (err) {
          return { ok: false, error: err instanceof ApiClientError ? err.message : "Could not bind app." };
        } finally {
          setBusyActionKey(null);
        }
      },
      onSaveConnectDraft: (fields) => {
        setConnectDraftFields(fields);
        const entId = typeof fields.entitlement_id === "string" ? fields.entitlement_id : "default";
        const draftKey = `connect_${entId}`;
        savedDraftIdsRef.current.add(draftKey);
        void apiClient
          .putWorkspaceDraft(draftKey, {
            draft_type: "connect_app",
            thread_id: activeThreadId || null,
            safe_fields: fields
          })
          .catch(() => {});
      },
      onRunPreflight: async (campaignId, optInUrl) => {
        setBusyActionKey("A09");
        try {
          const res = await apiClient.runPreflight({ campaign_id: campaignId, play_optin_url: optInUrl });
          return { ok: true, status: res.play_store_http_status, note: res.note };
        } catch (err) {
          return { ok: false, error: err instanceof ApiClientError ? err.message : "Preflight check failed." };
        } finally {
          setBusyActionKey(null);
        }
      },
      onSubmitSetup: async (campaignId, payload) => {
        setBusyActionKey("A10");
        try {
          await apiClient.launchCampaign(
            {
              campaign_id: campaignId,
              play_optin_url: payload.play_optin_url,
              group_saved_attested: payload.group_confirmed,
              countries_saved_attested: payload.countries_confirmed,
              group_confirmed: payload.group_confirmed,
              countries_confirmed: payload.countries_confirmed
            },
            makeStableIdempotencyKey(`setup_${campaignId.slice(0, 10)}`)
          );
          setTransientCards([]);
          const fresh = await onRefreshBootstrap();
          const campThread = fresh?.threads.find((t) => t.kind === "campaign" && t.scope_id === campaignId);
          const targetThreadId = campThread?.id || activeThreadId;
          if (targetThreadId) {
            setActiveThreadId(targetThreadId);
            await loadThreadMessages(targetThreadId);
          }
          return { ok: true };
        } catch (err) {
          return { ok: false, error: err instanceof ApiClientError ? err.message : "Could not submit setup." };
        } finally {
          setBusyActionKey(null);
        }
      },
      onOpenAutoSyncModal: (campaignId) => setAutoSyncCampaignId(campaignId),
      onOpenInspector: (tab, p) =>
        setInspector({
          open: true,
          tab: tab as WorkspaceInspectorState["tab"],
          campaignId: p?.campaignId ?? undefined,
          orderId: p?.orderId ?? undefined
        }),
      onResolveFeedback: async (campaignId, feedbackId, status) => {
        try {
          await apiClient.updateFeedbackStatus(campaignId, { feedback_id: feedbackId, status });
          await queryClient.invalidateQueries({ queryKey: ["v13", "campaign", campaignId] });
          await onRefreshBootstrap();
        } catch {
          // non-fatal
        }
      },
      onTriggerActionDescriptor: (act: WorkspaceActionDescriptor) => {
        switch (act.action_type) {
          case "choose_plan":
            if (act.entity_id === "basic" || act.entity_id === "standard" || act.entity_id === "premium") {
              void handleSelectPlan(act.entity_id);
            } else {
              void openPlansPickerInChat();
            }
            break;
          case "verify_payment":
            if (act.entity_id) void handleVerifyPayment(act.entity_id);
            break;
          case "connect_preview":
            if (act.entity_id) void handleOpenConnectForEntitlement(act.entity_id);
            else setInspector({ open: true, tab: "owned_plans" });
            break;
          case "view_status":
            setInspector({ open: true, tab: "campaign_results", campaignId: act.entity_id });
            break;
          case "view_report":
          case "download_report":
            setInspector({ open: true, tab: "campaign_report", campaignId: act.entity_id });
            break;
          case "production_guidance":
            setInspector({ open: true, tab: "campaign_production", campaignId: act.entity_id });
            break;
          case "upload_release":
            setInspector({ open: true, tab: "campaign_upload", campaignId: act.entity_id });
            break;
          case "open_billing":
            setInspector({
              open: true,
              tab: act.entity_id ? "order_detail" : "billing",
              orderId: act.entity_id
            });
            break;
          case "create_support":
            setInspector({ open: true, tab: "support_inbox" });
            break;
          default:
            break;
        }
      },
      onOpenClassicFallback: onOpenClassicView,
      onRetryBootstrap: () => void onRefreshBootstrap(),
      onOpenSupportModal: (ctx) =>
        setInspector({ open: true, tab: "support_inbox", orderId: ctx?.orderId, campaignId: ctx?.campaignId }),
      onOpenLightbox: (artifactId, caseId, sha256) => setLightboxState({ artifactId, caseId, sha256 }),
      onRetryUserMessage: (msg) => void sendComposerMessage(msg.safe_text, msg.client_message_id),
      onReconnect: () => void sync.syncNow()
    }),
    [
      handleSelectPlan,
      handleVerifyPayment,
      handleOpenConnectForEntitlement,
      openPlansPickerInChat,
      onRefreshBootstrap,
      loadThreadMessages,
      activeThreadId,
      sync,
      pushTransientCard,
      queryClient,
      onOpenClassicView,
      sendComposerMessage
    ]
  );

  const threadMessages = useMemo(() => {
    const persisted = messagesByThread[activeThreadId] || [];
    return [...persisted, ...transientCards];
  }, [messagesByThread, activeThreadId, transientCards]);

  const groupedApps = useMemo(
    () => groupAppThreads(threads, preferences.sidebar_pins || []),
    [threads, preferences.sidebar_pins]
  );
  const accountThread = useMemo(() => threads.find((t) => t.kind === "account_guide") || null, [threads]);
  const supportThreads = useMemo(() => threads.filter((t) => t.kind === "support"), [threads]);

  const isSupportThread = activeThread?.kind === "support";
  const isCampaignThread = activeThread?.kind === "campaign";
  const avatarInitial = (user?.name || user?.email || "U").trim().charAt(0).toUpperCase() || "U";

  const suggestionChips: Array<{ label: string; target: Parameters<typeof handleRunCommandTarget>[0] }> =
    isCampaignThread
      ? [
          { label: "View results", target: "results" },
          { label: "Upload APK", target: "upload" },
          { label: "Final report", target: "report" }
        ]
      : [
          { label: "Compare plans", target: "plans" },
          { label: "Billing & orders", target: "billing" },
          { label: "Get help", target: "support" }
        ];

  const handleLoadOlderFromServer = useCallback(async () => {
    const persisted = messagesByThread[activeThreadId] || [];
    const earliestSeq = persisted[0]?.seq;
    if (!earliestSeq || loadingOlder) return;
    setLoadingOlder(true);
    try {
      await loadThreadMessages(activeThreadId, { before: earliestSeq });
    } finally {
      setLoadingOlder(false);
    }
  }, [messagesByThread, activeThreadId, loadingOlder, loadThreadMessages]);

  return (
    <div
      className={`ws-shell${keyboardOpen ? " keyboard-open" : ""}`}
      data-theme={effectiveTheme}
      data-workspace="v13"
    >
      {/* 1. NAVIGATION RAIL (64px desktop / 56px tablet / hidden mobile) */}
      <nav className="ws-rail" aria-label="Main workspace navigation">
        <button
          type="button"
          className="ws-brand"
          aria-label="G. GOOtester Assistant home"
          onClick={() => {
            if (accountThread) selectThread(accountThread.id);
          }}
        >
          <span className="ws-brand-mark" aria-hidden="true">
            G<span className="ws-brand-dot">.</span>
          </span>
        </button>

        <div className="ws-rail-items">
          <button
            type="button"
            className={`ws-rail-btn${!inspector.open || inspector.tab === "overview" ? " active" : ""}`}
            aria-label={strings.navChat}
            title={strings.navChat}
            onClick={() => {
              setInspector((p) => ({ ...p, open: false }));
              if (accountThread) selectThread(accountThread.id);
            }}
          >
            <MessageSquare size={22} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={`ws-rail-btn${inspector.open && inspector.tab === "apps" ? " active" : ""}`}
            aria-label={strings.navApps}
            title={strings.navApps}
            onClick={() => handleRunCommandTarget("apps")}
          >
            <LayoutGrid size={22} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={`ws-rail-btn${inspector.open && inspector.tab === "plan_compare" ? " active" : ""}`}
            aria-label={strings.navPlans}
            title={strings.navPlans}
            onClick={() => handleRunCommandTarget("plans")}
          >
            <ShoppingBag size={22} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={`ws-rail-btn${inspector.open && (inspector.tab === "billing" || inspector.tab === "order_detail") ? " active" : ""}`}
            aria-label={strings.navBilling}
            title={strings.navBilling}
            onClick={() => handleRunCommandTarget("billing")}
          >
            <CreditCard size={22} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={`ws-rail-btn${inspector.open && inspector.tab === "tools" ? " active" : ""}`}
            aria-label={strings.navTools}
            title={strings.navTools}
            onClick={() => handleRunCommandTarget("tools")}
          >
            <Zap size={22} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={`ws-rail-btn${inspector.open && inspector.tab === "support_inbox" ? " active" : ""}`}
            aria-label={strings.navSupport}
            title={strings.navSupport}
            onClick={() => handleRunCommandTarget("support")}
          >
            <HelpCircle size={22} aria-hidden="true" />
          </button>
        </div>

        <button
          type="button"
          className="ws-avatar-btn"
          aria-label={strings.navSettings}
          title={strings.navSettings}
          onClick={() => handleRunCommandTarget("settings")}
        >
          <span aria-hidden="true">{avatarInitial}</span>
        </button>
      </nav>

      {/* Mobile / Tablet sidebar drawer backdrop */}
      <div
        className={`ws-drawer-backdrop${sidebarOpen ? " open" : ""}`}
        role="presentation"
        onClick={() => setSidebarOpen(false)}
      />

      {/* 2. CONVERSATION SIDEBAR (264px desktop) */}
      <aside className={`ws-sidebar${sidebarOpen ? " open" : ""}`} aria-label="Conversations and applications">
        <div className="ws-side-head">
          <h2>
            {strings.brandTitle}
            <span>.</span>
          </h2>
          <p>{strings.brandSubtitle}</p>
        </div>

        <button
          type="button"
          className="ws-search-trigger"
          onClick={(e) => {
            paletteTriggerRef.current = e.currentTarget;
            setPaletteOpen(true);
          }}
        >
          <Search size={16} aria-hidden="true" />
          <span>{strings.searchPlaceholder}</span>
          <kbd>{strings.searchShortcut}</kbd>
        </button>

        <div className="ws-side-label">{strings.conversationsLabel}</div>
        <div>
          {accountThread ? (
            <button
              type="button"
              className={`ws-thread-item${activeThread?.id === accountThread.id ? " active" : ""}`}
              onClick={() => selectThread(accountThread.id)}
            >
              <div className="ws-orb" aria-hidden="true">
                G<span>.</span>
              </div>
              <div className="ws-thread-meta">
                <strong>{accountThread.title}</strong>
                <small>{accountThread.subtitle || "Workspace guide"}</small>
              </div>
              {accountThread.unread_count > 0 ? <span className="ws-dot" aria-label="Unread updates" /> : null}
            </button>
          ) : null}

          <button
            type="button"
            className={`ws-thread-item${inspector.open && inspector.tab === "support_inbox" ? " active" : ""}`}
            onClick={() => handleRunCommandTarget("support")}
          >
            <div className="ws-app-avatar" aria-hidden="true">
              <HelpCircle size={18} />
            </div>
            <div className="ws-thread-meta">
              <strong>Support</strong>
              <small>
                {supportThreads.length > 0 ? `${supportThreads.length} ticket thread(s)` : "Help & support requests"}
              </small>
            </div>
          </button>

          {supportThreads.map((st) => (
            <button
              key={st.id}
              type="button"
              className={`ws-thread-item${activeThread?.id === st.id ? " active" : ""}`}
              onClick={() => selectThread(st.id)}
            >
              <div className="ws-app-avatar" aria-hidden="true">
                S
              </div>
              <div className="ws-thread-meta">
                <strong>{st.title}</strong>
                <small>{st.status_label || "Support"}</small>
              </div>
              {st.unread_count > 0 ? <span className="ws-dot" aria-label="Unread reply" /> : null}
            </button>
          ))}
        </div>

        <div className="ws-side-label">
          <span>{strings.myApplicationsLabel}</span>
          <button
            type="button"
            className="ws-mini-btn"
            aria-label="Connect an Android app"
            onClick={() => handleRunCommandTarget("connect")}
          >
            <Plus size={16} aria-hidden="true" />
          </button>
        </div>

        <div>
          {groupedApps.actionNeeded.length === 0 &&
          groupedApps.active.length === 0 &&
          groupedApps.completed.length === 0 ? (
            <button
              type="button"
              className="ws-thread-item"
              onClick={() => handleRunCommandTarget("connect")}
            >
              <div className="ws-app-avatar" aria-hidden="true">
                <Plus size={16} />
              </div>
              <div className="ws-thread-meta">
                <strong>{strings.connectAppShort}</strong>
                <small>{strings.connectAppSub}</small>
              </div>
            </button>
          ) : (
            <>
              {groupedApps.actionNeeded.length > 0 ? (
                <>
                  <div className="ws-side-sublabel">Action needed</div>
                  {groupedApps.actionNeeded.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      className={`ws-thread-item${activeThread?.id === t.id ? " active" : ""}`}
                      onClick={() => selectThread(t.id)}
                    >
                      <div className="ws-app-avatar" aria-hidden="true">
                        {t.title.charAt(0).toUpperCase()}
                      </div>
                      <div className="ws-thread-meta">
                        <strong>{t.title}</strong>
                        <small>{t.status_label}</small>
                      </div>
                      {t.unread_count > 0 ? <span className="ws-dot ws-dot-warn" aria-label="Action needed" /> : null}
                    </button>
                  ))}
                </>
              ) : null}

              {groupedApps.active.length > 0 ? (
                <>
                  <div className="ws-side-sublabel">Active</div>
                  {groupedApps.active.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      className={`ws-thread-item${activeThread?.id === t.id ? " active" : ""}`}
                      onClick={() => selectThread(t.id)}
                    >
                      <div className="ws-app-avatar" aria-hidden="true">
                        {t.title.charAt(0).toUpperCase()}
                      </div>
                      <div className="ws-thread-meta">
                        <strong>{t.title}</strong>
                        <small>{t.status_label}</small>
                      </div>
                      {t.unread_count > 0 ? <span className="ws-dot" aria-label="Unread update" /> : null}
                    </button>
                  ))}
                </>
              ) : null}

              {groupedApps.completed.length > 0 ? (
                <>
                  <div className="ws-side-sublabel">Completed</div>
                  {groupedApps.completed.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      className={`ws-thread-item${activeThread?.id === t.id ? " active" : ""}`}
                      onClick={() => selectThread(t.id)}
                    >
                      <div className="ws-app-avatar" aria-hidden="true">
                        {t.title.charAt(0).toUpperCase()}
                      </div>
                      <div className="ws-thread-meta">
                        <strong>{t.title}</strong>
                        <small>{t.status_label}</small>
                      </div>
                    </button>
                  ))}
                </>
              ) : null}
            </>
          )}
        </div>

        <div className="ws-side-label">{strings.quickToolsLabel}</div>
        <div>
          <button type="button" className="ws-quick-btn" onClick={() => handleRunCommandTarget("billing")}>
            <CreditCard size={16} aria-hidden="true" />
            <span>Billing &amp; receipts</span>
          </button>
          <button type="button" className="ws-quick-btn" onClick={() => handleRunCommandTarget("tools")}>
            <Code2 size={16} aria-hidden="true" />
            <span>API, MCP &amp; webhooks</span>
          </button>
          <button type="button" className="ws-quick-btn" onClick={() => handleRunCommandTarget("settings")}>
            <Smartphone size={16} aria-hidden="true" />
            <span>Security &amp; preferences</span>
          </button>
          <button type="button" className="ws-quick-btn" onClick={onOpenClassicView}>
            <LayoutGrid size={16} aria-hidden="true" />
            <span>Classic dashboard</span>
          </button>
        </div>

        <div className="ws-side-foot">
          <span className={`ws-dot${!sync.isOnline ? " ws-dot-warn" : ""}`} aria-hidden="true" />{" "}
          {sync.isOnline ? "Synced" : "Offline"}
          <small>
            {sync.lastSyncedAt ? `Last synced ${formatShortTime(sync.lastSyncedAt)}` : "Connected to workspace"}
          </small>
        </div>
      </aside>

      {/* 3. MAIN FLUID WORKSPACE CANVAS */}
      <main className="ws-main">
        <header className="ws-header">
          <button
            type="button"
            className="ws-icon-btn ws-mobile-only"
            aria-label="Open conversations menu"
            onClick={() => setSidebarOpen((v) => !v)}
          >
            <Menu size={20} aria-hidden="true" />
          </button>

          {activeThread?.kind === "campaign" ? (
            <div className="ws-app-avatar" aria-hidden="true">
              {activeThread.title.charAt(0).toUpperCase()}
            </div>
          ) : (
            <div className="ws-orb" aria-hidden="true">
              G<span>.</span>
            </div>
          )}

          <div className="ws-header-name">
            <h1>{activeThread?.title || "GOO Assistant"}</h1>
            <p>{activeThread?.subtitle || "Workspace guide"}</p>
          </div>

          <div className="ws-header-actions">
            {/* Sandbox badge ONLY when payment environment is test — NEVER fake DEMO badge! */}
            {environment === "test" ? (
              <span className="ws-env-badge" aria-label="Sandbox test environment">
                {strings.sandboxBadge}
              </span>
            ) : null}

            <button
              type="button"
              className="ws-icon-btn"
              aria-label={`Switch to ${effectiveTheme === "dark" ? "light" : "dark"} theme`}
              onClick={() =>
                void handleUpdatePreferences({ theme: effectiveTheme === "dark" ? "light" : "dark" })
              }
            >
              {effectiveTheme === "dark" ? <Sun size={19} aria-hidden="true" /> : <Moon size={19} aria-hidden="true" />}
            </button>

            <button
              type="button"
              className="ws-icon-btn"
              aria-label={inspector.open ? "Close details inspector" : "Open details inspector"}
              aria-expanded={inspector.open}
              onClick={() =>
                setInspector((prev) => ({
                  ...prev,
                  open: !prev.open,
                  tab: prev.open
                    ? prev.tab
                    : activeThread?.kind === "campaign"
                      ? "campaign_results"
                      : "overview",
                  campaignId: activeThread?.kind === "campaign" ? activeThread.scope_id : prev.campaignId
                }))
              }
            >
              <PanelRight size={19} aria-hidden="true" />
            </button>

            <button
              type="button"
              className="ws-icon-btn"
              aria-label="Open command palette"
              onClick={(e) => {
                paletteTriggerRef.current = e.currentTarget;
                setPaletteOpen(true);
              }}
            >
              <MoreHorizontal size={19} aria-hidden="true" />
            </button>
          </div>
        </header>

        {/* S27 Offline / Stale / Partial Degradation Status Strip */}
        {!sync.isOnline || sync.isStale || bootstrap.partial ? (
          <div ref={statusStripRef} className="ws-status-strip" role="status" data-screen="S27">
            <div className="ws-row-start">
              <WifiOff size={15} aria-hidden="true" />
              <span>
                {!sync.isOnline
                  ? strings.offlineBanner
                  : sync.degradedSources.length > 0 || bootstrap.partial
                    ? `Some workspace sources are temporarily degraded (${strings.staleLabel}).`
                    : `${strings.staleLabel}${sync.retryAfterSec ? ` · retrying in ${sync.retryAfterSec}s` : ""}`}
              </span>
            </div>
            <div className="ws-status-strip-actions">
              <button type="button" className="ws-btn-secondary ws-btn-sm" onClick={() => void sync.syncNow()}>
                <RefreshCw size={13} aria-hidden="true" />
                <span>{strings.reconnectBtn}</span>
              </button>
            </div>
          </div>
        ) : null}

        {/* Scrollable Canvas with Bounded Windowed Message List */}
        <div
          ref={scrollContainerRef}
          className="ws-scroll"
          tabIndex={0}
          aria-label="Conversation transcript"
          data-screen={isSupportThread ? "S22" : undefined}
        >
          <MessageList
            threadId={activeThreadId}
            messages={threadMessages}
            hasMoreOlderOnServer={Boolean(hasMoreByThread[activeThreadId])}
            loadingOlder={loadingOlder}
            onLoadOlderFromServer={handleLoadOlderFromServer}
            loadEarlierLabel={strings.loadEarlier}
            showNewerLabel={strings.showNewer}
            newUpdatePillLabel={strings.newUpdatePill}
            locale={locale}
            scrollContainerRef={scrollContainerRef}
            renderMessage={(msg, _idx, isLatest) => (
              <MessageCardRenderer
                message={msg}
                isLatest={isLatest}
                isOffline={!sync.isOnline}
                locale={locale}
                strings={strings}
                handlers={cardHandlers}
                busyActionKey={busyActionKey}
                livePlans={livePlans}
                activeIntent={activeIntent}
                promoPreview={promoPreview}
                availableEntitlements={availableEntitlements}
                eligibleApps={eligibleApps}
                eligibleDrafts={eligibleDrafts}
                connectDraftFields={connectDraftFields}
              />
            )}
          />
        </div>

        {/* Sticky Composer */}
        <div className="ws-compose-wrap">
          <div className="ws-suggestions">
            {suggestionChips.map((chip) => (
              <button
                key={chip.label}
                type="button"
                className="ws-chip"
                onClick={() => handleRunCommandTarget(chip.target)}
              >
                {chip.label}
              </button>
            ))}
          </div>

          {composerSecretWarn ? (
            <div className="ws-error-box" role="alert">
              {composerSecretWarn}
            </div>
          ) : null}

          <form
            className={`ws-composer${composerDragOver ? " drag-over" : ""}`}
            onDragOver={(e) => {
              e.preventDefault();
              setComposerDragOver(true);
            }}
            onDragLeave={() => setComposerDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setComposerDragOver(false);
              setToolsModalMode("attachments");
            }}
            onSubmit={(e) => {
              e.preventDefault();
              void sendComposerMessage(composerText);
            }}
          >
            {isSupportThread ? (
              <div className="ws-composer-channel">
                Replying to Support Ticket ({activeThread?.title}) — separate from GOO Assistant
              </div>
            ) : null}

            <textarea
              ref={composerInputRef}
              rows={1}
              aria-label={isSupportThread ? "Reply to support ticket" : "Message GOOtester"}
              placeholder={isSupportThread ? strings.composerSupportPlaceholder : strings.composerPlaceholder}
              value={composerText}
              onChange={(e) => {
                setComposerText(e.target.value);
                if (composerSecretWarn) setComposerSecretWarn(null);
              }}
              onKeyDown={(e) => {
                // Respect IME composition (Vietnamese / Japanese / CJK — V13-187!)
                const nativeEv = e.nativeEvent as KeyboardEvent & { isComposing?: boolean; keyCode?: number };
                if (nativeEv.isComposing || nativeEv.keyCode === 229) return;
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void sendComposerMessage(composerText);
                }
              }}
            />

            <div className="ws-compose-tools">
              <button
                type="button"
                className="ws-icon-btn"
                aria-label={strings.attachmentsLabel}
                onClick={(e) => {
                  toolsTriggerRef.current = e.currentTarget;
                  setToolsModalMode("attachments");
                }}
              >
                <Plus size={18} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="ws-tool-btn"
                onClick={(e) => {
                  toolsTriggerRef.current = e.currentTarget;
                  setToolsModalMode("tools");
                }}
              >
                <Zap size={16} aria-hidden="true" />
                <span>{strings.toolsLabel}</span>
              </button>
              <span className="ws-hint">{strings.composerHint}</span>
              <button
                type="submit"
                className="ws-send-btn"
                aria-label={strings.sendMessage}
                disabled={!composerText.trim()}
              >
                <ArrowUp size={18} aria-hidden="true" />
              </button>
            </div>
          </form>

          <small className="ws-footnote">
            Verified server truth · Never paste private keys, Service Account JSON, API tokens, or card numbers in chat.
          </small>
        </div>

        {/* Mobile Bottom Tab Bar (320-767px; collapses via .keyboard-open when soft keyboard opens) */}
        <nav className="ws-tabs" aria-label="Mobile workspace navigation">
          <button
            type="button"
            className={`ws-tab-btn${!inspector.open ? " active" : ""}`}
            onClick={() => setInspector((p) => ({ ...p, open: false }))}
          >
            <MessageSquare size={19} aria-hidden="true" />
            <span>{strings.navChat}</span>
          </button>
          <button
            type="button"
            className={`ws-tab-btn${inspector.open && inspector.tab === "apps" ? " active" : ""}`}
            onClick={() => handleRunCommandTarget("apps")}
          >
            <LayoutGrid size={19} aria-hidden="true" />
            <span>{strings.navApps}</span>
          </button>
          <button
            type="button"
            className={`ws-tab-btn${inspector.open && inspector.tab === "plan_compare" ? " active" : ""}`}
            onClick={() => handleRunCommandTarget("plans")}
          >
            <ShoppingBag size={19} aria-hidden="true" />
            <span>{strings.navPlans}</span>
          </button>
          <button
            type="button"
            className={`ws-tab-btn${inspector.open && inspector.tab === "tools" ? " active" : ""}`}
            onClick={() => handleRunCommandTarget("tools")}
          >
            <Zap size={19} aria-hidden="true" />
            <span>{strings.navTools}</span>
          </button>
        </nav>
      </main>

      {/* 4. OPTIONAL CONTEXT INSPECTOR (344px desktop, closed by default; sheet on mobile S30) */}
      <aside
        ref={inspectorRef}
        className="ws-inspector"
        hidden={!inspector.open}
        aria-label="Context inspector"
      >
        {inspector.open ? (
          <WorkspacePanels
            inspector={inspector}
            user={user}
            threads={threads}
            preferences={preferences}
            aiAdapterAvailable={Boolean(bootstrap.flags?.ai_adapter_enabled)}
            isOffline={!sync.isOnline}
            locale={locale}
            strings={strings}
            onClose={() => setInspector((p) => ({ ...p, open: false }))}
            onNavigateInspector={(next) => setInspector((p) => ({ ...p, open: true, ...next }))}
            onSelectThread={(id) => {
              setInspector((p) => ({ ...p, open: false }));
              selectThread(id);
            }}
            onSelectPlan={(tier) => {
              setInspector((p) => ({ ...p, open: false }));
              void handleSelectPlan(tier);
            }}
            onOpenConnectEntitlement={(entId) => {
              setInspector((p) => ({ ...p, open: false }));
              void handleOpenConnectForEntitlement(entId);
            }}
            onOpenAutoSync={(campId) => setAutoSyncCampaignId(campId)}
            onOpenLightbox={(artifactId, caseId, sha256) => setLightboxState({ artifactId, caseId, sha256 })}
            onUpdatePreferences={handleUpdatePreferences}
            onRevealOneTimeSecret={(title, value) => setOneTimeSecret({ title, value })}
            onLogout={async (all) => {
              if (all) await logoutAll();
              else await logout();
              navigate("/login", { replace: true });
            }}
            onRefreshWorkspace={async () => {
              await onRefreshBootstrap();
            }}
            onOpenClassicView={onOpenClassicView}
          />
        ) : null}
      </aside>

      {/* MODALS */}
      <CommandPaletteModal
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        triggerRef={paletteTriggerRef}
        onExecuteCommand={(cmd: LocalCommandItem) => handleRunCommandTarget(cmd.target)}
        onSelectThread={(id) => selectThread(id)}
        onSelectOrder={(orderId) => setInspector({ open: true, tab: "order_detail", orderId })}
        onSelectCampaign={(campId) => {
          const t = threads.find((th) => th.kind === "campaign" && th.scope_id === campId);
          if (t) selectThread(t.id);
          else setInspector({ open: true, tab: "campaign_results", campaignId: campId });
        }}
      />

      <ToolsPickerModal
        open={toolsModalMode !== null}
        mode={toolsModalMode || "tools"}
        hasActiveCampaign={threads.some((t) => t.kind === "campaign")}
        triggerRef={toolsTriggerRef}
        onClose={() => setToolsModalMode(null)}
        onPickTool={(tool) => handleRunCommandTarget(tool)}
      />

      <PlayAutoSyncSecureModal
        open={Boolean(autoSyncCampaignId)}
        campaignId={autoSyncCampaignId}
        appLabel={threads.find((t) => t.kind === "campaign" && t.scope_id === autoSyncCampaignId)?.title}
        onClose={() => setAutoSyncCampaignId(null)}
        onSuccess={(summary) => {
          pushTransientCard({
            kind: "action_result",
            author_kind: "system",
            safe_text: `Authorized Play Console Auto-Sync complete on track "${summary.track}" (${summary.google_group} merged${summary.latest_version_name ? ` · v${summary.latest_version_name}` : ""}). No credentials were retained.`
          });
          void onRefreshBootstrap();
        }}
      />

      <EvidenceLightboxModal
        open={Boolean(lightboxState)}
        artifactId={lightboxState?.artifactId || null}
        caseId={lightboxState?.caseId}
        sha256={lightboxState?.sha256}
        onClose={() => setLightboxState(null)}
      />

      <OneTimeSecretModal
        title={oneTimeSecret?.title || "Secret"}
        secretValue={oneTimeSecret?.value || null}
        onDismiss={() => setOneTimeSecret(null)}
      />

      <SessionExpiredModal
        open={sessionExpired}
        returnPath={`${location.pathname}${location.search}`}
        strings={strings}
      />
    </div>
  );
};

export const WorkspaceApp: React.FC<WorkspaceAppProps> = ({
  classicFallback,
  testInitialBootstrap = null
}) => {
  const location = useLocation();
  const navigate = useNavigate();
  const qs = useMemo(() => new URLSearchParams(location.search), [location.search]);
  const settleOverride = qs.get("settle") === "1";

  const [bootstrap, setBootstrap] = useState<WorkspaceBootstrapResponse | null>(testInitialBootstrap);
  const [loading, setLoading] = useState<boolean>(!testInitialBootstrap);
  const [fallbackClassic, setFallbackClassic] = useState<boolean>(false);
  const [sessionExpired, setSessionExpired] = useState<boolean>(false);
  const [bootError, setBootError] = useState<{ message: string; requestId: string } | null>(null);
  const [environment, setEnvironment] = useState<"test" | "live">("live");
  const [userReducedMotion, setUserReducedMotion] = useState<boolean>(
    Boolean(testInitialBootstrap?.preferences?.reduced_motion)
  );

  const openClassicView = useCallback(() => {
    const nextQs = new URLSearchParams(location.search);
    nextQs.set("view", "classic");
    navigate(`${location.pathname}?${nextQs.toString()}`);
  }, [location.pathname, location.search, navigate]);

  const fetchBootstrap = useCallback(async (): Promise<WorkspaceBootstrapResponse | null> => {
    setBootError(null);
    try {
      const [boot, summary] = await Promise.all([
        apiClient.getWorkspaceBootstrap(),
        apiClient.getPublicSummary().catch(() => null)
      ]);
      if (summary?.payment_environment) {
        setEnvironment(summary.payment_environment);
      }
      if (!boot.flags?.v13_workspace_enabled) {
        setFallbackClassic(true);
        return null;
      }
      setBootstrap(boot);
      setUserReducedMotion(Boolean(boot.preferences?.reduced_motion));
      return boot;
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (err.status === 401) {
          setSessionExpired(true);
          return null;
        }
        if (
          err.status === 403 ||
          err.status === 503 ||
          err.code === "WORKSPACE_DISABLED" ||
          err.code === "WORKSPACE_CONFIG_UNAVAILABLE"
        ) {
          setFallbackClassic(true);
          return null;
        }
        setBootError({ message: err.message, requestId: err.requestId });
      } else {
        setBootError({
          message: "We couldn't load your current workspace. No account state has been inferred.",
          requestId: "req_bootstrap_err"
        });
      }
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (testInitialBootstrap) {
      setLoading(false);
      return;
    }
    void fetchBootstrap();
  }, [testInitialBootstrap, fetchBootstrap]);

  if (fallbackClassic) {
    return <>{classicFallback}</>;
  }

  if (sessionExpired) {
    const strings = getWorkspaceStrings("en");
    return (
      <div className="ws-shell" data-theme="dark">
        <SessionExpiredModal
          open
          returnPath={`${location.pathname}${location.search}`}
          strings={strings}
        />
      </div>
    );
  }

  // S29 Loading skeleton — NEVER claims "no plan" before bootstrap resolves!
  if (loading) {
    return (
      <div className="ws-shell" data-theme="dark" data-screen="S29" role="status" aria-live="polite">
        <main className="ws-main">
          <div className="ws-content">
            <div className="ws-skeleton-card">
              <div className="ws-skeleton-line ws-skeleton-short" />
              <div className="ws-skeleton-line" />
              <div className="ws-skeleton-line" />
            </div>
            <div className="ws-skeleton-card">
              <div className="ws-skeleton-line ws-skeleton-short" />
              <div className="ws-skeleton-line" />
            </div>
          </div>
        </main>
      </div>
    );
  }

  // S29 Bootstrap failure recovery card (NEVER shows empty/no-plan welcome!)
  if (bootError || !bootstrap) {
    return (
      <div className="ws-shell" data-theme="dark" data-screen="S29">
        <main className="ws-main">
          <div className="ws-content">
            <div className="ws-card ws-stack" role="alert">
              <h2>We couldn&apos;t load your workspace</h2>
              <p>{bootError?.message || "Workspace status is temporarily unavailable. No account state has been inferred."}</p>
              {bootError?.requestId ? (
                <details>
                  <summary>Technical details</summary>
                  <small className="ws-mono">Request ID: {bootError.requestId}</small>
                </details>
              ) : null}
              <div className="ws-row-start">
                <button
                  type="button"
                  className="ws-btn-primary"
                  onClick={() => {
                    setLoading(true);
                    void fetchBootstrap();
                  }}
                >
                  Retry
                </button>
                <button type="button" className="ws-btn-secondary" onClick={openClassicView}>
                  Open classic dashboard
                </button>
              </div>
            </div>
          </div>
        </main>
      </div>
    );
  }

  return (
    <WorkspaceErrorBoundary onOpenClassic={openClassicView}>
      <MotionProvider
        userReducedMotion={userReducedMotion}
        settleOverride={settleOverride}
      >
        <WorkspaceInner
          bootstrap={bootstrap}
          environment={environment}
          onRefreshBootstrap={fetchBootstrap}
          onOpenClassicView={openClassicView}
          onSessionExpired={() => setSessionExpired(true)}
          onReducedMotionChanged={setUserReducedMotion}
        />
      </MotionProvider>
    </WorkspaceErrorBoundary>
  );
};
