import React, { useState } from "react";
import {
  Activity,
  BarChart3,
  Bell,
  ChevronRight,
  Cpu,
  CreditCard,
  DollarSign,
  FileSearch,
  FolderKanban,
  Headphones,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  RefreshCw,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Users
} from "lucide-react";
import type { AdminShellProps } from "../design/component-contracts";
import { BrandMark } from "./BrandMark";
import { IconButton } from "./Button";
import { Drawer } from "./Drawer";
import { StatusChip } from "./StatusChip";
import { SafeLink, cx, useOptionalAuth, useOptionalPathname } from "./utils";

const ADMIN_NAV_GROUPS = [
  {
    label: "1. Queue & Onboarding",
    items: [
      { href: "/admin", label: "Dashboard", icon: LayoutDashboard, exact: true },
      { href: "/admin/campaigns", label: "Campaigns", icon: FolderKanban, exact: false },
      { href: "/admin/support", label: "Support", icon: Headphones, exact: false }
    ]
  },
  {
    label: "2. Testing & Hardware",
    items: [
      { href: "/admin/testers", label: "Testers", icon: Users, exact: false },
      { href: "/admin/devices", label: "Devices", icon: Smartphone, exact: false },
      { href: "/admin/jobs", label: "Jobs", icon: Cpu, exact: false },
      { href: "/admin/alerts", label: "Alerts", icon: Bell, exact: false }
    ]
  },
  {
    label: "3. Billing & Promos",
    items: [
      { href: "/admin/payments", label: "Payments & Promos", icon: CreditCard, exact: false },
      { href: "/admin/orders", label: "Orders", icon: ShoppingBag, exact: false },
      { href: "/admin/retests-refunds", label: "Retests & Refunds", icon: RefreshCw, exact: false },
      { href: "/admin/costs", label: "Costs", icon: DollarSign, exact: false },
      { href: "/admin/analytics", label: "Analytics", icon: BarChart3, exact: false }
    ]
  },
  {
    label: "4. Trust & Controls",
    items: [
      { href: "/admin/users", label: "Users & RBAC", icon: ShieldCheck, exact: false },
      { href: "/admin/audit", label: "Audit Logs", icon: FileSearch, exact: false },
      { href: "/admin/settings", label: "Settings", icon: Settings, exact: false }
    ]
  }
] as const;

/**
 * Internal Admin Operations Portal shell following A01-dashboard storyboard direction:
 * Deep Charcoal dark sidebar (#161E19, 248px) with Electric Lime (#C1FA45) active pill,
 * top operations status bar displaying explicit Step-Up Authentication state, light Cream
 * main content area, and responsive dark mobile drawer.
 */
export const AdminShell: React.FC<AdminShellProps> = ({
  title,
  subtitle,
  actions,
  breadcrumbs,
  children
}) => {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const auth = useOptionalAuth();
  const pathname = useOptionalPathname("/admin");
  const hasStepUp = Boolean(auth?.hasStepUp);

  const isNavActive = (href: string, exact: boolean) => {
    if (exact) return pathname === href;
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  const renderAdminNav = (onNavigate?: () => void) => (
    <>
      <nav aria-label="Admin operations navigation">
        {ADMIN_NAV_GROUPS.map((group) => (
          <div key={group.label} className="gt-admin-nav__group">
            <p className="gt-admin-nav__group-label">{group.label}</p>
            <div className="gt-admin-nav__list">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = isNavActive(item.href, item.exact);
                return (
                  <SafeLink
                    key={item.href}
                    to={item.href}
                    className={cx("gt-admin-nav__link", active && "gt-admin-nav__link--active")}
                    aria-current={active ? "page" : undefined}
                    onClick={onNavigate}
                  >
                    <Icon size={17} aria-hidden="true" />
                    <span>{item.label}</span>
                  </SafeLink>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="gt-admin-sidebar__footer">
        <SafeLink to="/app" className="gt-admin-nav__link" onClick={onNavigate}>
          <Activity size={16} aria-hidden="true" />
          <span>Customer Console</span>
        </SafeLink>

        {auth?.user ? (
          <span className="gt-admin-sidebar__user" title={auth.user.email}>
            Operator: {auth.user.name || auth.user.email}
          </span>
        ) : null}

        {auth ? (
          <button
            type="button"
            className="gt-admin-logout-btn"
            onClick={() => {
              onNavigate?.();
              void auth.logout().catch(() => {});
            }}
          >
            <LogOut size={15} aria-hidden="true" />
            <span>Sign out</span>
          </button>
        ) : null}
      </div>
    </>
  );

  return (
    <div className="gt-app-shell">
      <a href="#main-content" className="gt-skip-link">
        Skip to main content
      </a>

      <aside className="gt-admin-sidebar" aria-label="Admin navigation sidebar">
        <div className="gt-admin-sidebar__brand">
          <SafeLink to="/admin" aria-label="GOOtester Admin Operations Portal">
            <BrandMark variant="dark" size="md" />
          </SafeLink>
        </div>
        {renderAdminNav()}
      </aside>

      <div className="gt-shell-content">
        <div className="gt-shell-mobile-bar gt-shell-mobile-bar--dark">
          <SafeLink to="/admin" aria-label="GOOtester Admin Operations Portal">
            <BrandMark variant="dark" size="sm" />
          </SafeLink>
          <IconButton
            label="Open admin menu"
            icon={<Menu size={22} aria-hidden="true" />}
            aria-expanded={drawerOpen}
            className="gt-admin-logout-btn"
            onClick={() => setDrawerOpen(true)}
          />
        </div>

        <div className="gt-admin-ops-bar" role="region" aria-label="Operations status bar">
          <div className="gt-row">
            <span className="gt-small gt-muted">Internal Admin &amp; Operations Portal</span>
          </div>
          <div className="gt-row">
            <span data-testid="admin-stepup-indicator">
              {hasStepUp ? (
                <StatusChip status="verified" label="Step-up auth active" tone="success" />
              ) : (
                <StatusChip
                  status="review_required"
                  label="Step-up required for sensitive ops"
                  tone="warning"
                />
              )}
            </span>
            <SafeLink to="/admin/settings" className="gt-btn gt-btn--ghost gt-btn--sm">
              <Lock size={14} aria-hidden="true" />
              <span>Security</span>
            </SafeLink>
          </div>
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
        title="Admin Operations"
        side="left"
        theme="dark"
        onClose={() => setDrawerOpen(false)}
      >
        {renderAdminNav(() => setDrawerOpen(false))}
      </Drawer>
    </div>
  );
};
