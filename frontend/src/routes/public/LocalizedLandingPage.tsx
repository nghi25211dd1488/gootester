import React, { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { ArrowRight, BookOpen, CheckCircle2, Globe } from "lucide-react";
import { Card, PublicLayout, SafeInlineText, SafeLink, Skeleton } from "../../components";
import { LANDING_STUDIO_ASSETS } from "../../assets";
import {
  getCachedI18nLang,
  isSupportedI18nLang,
  preloadI18nLang,
  type I18nLangBundle
} from "../../lib/i18nLoader";
import { formatDetailSeoTitle, formatSeoDescription } from "../../../../src/lib/seo_titles.js";
import { applySeoHead } from "../../lib/seoHead";
import { useAuth } from "../../hooks/useAuth";
import "../../styles/site.css";

const LOCALE_LINKS = [
  { path: "/", label: "English" },
  { path: "/vi", label: "Tiếng Việt" },
  { path: "/pt", label: "Português (BR)" },
  { path: "/es", label: "Español" },
  { path: "/id", label: "Bahasa Indonesia" },
  { path: "/tr", label: "Türkçe" },
  { path: "/ko", label: "한국어" },
  { path: "/ja", label: "日本語" },
  { path: "/de", label: "Deutsch" },
  { path: "/fr", label: "Français" },
  { path: "/hi", label: "हिन्दी" },
  { path: "/pl", label: "Polski" },
  { path: "/it", label: "Italiano" },
  { path: "/nl", label: "Nederlands" },
  { path: "/th", label: "ไทย" },
  { path: "/zh", label: "简体中文" }
] as const;

export const LocalizedLandingPage: React.FC = () => {
  const location = useLocation();
  const { isAuthenticated, isVerified } = useAuth();
  const rawLang = location.pathname.replace(/^\/+|\/+$/g, "").toLowerCase();
  const langKey = isSupportedI18nLang(rawLang) ? rawLang : "vi";

  const [bundle, setBundle] = useState<I18nLangBundle | null>(() => getCachedI18nLang(langKey));

  useEffect(() => {
    let active = true;
    const cached = getCachedI18nLang(langKey);
    setBundle(cached);
    if (!cached) {
      void preloadI18nLang(langKey).then((loaded) => {
        if (active) setBundle(loaded);
      });
    }
    return () => {
      active = false;
    };
  }, [langKey]);

  const hub = bundle?.HUB ?? null;
  const nativeGuides = bundle?.GUIDES ?? [];

  useEffect(() => {
    if (typeof document === "undefined" || !hub) return;
    applySeoHead({
      title: formatDetailSeoTitle(hub.metaTitle || hub.heroTitle),
      description: formatSeoDescription(hub.metaDescription || hub.heroSubtitle),
      canonicalPath: hub.canonicalPath
    });
    document.documentElement.lang = hub.langCode;
    return () => {
      document.documentElement.lang = "en";
    };
  }, [hub]);

  if (!hub) {
    return (
      <PublicLayout currentPath={`/${langKey}`}>
        <section className="gt-public-hero">
          <div className="gt-container-public gt-stack-lg">
            <Card>
              <Skeleton lines={8} />
            </Card>
          </div>
        </section>
      </PublicLayout>
    );
  }

  const primaryHref = isAuthenticated && isVerified ? "/app/new" : "/register?plan=standard";

  return (
    <PublicLayout currentPath={hub.canonicalPath}>
      <section className="gt-public-hero" lang={hub.langCode} aria-labelledby="i18n-hero-heading">
        <div className="gt-container-public gt-stack-xl">
          {/* LANGUAGE BAR */}
          <nav aria-label="Language switcher" className="gt-filter-bar">
            <span className="gt-row gt-small gt-muted">
              <Globe size={15} aria-hidden="true" />
              <span>Language:</span>
            </span>
            {LOCALE_LINKS.map((loc) => (
              <SafeLink
                key={loc.path}
                to={loc.path}
                className={`gt-filter-chip ${loc.path === hub.canonicalPath ? "gt-cta-primary" : ""}`}
              >
                {loc.label}
              </SafeLink>
            ))}
          </nav>

          {/* LOCALIZED HERO WITH 3D STUDIO SHOWCASE */}
          <div className="gt-vibe-showcase">
            <header className="gt-stack-md">
              <span className="gt-hero-eyebrow gt-m-0">{hub.eyebrow}</span>
              <h1 id="i18n-hero-heading" className="gt-hero-h1 gt-m-0">
                {hub.heroTitle}
              </h1>
              <p className="gt-hero-sub gt-m-0">
                <SafeInlineText text={hub.heroSubtitle} />
              </p>

              <ul className="gt-pill-list gt-m-0">
                {hub.trustPills.map((pill, idx) => (
                  <li key={idx} className="gt-pill-item">
                    <CheckCircle2 size={15} className="gt-pill-icon" aria-hidden="true" />
                    <span>
                      <SafeInlineText text={pill} />
                    </span>
                  </li>
                ))}
              </ul>

              <div className="gt-row">
                <SafeLink to={primaryHref} className="gt-cta-link gt-cta-primary">
                  <span>{hub.ctaPrimary}</span>
                  <ArrowRight size={16} aria-hidden="true" />
                </SafeLink>
                <SafeLink to="/blog" className="gt-cta-link gt-cta-secondary">
                  <span>{hub.ctaSecondary}</span>
                </SafeLink>
              </div>
            </header>
            <div>
              <img
                src={LANDING_STUDIO_ASSETS.hubGlobalI18n3d.src}
                alt={LANDING_STUDIO_ASSETS.hubGlobalI18n3d.alt}
                width={LANDING_STUDIO_ASSETS.hubGlobalI18n3d.width}
                height={LANDING_STUDIO_ASSETS.hubGlobalI18n3d.height}
                loading="eager"
                fetchPriority="high"
                decoding="async"
                className="gt-vibe-img"
              />
            </div>
          </div>

          {/* NATIVE TECHNICAL PILLAR GUIDES */}
          {nativeGuides.length > 0 ? (
            <section className="gt-stack-md" aria-label={`${hub.nativeName} Guides`}>
              <div className="gt-grid-3">
                {nativeGuides.map((g) => (
                  <article key={g.canonicalPath} className="gt-plan-card gt-blog-card">
                    <div className="gt-stack-sm">
                      <span className="gt-preview-badge">
                        <BookOpen size={13} aria-hidden="true" />
                        <span>{g.nativeLangName}</span>
                      </span>
                      <h2 className="gt-card-title">
                        <SafeLink to={g.canonicalPath} className="gt-blog-card-title-link">
                          {g.title}
                        </SafeLink>
                      </h2>
                      <p className="gt-small gt-muted gt-m-0">
                        <SafeInlineText text={g.subtitle} />
                      </p>
                    </div>
                    <SafeLink
                      to={g.canonicalPath}
                      className="gt-cta-link gt-cta-secondary gt-cta-full"
                    >
                      <span>{g.title.slice(0, 38)}…</span>
                      <ArrowRight size={15} aria-hidden="true" />
                    </SafeLink>
                  </article>
                ))}
              </div>
            </section>
          ) : null}

          {/* LOCALIZED PER-APP PRICING */}
          <section className="gt-stack-md" aria-labelledby="i18n-plans-heading">
            <div>
              <h2 id="i18n-plans-heading" className="gt-section-title">
                {hub.plansHeading}
              </h2>
              <p className="gt-muted gt-m-0">
                <SafeInlineText text={hub.plansSubheading} />
              </p>
            </div>

            <div className="gt-grid-3">
              {hub.plans.map((plan) => (
                <article
                  key={plan.tier}
                  className={`gt-plan-card ${plan.popular ? "gt-plan-card-selected" : ""}`}
                >
                  <div className="gt-stack-sm">
                    <h3 className="gt-card-title">{plan.name}</h3>
                    <div>
                      <span className="gt-plan-price">{plan.priceUsd}</span>{" "}
                      <span className="gt-plan-unit">{plan.unitLabel}</span>
                    </div>
                    <p className="gt-small gt-muted gt-m-0">
                      <SafeInlineText text={plan.summary} />
                    </p>
                    <ul className="gt-feature-list">
                      {plan.features.map((feat, fIdx) => (
                        <li key={fIdx}>
                          <CheckCircle2 size={15} className="gt-pill-icon" aria-hidden="true" />
                          <span>
                            <SafeInlineText text={feat} />
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <SafeLink
                    to={isAuthenticated && isVerified ? `/app/new?plan=${plan.tier}` : `/register?plan=${plan.tier}`}
                    className={`gt-cta-link ${plan.popular ? "gt-cta-primary" : "gt-cta-secondary"} gt-cta-full`}
                  >
                    <span>{plan.ctaLabel}</span>
                    <ArrowRight size={15} aria-hidden="true" />
                  </SafeLink>
                </article>
              ))}
            </div>
          </section>

          {/* LOCALIZED 6-STEP WORKFLOW */}
          <section className="gt-stack-md" aria-labelledby="i18n-steps-heading">
            <h2 id="i18n-steps-heading" className="gt-section-title">
              {hub.stepsHeading}
            </h2>
            <div className="gt-grid-2">
              {hub.steps.map((st) => (
                <Card key={st.step} title={`${st.step}. ${st.title}`}>
                  <p className="gt-small gt-muted gt-m-0">
                    <SafeInlineText text={st.detail} />
                  </p>
                </Card>
              ))}
            </div>
          </section>

          {/* LOCALIZED COMPARISON TABLE */}
          <section className="gt-stack-md" aria-labelledby="i18n-comp-heading">
            <h2 id="i18n-comp-heading" className="gt-section-title">
              {hub.comparisonHeading}
            </h2>
            <div className="gt-table-region">
              <table className="gt-table">
                <thead>
                  <tr>
                    {hub.comparisonTable.headers.map((h, idx) => (
                      <th key={idx} scope="col">
                        <SafeInlineText text={h} />
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {hub.comparisonTable.rows.map((row, rIdx) => (
                    <tr key={rIdx}>
                      {row.map((cell, cIdx) => (
                        <td key={cIdx}>
                          <SafeInlineText text={cell} />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* LOCALIZED FAQS */}
          <section className="gt-stack-md" aria-labelledby="i18n-faq-heading">
            <h2 id="i18n-faq-heading" className="gt-section-title">
              {hub.faqsHeading}
            </h2>
            <div className="gt-grid-2">
              {hub.faqs.map((f, idx) => (
                <Card key={idx} title={f.question}>
                  <p className="gt-small gt-muted gt-m-0">
                    <SafeInlineText text={f.answer} />
                  </p>
                </Card>
              ))}
            </div>
          </section>

          <p className="gt-small gt-muted gt-m-0">
            <SafeInlineText text={hub.disclaimer} />
          </p>
        </div>
      </section>
    </PublicLayout>
  );
};
