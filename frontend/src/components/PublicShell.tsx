import React, { useState } from "react";
import { ArrowRight, Menu } from "lucide-react";
import { SEO_COUNTS } from "virtual:seo-counts";
import { getCoreRouteSeo } from "../../../src/lib/seo_titles.js";
import type { PublicHeaderProps } from "../design/component-contracts";
import { OFFICIAL_GOOGLE_CLOSED_TESTING_URL } from "../design/tokens";
import { applySeoHead } from "../lib/seoHead";
import { BrandMark } from "./BrandMark";
import { Button, IconButton } from "./Button";
import { Drawer } from "./Drawer";
import { SafeLink, cx, useOptionalAuth, useOptionalPathname } from "./utils";

const PUBLIC_NAV_ITEMS = [
  { href: "/how-it-works", label: "How It Works" },
  { href: "/pricing", label: "Pricing" },
  { href: "/tools", label: "Free Tools" },
  { href: "/blog", label: "Blog" },
  { href: "/faq", label: "FAQ" },
  { href: "/support", label: "Support" }
] as const;

/**
 * Sticky public marketing header with skip link, BrandMark, desktop links,
 * auth-aware CTA, and accessible slide-over mobile navigation drawer.
 */
export const PublicHeader: React.FC<PublicHeaderProps> = ({ user, currentPath }) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const auth = useOptionalAuth();
  const pathname = useOptionalPathname(currentPath ?? "/");
  const activePath = currentPath ?? pathname;
  const activeUser = user !== undefined ? user : auth?.user ?? null;
  const isSignedInVerified = Boolean(
    activeUser && (user !== undefined ? Number(activeUser.email_verified ?? 1) === 1 : auth?.isVerified)
  );

  const handleSignOut = async () => {
    if (!auth) return;
    setSigningOut(true);
    try {
      await auth.logout();
      setMenuOpen(false);
    } catch {
      // Server logout failed; keep user signed in rather than faking logout
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <>
      <a href="#main-content" className="gt-skip-link">
        Skip to main content
      </a>

      <header className="gt-public-header">
        <div className="gt-container-public gt-public-header__inner">
          <SafeLink to="/" aria-label="GOOtester home">
            <BrandMark variant="light" size="md" />
          </SafeLink>

          <nav className="gt-public-nav" aria-label="Primary">
            {PUBLIC_NAV_ITEMS.map((item) => {
              const isActive = activePath === item.href;
              return (
                <SafeLink
                  key={item.href}
                  to={item.href}
                  className={cx("gt-public-nav__link", isActive && "gt-public-nav__link--active")}
                  aria-current={isActive ? "page" : undefined}
                >
                  {item.label}
                </SafeLink>
              );
            })}
          </nav>

          <div className="gt-public-header__actions">
            {activeUser ? (
              <>
                {activeUser.role === "admin" ? (
                  <SafeLink to="/admin" className="gt-btn gt-btn--ghost gt-btn--sm">
                    Admin Ops
                  </SafeLink>
                ) : null}
                <SafeLink to="/app" className="gt-btn gt-btn--primary gt-btn--sm gt-public-header__cta">
                  <span>Open Console</span>
                  <ArrowRight size={15} aria-hidden="true" />
                </SafeLink>
                {isSignedInVerified ? (
                  <SafeLink to="/login?switch=1" className="gt-btn gt-btn--ghost gt-btn--sm">
                    Switch account
                  </SafeLink>
                ) : null}
                {auth ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    loading={signingOut}
                    disabled={signingOut}
                    title={activeUser.email ? `Signed in as ${activeUser.email}` : undefined}
                    onClick={() => void handleSignOut()}
                  >
                    Sign out
                  </Button>
                ) : null}
              </>
            ) : (
              <>
                <SafeLink to="/login" className="gt-btn gt-btn--ghost gt-btn--sm">
                  Log in
                </SafeLink>
                <SafeLink to="/register" className="gt-btn gt-btn--primary gt-btn--sm gt-public-header__cta">
                  <span>Get started</span>
                  <ArrowRight size={15} aria-hidden="true" />
                </SafeLink>
              </>
            )}
          </div>

          <IconButton
            label="Open navigation menu"
            icon={<Menu size={22} aria-hidden="true" />}
            className="gt-public-header__menu-btn"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen(true)}
          />
        </div>
      </header>

      <Drawer
        open={menuOpen}
        title="Navigation"
        side="right"
        onClose={() => setMenuOpen(false)}
      >
        <nav aria-label="Mobile primary navigation" className="gt-stack-xs">
          <SafeLink
            to="/"
            className={cx("gt-customer-nav__link", activePath === "/" && "gt-customer-nav__link--active")}
            onClick={() => setMenuOpen(false)}
          >
            Home
          </SafeLink>
          {PUBLIC_NAV_ITEMS.map((item) => (
            <SafeLink
              key={item.href}
              to={item.href}
              className={cx(
                "gt-customer-nav__link",
                activePath === item.href && "gt-customer-nav__link--active"
              )}
              onClick={() => setMenuOpen(false)}
            >
              {item.label}
            </SafeLink>
          ))}
          <hr className="gt-customer-nav__divider" />
          {activeUser ? (
            <div className="gt-stack-xs">
              {activeUser.email ? (
                <div className="gt-public-account-pill" title={activeUser.email}>
                  <span className="gt-public-account-pill__label">Signed in as</span>
                  <span className="gt-public-account-pill__email">{activeUser.email}</span>
                </div>
              ) : null}
              {activeUser.role === "admin" ? (
                <SafeLink
                  to="/admin"
                  className="gt-btn gt-btn--secondary gt-btn--full"
                  onClick={() => setMenuOpen(false)}
                >
                  Admin Ops
                </SafeLink>
              ) : null}
              <SafeLink
                to="/app"
                className="gt-btn gt-btn--primary gt-btn--full"
                onClick={() => setMenuOpen(false)}
              >
                Open Console
              </SafeLink>
              {isSignedInVerified ? (
                <SafeLink
                  to="/login?switch=1"
                  className="gt-btn gt-btn--secondary gt-btn--full"
                  onClick={() => setMenuOpen(false)}
                >
                  Switch account
                </SafeLink>
              ) : null}
              {auth ? (
                <Button
                  variant="ghost"
                  fullWidth
                  loading={signingOut}
                  disabled={signingOut}
                  onClick={() => void handleSignOut()}
                >
                  Sign out
                </Button>
              ) : null}
            </div>
          ) : (
            <div className="gt-stack-xs">
              <SafeLink
                to="/register"
                className="gt-btn gt-btn--primary gt-btn--full"
                onClick={() => setMenuOpen(false)}
              >
                Get started
              </SafeLink>
              <SafeLink
                to="/login"
                className="gt-btn gt-btn--secondary gt-btn--full"
                onClick={() => setMenuOpen(false)}
              >
                Log in
              </SafeLink>
            </div>
          )}
        </nav>
      </Drawer>
    </>
  );
};

