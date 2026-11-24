import React, { useState } from "react";
import {
  ChevronRight,
  Code2,
  CreditCard,
  HelpCircle,
  LayoutGrid,
  LogOut,
  Menu,
  PlusCircle,
  Settings,
  Shield
} from "lucide-react";
import type { CustomerShellProps } from "../design/component-contracts";
import { BrandMark } from "./BrandMark";
import { Button, IconButton } from "./Button";
import { Drawer } from "./Drawer";
import { SafeLink, cx, useOptionalAuth, useOptionalPathname } from "./utils";

const PRIMARY_CUSTOMER_NAV = [
  { href: "/app", label: "My Apps", icon: LayoutGrid, exact: true },
  { href: "/app/new", label: "Start New App", icon: PlusCircle, exact: false },
  { href: "/app/billing", label: "Billing", icon: CreditCard, exact: false },
  { href: "/app/support", label: "Help & Support", icon: HelpCircle, exact: false }
] as const;

const SECONDARY_CUSTOMER_NAV = [
  { href: "/app/settings", label: "Account & Settings", icon: Settings },
  { href: "/app/integrations", label: "API & CI", icon: Code2 }
] as const;

/**
 * Customer Console shell following C05-overview storyboard direction:
 * Warm Cream canvas + clean white left sidebar (232px desktop) with Electric Lime-tinted
 * active navigation pill and responsive mobile drawer (<1024px).
 */
export const CustomerShell: React.FC<CustomerShellProps> = ({
  title,
  subtitle,
  actions,
  breadcrumbs,
  children
}) => {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const auth = useOptionalAuth();
  const pathname = useOptionalPathname("/app");

  const isNavActive = (href: string, exact?: boolean) => {
    if (exact) {
      return pathname === href || (href === "/app" && pathname.startsWith("/app/campaigns"));
    }
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  const renderNavLinks = (onNavigate?: () => void) => (
    <>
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

        <hr className="gt-customer-nav__divider" />

        {SECONDARY_CUSTOMER_NAV.map((item) => {
          const Icon = item.icon;
          const active = isNavActive(item.href, false);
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

        {auth?.isAdmin ? (
          <>
            <hr className="gt-customer-nav__divider" />
            <SafeLink to="/admin" className="gt-customer-nav__link" onClick={onNavigate}>
              <Shield size={18} aria-hidden="true" />
              <span>Admin Ops Portal</span>
            </SafeLink>
          </>
        ) : null}
      </nav>

      <div className="gt-sidebar-account">
        {auth?.user ? (
          <span className="gt-sidebar-account__email" title={auth.user.email}>
            {auth.user.name || auth.user.email}
          </span>
        ) : null}
        {auth ? (
          <Button
            variant="ghost"
            size="sm"
            fullWidth
            onClick={() => {
              onNavigate?.();
              void auth.logout();
            }}
          >
            <LogOut size={15} aria-hidden="true" />
            <span>Sign out</span>
          </Button>
        ) : null}
      </div>
    </>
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
        {renderNavLinks()}
      </aside>

      <div className="gt-shell-content">
        <div className="gt-shell-mobile-bar">
          <SafeLink to="/app" aria-label="GOOtester Customer Console">
            <BrandMark variant="light" size="sm" />
          </SafeLink>
          <IconButton
            label="Open workspace menu"
            icon={<Menu size={22} aria-hidden="true" />}
            aria-expanded={drawerOpen}
            onClick={() => setDrawerOpen(true)}
          />
        </div>

        <main id="main-content" className="gt-shell-main" tabIndex={-1}>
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
        title="Customer Menu"
        side="left"
        onClose={() => setDrawerOpen(false)}
      >
        {renderNavLinks(() => setDrawerOpen(false))}
      </Drawer>
    </div>
  );
};
