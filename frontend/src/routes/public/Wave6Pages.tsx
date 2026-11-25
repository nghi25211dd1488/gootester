import React, { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  Globe,
  ShieldCheck
} from "lucide-react";
import { AlertBanner, Card, PublicLayout, SafeLink } from "../../components";
import { LANDING_STUDIO_ASSETS } from "../../assets";
import { BENCHMARK_2026_DATASET } from "../../../../src/lib/seo_wave6_hubs.js";
import {
  getI18nGuidesByLang,
  getI18nGuidesByTopic,
  getI18nPillarGuide
} from "../../../../src/lib/seo_wave6_i18n.js";
import { useAuth } from "../../hooks/useAuth";
import "../../features/customer/customer.css";

const BADGE_SNIPPET = `[![Google Play Closed Testing](https://gootester.com/badge/closed-testing.svg)](https://gootester.com)`;

function formatTableAsMarkdown(table: {
  caption: string;
  headers: readonly string[];
  rows: readonly (readonly string[])[];
}): string {
  const headerLine = `| ${table.headers.join(" | ")} |`;
  const dividerLine = `| ${table.headers.map(() => "---").join(" | ")} |`;
  const rowLines = table.rows.map((r) => `| ${r.join(" | ")} |`);
  return [`### ${table.caption}`, "", headerLine, dividerLine, ...rowLines].join("\n");
}

/* ============================================================================
 * 1. 2026 GOOGLE PLAY CLOSED TESTING BENCHMARK DATASET (/benchmarks/google-play-closed-testing-2026)
 * ========================================================================== */