export const PublicFooter: React.FC = () => {
  return (
    <footer className="gt-public-footer">
      <div className="gt-container-public">
        <div className="gt-public-footer__grid">
          <div className="gt-stack-sm">
            <SafeLink to="/" aria-label="GOOtester home">
              <BrandMark variant="light" size="sm" />
            </SafeLink>
            <p className="gt-small gt-muted">
              Per-app Google Play closed testing coordination, setup guidance, and evidence
              tracking for independent Android developers.
            </p>
          </div>

          <div>
            <h2 className="gt-public-footer__heading">Service &amp; Teams</h2>
            <ul className="gt-public-footer__list">
              <li>
                <SafeLink to="/how-it-works">How it works</SafeLink>
              </li>
              <li>
                <SafeLink to="/pricing">Per-app plans ($6–$20)</SafeLink>
              </li>
              <li>
                <SafeLink to="/google-play-closed-testing-cost">2026 Closed testing cost guide</SafeLink>
              </li>
              <li>
                <SafeLink to="/google-play-12-testers">12 testers for Google Play</SafeLink>
              </li>
              <li>
                <SafeLink to="/hire-12-google-play-testers">Hire 12 Google Play testers</SafeLink>
              </li>
              <li>
                <SafeLink to="/no-code-android-closed-testing">No-code Android closed testing</SafeLink>
              </li>
              <li>
                <SafeLink to="/google-play-closed-testing-bundles">Multi-app testing bundles</SafeLink>
              </li>
              <li>
                <SafeLink to="/production-access-rejection-recovery">Rejection recovery</SafeLink>
              </li>
              <li>
                <SafeLink to="/for-agencies-and-freelancers">For Agencies &amp; Freelancers</SafeLink>
              </li>
              <li>
                <SafeLink to="/for-indie-game-studios">For Indie Game Studios</SafeLink>
              </li>
              <li>
                <SafeLink to="/for-ai-agent-and-mcp-workflows">For AI Agents &amp; MCP</SafeLink>
              </li>
              <li>
                <SafeLink to="/sample-reports">Sample deliverable blueprints</SafeLink>
              </li>
              <li>
                <SafeLink to="/compare">Testing models compared</SafeLink>
              </li>
            </ul>
          </div>

          <div>
            <h2 className="gt-public-footer__heading">Guidance &amp; Tools</h2>
            <ul className="gt-public-footer__list">
              <li>
                <SafeLink to="/tools">Free developer tools ({SEO_COUNTS.toolsCount})</SafeLink>
              </li>
              <li>
                <SafeLink to="/declarations">App Content declarations ({SEO_COUNTS.declarationsCount})</SafeLink>
              </li>
              <li>
                <SafeLink to="/frameworks">Framework playbooks ({SEO_COUNTS.frameworksCount})</SafeLink>
              </li>
              <li>
                <SafeLink to="/errors">Play Console error fixes ({SEO_COUNTS.errorsCount})</SafeLink>
              </li>
              <li>
                <SafeLink to="/benchmarks/google-play-closed-testing-2026">2026 Statistical Benchmarks</SafeLink>
              </li>
              <li>
                <SafeLink to="/integrations">GitHub Action &amp; CI/CD</SafeLink>
              </li>
              <li>
                <SafeLink to="/blog">Engineering Blog ({SEO_COUNTS.blogCount} Guides)</SafeLink>
              </li>
              <li>
                <SafeLink to="/glossary">Play Console Glossary</SafeLink>
              </li>
              <li>
                <SafeLink to="/methodology">Provenance &amp; Methodology</SafeLink>
              </li>
              <li>
                <SafeLink to="/faq">Frequently asked questions</SafeLink>
              </li>
              <li>
                <SafeLink to="/support">Support</SafeLink>
              </li>
              <li>
                <a href="/blog/rss.xml">RSS Feed</a>
                {" · "}
                <a href="/openapi.json">OpenAPI 3.1</a>
              </li>
              <li>
                <a
                  href={OFFICIAL_GOOGLE_CLOSED_TESTING_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Official Google Play closed testing docs
                </a>
              </li>
            </ul>
          </div>

          <div>
            <h2 className="gt-public-footer__heading">Policies &amp; Global ({SEO_COUNTS.languagesCount})</h2>
            <ul className="gt-public-footer__list">
              <li>
                <SafeLink to="/legal/terms">Terms of Service</SafeLink>
              </li>
              <li>
                <SafeLink to="/legal/privacy">Privacy Policy</SafeLink>
              </li>
              <li>
                <SafeLink to="/legal/refund">Retest &amp; Refund Policy</SafeLink>
              </li>
              <li>
                <SafeLink to="/vi">Tiếng Việt</SafeLink>
                {" · "}
                <SafeLink to="/pt">Português</SafeLink>
                {" · "}
                <SafeLink to="/es">Español</SafeLink>
              </li>
              <li>
                <SafeLink to="/id">Indonesia</SafeLink>
                {" · "}
                <SafeLink to="/tr">Türkçe</SafeLink>
                {" · "}
                <SafeLink to="/ko">한국어</SafeLink>
                {" · "}
                <SafeLink to="/ja">日本語</SafeLink>
              </li>
              <li>
                <SafeLink to="/de">Deutsch</SafeLink>
                {" · "}
                <SafeLink to="/fr">Français</SafeLink>
                {" · "}
                <SafeLink to="/hi">हिन्दी</SafeLink>
                {" · "}
                <SafeLink to="/pl">Polski</SafeLink>
              </li>
              <li>
                <SafeLink to="/it">Italiano</SafeLink>
                {" · "}
                <SafeLink to="/nl">Nederlands</SafeLink>
                {" · "}
                <SafeLink to="/th">ไทย</SafeLink>
                {" · "}
                <SafeLink to="/zh">简体中文</SafeLink>
              </li>
              <li>
                <SafeLink to="/login">Customer console sign in</SafeLink>
              </li>
            </ul>
          </div>
        </div>

        <div className="gt-public-footer__disclaimer">
          <span>
            GOOtester is an independent closed-testing coordination service and is not affiliated
            with, sponsored by, or endorsed by Google LLC. Google Play reviews and determines
            production access eligibility independently.
          </span>
          <span>© {new Date().getUTCFullYear()} GOOtester</span>
        </div>
      </div>
    </footer>
  );
};

export interface PublicLayoutProps {
  children: React.ReactNode;
  user?: PublicHeaderProps["user"];
  currentPath?: string;
}

export const PublicLayout: React.FC<PublicLayoutProps> = ({ children, user, currentPath }) => {
  const pathname = useOptionalPathname(currentPath ?? "/");
  const activePath = currentPath ?? pathname;

  React.useEffect(() => {
    const coreSeo = getCoreRouteSeo(activePath);
    if (coreSeo) {
      applySeoHead({
        title: coreSeo.title,
        description: coreSeo.description,
        canonicalPath: coreSeo.canonicalPath
      });
    } else {
      applySeoHead({ canonicalPath: activePath });
    }
  }, [activePath]);

  return (
    <div>
      <PublicHeader user={user} currentPath={currentPath} />
      <main id="main-content" tabIndex={-1}>
        {children}
      </main>
      <PublicFooter />
    </div>
  );
};
