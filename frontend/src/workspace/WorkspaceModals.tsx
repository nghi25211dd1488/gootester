/**
 * GOOtester V13 — Accessible Workspace Modals & Dedicated Secure Dialogs
 * ----------------------------------------------------------------------
 * - Command Palette (S25, M15): Cmd/Ctrl+K, debounced W14 search + local EN/VI/JA commands,
 *   ArrowUp/ArrowDown without mutation, Escape + focus restoration (V13-184..185).
 * - Workspace Tools & Attachment Purpose Picker (S23, S30, M04).
 * - Play Console Auto-Sync Dedicated Secure Form (S11): strictly outside chat transcript,
 *   ephemeral state cleared on close/submit/unmount/logout, zero draft/chat persistence (V13-031..033).
 * - Authorized Evidence Lightbox (S15): revocable ObjectURL + 403/404 revoked fallback (V13-147, V13-155).
 * - One-Time Secret Reveal Modal (S24): raw API key / webhook secret shown once outside chat (V13-170).
 * - Session Expired Recovery Modal (S28): preserves safe local path only (V13-142, V13-148).
 */
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Code2,
  Copy,
  CreditCard,
  FileText,
  HelpCircle,
  Image as ImageIcon,
  KeyRound,
  Lock,
  Settings,
  ShieldCheck,
  Smartphone,
  Upload,
  X
} from "lucide-react";
import { apiClient } from "../api/client";
import { ApiClientError } from "../api/types";
import { WORKSPACE_COMMANDS, type LocalCommandItem, type WorkspaceStrings } from "./i18n";
import { useMotion } from "./motion";
import {
  registerWorkspacePurgeHandler,
  revokeWorkspaceObjectUrl,
  trackWorkspaceObjectUrl
} from "./security";
import type { WorkspaceSearchResponse } from "./types";

function useFocusRestore(open: boolean, triggerRef?: React.RefObject<HTMLElement | null>) {
  const prevActiveRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (open) {
      prevActiveRef.current =
        (triggerRef?.current as HTMLElement | null) ||
        (typeof document !== "undefined" ? (document.activeElement as HTMLElement | null) : null);
      return;
    }
    const target = prevActiveRef.current;
    if (target && typeof target.focus === "function" && document.contains(target)) {
      target.focus();
      prevActiveRef.current = null;
    }
  }, [open, triggerRef]);
}

// ============================================================================
// 1. Command Palette & Workspace Search (S25 / M15)
// ============================================================================

export interface CommandPaletteModalProps {
  open: boolean;
  onClose: () => void;
  onExecuteCommand: (cmd: LocalCommandItem) => void;
  onSelectThread: (threadId: string) => void;
  onSelectOrder: (orderId: string) => void;
  onSelectCampaign: (campaignId: string) => void;
  triggerRef?: React.RefObject<HTMLElement | null>;
}

interface PaletteEntry {
  key: string;
  title: string;
  subtitle: string;
  badge: string;
  run: () => void;
}