export const Benchmarks2026Page: React.FC = () => {
  const { isAuthenticated, isVerified } = useAuth();
  const startHref = isAuthenticated && isVerified ? "/app/new" : "/register?plan=standard";
  const [copiedJson, setCopiedJson] = useState(false);
  const [copiedMd, setCopiedMd] = useState(false);
  const [copiedBadge, setCopiedBadge] = useState(false);

  const ds = BENCHMARK_2026_DATASET;

  useEffect(() => {
    if (typeof document === "undefined") return;
    document.title = ds.metaTitle;
    let canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement("link");
      canonical.setAttribute("rel", "canonical");
      document.head.appendChild(canonical);
    }
    canonical.setAttribute("href", `https://gootester.com${ds.canonicalPath}`);
  }, [ds.canonicalPath, ds.metaTitle]);

  const handleCopyJson = async () => {
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(JSON.stringify(ds, null, 2));
        setCopiedJson(true);
        setTimeout(() => setCopiedJson(false), 2000);
      }
    } catch {
      // Clipboard unavailable
    }
  };

  const handleCopyMd = async () => {
    try {
      if (navigator?.clipboard?.writeText) {
        const md = [
          `# ${ds.title}`,
          "",
          `> ${ds.directAnswer}`,
          "",
          formatTableAsMarkdown(ds.binomialDropoutTable),
          "",
          formatTableAsMarkdown(ds.policyTimelineTable),
          "",
          formatTableAsMarkdown(ds.androidVitalsThresholdsTable),
          "",
          `Source: https://gootester.com${ds.canonicalPath}`
        ].join("\n");
        await navigator.clipboard.writeText(md);
        setCopiedMd(true);
        setTimeout(() => setCopiedMd(false), 2000);
      }
    } catch {
      // Clipboard unavailable
    }
  };

  const handleCopyBadge = async () => {
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(BADGE_SNIPPET);
        setCopiedBadge(true);
        setTimeout(() => setCopiedBadge(false), 2000);
      }
    } catch {
      // Clipboard unavailable
    }
  };

  const tables = [
    ds.binomialDropoutTable,
    ds.policyTimelineTable,
    ds.androidVitalsThresholdsTable
  ];

  return (
    <PublicLayout currentPath={ds.canonicalPath}>
      <section className="gt-public-hero" aria-labelledby="benchmarks-heading">
        <div className="gt-container-public gt-stack-lg">
          <nav aria-label="Breadcrumb" className="gt-blog-breadcrumb">
            <SafeLink to="/">Home</SafeLink>
            <span aria-hidden="true">/</span>
            <SafeLink to="/methodology">Methodology</SafeLink>
            <span aria-hidden="true">/</span>
            <span>2026 Closed Testing Benchmark Dataset</span>
          </nav>

          <div className="gt-vibe-showcase">
            <div className="gt-stack-md">
              <span className="gt-hero-eyebrow gt-m-0">
                <BarChart3 size={15} aria-hidden="true" />
                <span>Open Citable Dataset (CC BY 4.0) · Verified {ds.updatedAt}</span>
              </span>
              <h1 id="benchmarks-heading" className="gt-hero-h1 gt-m-0">
                {ds.title}
              </h1>
              <p className="gt-hero-sub gt-m-0">{ds.subtitle}</p>

              <div className="gt-callout-card">
                <strong className="gt-small">Direct Answer Summary: </strong>
                <span className="gt-small gt-muted">{ds.directAnswer}</span>
              </div>

              <div className="gt-row">
                <button type="button" className="gt-btn gt-btn--primary" onClick={handleCopyJson}>
                  {copiedJson ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
                  <span>{copiedJson ? "Copied Dataset JSON" : "Copy JSON Dataset"}</span>
                </button>
                <button type="button" className="gt-btn gt-btn--secondary" onClick={handleCopyMd}>
                  {copiedMd ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
                  <span>{copiedMd ? "Copied Markdown Tables" : "Copy Markdown Tables"}</span>
                </button>
                <a href={`${ds.canonicalPath}.md`} className="gt-cta-link gt-cta-secondary">
                  <span>Raw .md Mirror</span>
                </a>
              </div>
            </div>
            <div>
              <img
                src={LANDING_STUDIO_ASSETS.hubBenchmarks3d.src}
                alt={LANDING_STUDIO_ASSETS.hubBenchmarks3d.alt}
                width={LANDING_STUDIO_ASSETS.hubBenchmarks3d.width}
                height={LANDING_STUDIO_ASSETS.hubBenchmarks3d.height}
                loading="eager"
                decoding="async"
                className="gt-vibe-img"
              />
            </div>
          </div>

          <Card title="Provenance & Statistical Methodology Note">
            <div className="gt-row">
              <ShieldCheck size={18} className="gt-pill-icon" aria-hidden="true" />
              <p className="gt-small gt-muted gt-m-0">{ds.methodologyNote}</p>
            </div>
          </Card>

          {tables.map((tbl, tIdx) => (
            <Card key={tIdx} title={`${tIdx + 1}. ${tbl.caption}`}>
              <div className="gt-table-region">
                <table className="gt-table">
                  <thead>
                    <tr>
                      {tbl.headers.map((h, hIdx) => (
                        <th key={hIdx} scope="col">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {tbl.rows.map((row, rIdx) => (
                      <tr key={rIdx}>
                        {row.map((cell, cIdx) => (
                          <td key={cIdx}>{cell}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          ))}

          <div className="gt-split-layout">
            <div className="gt-stack-lg">
              {ds.sections.map((sec, idx) => (
                <Card key={idx}>
                  <section className="gt-stack-md">
                    <h2 className="gt-section-title">{sec.heading}</h2>
                    {sec.paragraphs.map((p, pIdx) => (
                      <p key={pIdx} className="gt-blog-p">
                        {p}
                      </p>
                    ))}
                    {sec.bullets && sec.bullets.length > 0 ? (
                      <ul className="gt-feature-list">
                        {sec.bullets.map((b, bIdx) => (
                          <li key={bIdx}>
                            <CheckCircle2 size={16} className="gt-pill-icon" aria-hidden="true" />
                            <span>{b}</span>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </section>
                </Card>
              ))}

              <Card title="Benchmark & Policy FAQs">
                <div className="gt-stack-md">
                  {ds.faqs.map((f, fIdx) => (
                    <div key={fIdx} className="gt-stack-xs">
                      <h3 className="gt-card-title">{f.question}</h3>
                      <p className="gt-small gt-muted gt-m-0">{f.answer}</p>
                    </div>
                  ))}
                </div>
              </Card>
            </div>

            <aside className="gt-sticky-panel gt-stack-md">
              <Card
                title="Eliminate Day-9 Dropout Risk"
                subtitle="12, 15, or 25 consented human testers ($6–$20 / app)"
              >
                <div className="gt-stack-sm">
                  <p className="gt-small gt-muted gt-m-0">
                    Standard ($12, 15 testers + 2 buffer days) raises 14-day quorum survival from 16.7% (exact 12 seats at 1% daily churn) to 96.4% — plus separate physical ARM64 ADB QA.
                  </p>
                  <SafeLink to={startHref} className="gt-cta-link gt-cta-primary gt-cta-full">
                    <span>Launch campaign ($6–$20)</span>
                    <ArrowRight size={15} aria-hidden="true" />
                  </SafeLink>
                  <SafeLink
                    to="/tools/closed-testing-timeline-calculator"
                    className="gt-cta-link gt-cta-secondary gt-cta-full"
                  >
                    <span>Interactive Dropout Simulator</span>
                  </SafeLink>
                </div>
              </Card>

              <Card title="Embeddable GitHub Repo Badge">
                <div className="gt-stack-sm">
                  <img
                    src="/badge/closed-testing.svg"
                    alt="Google Play Closed Testing — 12+ Testers · 14 Days"
                    width={268}
                    height={20}
                    loading="lazy"
                  />
                  <p className="gt-small gt-muted gt-m-0">
                    Document your repository&apos;s 14-day closed testing workflow in README.md:
                  </p>
                  <pre className="gt-code-pre">
                    <code>{BADGE_SNIPPET}</code>
                  </pre>
                  <button
                    type="button"
                    className="gt-btn gt-btn--secondary gt-btn--sm"
                    onClick={handleCopyBadge}
                  >
                    {copiedBadge ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
                    <span>{copiedBadge ? "Copied Badge Markdown" : "Copy Badge Markdown"}</span>
                  </button>
                </div>
              </Card>
            </aside>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
};

/* ============================================================================
 * 2. LOCALIZED PILLAR GUIDE PAGE (/:lang/guides/:topicSlug — 30 Native Guides)
 * ========================================================================== */
export const LocalizedPillarGuidePage: React.FC = () => {
  const { lang, topicSlug } = useParams<{ lang: string; topicSlug: string }>();
  const { isAuthenticated, isVerified } = useAuth();
  const startHref = isAuthenticated && isVerified ? "/app/new" : "/register?plan=standard";

  const guide = getI18nPillarGuide(lang, topicSlug);
  const siblingLangGuides = getI18nGuidesByLang(guide?.langCode ?? lang);
  const crossLocaleVariants = getI18nGuidesByTopic(guide?.topicSlug ?? topicSlug);

  useEffect(() => {
    if (typeof document === "undefined" || !guide) return;
    document.title = guide.metaTitle;
    document.documentElement.lang = guide.langCode;
    let canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement("link");
      canonical.setAttribute("rel", "canonical");
      document.head.appendChild(canonical);
    }
    canonical.setAttribute("href", `https://gootester.com${guide.canonicalPath}`);
    return () => {
      document.documentElement.lang = "en";
    };
  }, [guide]);

  if (!guide) {
    return (
      <PublicLayout currentPath="/blog">
        <section className="gt-public-hero">
          <div className="gt-container-public gt-stack-md">
            <AlertBanner
              tone="warning"
              title="Localized guide not found"
              message="Browse our localized hubs (10 languages) or 66 English engineering guides."
            />
            <div className="gt-row">
              <SafeLink to="/blog" className="gt-cta-link gt-cta-primary">
                <ArrowLeft size={16} aria-hidden="true" />
                <span>Engineering Blog (66 Guides)</span>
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

          {/* 11-LANGUAGE HREFLANG SWITCHER */}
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
            <p className="gt-hero-sub gt-m-0">{guide.subtitle}</p>

            <div className="gt-callout-card">
              <p className="gt-small gt-m-0">
                <strong>{guide.nativeLangName}: </strong>
                <span className="gt-muted">{guide.directAnswer}</span>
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
                        {p}
                      </p>
                    ))}
                    <ul className="gt-feature-list">
                      {sec.bullets.map((b, bIdx) => (
                        <li key={bIdx}>
                          <CheckCircle2 size={16} className="gt-pill-icon" aria-hidden="true" />
                          <span>{b}</span>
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
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </Card>

              <Card title="FAQ">
                <div className="gt-stack-md">
                  {guide.faqs.map((f, fIdx) => (
                    <div key={fIdx} className="gt-stack-xs">
                      <h3 className="gt-card-title">{f.question}</h3>
                      <p className="gt-small gt-muted gt-m-0">{f.answer}</p>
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
