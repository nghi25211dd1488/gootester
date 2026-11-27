import React, { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, BookOpen, CheckCircle2, Globe } from "lucide-react";
import { SEO_COUNTS } from "virtual:seo-counts";
import { AlertBanner, Card, PublicLayout, SafeInlineText, SafeLink, Skeleton } from "../../components";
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

export const LocalizedPillarGuidePage: React.FC = () => {
  const { lang, topicSlug } = useParams<{ lang: string; topicSlug: string }>();
  const { isAuthenticated, isVerified } = useAuth();
  const startHref = isAuthenticated && isVerified ? "/app/new" : "/register?plan=standard";

  const supported = isSupportedI18nLang(lang);
  const [bundle, setBundle] = useState<I18nLangBundle | null>(() => getCachedI18nLang(lang));

  useEffect(() => {
    let active = true;
    const cached = getCachedI18nLang(lang);
    setBundle(cached);
    if (!cached && supported && lang) {
      void preloadI18nLang(lang).then((loaded) => {
        if (active) setBundle(loaded);
      });
    }
    return () => {
      active = false;
    };
  }, [lang, supported]);

  const normalizedTopic = (topicSlug || "").trim().toLowerCase();
  const guide = bundle?.GUIDES.find((g) => g.topicSlug === normalizedTopic) ?? null;
  const siblingLangGuides = bundle?.GUIDES ?? [];
  const crossLocaleVariants =
    (guide && bundle?.CROSS_LOCALE_BY_TOPIC[guide.topicSlug]) || [];

  useEffect(() => {
    if (typeof document === "undefined" || !guide) return;
    applySeoHead({
      title: formatDetailSeoTitle(guide.metaTitle || guide.title),
      description: formatSeoDescription(guide.metaDescription || guide.subtitle),
      canonicalPath: guide.canonicalPath
    });
    document.documentElement.lang = guide.langCode;
    return () => {
      document.documentElement.lang = "en";
    };
  }, [guide]);

  if (supported && !bundle) {
    return (
      <PublicLayout currentPath={`/${lang}/guides/${topicSlug}`}>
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

  if (!guide) {
    return (
      <PublicLayout currentPath="/blog">
        <section className="gt-public-hero">
          <div className="gt-container-public gt-stack-md">
            <AlertBanner
              tone="warning"
              title="Localized guide not found"
              message={`Browse our localized hubs (${SEO_COUNTS.languagesCount} languages) or ${SEO_COUNTS.blogCount} English engineering guides.`}
            />
            <div className="gt-row">
              <SafeLink to="/blog" className="gt-cta-link gt-cta-primary">
                <ArrowLeft size={16} aria-hidden="true" />
                <span>Engineering Blog ({SEO_COUNTS.blogCount} Guides)</span>
              </SafeLink>
              <SafeLink to="/pricing" className="gt-cta-link gt-cta-secondary">
                <span>Per-app plans ($6–$20)</span>
              </SafeLink>
            </div>
          </div>
        </section>
      </PublicLayout>
    );
  }

  return (
    <PublicLayout currentPath={guide.canonicalPath}>
      <section className="gt-public-hero" lang={guide.langCode} aria-labelledby="i18n-guide-heading">
        <div className="gt-container-public gt-stack-lg">
          <nav aria-label="Breadcrumb" className="gt-blog-breadcrumb">
            <SafeLink to="/">Home</SafeLink>
            <span aria-hidden="true">/</span>
            <SafeLink to={`/${guide.langCode}`}>{guide.nativeLangName}</SafeLink>
            <span aria-hidden="true">/</span>
            <span>{guide.topicSlug}</span>
          </nav>

          {/* LANGUAGE SWITCHER */}
          <nav aria-label="Language versions" className="gt-filter-bar">
            <span className="gt-row gt-small gt-muted">
              <Globe size={15} aria-hidden="true" />
              <span>Languages:</span>
            </span>
            <SafeLink to={guide.englishCanonicalEquivalent} className="gt-filter-chip">
              English
            </SafeLink>
            {crossLocaleVariants.map((variant) => (
              <SafeLink
                key={variant.canonicalPath}
                to={variant.canonicalPath}
                className={`gt-filter-chip ${variant.langCode === guide.langCode ? "gt-cta-primary" : ""}`}
              >
                {variant.nativeLangName}
              </SafeLink>
            ))}
          </nav>

          <header className="gt-blog-post-header gt-stack-md">
            <span className="gt-hero-eyebrow gt-m-0">
              <BookOpen size={14} aria-hidden="true" />
              <span>{guide.nativeLangName} · Google Play Closed Testing Guide</span>
            </span>
            <h1 id="i18n-guide-heading" className="gt-page-title gt-blog-h1">
              {guide.title}
            </h1>
            <p className="gt-hero-sub gt-m-0">
              <SafeInlineText text={guide.subtitle} />
            </p>

            <div className="gt-callout-card">
              <p className="gt-small gt-m-0">
                <strong>{guide.nativeLangName}: </strong>
                <span className="gt-muted">
                  <SafeInlineText text={guide.directAnswer} />
                </span>
              </p>
            </div>
          </header>

          <div className="gt-split-layout">
            <div className="gt-stack-lg">
              {guide.sections.map((sec, idx) => (
                <Card key={idx}>
                  <section className="gt-stack-md">
                    <h2 className="gt-section-title">{sec.heading}</h2>
                    {sec.paragraphs.map((p, pIdx) => (
                      <p key={pIdx} className="gt-blog-p">
                        <SafeInlineText text={p} />
                      </p>
                    ))}
                    <ul className="gt-feature-list">
                      {sec.bullets.map((b, bIdx) => (
                        <li key={bIdx}>
                          <CheckCircle2 size={16} className="gt-pill-icon" aria-hidden="true" />
                          <span>
                            <SafeInlineText text={b} />
                          </span>
                        </li>
                      ))}
                    </ul>
                  </section>
                </Card>
              ))}

              <Card title="Checklist">
                <ul className="gt-feature-list">
                  {guide.checklist.map((item, idx) => (
                    <li key={idx}>
                      <CheckCircle2 size={16} className="gt-pill-icon" aria-hidden="true" />
                      <span>
                        <SafeInlineText text={item} />
                      </span>
                    </li>
                  ))}
                </ul>
              </Card>

              <Card title="FAQ">
                <div className="gt-stack-md">
                  {guide.faqs.map((f, fIdx) => (
                    <div key={fIdx} className="gt-stack-xs">
                      <h3 className="gt-card-title">
                        <SafeInlineText text={f.question} />
                      </h3>
                      <p className="gt-small gt-muted gt-m-0">
                        <SafeInlineText text={f.answer} />
                      </p>
                    </div>
                  ))}
                </div>
              </Card>
            </div>

            <aside className="gt-sticky-panel gt-stack-md">
              <Card title="GOOtester ($6–$20 USD)">
                <div className="gt-stack-sm">
                  <SafeLink to={startHref} className="gt-cta-link gt-cta-primary gt-cta-full">
                    <span>{guide.ctaPrimaryLabel}</span>
                    <ArrowRight size={15} aria-hidden="true" />
                  </SafeLink>
                  <SafeLink
                    to={`/${guide.langCode}`}
                    className="gt-cta-link gt-cta-secondary gt-cta-full"
                  >
                    <ArrowLeft size={15} aria-hidden="true" />
                    <span>{guide.backToHubLabel}</span>
                  </SafeLink>
                </div>
              </Card>

              <Card title={guide.nativeLangName}>
                <ul className="gt-legal-toc">
                  {siblingLangGuides.map((sib) => (
                    <li key={sib.canonicalPath}>
                      <SafeLink to={sib.canonicalPath} className="gt-small">
                        {sib.title}
                      </SafeLink>
                    </li>
                  ))}
                  <li>
                    <SafeLink to={guide.englishCanonicalEquivalent} className="gt-small">
                      English Reference ({guide.englishCanonicalEquivalent})
                    </SafeLink>
                  </li>
                </ul>
              </Card>
            </aside>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
};
