import React, { useEffect, useRef, useState } from "react";
import {
  ChevronRight,
  Code2,
  CreditCard,
  HelpCircle,
  Home,
  LayoutGrid,
  LogOut,
  Menu,
  Settings,
  Shield,
  ShoppingBag
} from "lucide-react";
import type { CustomerShellProps } from "../design/component-contracts";
import { BrandMark } from "./BrandMark";
import { Button, IconButton } from "./Button";
import { Drawer } from "./Drawer";
import { SafeLink, cx, useOptionalAuth, useOptionalPathname } from "./utils";

const PRIMARY_CUSTOMER_NAV = [
  { href: "/app", label: "Overview", icon: Home, exact: true },
  { href: "/app/apps", label: "My apps", icon: LayoutGrid, exact: false },
  { href: "/app/plans", label: "Buy a plan", icon: ShoppingBag, exact: false },
  { href: "/app/billing", label: "Billing", icon: CreditCard, exact: false },
  { href: "/app/support", label: "Support", icon: HelpCircle, exact: false }
] as const;

/**
 * V12.2 Calm Storefront Customer Shell:
 * - Left sidebar (224px desktop): Overview / My apps / Buy a plan / Billing / Support
 * - Top header bar with Help center + Account Avatar Menu (Account settings, Developer API & CI, conditional Admin, Sign out)
 * - Clean single mobile drawer (<1024px) with zero duplicate nav bars.
 */
