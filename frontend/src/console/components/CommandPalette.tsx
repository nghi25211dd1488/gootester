import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Check,
  Copy,
  CreditCard,
  HelpCircle,
  LayoutGrid,
  Moon,
  Plus,
  Search,
  Settings,
  Smartphone,
  Sun,
  Terminal,
  X
} from "lucide-react";
import { useConsoleAuth } from "../lib/auth";
import { getPlainAppStatus } from "../lib/format";
import type { OverviewAppSummary } from "../lib/types";
import { useToast } from "./Primitives";

export interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  apps: OverviewAppSummary[];
}

interface CommandItem {
  id: string;
  group: "Apps" | "Navigate" | "Quick Actions";
  title: string;
  subtitle: string;
  keywords: string;
  icon: React.ReactNode;
  run: () => void | Promise<void>;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({ open, onClose, apps }) => {
  const navigate = useNavigate();
  const { defaultGoogleGroup, theme, toggleTheme } = useConsoleAuth();
  const { pushToast } = useToast();
  const titleId = useId();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [query, setQuery] = useState("");
  const [activeIdx, setActiveIdx] = useState(0);
  const [copiedGroup, setCopiedGroup] = useState(false);

  useEffect(() => {
    if (!open) {
      setQuery("");
      setActiveIdx(0);
      return;
    }
    const frame = window.requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [open]);

  const items = useMemo<CommandItem[]>(() => {
    const list: CommandItem[] = [];

    for (const app of apps) {
      const status = getPlainAppStatus(app.service_state, app.setup_state);
      const cid = encodeURIComponent(app.campaign_id);
      list.push({
        id: `app-${app.campaign_id}`,
        group: "Apps",
        title: app.name,
        subtitle: `${app.package_id} · ${status.label}`,
        keywords: `${app.name} ${app.package_id} overview`,
        icon: <Smartphone size={15} aria-hidden="true" />,
        run: () => {
          navigate(`/app/campaigns/${cid}`);
          onClose();
        }
      });
      list.push({
        id: `app-qa-${app.campaign_id}`,
        group: "Apps",
        title: `${app.name} — Testers & QA`,
        subtitle: `${app.package_id} · Human testers & device screenshots`,
        keywords: `${app.name} ${app.package_id} qa testers screenshots feedback`,
        icon: <Smartphone size={15} aria-hidden="true" />,
        run: () => {
          navigate(`/app/campaigns/${cid}?tab=qa`);
          onClose();
        }
      });
      list.push({
        id: `app-prod-${app.campaign_id}`,
        group: "Apps",
        title: `${app.name} — Production Kit`,
        subtitle: `${app.package_id} · Questionnaire & proof link`,
        keywords: `${app.name} ${app.package_id} production kit export proof`,
        icon: <Smartphone size={15} aria-hidden="true" />,
        run: () => {
          navigate(`/app/campaigns/${cid}?tab=production`);
          onClose();
        }
      });
    }

    list.push(
      {
        id: "nav-apps",
        group: "Navigate",
        title: "My Apps",
        subtitle: "Portfolio overview and live testing status",
        keywords: "home portfolio dashboard apps",
        icon: <LayoutGrid size={15} aria-hidden="true" />,
        run: () => {
          navigate("/app");
          onClose();
        }
      },
      {
        id: "nav-start",
        group: "Navigate",
        title: "Start New App / Buy Plan",
        subtitle: "Choose Basic, Standard, Premium, or Multi-App Bundles",
        keywords: "new app plan checkout bundles pricing",
        icon: <Plus size={15} aria-hidden="true" />,
        run: () => {
          navigate("/app/start");
          onClose();
        }
      },
      {
        id: "nav-tools",
        group: "Navigate",
        title: "Dev Tools — APK 2026 Scanner & CI/CD",
        subtitle: "Local zero-upload policy pre-flight scan and GitHub Actions YAML",
        keywords: "apk aab policy scan api 36 16kb cicd github actions gradle mcp",
        icon: <Terminal size={15} aria-hidden="true" />,
        run: () => {
          navigate("/app/tools");
          onClose();
        }
      },
      {
        id: "nav-billing",
        group: "Navigate",
        title: "Billing, Credit Wallet & Refer-a-Dev",
        subtitle: "Unused ready plans, bundle slots, wallet credits, receipts",
        keywords: "billing orders wallet referral credits refund",
        icon: <CreditCard size={15} aria-hidden="true" />,
        run: () => {
          navigate("/app/billing");
          onClose();
        }
      },
      {
        id: "nav-support",
        group: "Navigate",
        title: "Support",
        subtitle: "Ask a question about Play Console setup or billing",
        keywords: "support help ticket message",
        icon: <HelpCircle size={15} aria-hidden="true" />,
        run: () => {
          navigate("/app/support");
          onClose();
        }
      },
      {
        id: "nav-settings",
        group: "Navigate",
        title: "Settings & Scoped API Keys",
        subtitle: "Developer profile, API keys, webhooks, MCP endpoint",
        keywords: "settings profile api keys webhooks mcp security",
        icon: <Settings size={15} aria-hidden="true" />,
        run: () => {
          navigate("/app/settings?tab=api");
          onClose();
        }
      }
    );

    if (defaultGoogleGroup) {
      list.push({
        id: "act-copy-group",
        group: "Quick Actions",
        title: "Copy Testing Google Group",
        subtitle: defaultGoogleGroup,
        keywords: "copy google group testers closed track",
        icon: copiedGroup ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />,
        run: async () => {
          try {
            await navigator.clipboard.writeText(defaultGoogleGroup);
            setCopiedGroup(true);
            pushToast({ title: "Google Group address copied", description: defaultGoogleGroup, tone: "success" });
            window.setTimeout(() => setCopiedGroup(false), 1500);
          } catch {
            pushToast({ title: "Copy failed", description: "Copy the group address from Play Setup.", tone: "danger" });
          }
          onClose();
        }
      });
    }

    list.push({
      id: "act-theme",
      group: "Quick Actions",
      title: theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode",
      subtitle: "Update console appearance for this session",
      keywords: "theme dark light appearance mode",
      icon: theme === "dark" ? <Sun size={15} aria-hidden="true" /> : <Moon size={15} aria-hidden="true" />,
      run: () => {
        toggleTheme();
        onClose();
      }
    });

    return list;
  }, [apps, copiedGroup, defaultGoogleGroup, navigate, onClose, pushToast, theme, toggleTheme]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q) ||
        item.keywords.toLowerCase().includes(q)
    );
  }, [items, query]);

  useEffect(() => {
    setActiveIdx(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        ev.preventDefault();
        onClose();
      } else if (ev.key === "ArrowDown") {
        ev.preventDefault();
        setActiveIdx((idx) => (filtered.length === 0 ? 0 : (idx + 1) % filtered.length));
      } else if (ev.key === "ArrowUp") {
        ev.preventDefault();
        setActiveIdx((idx) => (filtered.length === 0 ? 0 : (idx - 1 + filtered.length) % filtered.length));
      } else if (ev.key === "Enter") {
        const selected = filtered[activeIdx];
        if (selected) {
          ev.preventDefault();
          void selected.run();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activeIdx, filtered, onClose, open]);

  if (!open) return null;

  return (
    <div
      className="c-overlay"
      onClick={(ev) => {
        if (ev.target === ev.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="c-modal c-cmdk-modal"
      >
        <div className="c-cmdk-head">
          <h2 id={titleId} className="c-sr-only">
            Quick Command Palette
          </h2>
          <Search size={16} className="c-cmdk-search-icon" aria-hidden="true" />
          <input
            ref={inputRef}
            type="search"
            className="c-cmdk-input"
            aria-label="Search apps, tabs, or actions"
            placeholder="Jump to app, APK scanner, Billing, or toggle theme..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <button
            type="button"
            className="c-icon-btn"
            aria-label="Close command palette"
            onClick={onClose}
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>

        <div className="c-cmdk-list" role="listbox" aria-label="Command results">
          {filtered.length === 0 ? (
            <div className="c-cmdk-empty">No matching apps or actions found.</div>
          ) : (
            filtered.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                role="option"
                aria-selected={idx === activeIdx}
                className="c-cmdk-item"
                data-active={idx === activeIdx}
                onMouseEnter={() => setActiveIdx(idx)}
                onClick={() => void item.run()}
              >
                <span className="c-cmdk-item-icon">{item.icon}</span>
                <span className="c-cmdk-item-copy">
                  <span className="c-cmdk-item-title">{item.title}</span>
                  <span className="c-cmdk-item-sub">{item.subtitle}</span>
                </span>
                <span className="c-cmdk-item-group">{item.group}</span>
              </button>
            ))
          )}
        </div>

        <div className="c-cmdk-foot" aria-hidden="true">
          <span>↑↓ to navigate</span>
          <span>↵ to open</span>
          <span>Esc to close</span>
        </div>
      </div>
    </div>
  );
};
