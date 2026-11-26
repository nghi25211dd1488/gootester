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
  ChevronDown,
  Code2,
  Copy,
  CreditCard,
  Eye,
  EyeOff,
  FileText,
  Globe,
  HelpCircle,
  Image as ImageIcon,
  LayoutGrid,
  Menu,
  MessageSquare,
  Moon,
  MoreHorizontal,
  PanelRight,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Sun,
  Upload,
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
import { copyTextToClipboard } from "./CopyButton";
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
  type InspectorTabKind,
  type WorkspaceActionDescriptor,
  type WorkspaceBootstrapResponse,
  type WorkspaceInspectorState,
  type WorkspaceLocale,
  type WorkspaceMessageEnvelope,
  type WorkspacePreferences,
  type WorkspaceTheme,
  type WorkspaceThread
} from "./types";
import { WorkspaceMissionHud } from "./WorkspaceMissionHud";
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

  // V13.2 Adaptive Composer, Scroll-Auto-Hide, Focus Mode, Popovers & Toast state
  const [isCompactViewport, setIsCompactViewport] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return window.innerWidth <= 1023 || window.innerHeight <= 680;
  });
  const [composerExpanded, setComposerExpanded] = useState(false);
  const [composerFocused, setComposerFocused] = useState(false);
  const [composerScrollHidden, setComposerScrollHidden] = useState(false);
  const [composerFocusHidden, setComposerFocusHidden] = useState(false);
  const [hudCompact, setHudCompact] = useState(false);
  const [quickMenuOpen, setQuickMenuOpen] = useState(false);
  const [quickActionsOpen, setQuickActionsOpen] = useState(false);
  const [secretShieldOpen, setSecretShieldOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const inspectorRef = useRef<HTMLElement | null>(null);
  const statusStripRef = useRef<HTMLDivElement | null>(null);
  const paletteTriggerRef = useRef<HTMLElement | null>(null);
  const toolsTriggerRef = useRef<HTMLElement | null>(null);
  const quickMenuRef = useRef<HTMLDivElement | null>(null);
  const quickMenuTriggerRef = useRef<HTMLButtonElement | null>(null);
  const quickActionsRef = useRef<HTMLDivElement | null>(null);
  const quickActionsTriggerRef = useRef<HTMLButtonElement | null>(null);
  const secretShieldRef = useRef<HTMLDivElement | null>(null);
  const composerInputRef = useRef<HTMLTextAreaElement | null>(null);
  const lastScrollTopRef = useRef<number>(0);
  const toastTimerRef = useRef<number | null>(null);
  const pendingFlipRectRef = useRef<DOMRect | null>(null);
  const checkoutIdemRef = useRef<Map<string, string>>(new Map());
  const routeHandledRef = useRef<string>("");

  const showToast = useCallback((msg: string) => {
    if (!msg) return;
    setToastMessage(msg);
    if (typeof window !== "undefined") {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = window.setTimeout(() => setToastMessage(null), 2600);
    }
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null && typeof window !== "undefined") {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const handleChangeLocale = useCallback(
    (nextLocale: WorkspaceLocale) => {
      const nextQs = new URLSearchParams(location.search);
      nextQs.set("lang", nextLocale);
      navigate(`${location.pathname}?${nextQs.toString()}`, { replace: true });
      setQuickMenuOpen(false);
      showToast(getWorkspaceStrings(nextLocale).languageSwitchedToast);
    },
    [location.pathname, location.search, navigate, showToast]
  );

  const expandComposer = useCallback((shouldFocus = true) => {
    setComposerScrollHidden(false);
    setComposerFocusHidden(false);
    setComposerExpanded(true);
    if (shouldFocus) {
      requestAnimationFrame(() => {
        composerInputRef.current?.focus();
      });
    }
  }, []);

  const collapseComposer = useCallback(() => {
    setComposerExpanded(false);
    setComposerFocused(false);
    setQuickActionsOpen(false);
    setSecretShieldOpen(false);
    composerInputRef.current?.blur();
  }, []);

  const toggleFocusMode = useCallback(() => {
    setComposerFocusHidden((prev) => {
      const next = !prev;
      if (next) {
        setComposerExpanded(false);
        setComposerFocused(false);
        setQuickActionsOpen(false);
        setSecretShieldOpen(false);
        showToast(strings.focusModeHiddenToast);
      } else {
        setComposerScrollHidden(false);
        showToast(strings.focusModeShownToast);
      }
      return next;
    });
  }, [showToast, strings.focusModeHiddenToast, strings.focusModeShownToast]);

  // Track compact viewport (mobile/tablet <= 1023px or short <= 680px height)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const evaluate = () => {
      const compact = window.innerWidth <= 1023 || window.innerHeight <= 680;
      setIsCompactViewport(compact);
      if (window.innerHeight <= 500) {
        setHudCompact(true);
      } else if (!compact) {
        setComposerScrollHidden(false);
        setHudCompact(false);
      }
    };
    evaluate();
    window.addEventListener("resize", evaluate, { passive: true });
    return () => window.removeEventListener("resize", evaluate);
  }, []);

  // Dismiss Quick Menu / Smart Quick Actions / Secret Shield popover on outside click
  useEffect(() => {
    if (!quickMenuOpen && !quickActionsOpen && !secretShieldOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (
        quickMenuOpen &&
        quickMenuRef.current &&
        !quickMenuRef.current.contains(target) &&
        !quickMenuTriggerRef.current?.contains(target)
      ) {
        setQuickMenuOpen(false);
      }
      if (
        quickActionsOpen &&
        quickActionsRef.current &&
        !quickActionsRef.current.contains(target) &&
        !quickActionsTriggerRef.current?.contains(target)
      ) {
        setQuickActionsOpen(false);
      }
      if (secretShieldOpen && secretShieldRef.current && !secretShieldRef.current.contains(target)) {
        setSecretShieldOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [quickMenuOpen, quickActionsOpen, secretShieldOpen]);

  // Passive scroll listener on `.ws-scroll` for mobile auto-hide composer + compact Mission HUD
  useEffect(() => {
    const scroller = scrollContainerRef.current;
    if (!scroller) return;
    const onScroll = () => {
      const st = scroller.scrollTop;
      const deltaY = st - lastScrollTopRef.current;
      lastScrollTopRef.current = st;

      if (isCompactViewport) {
        if (st > 36) setHudCompact(true);
        else if (st <= 16) setHudCompact(false);
      } else {
        setHudCompact(false);
      }

      if (!isCompactViewport || composerExpanded || composerFocused || composerText.trim().length > 0) {
        return;
      }
      const distFromBottom = scroller.scrollHeight - (st + scroller.clientHeight);
      if (deltaY > 12 && st > 40 && distFromBottom > 48) {
        setComposerScrollHidden(true);
        setQuickActionsOpen(false);
        setSecretShieldOpen(false);
      } else if (deltaY < -10 || distFromBottom <= 48 || st <= 16) {
        setComposerScrollHidden(false);
      }
    };
    scroller.addEventListener("scroll", onScroll, { passive: true });
    return () => scroller.removeEventListener("scroll", onScroll);
  }, [isCompactViewport, composerExpanded, composerFocused, composerText]);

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
      setQuickMenuOpen(false);
      setQuickActionsOpen(false);
      setSecretShieldOpen(false);
      setToastMessage(null);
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
      const isKb = window.innerWidth <= 767 && shrinkRatio < 0.78;
      setKeyboardOpen(isKb);
      if (isKb) {
        setComposerScrollHidden(false);
        setComposerFocusHidden(false);
        setComposerExpanded(true);
      }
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
      setComposerScrollHidden(false);
      setHudCompact(false);
      setQuickMenuOpen(false);
      setQuickActionsOpen(false);
      setSecretShieldOpen(false);
      lastScrollTopRef.current = 0;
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

  // Global keyboard shortcuts (Cmd/Ctrl+K Palette, Cmd/Ctrl+. Focus Mode, `/` expand composer, Escape closes layers)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setQuickMenuOpen(false);
        setQuickActionsOpen(false);
        paletteTriggerRef.current = document.activeElement as HTMLElement | null;
        setPaletteOpen((open) => !open);
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key === ".") {
        e.preventDefault();
        toggleFocusMode();
        return;
      }
      if (
        e.key === "/" &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        !paletteOpen &&
        !toolsModalMode &&
        !autoSyncCampaignId &&
        !lightboxState
      ) {
        const tag = (document.activeElement?.tagName || "").toUpperCase();
        const isEditable =
          tag === "INPUT" ||
          tag === "TEXTAREA" ||
          tag === "SELECT" ||
          (document.activeElement as HTMLElement | null)?.isContentEditable;
        if (!isEditable) {
          e.preventDefault();
          expandComposer(true);
          return;
        }
      }
      if (e.key === "Escape" && !paletteOpen && !toolsModalMode && !autoSyncCampaignId && !lightboxState) {
        if (quickMenuOpen) {
          setQuickMenuOpen(false);
          quickMenuTriggerRef.current?.focus();
        } else if (quickActionsOpen) {
          setQuickActionsOpen(false);
          quickActionsTriggerRef.current?.focus();
        } else if (secretShieldOpen) {
          setSecretShieldOpen(false);
        } else if (composerExpanded) {
          collapseComposer();
        } else if (sidebarOpen) {
          setSidebarOpen(false);
        } else if (inspector.open) {
          setInspector((prev) => ({ ...prev, open: false }));
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    paletteOpen,
    toolsModalMode,
    autoSyncCampaignId,
    lightboxState,
    quickMenuOpen,
    quickActionsOpen,
    secretShieldOpen,
    composerExpanded,
    sidebarOpen,
    inspector.open,
    toggleFocusMode,
    expandComposer,
    collapseComposer
  ]);

  // Helper: fetch live plans for /app/plans route WITHOUT spamming duplicate plan cards into chat
  const openPlansPickerInChat = useCallback(async () => {
    const accountThread = threads.find((t) => t.kind === "account_guide");
    const targetTid = accountThread?.id || activeThreadId;
    if (accountThread) setActiveThreadId(accountThread.id);

    const existingPersisted = (messagesByThread[targetTid] || []).some((m) => m.kind === "plan_picker");
    const existingTransient = transientCards.some((m) => m.kind === "plan_picker");
    if (existingPersisted || existingTransient) {
      requestAnimationFrame(() => {
        const el = document.querySelector<HTMLElement>('[data-screen="S05"]');
        el?.scrollIntoView?.({ behavior: "smooth", block: "center" });
      });
      return;
    }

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
  }, [threads, activeThreadId, messagesByThread, transientCards, pushTransientCard]);

  // Clean Plans Inspector View (zero duplicate plan cards appended into chat!)
  const openPlansInspectorView = useCallback(() => {
    setInspector({ open: true, tab: "plan_compare" });
  }, []);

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
        const targetTid = campThread?.id || activeThreadId;
        const alreadyHasSetup =
          (messagesByThread[targetTid] || []).some(
            (m) => m.kind === "setup_checklist" && String(m.payload?.campaign_id || "") === campId
          ) ||
          transientCards.some(
            (m) => m.kind === "setup_checklist" && String(m.payload?.campaign_id || "") === campId
          );
        if (!alreadyHasSetup) {
          pushTransientCard({
            kind: "setup_checklist",
            safe_text: "Complete Google Play closed testing setup for your connected app.",
            payload: { campaign_id: campId, google_group: "testers@gootester.com" }
          });
        } else {
          requestAnimationFrame(() => {
            document.querySelector<HTMLElement>('[data-screen="S10"]')?.scrollIntoView?.({
              behavior: "smooth",
              block: "center"
            });
          });
        }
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
          openPlansInspectorView();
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
      openPlansInspectorView,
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
      onReconnect: () => void sync.syncNow(),
      onToast: showToast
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
      sendComposerMessage,
      showToast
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
  const activeCampaignId = isCampaignThread ? activeThread.scope_id : null;
  const totalCampaignCount =
    groupedApps.actionNeeded.length + groupedApps.active.length + groupedApps.completed.length;
  const avatarInitial = (user?.name || user?.email || "U").trim().charAt(0).toUpperCase() || "U";
  const latestMessage = threadMessages[threadMessages.length - 1] || null;

  // V13.2 Zero-duplication quick chips: hidden on mobile/compact viewports; dynamically deduplicated
  // against the latest visible card & Mission HUD on desktop so CTAs NEVER stack twice!
  const suggestionChips = useMemo<
    Array<{ label: string; target: Parameters<typeof handleRunCommandTarget>[0] }>
  >(() => {
    if (isCompactViewport) return [];
    const latestKind = latestMessage?.kind;
    if (isCampaignThread) {
      if (latestKind === "setup_checklist") {
        return [{ label: "App settings", target: "settings" }];
      }
      if (latestKind === "report_ready") {
        return [
          { label: "QA screenshots", target: "gallery" },
          { label: "Get help", target: "support" }
        ];
      }
      // On active testing / QA cards, "View results" & "Upload APK" are already on card + HUD
      return [
        { label: "QA screenshots", target: "gallery" },
        { label: "Billing & orders", target: "billing" }
      ];
    }
    const plansAlreadyVisible =
      latestKind === "plan_picker" ||
      latestKind === "checkout_review" ||
      bootstrap.next_action?.screen_id === "S01" ||
      threadMessages.some((m) => m.kind === "plan_picker" || m.kind === "checkout_review");
    const chips: Array<{ label: string; target: Parameters<typeof handleRunCommandTarget>[0] }> = [];
    if (!plansAlreadyVisible) {
      chips.push({ label: "Compare plans", target: "plans" });
    }
    chips.push({ label: "Billing & orders", target: "billing" });
    chips.push({ label: "Get help", target: "support" });
    return chips;
  }, [isCompactViewport, isCampaignThread, latestMessage?.kind, bootstrap.next_action?.screen_id, threadMessages]);

  const composerHidden =
    composerFocusHidden ||
    (isCompactViewport && composerScrollHidden && !composerExpanded && !composerFocused && !composerText.trim());
  const isCompactIdle = isCompactViewport && !composerExpanded && !composerText.trim();
  const isMultilineComposer =
    isCompactViewport ||
    composerExpanded ||
    composerText.includes("\n") ||
    composerText.length > 68 ||
    isSupportThread;

  const handleHudChoosePlan = useCallback(() => {
    if (!isCampaignThread && threadMessages.some((m) => m.kind === "plan_picker")) {
      const el = document.querySelector<HTMLElement>('[data-screen="S05"]');
      if (el) {
        el.scrollIntoView?.({ behavior: "smooth", block: "center" });
        return;
      }
    }
    openPlansInspectorView();
  }, [isCampaignThread, threadMessages, openPlansInspectorView]);

  const handleHudCompleteSetup = useCallback(
    (campId: string) => {
      const existingEl = document.querySelector<HTMLElement>('[data-screen="S10"]');
      if (existingEl) {
        existingEl.scrollIntoView?.({ behavior: "smooth", block: "center" });
        return;
      }
      const alreadyHas = threadMessages.some(
        (m) => m.kind === "setup_checklist" && String(m.payload?.campaign_id || "") === campId
      );
      if (!alreadyHas) {
        pushTransientCard({
          kind: "setup_checklist",
          safe_text: "Complete Google Play closed testing setup for your connected app.",
          payload: { campaign_id: campId, google_group: "testers@gootester.com" }
        });
      }
    },
    [threadMessages, pushTransientCard]
  );

  const handleCopyGroupFromMenu = useCallback(async () => {
    const group = "testers@gootester.com";
    await copyTextToClipboard(group);
    setQuickActionsOpen(false);
    showToast(`${strings.copiedToastPrefix} ${group}`);
  }, [showToast, strings.copiedToastPrefix]);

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
            className={`ws-rail-btn${inspector.open && (inspector.tab === "plan_compare" || inspector.tab === "owned_plans") ? " active" : ""}`}
            aria-label={strings.navPlans}
            title={strings.navPlans}
            onClick={() => openPlansInspectorView()}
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
              <strong>{strings.navSupport}</strong>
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
            <span>{strings.openClassicView}</span>
          </button>
        </div>

        <div className="ws-side-foot">
          <span className={`ws-dot${!sync.isOnline ? " ws-dot-warn" : ""}`} aria-hidden="true" />{" "}
          {sync.isOnline ? "Synced" : "Offline"}
          <small>
            {sync.lastSyncedAt ? `Last synced ${formatShortTime(sync.lastSyncedAt, locale)}` : "Connected to workspace"}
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

            {/* Explicit Search button (🔍 + desktop ⌘K pill — replaces misleading ⋯ palette trigger!) */}
            <button
              type="button"
              className="ws-header-pill-btn"
              title={`${strings.searchShort} (${strings.searchShortcut})`}
              onClick={(e) => {
                paletteTriggerRef.current = e.currentTarget;
                setQuickMenuOpen(false);
                setPaletteOpen(true);
              }}
            >
              <Search size={17} aria-hidden="true" />
              <span className="ws-desktop-label">{strings.searchShort}</span>
              <span className="ws-mobile-sr-only">{strings.searchShort}</span>
              <kbd className="ws-desktop-kbd">{strings.searchShortcut}</kbd>
            </button>

            {/* Desktop quick theme toggle (mobile accesses theme cleanly inside Quick Menu ⋯) */}
            <button
              type="button"
              className="ws-icon-btn ws-desktop-only"
              aria-label={`Switch to ${effectiveTheme === "dark" ? "light" : "dark"} theme`}
              onClick={() => {
                const nextTheme = effectiveTheme === "dark" ? "light" : "dark";
                void handleUpdatePreferences({ theme: nextTheme });
                showToast(nextTheme === "light" ? strings.themeSwitchedLightToast : strings.themeSwitchedDarkToast);
              }}
            >
              {effectiveTheme === "dark" ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
            </button>

            {/* Explicit Details / App Hub Toggle */}
            <button
              type="button"
              className={`ws-header-pill-btn${inspector.open ? " active" : ""}`}
              aria-label={
                inspector.open
                  ? locale === "en"
                    ? "Close details inspector"
                    : `${strings.close} ${strings.detailsHeading}`
                  : locale === "en"
                    ? "Open details inspector"
                    : strings.detailsHeading
              }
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
              <PanelRight size={17} aria-hidden="true" />
              <span className="ws-desktop-label">{strings.detailsHeading}</span>
            </button>

            {/* Real Quick Menu (⋯): Theme, EN/VI/JA Language, Focus Mode Chat Bar, Classic Dashboard */}
            <div className="ws-menu-anchor">
              <button
                ref={quickMenuTriggerRef}
                type="button"
                className={`ws-icon-btn${quickMenuOpen ? " active" : ""}`}
                aria-label={strings.quickMenuLabel}
                aria-haspopup="menu"
                aria-expanded={quickMenuOpen}
                onClick={() => {
                  setQuickActionsOpen(false);
                  setSecretShieldOpen(false);
                  setQuickMenuOpen((v) => !v);
                }}
              >
                <MoreHorizontal size={19} aria-hidden="true" />
              </button>

              {quickMenuOpen ? (
                <div
                  ref={quickMenuRef}
                  className="ws-popover ws-quick-menu"
                  role="menu"
                  aria-label={strings.quickMenuLabel}
                >
                  <button
                    type="button"
                    role="menuitem"
                    className="ws-popover-item"
                    onClick={() => {
                      const nextTheme = effectiveTheme === "dark" ? "light" : "dark";
                      void handleUpdatePreferences({ theme: nextTheme });
                      setQuickMenuOpen(false);
                      showToast(
                        nextTheme === "light" ? strings.themeSwitchedLightToast : strings.themeSwitchedDarkToast
                      );
                    }}
                  >
                    {effectiveTheme === "dark" ? (
                      <Sun size={16} aria-hidden="true" />
                    ) : (
                      <Moon size={16} aria-hidden="true" />
                    )}
                    <span>{effectiveTheme === "dark" ? strings.themeLightLabel : strings.themeDarkLabel}</span>
                  </button>

                  <div className="ws-popover-section" role="group" aria-label={strings.languageLabel}>
                    <div className="ws-popover-label" role="presentation">
                      <Globe size={14} aria-hidden="true" />
                      <span>{strings.languageLabel}</span>
                    </div>
                    <div className="ws-lang-row" role="presentation">
                      {(["en", "vi", "ja"] as const).map((code) => (
                        <button
                          key={code}
                          type="button"
                          role="menuitemradio"
                          className={`ws-lang-btn${locale === code ? " active" : ""}`}
                          aria-checked={locale === code}
                          onClick={() => handleChangeLocale(code)}
                        >
                          {code.toUpperCase()}
                        </button>
                      ))}
                    </div>
                  </div>

                  <button
                    type="button"
                    role="menuitem"
                    className="ws-popover-item"
                    onClick={() => {
                      setQuickMenuOpen(false);
                      toggleFocusMode();
                    }}
                  >
                    {composerFocusHidden ? (
                      <Eye size={16} aria-hidden="true" />
                    ) : (
                      <EyeOff size={16} aria-hidden="true" />
                    )}
                    <span>{composerFocusHidden ? strings.showChatBar : strings.hideChatBar}</span>
                    <kbd className="ws-popover-kbd">⌘.</kbd>
                  </button>

                  <div className="ws-line" role="separator" />

                  <button
                    type="button"
                    role="menuitem"
                    className="ws-popover-item"
                    onClick={() => {
                      setQuickMenuOpen(false);
                      onOpenClassicView();
                    }}
                  >
                    <LayoutGrid size={16} aria-hidden="true" />
                    <span>{strings.openClassicView}</span>
                  </button>
                </div>
              ) : null}
            </div>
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

        {/* Pillar B: Server-Truth Mission Control HUD & 6-Step Google Play Journey */}
        <WorkspaceMissionHud
          bootstrap={bootstrap}
          activeThread={activeThread}
          threads={threads}
          threadMessages={threadMessages}
          compact={hudCompact}
          isOffline={!sync.isOnline}
          strings={strings}
          onToast={showToast}
          onChoosePlan={handleHudChoosePlan}
          onVerifyPayment={(orderId) => void handleVerifyPayment(orderId)}
          onConnectApp={() => handleRunCommandTarget("connect")}
          onOpenAutoSync={(campId) => setAutoSyncCampaignId(campId)}
          onCompleteSetup={handleHudCompleteSetup}
          onOpenInspector={(tab: InspectorTabKind, p) =>
            setInspector({
              open: true,
              tab,
              campaignId: p?.campaignId ?? undefined,
              orderId: p?.orderId ?? undefined
            })
          }
          onSelectThread={(id) => selectThread(id)}
        />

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

        {/* Floating "Ask GOO" Action Button when composer is auto-hidden on scroll or hidden in Focus Mode */}
        {composerHidden ? (
          <button
            type="button"
            className="ws-ask-fab"
            aria-label={strings.askFabLabel}
            onClick={() => expandComposer(true)}
          >
            <MessageSquare size={18} aria-hidden="true" />
            <span>{strings.askFabLabel}</span>
          </button>
        ) : null}

        {/* Pillar A: Adaptive Collapsible & Scroll-Aware Auto-Hide Composer */}
        <div
          className={`ws-compose-wrap${composerHidden ? " ws-compose-hidden" : ""}${
            isCompactIdle ? " ws-compose-compact" : ""
          }`}
          data-composer-mode={
            composerHidden
              ? "hidden"
              : isCompactIdle
                ? "compact"
                : isCompactViewport
                  ? "expanded"
                  : isMultilineComposer
                    ? "multiline"
                    : "desktop-idle"
          }
          aria-hidden={composerHidden ? true : undefined}
        >
          {/* Desktop-only deduplicated complementary quick chips (0 chips on mobile!) */}
          {suggestionChips.length > 0 && !composerHidden ? (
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
          ) : null}

          {/* Smart Contextual `+` Quick Actions Popover (replaces dead-end 2-button modal!) */}
          {quickActionsOpen && !composerHidden ? (
            <div
              ref={quickActionsRef}
              className="ws-popover ws-quick-actions-popover"
              role="menu"
              aria-label={strings.quickActionsLabel}
              data-screen="S30"
            >
              <div className="ws-popover-title" role="presentation">
                {isCampaignThread ? `App actions · ${activeThread?.title}` : strings.quickActionsLabel}
              </div>
              {isCampaignThread && activeCampaignId ? (
                <>
                  <button
                    type="button"
                    role="menuitem"
                    className="ws-popover-item"
                    onClick={() => {
                      setQuickActionsOpen(false);
                      setInspector({ open: true, tab: "campaign_upload", campaignId: activeCampaignId });
                    }}
                  >
                    <Upload size={16} aria-hidden="true" />
                    <span>Upload .apk</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="ws-popover-item"
                    disabled={!sync.isOnline}
                    onClick={() => {
                      setQuickActionsOpen(false);
                      setAutoSyncCampaignId(activeCampaignId);
                    }}
                  >
                    <ShieldCheck size={16} aria-hidden="true" />
                    <span>Play Auto-Sync</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="ws-popover-item"
                    onClick={() => void handleCopyGroupFromMenu()}
                  >
                    <Copy size={16} aria-hidden="true" />
                    <span>Copy testers@gootester.com</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="ws-popover-item"
                    onClick={() => {
                      setQuickActionsOpen(false);
                      setInspector({ open: true, tab: "campaign_production", campaignId: activeCampaignId });
                    }}
                  >
                    <Sparkles size={16} aria-hidden="true" />
                    <span>Production Kit</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="ws-popover-item"
                    onClick={() => {
                      setQuickActionsOpen(false);
                      setInspector({ open: true, tab: "campaign_gallery", campaignId: activeCampaignId });
                    }}
                  >
                    <ImageIcon size={16} aria-hidden="true" />
                    <span>QA Screenshots</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="ws-popover-item"
                    onClick={() => {
                      setQuickActionsOpen(false);
                      setInspector({ open: true, tab: "campaign_report", campaignId: activeCampaignId });
                    }}
                  >
                    <FileText size={16} aria-hidden="true" />
                    <span>Final Report</span>
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    role="menuitem"
                    className="ws-popover-item"
                    onClick={() => {
                      setQuickActionsOpen(false);
                      openPlansInspectorView();
                    }}
                  >
                    <ShoppingBag size={16} aria-hidden="true" />
                    <span>Compare Plans ($6–$20)</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="ws-popover-item"
                    onClick={() => {
                      setQuickActionsOpen(false);
                      handleRunCommandTarget("connect");
                    }}
                  >
                    <Smartphone size={16} aria-hidden="true" />
                    <span>Connect Purchased Plan</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="ws-popover-item"
                    onClick={() => {
                      setQuickActionsOpen(false);
                      handleRunCommandTarget("billing");
                    }}
                  >
                    <CreditCard size={16} aria-hidden="true" />
                    <span>Billing &amp; Receipts</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="ws-popover-item"
                    onClick={() => {
                      setQuickActionsOpen(false);
                      handleRunCommandTarget("tools");
                    }}
                  >
                    <Code2 size={16} aria-hidden="true" />
                    <span>API / MCP / Webhooks</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="ws-popover-item"
                    onClick={() => {
                      setQuickActionsOpen(false);
                      handleRunCommandTarget("support");
                    }}
                  >
                    <HelpCircle size={16} aria-hidden="true" />
                    <span>Support</span>
                  </button>
                </>
              )}
            </div>
          ) : null}

          {/* Secret-Guard Shield Popover (replaces static 2-line footnote while keeping red paste alert!) */}
          {secretShieldOpen && !composerHidden ? (
            <div ref={secretShieldRef} className="ws-popover ws-shield-popover" role="note">
              <div className="ws-row-start">
                <ShieldCheck size={15} aria-hidden="true" />
                <strong>{strings.securityNoticeLabel}</strong>
              </div>
              <small>{strings.securityNoticeBody}</small>
            </div>
          ) : null}

          {composerSecretWarn ? (
            <div className="ws-error-box" role="alert">
              {composerSecretWarn}
            </div>
          ) : null}

          {isCompactIdle ? (
            /* Mobile / Tablet / Short Viewport Compact Single-Line Trigger Bar (44px-48px) */
            <div className="ws-composer ws-composer-compact-bar">
              <button
                ref={quickActionsTriggerRef}
                type="button"
                className="ws-icon-btn ws-compose-icon-btn"
                aria-label={strings.quickActionsLabel}
                aria-haspopup="menu"
                aria-expanded={quickActionsOpen}
                tabIndex={composerHidden ? -1 : 0}
                onClick={() => {
                  setQuickMenuOpen(false);
                  setSecretShieldOpen(false);
                  setQuickActionsOpen((v) => !v);
                }}
              >
                <Plus size={18} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="ws-compose-trigger"
                tabIndex={composerHidden ? -1 : 0}
                onClick={() => expandComposer(true)}
              >
                {isSupportThread ? `Reply to ${activeThread?.title || "Support"}…` : strings.composerCompactPlaceholder}
              </button>
              <button
                type="button"
                className="ws-send-btn ws-send-compact"
                aria-label={strings.askFabLabel}
                tabIndex={composerHidden ? -1 : 0}
                onClick={() => expandComposer(true)}
              >
                <ArrowUp size={17} aria-hidden="true" />
              </button>
            </div>
          ) : (
            <form
              className={`ws-composer${composerDragOver ? " drag-over" : ""}${
                !isMultilineComposer ? " ws-composer-single" : " ws-composer-expanded"
              }`}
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

              {!isMultilineComposer ? (
                /* Desktop Sleek Single-Row Idle Bar (~50px tall) */
                <div className="ws-compose-single-row">
                  <button
                    ref={quickActionsTriggerRef}
                    type="button"
                    className="ws-icon-btn ws-compose-icon-btn"
                    aria-label={strings.quickActionsLabel}
                    aria-haspopup="menu"
                    aria-expanded={quickActionsOpen}
                    tabIndex={composerHidden ? -1 : 0}
                    onClick={() => {
                      setQuickMenuOpen(false);
                      setSecretShieldOpen(false);
                      setQuickActionsOpen((v) => !v);
                    }}
                  >
                    <Plus size={18} aria-hidden="true" />
                  </button>

                  <textarea
                    ref={composerInputRef}
                    rows={1}
                    aria-label={isSupportThread ? "Reply to support ticket" : "Message GOOtester"}
                    placeholder={isSupportThread ? strings.composerSupportPlaceholder : strings.composerPlaceholder}
                    value={composerText}
                    tabIndex={composerHidden ? -1 : 0}
                    onFocus={() => setComposerFocused(true)}
                    onBlur={() => setComposerFocused(false)}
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

                  <button
                    type="button"
                    className="ws-icon-btn ws-compose-icon-btn"
                    aria-label={strings.securityNoticeLabel}
                    aria-expanded={secretShieldOpen}
                    title={strings.securityNoticeLabel}
                    tabIndex={composerHidden ? -1 : 0}
                    onClick={() => {
                      setQuickActionsOpen(false);
                      setSecretShieldOpen((v) => !v);
                    }}
                  >
                    <ShieldCheck size={16} aria-hidden="true" />
                  </button>

                  <button
                    type="button"
                    className="ws-icon-btn ws-compose-icon-btn"
                    aria-label={strings.hideChatBar}
                    title={`${strings.hideChatBar} (Ctrl/Cmd+.)`}
                    tabIndex={composerHidden ? -1 : 0}
                    onClick={toggleFocusMode}
                  >
                    <EyeOff size={16} aria-hidden="true" />
                  </button>

                  <button
                    type="submit"
                    className="ws-send-btn ws-send-compact"
                    aria-label={strings.sendMessage}
                    tabIndex={composerHidden ? -1 : 0}
                    disabled={!composerText.trim()}
                  >
                    <ArrowUp size={17} aria-hidden="true" />
                  </button>
                </div>
              ) : (
                /* Expanded Mobile / Multiline Desktop Composer */
                <>
                  <textarea
                    ref={composerInputRef}
                    rows={2}
                    aria-label={isSupportThread ? "Reply to support ticket" : "Message GOOtester"}
                    placeholder={isSupportThread ? strings.composerSupportPlaceholder : strings.composerPlaceholder}
                    value={composerText}
                    tabIndex={composerHidden ? -1 : 0}
                    onFocus={() => setComposerFocused(true)}
                    onBlur={() => setComposerFocused(false)}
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
                      ref={quickActionsTriggerRef}
                      type="button"
                      className="ws-icon-btn ws-compose-icon-btn"
                      aria-label={strings.quickActionsLabel}
                      aria-haspopup="menu"
                      aria-expanded={quickActionsOpen}
                      tabIndex={composerHidden ? -1 : 0}
                      onClick={() => {
                        setQuickMenuOpen(false);
                        setSecretShieldOpen(false);
                        setQuickActionsOpen((v) => !v);
                      }}
                    >
                      <Plus size={18} aria-hidden="true" />
                    </button>

                    <button
                      type="button"
                      className="ws-icon-btn ws-compose-icon-btn"
                      aria-label={strings.securityNoticeLabel}
                      aria-expanded={secretShieldOpen}
                      title={strings.securityNoticeLabel}
                      tabIndex={composerHidden ? -1 : 0}
                      onClick={() => {
                        setQuickActionsOpen(false);
                        setSecretShieldOpen((v) => !v);
                      }}
                    >
                      <ShieldCheck size={16} aria-hidden="true" />
                    </button>

                    <span className="ws-hint">{strings.composerHint}</span>

                    <div className="ws-compose-tools-right">
                      {isCompactViewport ? (
                        <button
                          type="button"
                          className="ws-icon-btn ws-compose-icon-btn"
                          aria-label={strings.collapseComposer}
                          title={strings.collapseComposer}
                          tabIndex={composerHidden ? -1 : 0}
                          onClick={collapseComposer}
                        >
                          <ChevronDown size={18} aria-hidden="true" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="ws-icon-btn ws-compose-icon-btn"
                          aria-label={strings.hideChatBar}
                          title={`${strings.hideChatBar} (Ctrl/Cmd+.)`}
                          tabIndex={composerHidden ? -1 : 0}
                          onClick={toggleFocusMode}
                        >
                          <EyeOff size={16} aria-hidden="true" />
                        </button>
                      )}

                      <button
                        type="submit"
                        className="ws-send-btn ws-send-compact"
                        aria-label={strings.sendMessage}
                        tabIndex={composerHidden ? -1 : 0}
                        disabled={!composerText.trim()}
                      >
                        <ArrowUp size={17} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </>
              )}
            </form>
          )}
        </div>

        {/* Mobile Bottom Tab Bar — 4 Crisp Customer Jobs: Workspace · My Apps · Plans · Hub */}
        <nav className="ws-tabs" aria-label="Mobile workspace navigation">
          <button
            type="button"
            className={`ws-tab-btn${!inspector.open ? " active" : ""}`}
            onClick={() => setInspector((p) => ({ ...p, open: false }))}
          >
            <MessageSquare size={18} aria-hidden="true" />
            <span>{strings.navWorkspace}</span>
          </button>
          <button
            type="button"
            className={`ws-tab-btn${inspector.open && inspector.tab === "apps" ? " active" : ""}`}
            onClick={() => handleRunCommandTarget("apps")}
          >
            <span className="ws-tab-icon-wrap" aria-hidden="true">
              <LayoutGrid size={18} />
              {totalCampaignCount > 0 ? <span className="ws-tab-badge">{totalCampaignCount}</span> : null}
            </span>
            <span>{strings.navMyApps}</span>
          </button>
          <button
            type="button"
            className={`ws-tab-btn${
              inspector.open && (inspector.tab === "plan_compare" || inspector.tab === "owned_plans") ? " active" : ""
            }`}
            onClick={() => openPlansInspectorView()}
          >
            <ShoppingBag size={18} aria-hidden="true" />
            <span>{strings.navPlans}</span>
          </button>
          <button
            type="button"
            className={`ws-tab-btn${
              inspector.open &&
              ["overview", "billing", "order_detail", "tools", "support_inbox", "settings"].includes(inspector.tab)
                ? " active"
                : ""
            }`}
            onClick={() => setInspector({ open: true, tab: "overview" })}
          >
            <SlidersHorizontal size={18} aria-hidden="true" />
            <span>{strings.navHub}</span>
          </button>
        </nav>
      </main>

      {/* 4. OPTIONAL CONTEXT INSPECTOR (min(420px,34vw) >=1280px, 344px 1200..1279px, bottom sheet <=767px) */}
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
            onToast={showToast}
            onChangeLocale={handleChangeLocale}
          />
        ) : null}
      </aside>

      {/* Lightweight CSP-safe Polite Toast Pill (mounted strictly while active so idle workspace keeps 1 polite live region per V13-191) */}
      {toastMessage ? (
        <div className="ws-toast-region" role="status" aria-live="polite" aria-atomic="true">
          <div className="ws-toast-pill">{toastMessage}</div>
        </div>
      ) : null}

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