export const CustomerShell: React.FC<CustomerShellProps> = ({
  title,
  subtitle,
  actions,
  breadcrumbs,
  children
}) => {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const auth = useOptionalAuth();
  const pathname = useOptionalPathname("/app");

  useEffect(() => {
    if (!accountMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAccountMenuOpen(false);
    };
    const onClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setAccountMenuOpen(false);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onClickOutside);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onClickOutside);
    };
  }, [accountMenuOpen]);

  const isNavActive = (href: string, exact?: boolean) => {
    if (exact) return pathname === href;
    if (href === "/app/apps") {
      return pathname === "/app/apps" || pathname.startsWith("/app/campaigns");
    }
    if (href === "/app/plans") {
      return pathname === "/app/plans" || pathname.startsWith("/app/plans/") || pathname.startsWith("/app/purchases") || pathname.startsWith("/app/entitlements");
    }
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  const avatarInitial = (auth?.user?.name || auth?.user?.email || "A").slice(0, 1).toUpperCase();

  const renderPrimaryNav = (onNavigate?: () => void) => (
    <nav aria-label="Customer workspace navigation" className="gt-customer-nav">
      {PRIMARY_CUSTOMER_NAV.map((item) => {
        const Icon = item.icon;
        const active = isNavActive(item.href, item.exact);
        return (
          <SafeLink
            key={item.href}
            to={item.href}
            className={cx("gt-customer-nav__link", active && "gt-customer-nav__link--active")}
            aria-current={active ? "page" : undefined}
            onClick={onNavigate}
          >
            <Icon size={18} aria-hidden="true" />
            <span>{item.label}</span>
          </SafeLink>
        );
      })}
    </nav>
  );

  const renderAccountLinks = (onNavigate?: () => void) => (
    <div className="gt-account-menu__list" role="menu" aria-label="Account menu">
      {auth?.user ? (
        <div className="gt-account-menu__identity">
          <strong className="gt-small">{auth.user.name || "Developer"}</strong>
          <span className="gt-small gt-muted">{auth.user.email}</span>
        </div>
      ) : null}
      <SafeLink
        to="/app/settings"
        role="menuitem"
        className="gt-account-menu__item"
        onClick={onNavigate}
      >
        <Settings size={16} aria-hidden="true" />
        <span>Account settings</span>
      </SafeLink>
      <SafeLink
        to="/app/integrations"
        role="menuitem"
        className="gt-account-menu__item"
        onClick={onNavigate}
      >
        <Code2 size={16} aria-hidden="true" />
        <span>API, MCP &amp; Webhooks</span>
      </SafeLink>
      {auth?.isAdmin ? (
        <SafeLink
          to="/admin"
          role="menuitem"
          className="gt-account-menu__item"
          onClick={onNavigate}
        >
          <Shield size={16} aria-hidden="true" />
          <span>Admin Ops Portal</span>
        </SafeLink>
      ) : null}
      {auth ? (
        <button
          type="button"
          role="menuitem"
          className="gt-account-menu__item gt-account-menu__signout"
          onClick={() => {
            onNavigate?.();
            void auth.logout();
          }}
        >
          <LogOut size={16} aria-hidden="true" />
          <span>Sign out</span>
        </button>
      ) : null}
    </div>
  );

  return (
    <div className="gt-app-shell">
      <a href="#main-content" className="gt-skip-link">
        Skip to main content
      </a>

      <aside className="gt-customer-sidebar" aria-label="Customer sidebar">
        <div className="gt-customer-sidebar__brand">
          <SafeLink to="/app" aria-label="GOOtester Customer Console">
            <BrandMark variant="light" size="md" />
          </SafeLink>
        </div>
        {renderPrimaryNav()}
      </aside>

      <div className="gt-shell-content">
        <header className="gt-customer-topbar">
          <div className="gt-customer-topbar__mobile-left">
            <SafeLink to="/app" aria-label="GOOtester Customer Console">
              <BrandMark variant="light" size="sm" />
            </SafeLink>
          </div>

          <div className="gt-customer-topbar__right">
            <SafeLink to="/app/support" className="gt-customer-topbar__help">
              Help center
            </SafeLink>

            <div className="gt-account-menu" ref={menuRef}>
              <button
                type="button"
                className="gt-avatar-trigger"
                aria-label="Open account menu"
                aria-haspopup="menu"
                aria-expanded={accountMenuOpen}
                onClick={() => setAccountMenuOpen((open) => !open)}
              >
                <span className="gt-avatar-circle" aria-hidden="true">
                  {avatarInitial}
                </span>
              </button>
              {accountMenuOpen ? (
                <div className="gt-account-menu__popover">
                  {renderAccountLinks(() => setAccountMenuOpen(false))}
                </div>
              ) : null}
            </div>

            <div className="gt-customer-topbar__mobile-trigger">
              <IconButton
                label="Open workspace menu"
                icon={<Menu size={22} aria-hidden="true" />}
                aria-expanded={drawerOpen}
                onClick={() => setDrawerOpen(true)}
              />
            </div>
          </div>
        </header>

        <main id="main-content" className="gt-shell-main gt-shell-main--calm" tabIndex={-1}>
          {breadcrumbs && breadcrumbs.length > 0 ? (
            <nav aria-label="Breadcrumb">
              <ol className="gt-breadcrumbs">
                {breadcrumbs.map((crumb, idx) => (
                  <li key={`${crumb.label}-${idx}`} className="gt-row">
                    {idx > 0 ? <ChevronRight size={14} aria-hidden="true" /> : null}
                    {crumb.href ? (
                      <SafeLink to={crumb.href}>{crumb.label}</SafeLink>
                    ) : (
                      <span aria-current="page">{crumb.label}</span>
                    )}
                  </li>
                ))}
              </ol>
            </nav>
          ) : null}

          <header className="gt-shell-header">
            <div className="gt-shell-header__text">
              <h1 className="gt-page-title">{title}</h1>
              {subtitle ? <p className="gt-shell-header__subtitle">{subtitle}</p> : null}
            </div>
            {actions ? <div className="gt-shell-header__actions">{actions}</div> : null}
          </header>

          <div className="gt-stack-lg">{children}</div>
        </main>
      </div>

      <Drawer
        open={drawerOpen}
        title="Workspace menu"
        side="left"
        onClose={() => setDrawerOpen(false)}
      >
        <div className="gt-stack-md">
          {renderPrimaryNav(() => setDrawerOpen(false))}
          <hr className="gt-customer-nav__divider" />
          <div className="gt-stack-xs">
            <SafeLink
              to="/app/settings"
              className="gt-customer-nav__link"
              onClick={() => setDrawerOpen(false)}
            >
              <Settings size={18} aria-hidden="true" />
              <span>Account settings</span>
            </SafeLink>
            <SafeLink
              to="/app/integrations"
              className="gt-customer-nav__link"
              onClick={() => setDrawerOpen(false)}
            >
              <Code2 size={18} aria-hidden="true" />
              <span>API, MCP &amp; Webhooks</span>
            </SafeLink>
            {auth?.isAdmin ? (
              <SafeLink
                to="/admin"
                className="gt-customer-nav__link"
                onClick={() => setDrawerOpen(false)}
              >
                <Shield size={18} aria-hidden="true" />
                <span>Admin Ops Portal</span>
              </SafeLink>
            ) : null}
          </div>
          {auth ? (
            <Button
              variant="ghost"
              size="sm"
              fullWidth
              onClick={() => {
                setDrawerOpen(false);
                void auth.logout();
              }}
            >
              <LogOut size={15} aria-hidden="true" />
              <span>Sign out</span>
            </Button>
          ) : null}
        </div>
      </Drawer>
    </div>
  );
};
