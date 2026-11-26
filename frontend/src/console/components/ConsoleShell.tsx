import React, { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  ArrowLeft,
  ChevronRight,
  CreditCard,
  ExternalLink,
  HelpCircle,
  LayoutGrid,
  LogOut,
  Menu,
  Moon,
  Plus,
  RefreshCw,
  Settings,
  Shield,
  Sun
} from "lucide-react";
import { useConsoleAuth } from "../lib/auth";
import { getInitials } from "../lib/format";
import { ButtonLink, Drawer, useToast } from "./Primitives";

export interface BreadcrumbItem {
  label: string;
  to?: string;
}

export interface ConsoleShellProps {
  mode?: "standard" | "focus";
  activeStep?: 1 | 2 | 3;
  title?: string;
  breadcrumbs?: BreadcrumbItem[];
  children: React.ReactNode;
}

const NAV_ITEMS = [
  { to: "/app", label: "My Apps", icon: LayoutGrid, exact: true },
  { to: "/app/billing", label: "Billing", icon: CreditCard, exact: false },
  { to: "/app/support", label: "Support", icon: HelpCircle, exact: false },
  { to: "/app/settings", label: "Settings", icon: Settings, exact: false }
] as const;

const FOCUS_STEPS = [
  { num: 1, label: "Plan & Pay" },
  { num: 2, label: "App & Setup" },
  { num: 3, label: "14-Day Testing" }
] as const;