export const CommandPaletteModal: React.FC<CommandPaletteModalProps> = ({
  open,
  onClose,
  onExecuteCommand,
  onSelectThread,
  onSelectOrder,
  onSelectCampaign,
  triggerRef
}) => {
  const { animateDialogEnter } = useMotion();
  const panelRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const [query, setQuery] = useState("");
  const [highlightIdx, setHighlightIdx] = useState(0);
  const [searching, setSearching] = useState(false);
  const [remoteResults, setRemoteResults] = useState<WorkspaceSearchResponse["results"] | null>(null);

  useFocusRestore(open, triggerRef);

  useEffect(() => {
    if (!open) {
      setQuery("");
      setRemoteResults(null);
      setHighlightIdx(0);
      return;
    }
    animateDialogEnter(panelRef.current);
    // Focus synchronously on open — never blocked by animation (M15, V13-184)
    inputRef.current?.focus();
  }, [open, animateDialogEnter]);

  // Debounced server tenant-scoped search W14 (180ms)
  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setRemoteResults(null);
      setSearching(false);
      return;
    }
    const ctrl = new AbortController();
    setSearching(true);
    const timer = window.setTimeout(() => {
      void apiClient
        .searchWorkspace({ q: trimmed, limit: 8 }, ctrl.signal)
        .then((res) => {
          if (!ctrl.signal.aborted) {
            setRemoteResults(res.results);
          }
        })
        .catch(() => {
          // Deterministic local commands stay 100% usable if search API fails (S25)
          if (!ctrl.signal.aborted) {
            setRemoteResults(null);
          }
        })
        .finally(() => {
          if (!ctrl.signal.aborted) setSearching(false);
        });
    }, 180);

    return () => {
      window.clearTimeout(timer);
      ctrl.abort();
    };
  }, [open, query]);

  const entries = useMemo<PaletteEntry[]>(() => {
    const q = query.trim().toLowerCase();
    const out: PaletteEntry[] = [];

    for (const cmd of WORKSPACE_COMMANDS) {
      const matches =
        !q ||
        cmd.command.includes(q) ||
        cmd.label.toLowerCase().includes(q) ||
        cmd.description.toLowerCase().includes(q) ||
        cmd.aliases.some((a) => a.toLowerCase().includes(q));
      if (matches) {
        out.push({
          key: cmd.id,
          title: cmd.label,
          subtitle: `${cmd.command} · ${cmd.description}`,
          badge: "Command",
          run: () => {
            onClose();
            onExecuteCommand(cmd);
          }
        });
      }
    }

    if (remoteResults) {
      for (const c of remoteResults.campaigns) {
        out.push({
          key: `cmp_${c.id}`,
          title: c.app_name || c.app_package,
          subtitle: c.app_package,
          badge: "App",
          run: () => {
            onClose();
            onSelectCampaign(c.id);
          }
        });
      }
      for (const t of remoteResults.threads) {
        out.push({
          key: `thr_${t.id}`,
          title: t.title,
          subtitle: t.subtitle || t.status_label,
          badge: "Thread",
          run: () => {
            onClose();
            onSelectThread(t.id);
          }
        });
      }
      for (const o of remoteResults.orders) {
        out.push({
          key: `ord_${o.id}`,
          title: `Order ${o.id}`,
          subtitle: `${o.plan_tier} · ${o.lifecycle_state}`,
          badge: "Order",
          run: () => {
            onClose();
            onSelectOrder(o.id);
          }
        });
      }
      for (const m of remoteResults.messages) {
        out.push({
          key: `msg_${m.id}`,
          title: m.snippet.slice(0, 72),
          subtitle: `Message #${m.seq}`,
          badge: "Message",
          run: () => {
            onClose();
            onSelectThread(m.thread_id);
          }
        });
      }
    }

    return out;
  }, [query, remoteResults, onClose, onExecuteCommand, onSelectCampaign, onSelectThread, onSelectOrder]);

  useEffect(() => {
    setHighlightIdx(0);
  }, [query, entries.length]);

  if (!open) return null;

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlightIdx((prev) => (entries.length > 0 ? (prev + 1) % entries.length : 0));
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlightIdx((prev) => (entries.length > 0 ? (prev - 1 + entries.length) % entries.length : 0));
      return;
    }
    if (e.key === "Enter") {
      const selected = entries[highlightIdx];
      if (selected) {
        e.preventDefault();
        selected.run();
      }
    }
  };

  return (
    <div
      className="ws-modal-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        className="ws-modal-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ws-palette-title"
        data-screen="S25"
        onKeyDown={handleKeyDown}
      >
        <div className="ws-dialog-head">
          <h2 id="ws-palette-title">Search commands &amp; workspace</h2>
          <button type="button" className="ws-icon-btn" aria-label="Close command palette" onClick={onClose}>
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        <label className="ws-field" htmlFor="ws-palette-input">
          <span className="ws-sr-only">Search commands, apps, orders, or threads</span>
          <input
            ref={inputRef}
            id="ws-palette-input"
            type="text"
            role="combobox"
            aria-expanded="true"
            aria-controls="ws-palette-listbox"
            aria-activedescendant={entries[highlightIdx] ? `ws-pal-${entries[highlightIdx]!.key}` : undefined}
            placeholder="Type /plan, /status, app package, or order ID…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>

        {searching ? <small>Searching your workspace…</small> : null}

        <div id="ws-palette-listbox" role="listbox" className="ws-palette-list" aria-label="Search results">
          {entries.length === 0 ? (
            <div className="ws-card">
              <p>No matches found. Try /plan, /connect, /status, /billing, or /support.</p>
            </div>
          ) : (
            entries.slice(0, 12).map((item, idx) => (
              <button
                key={item.key}
                id={`ws-pal-${item.key}`}
                type="button"
                role="option"
                aria-selected={idx === highlightIdx}
                className={`ws-palette-item${idx === highlightIdx ? " highlighted" : ""}`}
                onMouseEnter={() => setHighlightIdx(idx)}
                onClick={item.run}
              >
                <div className="ws-item-meta">
                  <strong>{item.title}</strong>
                  <small>{item.subtitle}</small>
                </div>
                <span className="ws-badge neutral">{item.badge}</span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// 2. Workspace Tools & Attachment Purpose Picker Dialog (S23, S30, M04)
// ============================================================================

export const ToolsPickerModal: React.FC<{
  open: boolean;
  mode: "tools" | "attachments";
  hasActiveCampaign: boolean;
  onClose: () => void;
  onPickTool: (
    tool: "plans" | "connect" | "upload" | "results" | "gallery" | "billing" | "tools" | "support" | "settings"
  ) => void;
  triggerRef?: React.RefObject<HTMLElement | null>;
}> = ({ open, mode, hasActiveCampaign, onClose, onPickTool, triggerRef }) => {
  const { animateDialogEnter } = useMotion();
  const panelRef = useRef<HTMLDivElement | null>(null);
  useFocusRestore(open, triggerRef);

  useEffect(() => {
    if (open) animateDialogEnter(panelRef.current);
  }, [open, animateDialogEnter]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const tiles: Array<{
    key: "plans" | "connect" | "upload" | "results" | "gallery" | "billing" | "tools" | "support" | "settings";
    label: string;
    icon: React.ReactNode;
  }> = [
    { key: "plans", label: "Buy a plan", icon: <CreditCard size={22} aria-hidden="true" /> },
    { key: "connect", label: "Connect app", icon: <Smartphone size={22} aria-hidden="true" /> },
    { key: "upload", label: "Upload APK", icon: <Upload size={22} aria-hidden="true" /> },
    { key: "results", label: "QA results", icon: <FileText size={22} aria-hidden="true" /> },
    { key: "gallery", label: "Evidence", icon: <ImageIcon size={22} aria-hidden="true" /> },
    { key: "billing", label: "Billing", icon: <CreditCard size={22} aria-hidden="true" /> },
    { key: "tools", label: "API & CI", icon: <Code2 size={22} aria-hidden="true" /> },
    { key: "support", label: "Support", icon: <HelpCircle size={22} aria-hidden="true" /> },
    { key: "settings", label: "Settings", icon: <Settings size={22} aria-hidden="true" /> }
  ];

  return (
    <div
      className="ws-modal-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        className="ws-modal-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ws-tools-modal-title"
        data-screen="S30"
      >
        <div className="ws-dialog-head">
          <h2 id="ws-tools-modal-title">
            {mode === "attachments" ? "Choose attachment purpose" : "Workspace tools"}
          </h2>
          <button type="button" className="ws-icon-btn" aria-label="Close" onClick={onClose}>
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        {mode === "attachments" ? (
          <div className="ws-stack">
            <p>
              Chat does not store arbitrary files or private credentials. Choose the authorized purpose for your file:
            </p>
            <button
              type="button"
              className="ws-btn-primary"
              disabled={!hasActiveCampaign}
              onClick={() => {
                onClose();
                onPickTool("upload");
              }}
            >
              <Upload size={16} aria-hidden="true" />
              <span>
                {hasActiveCampaign
                  ? "Upload Android release (.apk) for supplemental QA"
                  : "Upload APK (connect an app first)"}
              </span>
            </button>
            <button
              type="button"
              className="ws-btn-secondary"
              onClick={() => {
                onClose();
                onPickTool("connect");
              }}
            >
              <Smartphone size={16} aria-hidden="true" />
              <span>Preview local .apk / Gradle config to connect an app</span>
            </button>
            <small>
              Service Account JSON, keystores, and private keys are never accepted here. Use Play Setup → Auto-Sync
              securely.
            </small>
          </div>
        ) : (
          <div className="ws-tools-grid">
            {tiles.map((t) => (
              <button
                key={t.key}
                type="button"
                className="ws-tooltile"
                onClick={() => {
                  onClose();
                  onPickTool(t.key);
                }}
              >
                {t.icon}
                <span>{t.label}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

// ============================================================================
// 3. Dedicated Secure Play Console Auto-Sync Form (S11 — OUTSIDE chat transcript)
// ============================================================================

export const PlayAutoSyncSecureModal: React.FC<{
  open: boolean;
  campaignId: string | null;
  appLabel?: string;
  onClose: () => void;
  onSuccess: (summary: { track: string; google_group: string; latest_version_name: string | null }) => void;
}> = ({ open, campaignId, appLabel, onClose, onSuccess }) => {
  const { animateDialogEnter } = useMotion();
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [serviceAccountJson, setServiceAccountJson] = useState("");
  const [track, setTrack] = useState("alpha");
  const [consentChecked, setConsentChecked] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Immediately wipe ephemeral credential buffer on close, unmount, or logout (V13-031..033)
  useEffect(() => {
    if (!open) {
      setServiceAccountJson("");
      setConsentChecked(false);
      setErrorMsg(null);
      return;
    }
    animateDialogEnter(panelRef.current);
    const unreg = registerWorkspacePurgeHandler(() => {
      setServiceAccountJson("");
      setConsentChecked(false);
    });
    return () => {
      unreg();
      setServiceAccountJson("");
      setConsentChecked(false);
    };
  }, [open, animateDialogEnter]);

  if (!open || !campaignId) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!consentChecked) {
      setErrorMsg("Confirm explicit authorization before running Google Play Auto-Sync.");
      return;
    }
    const raw = serviceAccountJson.trim();
    if (!raw.startsWith("{")) {
      setErrorMsg("Paste the complete Google Play Service Account JSON object.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiClient.playAutoSyncCampaign(campaignId, {
        service_account_json: raw,
        track: track.trim() || "alpha"
      });
      // Immediately scrub memory buffer before notifying parent
      setServiceAccountJson("");
      setConsentChecked(false);
      onSuccess({
        track: res.track,
        google_group: res.google_group,
        latest_version_name: res.latest_version_name
      });
      onClose();
    } catch (err) {
      setServiceAccountJson("");
      if (err instanceof ApiClientError) {
        setErrorMsg(`${err.message} (${err.requestId})`);
      } else {
        setErrorMsg("Auto-sync could not complete. Use manual Play Console setup instead.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="ws-modal-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <div
        ref={panelRef}
        className="ws-modal-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ws-autosync-title"
        data-screen="S11"
      >
        <div className="ws-dialog-head">
          <div className="ws-row-start">
            <Lock size={18} aria-hidden="true" />
            <h2 id="ws-autosync-title">Secure Play Console Auto-Sync</h2>
          </div>
          <button type="button" className="ws-icon-btn" aria-label="Close secure form" onClick={onClose}>
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        <div className="ws-notice">
          <strong>Zero credential retention:</strong> This dedicated form lives outside chat history. Your Service
          Account JSON is held in memory only for this single Google Play Developer API v3 (<code>androidpublisher</code>)
          request, is never stored in chat, drafts, D1, R2, or logs, and is cleared immediately on submit or close.
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} autoComplete="off" className="ws-stack">
          {appLabel ? <small>Target app: {appLabel}</small> : null}

          <label className="ws-field" htmlFor="ws-autosync-track">
            Closed testing track name
            <input
              id="ws-autosync-track"
              type="text"
              autoComplete="off"
              value={track}
              onChange={(e) => setTrack(e.target.value)}
            />
          </label>

          <label className="ws-field" htmlFor="ws-autosync-json">
            Google Play Service Account JSON (ephemeral)
            <textarea
              id="ws-autosync-json"
              rows={5}
              autoComplete="off"
              spellCheck={false}
              placeholder='{"type":"service_account", ...}'
              value={serviceAccountJson}
              onChange={(e) => setServiceAccountJson(e.target.value)}
            />
          </label>

          <label className="ws-check" htmlFor="ws-autosync-consent">
            <input
              id="ws-autosync-consent"
              type="checkbox"
              checked={consentChecked}
              onChange={(e) => setConsentChecked(e.target.checked)}
            />
            <span>
              I authorize GOOtester to merge <code>gootester-community@googlegroups.com</code> into the selected Google Play Closed
              Testing track while preserving my existing tester groups.
            </span>
          </label>

          {errorMsg ? (
            <div className="ws-error-box" role="alert">
              {errorMsg}
            </div>
          ) : null}

          <div className="ws-row-start">
            <button type="submit" className="ws-btn-primary" disabled={submitting || !consentChecked || !serviceAccountJson.trim()}>
              <ShieldCheck size={16} aria-hidden="true" />
              <span>{submitting ? "Syncing Play Console…" : "Confirm authorized sync"}</span>
            </button>
            <button type="button" className="ws-btn-secondary" disabled={submitting} onClick={onClose}>
              Use manual setup instead
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// ============================================================================
// 4. Evidence Gallery Lightbox (S15 — authorized blob fetch + ObjectURL revoke)
// ============================================================================

export const EvidenceLightboxModal: React.FC<{
  open: boolean;
  artifactId: string | null;
  caseId?: string | null;
  sha256?: string | null;
  onClose: () => void;
  onPrev?: () => void;
  onNext?: () => void;
}> = ({ open, artifactId, caseId, sha256, onClose, onPrev, onNext }) => {
  const { animateDialogEnter } = useMotion();
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !artifactId) {
      return;
    }
    animateDialogEnter(panelRef.current);
    const ctrl = new AbortController();
    let createdUrl: string | null = null;
    setLoading(true);
    setErrorMsg(null);
    setObjectUrl(null);

    void apiClient
      .fetchArtifactBlob(artifactId, ctrl.signal)
      .then((blob) => {
        if (ctrl.signal.aborted) return;
        createdUrl = trackWorkspaceObjectUrl(blob);
        setObjectUrl(createdUrl);
      })
      .catch((err) => {
        if (ctrl.signal.aborted) return;
        if (err instanceof ApiClientError && (err.status === 403 || err.status === 404)) {
          setErrorMsg("Artifact unavailable or access revoked.");
        } else {
          setErrorMsg("Could not load this redacted evidence image right now.");
        }
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setLoading(false);
      });

    return () => {
      ctrl.abort();
      if (createdUrl) {
        revokeWorkspaceObjectUrl(createdUrl);
      }
    };
  }, [open, artifactId, animateDialogEnter]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft" && onPrev) onPrev();
      if (e.key === "ArrowRight" && onNext) onNext();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose, onPrev, onNext]);

  if (!open || !artifactId) return null;

  return (
    <div
      className="ws-modal-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        className="ws-modal-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ws-lightbox-title"
        data-screen="S15"
      >
        <div className="ws-dialog-head">
          <h2 id="ws-lightbox-title">Evidence preview{caseId ? ` · ${caseId}` : ""}</h2>
          <button type="button" className="ws-icon-btn" aria-label="Close lightbox" onClick={onClose}>
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        {loading ? (
          <div className="ws-card">
            <p>Loading authorized redacted screenshot…</p>
          </div>
        ) : errorMsg ? (
          <div className="ws-error-box" role="alert">
            {errorMsg}
          </div>
        ) : objectUrl ? (
          <img
            className="ws-lightbox-img"
            src={objectUrl}
            alt={`Authorized redacted QA screenshot ${caseId || artifactId}`}
          />
        ) : null}

        <div className="ws-row">
          <small className="ws-mono">
            ID: {artifactId}
            {sha256 ? ` · SHA-256: ${sha256.slice(0, 16)}…` : ""}
          </small>
          <div className="ws-row-start">
            {onPrev ? (
              <button type="button" className="ws-btn-secondary ws-btn-sm" aria-label="Previous image" onClick={onPrev}>
                <ChevronLeft size={16} aria-hidden="true" />
              </button>
            ) : null}
            {onNext ? (
              <button type="button" className="ws-btn-secondary ws-btn-sm" aria-label="Next image" onClick={onNext}>
                <ChevronRight size={16} aria-hidden="true" />
              </button>
            ) : null}
            {objectUrl ? (
              <a
                className="ws-btn-secondary ws-btn-sm"
                href={`/api/app/artifacts/${encodeURIComponent(artifactId)}/raw?download=1`}
                download
              >
                Download PNG
              </a>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// 5. One-Time Secret Reveal Modal (S24 / S23 — API key / Webhook secret outside chat)
// ============================================================================

export const OneTimeSecretModal: React.FC<{
  title: string;
  secretValue: string | null;
  onDismiss: () => void;
}> = ({ title, secretValue, onDismiss }) => {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const unreg = registerWorkspacePurgeHandler(() => onDismiss());
    return () => {
      unreg();
    };
  }, [onDismiss]);

  if (!secretValue) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(secretValue);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="ws-modal-backdrop" role="presentation">
      <div className="ws-modal-panel" role="dialog" aria-modal="true" aria-labelledby="ws-secret-title">
        <div className="ws-dialog-head">
          <div className="ws-row-start">
            <KeyRound size={18} aria-hidden="true" />
            <h2 id="ws-secret-title">{title}</h2>
          </div>
          <button type="button" className="ws-icon-btn" aria-label="Dismiss secret" onClick={onDismiss}>
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        <div className="ws-notice">
          <strong>Shown once only:</strong> This secret is never written to chat history, drafts, or browser web
          storage. Save it to your secret manager now.
        </div>

        <pre className="ws-code-block">
          <code>{secretValue}</code>
        </pre>

        <div className="ws-row-start">
          <button type="button" className="ws-btn-primary" onClick={() => void handleCopy()}>
            <Copy size={16} aria-hidden="true" />
            <span>{copied ? "Copied" : "Copy secret"}</span>
          </button>
          <button type="button" className="ws-btn-secondary" onClick={onDismiss}>
            I saved this secret — clear from screen
          </button>
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// 6. Session Expired Recovery Modal (S28)
// ============================================================================

export const SessionExpiredModal: React.FC<{
  open: boolean;
  returnPath: string;
  strings: WorkspaceStrings;
}> = ({ open, returnPath, strings }) => {
  if (!open) return null;
  const safeNext = returnPath.startsWith("/") && !returnPath.startsWith("//") ? returnPath : "/app";
  const loginHref = `/login?next=${encodeURIComponent(safeNext)}`;
  const classicHref = `/login?next=${encodeURIComponent("/app?view=classic")}`;

  return (
    <div className="ws-modal-backdrop" role="presentation">
      <div
        className="ws-modal-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ws-expired-title"
        data-screen="S28"
      >
        <div className="ws-dialog-head">
          <div className="ws-row-start">
            <AlertTriangle size={20} aria-hidden="true" />
            <h2 id="ws-expired-title">{strings.sessionExpiredTitle}</h2>
          </div>
        </div>
        <p>{strings.sessionExpiredBody}</p>
        <div className="ws-row-start">
          <a className="ws-btn-primary" href={loginHref}>
            {strings.signInAgain}
          </a>
          <a className="ws-btn-secondary" href={classicHref}>
            {strings.openClassicView}
          </a>
        </div>
      </div>
    </div>
  );
};