const AccountMenu: React.FC = () => {
  const { user, logout, logoutAll, switchAccount } = useConsoleAuth();
  const { pushToast } = useToast();
  const [open, setOpen] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (ev: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(ev.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const handleAction = async (kind: "switch" | "logout" | "logout_all") => {
    setBusyAction(kind);
    const res =
      kind === "switch" ? await switchAccount() : kind === "logout_all" ? await logoutAll() : await logout();
    if (!res.ok) {
      setBusyAction(null);
      pushToast({ title: "Sign-out failed", description: res.error, tone: "danger" });
    }
  };

  const initials = getInitials(user?.name, user?.email);
  const displayName = user?.name?.trim() || user?.email || "Account";

  return (
    <div className="c-account-wrap" ref={wrapRef}>
      <button
        type="button"
        className="c-account-pill"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Account menu"
        onClick={() => setOpen((v) => !v)}
      >
        <span className="c-avatar" aria-hidden="true">
          {initials}
        </span>
        <span className="c-account-pill-label">{displayName}</span>
      </button>

      {open ? (
        <div className="c-popover" role="menu">
          <div className="c-popover-head">
            <div className="c-popover-name">{user?.name?.trim() || "Developer Account"}</div>
            <div className="c-popover-email">{user?.email || ""}</div>
          </div>

          <Link
            to="/app/settings"
            role="menuitem"
            className="c-menu-item"
            onClick={() => setOpen(false)}
          >
            <Settings size={15} aria-hidden="true" />
            Account &amp; Security
          </Link>

          <button
            type="button"
            role="menuitem"
            className="c-menu-item"
            disabled={busyAction !== null}
            onClick={() => void handleAction("switch")}
          >
            <RefreshCw size={15} aria-hidden="true" />
            {busyAction === "switch" ? "Switching..." : "Switch account"}
          </button>

          <div className="c-menu-sep" />

          <button
            type="button"
            role="menuitem"
            className="c-menu-item"
            disabled={busyAction !== null}
            onClick={() => void handleAction("logout")}
          >
            <LogOut size={15} aria-hidden="true" />
            {busyAction === "logout" ? "Signing out..." : "Sign out"}
          </button>

          <button
            type="button"
            role="menuitem"
            className="c-menu-item c-menu-item-danger"
            disabled={busyAction !== null}
            onClick={() => void handleAction("logout_all")}
          >
            <Shield size={15} aria-hidden="true" />
            {busyAction === "logout_all" ? "Signing out..." : "Sign out all devices"}
          </button>
        </div>
      ) : null}
    </div>
  );
};

const FocusStepper: React.FC<{ activeStep: 1 | 2 | 3; className?: string }> = ({ activeStep, className }) => (
  <ol className={`c-stepper ${className || ""}`} aria-label="Setup steps">
    {FOCUS_STEPS.map((step, idx) => {
      const state = step.num < activeStep ? "done" : step.num === activeStep ? "active" : "upcoming";
      return (
        <React.Fragment key={step.num}>
          <li className="c-step-item" data-state={state} aria-current={state === "active" ? "step" : undefined}>
            <span className="c-step-num">{step.num}</span>
            <span>{step.label}</span>
          </li>
          {idx < FOCUS_STEPS.length - 1 ? <li className="c-step-sep" aria-hidden="true" /> : null}
        </React.Fragment>
      );
    })}
  </ol>
);

export const ConsoleShell: React.FC<ConsoleShellProps> = ({
  mode = "standard",
  activeStep = 1,
  title,
  breadcrumbs,
  children
}) => {
  const { user, isAdmin, theme, toggleTheme, logout, switchAccount } = useConsoleAuth();
  const { pushToast } = useToast();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [drawerBusy, setDrawerBusy] = useState(false);

  const isNavActive = (to: string, exact: boolean): boolean => {
    if (exact) {
      return location.pathname === "/app" || location.pathname === "/app/" || location.pathname.startsWith("/app/campaigns/");
    }
    return location.pathname === to || location.pathname.startsWith(`${to}/`);
  };

  const initials = getInitials(user?.name, user?.email);

  const handleDrawerAuth = async (kind: "switch" | "logout") => {
    setDrawerBusy(true);
    const res = kind === "switch" ? await switchAccount() : await logout();
    if (!res.ok) {
      setDrawerBusy(false);
      pushToast({ title: "Sign-out failed", description: res.error, tone: "danger" });
    }
  };

  if (mode === "focus") {
    return (
      <div className="c-shell">
        <div className="c-main-wrap">
          <header className="c-topbar">
            <div className="c-topbar-left">
              <Link to="/app" className="c-btn c-btn-ghost c-btn-sm">
                <ArrowLeft size={15} aria-hidden="true" />
                My Apps
              </Link>
              <Link to="/app" className="c-brand c-desktop-only">
                <span className="c-brand-mark" aria-hidden="true">
                  GT
                </span>
                <span>GOOtester</span>
              </Link>
            </div>

            <FocusStepper activeStep={activeStep} className="c-stepper-desktop" />

            <div className="c-topbar-right">
              <button
                type="button"
                className="c-icon-btn c-desktop-only"
                aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
                onClick={toggleTheme}
              >
                {theme === "dark" ? <Sun size={15} aria-hidden="true" /> : <Moon size={15} aria-hidden="true" />}
              </button>
              <AccountMenu />
            </div>
          </header>

          <div className="c-stepper-mobile">
            <FocusStepper activeStep={activeStep} />
          </div>

          <main className="c-canvas c-canvas-focus">{children}</main>
        </div>
      </div>
    );
  }

  return (
    <div className="c-shell">
      {/* Desktop Left Sidebar */}
      <aside className="c-sidebar" aria-label="Console navigation">
        <div className="c-sidebar-head">
          <Link to="/app" className="c-brand">
            <span className="c-brand-mark" aria-hidden="true">
              GT
            </span>
            <span>GOOtester</span>
          </Link>
        </div>

        <ButtonLink to="/app/start" variant="primary" block>
          <Plus size={15} aria-hidden="true" />
          New App
        </ButtonLink>

        <nav className="c-nav">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = isNavActive(item.to, item.exact);
            return (
              <Link
                key={item.to}
                to={item.to}
                className="c-nav-link"
                aria-current={active ? "page" : undefined}
              >
                <Icon size={16} aria-hidden="true" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="c-sidebar-foot">
          {isAdmin ? (
            <a href="/admin" className="c-nav-link">
              <ExternalLink size={15} aria-hidden="true" />
              <span>Admin Ops</span>
            </a>
          ) : null}

          <Link to="/app/settings" className="c-sidebar-user">
            <span className="c-avatar" aria-hidden="true">
              {initials}
            </span>
            <div className="c-sidebar-user-meta">
              <div className="c-popover-name">{user?.name?.trim() || "Developer"}</div>
              <div className="c-popover-email">{user?.email || ""}</div>
            </div>
          </Link>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="c-main-wrap">
        <header className="c-topbar">
          <div className="c-topbar-left">
            <Link to="/app" className="c-brand c-mobile-only">
              <span className="c-brand-mark" aria-hidden="true">
                GT
              </span>
              <span>GOOtester</span>
            </Link>

            <nav className="c-breadcrumbs" aria-label="Breadcrumb">
              {breadcrumbs && breadcrumbs.length > 0 ? (
                breadcrumbs.map((crumb, idx) => (
                  <React.Fragment key={`${crumb.label}-${idx}`}>
                    {idx > 0 ? <ChevronRight size={13} aria-hidden="true" /> : null}
                    {crumb.to ? (
                      <Link to={crumb.to}>{crumb.label}</Link>
                    ) : (
                      <span className="c-crumb-current">{crumb.label}</span>
                    )}
                  </React.Fragment>
                ))
              ) : (
                <span className="c-crumb-current">{title || "My Apps"}</span>
              )}
            </nav>
          </div>

          <div className="c-topbar-right">
            {/* Desktop controls */}
            <button
              type="button"
              className="c-icon-btn c-desktop-only"
              aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
              onClick={toggleTheme}
            >
              {theme === "dark" ? <Sun size={15} aria-hidden="true" /> : <Moon size={15} aria-hidden="true" />}
            </button>
            <div className="c-desktop-only">
              <AccountMenu />
            </div>

            {/* Mobile (<1024px): ONE single clean Account/Menu trigger button */}
            <button
              type="button"
              className="c-mobile-menu-btn c-mobile-only"
              aria-label="Open navigation and account menu"
              aria-expanded={mobileOpen}
              onClick={() => setMobileOpen(true)}
            >
              <span className="c-avatar" aria-hidden="true">
                {initials}
              </span>
              <Menu size={16} aria-hidden="true" />
            </button>
          </div>
        </header>

        <main className="c-canvas">{children}</main>
      </div>

      {/* Mobile Slide-Over Navigation & Account Drawer */}
      <Drawer open={mobileOpen} onClose={() => setMobileOpen(false)} title="Menu & Account">
        <div className="c-stack">
          <div className="c-card c-card-subtle c-card-tight">
            <div className="c-popover-name">{user?.name?.trim() || "Developer Account"}</div>
            <div className="c-popover-email">{user?.email || ""}</div>
          </div>

          <ButtonLink to="/app/start" variant="primary" block onClick={() => setMobileOpen(false)}>
            <Plus size={15} aria-hidden="true" />
            New App
          </ButtonLink>

          <nav className="c-stack-xs" aria-label="Mobile navigation">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = isNavActive(item.to, item.exact);
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className="c-menu-item"
                  aria-current={active ? "page" : undefined}
                  onClick={() => setMobileOpen(false)}
                >
                  <Icon size={16} aria-hidden="true" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
            {isAdmin ? (
              <a href="/admin" className="c-menu-item">
                <ExternalLink size={16} aria-hidden="true" />
                <span>Admin Ops</span>
              </a>
            ) : null}
          </nav>

          <div className="c-divider" />

          <div className="c-stack-xs">
            <button type="button" className="c-menu-item" onClick={toggleTheme}>
              {theme === "dark" ? <Sun size={16} aria-hidden="true" /> : <Moon size={16} aria-hidden="true" />}
              <span>{theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}</span>
            </button>
            <button
              type="button"
              className="c-menu-item"
              disabled={drawerBusy}
              onClick={() => void handleDrawerAuth("switch")}
            >
              <RefreshCw size={16} aria-hidden="true" />
              <span>Switch account</span>
            </button>
            <button
              type="button"
              className="c-menu-item c-menu-item-danger"
              disabled={drawerBusy}
              onClick={() => void handleDrawerAuth("logout")}
            >
              <LogOut size={16} aria-hidden="true" />
              <span>Sign out</span>
            </button>
          </div>
        </div>
      </Drawer>
    </div>
  );
};
