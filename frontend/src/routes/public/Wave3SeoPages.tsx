import React, { useEffect, useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Code2,
  Copy,
  FileText,
  Layers,
  Search,
  ShieldCheck,
  Sparkles,
  Terminal
} from "lucide-react";
import { AlertBanner, Card, PublicLayout, SafeLink } from "../../components";
import { BLOG_CLUSTER_PNG_COVERS, LANDING_STUDIO_ASSETS, resolveBlogArticlePngCover } from "../../assets";
import {
  BLOG_ARTICLES,
  BLOG_CATEGORIES
} from "../../../../src/lib/blog_articles.js";
import {
  FRAMEWORK_PLAYBOOKS,
  METHODOLOGY_PILLARS,
  PLAY_CONSOLE_ERRORS,
  getFrameworkPlaybookBySlug,
  getPlayConsoleErrorBySlug
} from "../../../../src/lib/seo_wave3_data.js";
import { useAuth } from "../../hooks/useAuth";
import "../../features/customer/customer.css";

/* ============================================================================
 * 1. BLOG TOPIC SILO PILLAR HUB (/blog/topic/:category)
 * ========================================================================== */
export const BlogTopicHubPage: React.FC = () => {
  const { category } = useParams<{ category: string }>();
  const { isAuthenticated, isVerified } = useAuth();
  const startHref = isAuthenticated && isVerified ? "/app/new" : "/register?plan=standard";

  const catMeta = BLOG_CATEGORIES.find((c) => c.id === category);
  const clusterArticles = useMemo(
    () => BLOG_ARTICLES.filter((a) => a.category === category),
    [category]
  );

  useEffect(() => {
    if (typeof document === "undefined" || !catMeta) return;
    document.title = `${catMeta.label} — Google Play Closed Testing Hub (${clusterArticles.length} Guides) — GOOtester`;
    let canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement("link");
      canonical.setAttribute("rel", "canonical");
      document.head.appendChild(canonical);
    }
    canonical.setAttribute("href", `https://gootester.com/blog/topic/${catMeta.id}`);
  }, [catMeta, clusterArticles.length]);

  if (!catMeta) {
    return (
      <PublicLayout currentPath="/blog">
        <section className="gt-public-hero">
          <div className="gt-container-public gt-stack-md">
            <AlertBanner
              tone="warning"
              title="Topic cluster not found"
              message="Choose one of our 6 Google Play Closed Testing engineering topic clusters below."
            />
            <SafeLink to="/blog" className="gt-cta-link gt-cta-primary">
              <ArrowLeft size={16} aria-hidden="true" />
              <span>Browse all {BLOG_ARTICLES.length} engineering guides</span>
            </SafeLink>
          </div>
        </section>
      </PublicLayout>
    );
  }

  const totalClusterWords = clusterArticles.reduce((acc, a) => acc + (a.wordCount || 1800), 0);

  return (
    <PublicLayout currentPath={`/blog/topic/${catMeta.id}`}>
      <section className="gt-public-hero" aria-labelledby="topic-hub-heading">
        <div className="gt-container-public gt-stack-lg">
          <nav aria-label="Breadcrumb" className="gt-blog-breadcrumb">
            <SafeLink to="/">Home</SafeLink>
            <span aria-hidden="true">/</span>
            <SafeLink to="/blog">Engineering Blog</SafeLink>
            <span aria-hidden="true">/</span>
            <span>{catMeta.label}</span>
          </nav>

          <header className="gt-vibe-showcase">
            <div className="gt-stack-md">
              <span className="gt-hero-eyebrow gt-m-0">
                <Layers size={15} aria-hidden="true" />
                <span>
                  Topic Cluster Silo · {clusterArticles.length} Deep Guides · {totalClusterWords.toLocaleString("en-US")}+ Words
                </span>
              </span>
              <h1 id="topic-hub-heading" className="gt-page-title gt-blog-h1">
                {catMeta.label}
              </h1>
              <p className="gt-hero-sub gt-m-0">{catMeta.description}</p>
              <div className="gt-row">
                <SafeLink to={startHref} className="gt-cta-link gt-cta-primary">
                  <span>Start a 14-day campaign ($6–$20)</span>
                  <ArrowRight size={16} aria-hidden="true" />
                </SafeLink>
                <SafeLink to="/blog" className="gt-cta-link gt-cta-secondary">
                  <span>All {BLOG_ARTICLES.length} engineering guides</span>
                </SafeLink>
              </div>
            </div>
            {BLOG_CLUSTER_PNG_COVERS[catMeta.id] ? (
              <div>
                <img
                  src={BLOG_CLUSTER_PNG_COVERS[catMeta.id]!.src}
                  alt={BLOG_CLUSTER_PNG_COVERS[catMeta.id]!.alt}
                  width={BLOG_CLUSTER_PNG_COVERS[catMeta.id]!.width}
                  height={BLOG_CLUSTER_PNG_COVERS[catMeta.id]!.height}
                  loading="eager"
                  decoding="async"
                  className="gt-vibe-img"
                />
              </div>
            ) : null}
          </header>

          {/* OTHER TOPIC SILO PILLS */}
          <nav aria-label="All topic clusters" className="gt-filter-bar">
            {BLOG_CATEGORIES.map((c) => (
              <SafeLink
                key={c.id}
                to={`/blog/topic/${c.id}`}
                className={`gt-filter-chip ${c.id === catMeta.id ? "gt-cta-primary" : ""}`}
              >
                {c.shortLabel}
              </SafeLink>
            ))}
          </nav>

          <div className="gt-grid-3">
            {clusterArticles.map((article) => {
              const artPng = resolveBlogArticlePngCover(article.slug, article.category);
              return (
              <article key={article.slug} className="gt-plan-card gt-blog-card">
                <div className="gt-stack-sm">
                  <SafeLink to={`/blog/${article.slug}`} className="gt-blog-card-thumb-link">
                    <img
                      src={artPng.src}
                      alt={article.title}
                      width={artPng.width}
                      height={artPng.height}
                      loading="lazy"
                      decoding="async"
                      className="gt-blog-card-img"
                    />
                  </SafeLink>
                  <span className="gt-preview-badge">
                    <Sparkles size={12} aria-hidden="true" />
                    <span>Guide #{String(article.guideNumber).padStart(2, "0")}</span>
                  </span>
                  <h2 className="gt-card-title">
                    <SafeLink to={`/blog/${article.slug}`} className="gt-blog-card-title-link">
                      {article.title}
                    </SafeLink>
                  </h2>
                  <p className="gt-small gt-muted gt-m-0">{article.subtitle}</p>
                </div>
                <div className="gt-stack-sm">
                  <div className="gt-row gt-small gt-muted">
                    <span className="gt-row">
                      <Clock size={13} aria-hidden="true" />
                      <span>{article.readingTimeMinutes} min</span>
                    </span>
                    <span>·</span>
                    <span className="gt-row">
                      <FileText size={13} aria-hidden="true" />
                      <span>{article.wordCount.toLocaleString("en-US")} words</span>
                    </span>
                  </div>
                  <SafeLink to={`/blog/${article.slug}`} className="gt-cta-link gt-cta-secondary gt-cta-full">
                    <span>Read complete guide</span>
                    <ArrowRight size={15} aria-hidden="true" />
                  </SafeLink>
                </div>
              </article>
              );
            })}
          </div>
        </div>
      </section>
    </PublicLayout>
  );
};

/* ============================================================================
 * 2. FRAMEWORKS & VIBE-CODING STACK HUB (/frameworks & /frameworks/:slug)
 * ========================================================================== */
export const FrameworksIndexPage: React.FC = () => {
  const { isAuthenticated, isVerified } = useAuth();
  const startHref = isAuthenticated && isVerified ? "/app/new" : "/register?plan=standard";

  return (
    <PublicLayout currentPath="/frameworks">
      <section className="gt-public-hero" aria-labelledby="frameworks-hub-heading">
        <div className="gt-container-public gt-stack-lg">
          <div className="gt-vibe-showcase">
            <div className="gt-stack-md">
              <span className="gt-hero-eyebrow gt-m-0">
                <Code2 size={15} aria-hidden="true" />
                <span>{FRAMEWORK_PLAYBOOKS.length} Android &amp; Vibe-Coding Stack Playbooks · Signed .aab Configs</span>
              </span>
              <h1 id="frameworks-hub-heading" className="gt-hero-h1 gt-m-0">
                Google Play Closed Testing by{" "}
                <span className="gt-hero-highlight">Framework &amp; Stack</span>
              </h1>
              <p className="gt-hero-sub gt-m-0">
                Exact configuration snippets, <span className="gt-mono">applicationId</span> / <span className="gt-mono">versionCode</span> rules, signed release <span className="gt-mono">.aab</span> build commands, and 14-day closed testing gotchas for every modern mobile framework and AI coding workflow.
              </p>
              <div className="gt-row">
                <SafeLink to={startHref} className="gt-cta-link gt-cta-primary">
                  <span>Import your app config ($6–$20)</span>
                  <ArrowRight size={16} aria-hidden="true" />
                </SafeLink>
                <SafeLink to="/integrations" className="gt-cta-link gt-cta-secondary">
                  <span>GitHub Action CI/CD sync</span>
                </SafeLink>
              </div>
            </div>
            <div>
              <img
                src={LANDING_STUDIO_ASSETS.workflowVibeCodingAab.src}
                alt={LANDING_STUDIO_ASSETS.workflowVibeCodingAab.alt}
                width={LANDING_STUDIO_ASSETS.workflowVibeCodingAab.width}
                height={LANDING_STUDIO_ASSETS.workflowVibeCodingAab.height}
                loading="eager"
                decoding="async"
                className="gt-vibe-img"
              />
            </div>
          </div>

          <div className="gt-grid-3">
            {FRAMEWORK_PLAYBOOKS.map((fw) => (
              <article key={fw.slug} className="gt-plan-card gt-blog-card">
                <div className="gt-stack-sm">
                  <span className="gt-preview-badge">
                    <Code2 size={12} aria-hidden="true" />
                    <span>{fw.badge}</span>
                  </span>
                  <h2 className="gt-card-title">
                    <SafeLink to={`/frameworks/${fw.slug}`} className="gt-blog-card-title-link">
                      {fw.stackName}
                    </SafeLink>
                  </h2>
                  <p className="gt-small gt-muted gt-m-0">{fw.subtitle}</p>
                  <div className="gt-small gt-mono gt-muted">Config: {fw.configFile}</div>
                </div>
                <SafeLink to={`/frameworks/${fw.slug}`} className="gt-cta-link gt-cta-secondary gt-cta-full">
                  <span>Open {fw.stackName} playbook</span>
                  <ArrowRight size={15} aria-hidden="true" />
                </SafeLink>
              </article>
            ))}
          </div>
        </div>
      </section>
    </PublicLayout>
  );
};

export const FrameworkDetailPage: React.FC = () => {
  const { slug } = useParams<{ slug: string }>();
  const { isAuthenticated, isVerified } = useAuth();
  const startHref = isAuthenticated && isVerified ? "/app/new" : "/register?plan=standard";
  const fw = getFrameworkPlaybookBySlug(slug);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (typeof document === "undefined" || !fw) return;
    document.title = fw.metaTitle;
    let canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement("link");
      canonical.setAttribute("rel", "canonical");
      document.head.appendChild(canonical);
    }
    canonical.setAttribute("href", `https://gootester.com/frameworks/${fw.slug}`);
  }, [fw]);

  if (!fw) {
    return (
      <PublicLayout currentPath="/frameworks">
        <section className="gt-public-hero">
          <div className="gt-container-public gt-stack-md">
            <AlertBanner
              tone="warning"
              title="Framework playbook not found"
              message={`Choose one of our ${FRAMEWORK_PLAYBOOKS.length} Android & cross-platform framework playbooks below.`}
            />
            <SafeLink to="/frameworks" className="gt-cta-link gt-cta-primary">
              <ArrowLeft size={16} aria-hidden="true" />
              <span>All {FRAMEWORK_PLAYBOOKS.length} framework playbooks</span>
            </SafeLink>
          </div>
        </section>
      </PublicLayout>
    );
  }

  return (
    <PublicLayout currentPath={`/frameworks/${fw.slug}`}>
      <section className="gt-public-hero" aria-labelledby="fw-detail-heading">
        <div className="gt-container-public gt-stack-lg">
          <nav aria-label="Breadcrumb" className="gt-blog-breadcrumb">
            <SafeLink to="/">Home</SafeLink>
            <span aria-hidden="true">/</span>
            <SafeLink to="/frameworks">Frameworks</SafeLink>
            <span aria-hidden="true">/</span>
            <span>{fw.stackName}</span>
          </nav>

          <header className="gt-blog-post-header gt-stack-md">
            <span className="gt-hero-eyebrow gt-m-0">
              <Code2 size={14} aria-hidden="true" />
              <span>{fw.badge} · Google Play 12-Tester / 14-Day Playbook</span>
            </span>
            <h1 id="fw-detail-heading" className="gt-page-title gt-blog-h1">
              {fw.title}
            </h1>
            <p className="gt-hero-sub gt-m-0">{fw.subtitle}</p>

            <dl className="gt-meta-list">
              <div>
                <dt>Primary Config File</dt>
                <dd className="gt-mono">{fw.configFile}</dd>
              </div>
              <div>
                <dt>Package Identifier Field</dt>
                <dd className="gt-mono">{fw.packageIdField}</dd>
              </div>
            </dl>

            <div className="gt-blog-code-card">
              <div className="gt-row-between gt-blog-code-header">
                <span className="gt-small gt-mono">
                  <Terminal size={14} className="gt-inline-icon-left" aria-hidden="true" />
                  Production Release .aab Build Command
                </span>
              </div>
              <pre className="gt-code-pre">
                <code>{fw.buildCommand}</code>
              </pre>
            </div>
          </header>

          <div className="gt-split-layout">
            <div className="gt-stack-lg">
              {/* PRODUCTION CONFIG SNIPPET */}
              <Card title={`Reference Production Config (${fw.configSnippet.filename})`}>
                <div className="gt-blog-code-card">
                  <div className="gt-row-between gt-blog-code-header">
                    <span className="gt-small gt-mono">{fw.configSnippet.filename}</span>
                    <button
                      type="button"
                      className="gt-btn gt-btn--ghost gt-btn--sm"
                      onClick={async () => {
                        if (navigator?.clipboard?.writeText) {
                          await navigator.clipboard.writeText(fw.configSnippet.code);
                          setCopied(true);
                          setTimeout(() => setCopied(false), 2000);
                        }
                      }}
                    >
                      {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
                      <span>{copied ? "Copied" : "Copy Config"}</span>
                    </button>
                  </div>
                  <pre className="gt-code-pre">
                    <code>{fw.configSnippet.code}</code>
                  </pre>
                </div>
              </Card>

              {/* STACK-SPECIFIC GOTCHAS */}
              <Card title={`4 Critical Play Console Gotchas for ${fw.stackName} Apps`}>
                <ol className="gt-blog-steps">
                  {fw.gotchas.map((g, idx) => (
                    <li key={idx} className="gt-blog-step-item">
                      <span className="gt-blog-step-badge">{idx + 1}</span>
                      <div className="gt-stack-xs">
                        <strong>{g.title}</strong>
                        <p className="gt-small gt-muted gt-m-0">{g.detail}</p>
                      </div>
                    </li>
                  ))}
                </ol>
              </Card>

              {/* DEEP SECTIONS */}
              {fw.sections.map((sec, idx) => (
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

              {/* FAQS */}
              <Card title={`${fw.stackName} Closed Testing FAQs`}>
                <div className="gt-stack-md">
                  {fw.faqs.map((f, fIdx) => (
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
                title={`Test Your ${fw.stackName} App`}
                subtitle="12 to 25 real human testers + physical ADB QA"
              >
                <div className="gt-stack-sm">
                  <p className="gt-small gt-muted gt-m-0">
                    Paste your <span className="gt-mono">{fw.configFile}</span> directly into GOOtester&apos;s Smart Config Importer — zero Play Console credentials shared.
                  </p>
                  <SafeLink to={startHref} className="gt-cta-link gt-cta-primary gt-cta-full">
                    <span>Launch campaign ($6–$20)</span>
                    <ArrowRight size={15} aria-hidden="true" />
                  </SafeLink>
                </div>
              </Card>

              <Card title={`All ${FRAMEWORK_PLAYBOOKS.length} Supported Stacks`}>
                <ul className="gt-legal-toc">
                  {FRAMEWORK_PLAYBOOKS.map((item) => (
                    <li key={item.slug}>
                      <SafeLink to={`/frameworks/${item.slug}`} className="gt-small">
                        {item.stackName}
                      </SafeLink>
                    </li>
                  ))}
                </ul>
              </Card>

              <Card title="Related Engineering Guides">
                <ul className="gt-legal-toc">
                  {fw.relatedBlogSlugs.map((bSlug) => (
                    <li key={bSlug}>
                      <SafeLink to={`/blog/${bSlug}`} className="gt-small">
                        /blog/{bSlug}
                      </SafeLink>
                    </li>
                  ))}
                </ul>
              </Card>
            </aside>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
};

/* ============================================================================
 * 3. PLAY CONSOLE ERROR ENCYCLOPEDIA (/errors & /errors/:slug)
 * ========================================================================== */
export const ErrorsIndexPage: React.FC = () => {
  const [query, setQuery] = useState("");
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return PLAY_CONSOLE_ERRORS;
    return PLAY_CONSOLE_ERRORS.filter(
      (e) =>
        e.title.toLowerCase().includes(q) ||
        e.errorBannerText.toLowerCase().includes(q) ||
        e.subtitle.toLowerCase().includes(q)
    );
  }, [query]);

  return (
    <PublicLayout currentPath="/errors">
      <section className="gt-public-hero" aria-labelledby="errors-hub-heading">
        <div className="gt-container-public gt-stack-lg">
          <div className="gt-vibe-showcase">
            <div className="gt-stack-md">
              <span className="gt-hero-eyebrow gt-m-0">
                <AlertTriangle size={15} aria-hidden="true" />
                <span>{PLAY_CONSOLE_ERRORS.length} Exact-Match Play Console &amp; Closed Testing Error Diagnostics</span>
              </span>
              <h1 id="errors-hub-heading" className="gt-hero-h1 gt-m-0">
                Google Play Console{" "}
                <span className="gt-hero-highlight">Error &amp; Rejection</span> Encyclopedia
              </h1>
              <p className="gt-hero-sub gt-m-0">
                Paste the exact error message from Google Play Console, Play Store opt-in links, or Android ADB logcat to find root causes and step-by-step fixes before your 14-day testing clock stalls.
              </p>
            </div>
            <div>
              <img
                src={BLOG_CLUSTER_PNG_COVERS["play-console-troubleshooting"]!.src}
                alt={BLOG_CLUSTER_PNG_COVERS["play-console-troubleshooting"]!.alt}
                width={BLOG_CLUSTER_PNG_COVERS["play-console-troubleshooting"]!.width}
                height={BLOG_CLUSTER_PNG_COVERS["play-console-troubleshooting"]!.height}
                loading="eager"
                decoding="async"
                className="gt-vibe-img"
              />
            </div>
          </div>

          <Card>
            <div className="gt-blog-search-input-wrap">
              <Search size={18} className="gt-blog-search-icon" aria-hidden="true" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Paste exact Play Console error text (e.g. 'Item not found', 'ApiException: 10', 'More testing required', '16 KB', 'AD_ID')..."
                aria-label="Search Play Console errors"
                className="gt-input gt-blog-search-input"
              />
            </div>
          </Card>

          <div className="gt-grid-2">
            {filtered.map((err) => (
              <article key={err.slug} className="gt-plan-card gt-blog-card">
                <div className="gt-stack-sm">
                  <div className="gt-row-between">
                    <span className="gt-preview-badge">{err.severity}</span>
                    <span className="gt-small gt-muted">{err.surface}</span>
                  </div>
                  <h2 className="gt-card-title">
                    <SafeLink to={`/errors/${err.slug}`} className="gt-blog-card-title-link">
                      {err.title}
                    </SafeLink>
                  </h2>
                  <pre className="gt-code-pre">
                    <code>{err.errorBannerText}</code>
                  </pre>
                  <p className="gt-small gt-muted gt-m-0">{err.subtitle}</p>
                </div>
                <SafeLink to={`/errors/${err.slug}`} className="gt-cta-link gt-cta-secondary gt-cta-full">
                  <span>View root-cause fix steps</span>
                  <ArrowRight size={15} aria-hidden="true" />
                </SafeLink>
              </article>
            ))}
          </div>
        </div>
      </section>
    </PublicLayout>
  );
};

export const ErrorDetailPage: React.FC = () => {
  const { slug } = useParams<{ slug: string }>();
  const { isAuthenticated, isVerified } = useAuth();
  const startHref = isAuthenticated && isVerified ? "/app/new" : "/register?plan=standard";
  const errItem = getPlayConsoleErrorBySlug(slug);

  useEffect(() => {
    if (typeof document === "undefined" || !errItem) return;
    document.title = errItem.metaTitle;
    let canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement("link");
      canonical.setAttribute("rel", "canonical");
      document.head.appendChild(canonical);
    }
    canonical.setAttribute("href", `https://gootester.com/errors/${errItem.slug}`);
  }, [errItem]);

  if (!errItem) {
    return (
      <PublicLayout currentPath="/errors">
        <section className="gt-public-hero">
          <div className="gt-container-public gt-stack-md">
            <AlertBanner
              tone="warning"
              title="Error reference not found"
              message={`Browse all ${PLAY_CONSOLE_ERRORS.length} Google Play Console & closed testing error diagnostics below.`}
            />
            <SafeLink to="/errors" className="gt-cta-link gt-cta-primary">
              <ArrowLeft size={16} aria-hidden="true" />
              <span>All Play Console error fixes</span>
            </SafeLink>
          </div>
        </section>
      </PublicLayout>
    );
  }

  return (
    <PublicLayout currentPath={`/errors/${errItem.slug}`}>
      <section className="gt-public-hero" aria-labelledby="err-detail-heading">
        <div className="gt-container-public gt-stack-lg">
          <nav aria-label="Breadcrumb" className="gt-blog-breadcrumb">
            <SafeLink to="/">Home</SafeLink>
            <span aria-hidden="true">/</span>
            <SafeLink to="/errors">Error Encyclopedia</SafeLink>
            <span aria-hidden="true">/</span>
            <span>{errItem.slug}</span>
          </nav>

          <header className="gt-blog-post-header gt-stack-md">
            <div className="gt-row">
              <span className="gt-hero-eyebrow gt-m-0">
                <AlertTriangle size={14} aria-hidden="true" />
                <span>{errItem.severity} · {errItem.surface}</span>
              </span>
            </div>
            <h1 id="err-detail-heading" className="gt-page-title gt-blog-h1">
              {errItem.title}
            </h1>
            <p className="gt-hero-sub gt-m-0">{errItem.subtitle}</p>
            {(errItem as { directAnswer?: string }).directAnswer ? (
              <div className="gt-callout-card">
                <strong className="gt-small">Direct Answer Summary: </strong>
                <span className="gt-small gt-muted">
                  {(errItem as { directAnswer?: string }).directAnswer}
                </span>
              </div>
            ) : null}
            <div className="gt-blog-code-card">
              <div className="gt-blog-code-header">
                <span className="gt-small gt-mono">Exact Play Console / Runtime Error String</span>
              </div>
              <pre className="gt-code-pre">
                <code>{errItem.errorBannerText}</code>
              </pre>
            </div>
          </header>

          <div className="gt-split-layout">
            <div className="gt-stack-lg">
              <Card title="Root Causes">
                <ul className="gt-feature-list">
                  {errItem.rootCauses.map((rc, idx) => (
                    <li key={idx} className="gt-blog-step-item">
                      <AlertTriangle size={18} className="gt-icon-danger" aria-hidden="true" />
                      <div className="gt-stack-xs">
                        <strong>{rc.title}</strong>
                        <p className="gt-small gt-muted gt-m-0">{rc.detail}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              </Card>

              <Card title="Step-by-Step Resolution Playbook">
                <ol className="gt-blog-steps">
                  {errItem.fixSteps.map((st, idx) => (
                    <li key={idx} className="gt-blog-step-item">
                      <span className="gt-blog-step-badge">{idx + 1}</span>
                      <div className="gt-stack-xs">
                        <strong>{st.title}</strong>
                        <p className="gt-small gt-muted gt-m-0">{st.detail}</p>
                      </div>
                    </li>
                  ))}
                </ol>
              </Card>

              <Card title={`Verification Command / Fix (${errItem.diagnosticSnippet.filename})`}>
                <pre className="gt-code-pre">
                  <code>{errItem.diagnosticSnippet.code}</code>
                </pre>
              </Card>

              {errItem.sections.map((sec, idx) => (
                <Card key={idx}>
                  <section className="gt-stack-md">
                    <h2 className="gt-section-title">{sec.heading}</h2>
                    {sec.paragraphs.map((p, pIdx) => (
                      <p key={pIdx} className="gt-blog-p">
                        {p}
                      </p>
                    ))}
                  </section>
                </Card>
              ))}

              <Card title="Frequently Asked Questions">
                <div className="gt-stack-md">
                  {errItem.faqs.map((f, fIdx) => (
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
                title="Pre-Flight Setup Verification"
                subtitle="Included in every GOOtester plan ($6–$20)"
              >
                <div className="gt-stack-sm">
                  <p className="gt-small gt-muted gt-m-0">
                    Before your 14-day clock starts, GOOtester operations verifies your Google Group routing, country availability, and opt-in link so you never lose days to hidden 404s.
                  </p>
                  <SafeLink to={startHref} className="gt-cta-link gt-cta-primary gt-cta-full">
                    <span>Get started ($6–$20 / app)</span>
                    <ArrowRight size={15} aria-hidden="true" />
                  </SafeLink>
                </div>
              </Card>

              <Card title={`All ${PLAY_CONSOLE_ERRORS.length} Error Diagnostics`}>
                <ul className="gt-legal-toc">
                  {PLAY_CONSOLE_ERRORS.map((e) => (
                    <li key={e.slug}>
                      <SafeLink to={`/errors/${e.slug}`} className="gt-small">
                        {e.title.split(":")[0]}
                      </SafeLink>
                    </li>
                  ))}
                </ul>
              </Card>
            </aside>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
};

/* ============================================================================
 * 4. E-E-A-T PROVENANCE & EDITORIAL METHODOLOGY (/methodology)
 * ========================================================================== */
export const MethodologyPage: React.FC = () => {
  const { isAuthenticated, isVerified } = useAuth();
  const startHref = isAuthenticated && isVerified ? "/app/new" : "/register?plan=standard";

  return (
    <PublicLayout currentPath="/methodology">
      <section className="gt-public-hero" aria-labelledby="methodology-heading">
        <div className="gt-container-public gt-stack-lg">
          <div className="gt-section-header">
            <span className="gt-hero-eyebrow">
              <ShieldCheck size={15} aria-hidden="true" />
              <span>GOOtester V12 Provenance, Security &amp; Editorial Methodology Charter</span>
            </span>
            <h1 id="methodology-heading" className="gt-hero-h1">
              Truthful Evidence &amp;{" "}
              <span className="gt-hero-highlight">Zero-Conflation</span> Methodology
            </h1>
            <p className="gt-hero-sub">
              How GOOtester verifies Play Console setups, separates consented human closed testers from physical-device ADB hardware telemetry, protects developer credentials, and maintains our 80-guide Android engineering library and 2026 statistical benchmark dataset.
            </p>
            <div className="gt-row">
              <SafeLink to="/sample-reports" className="gt-cta-link gt-cta-primary">
                <span>Inspect sample deliverable blueprints</span>
                <ArrowRight size={16} aria-hidden="true" />
              </SafeLink>
              <SafeLink to="/benchmarks/google-play-closed-testing-2026" className="gt-cta-link gt-cta-secondary">
                <span>2026 Closed Testing Benchmark Dataset</span>
              </SafeLink>
              <SafeLink to={startHref} className="gt-cta-link gt-cta-secondary">
                <span>Launch a campaign ($6–$20)</span>
              </SafeLink>
            </div>
          </div>

          <div className="gt-stack-lg">
            {METHODOLOGY_PILLARS.map((pillar, idx) => (
              <Card key={pillar.id}>
                <section id={pillar.id} className="gt-stack-md">
                  <h2 className="gt-section-title">
                    {idx + 1}. {pillar.heading}
                  </h2>
                  <p className="gt-muted gt-m-0">{pillar.summary}</p>
                  {pillar.paragraphs.map((p, pIdx) => (
                    <p key={pIdx} className="gt-blog-p">
                      {p}
                    </p>
                  ))}
                  <ul className="gt-feature-list">
                    {pillar.invariants.map((inv, iIdx) => (
                      <li key={iIdx}>
                        <CheckCircle2 size={16} className="gt-pill-icon" aria-hidden="true" />
                        <span>{inv}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              </Card>
            ))}
          </div>
        </div>
      </section>
    </PublicLayout>
  );
};

/* ============================================================================
 * 5. OFFICIAL GITHUB ACTION & CI/CD INTEGRATIONS HUB (/integrations)
 * ========================================================================== */
const GHA_YAML_SNIPPET = `name: Android Closed Testing Release & GOOtester Sync

on:
  push:
    tags:
      - "v*"

jobs:
  release-closed-track:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-java@v4
        with:
          distribution: temurin
          java-version: "21"

      - name: Build Signed Release Android App Bundle (.aab)
        run: ./gradlew :app:bundleRelease --no-daemon

      - name: Sync Release Lineage & SHA-256 Provenance with GOOtester
        uses: nghi25211dd1488/gootester-ci-release-action@v1
        with:
          api-token: \${{ secrets.GOOTESTER_CI_TOKEN }}
          app-package: com.example.myapp
          version-code: "2"
          version-name: "1.0.1"
          aab-path: app/build/outputs/bundle/release/app-release.aab
          release-notes: "Resolved closed tester UI inset & stability feedback."`;

const BADGE_MARKDOWN_SNIPPET = `[![Google Play Closed Testing](https://gootester.com/badge/closed-testing.svg)](https://gootester.com)`;

export const IntegrationsHubPage: React.FC = () => {
  const { isAuthenticated, isVerified } = useAuth();
  const startHref = isAuthenticated && isVerified ? "/app/integrations" : "/register?plan=standard";
  const [copied, setCopied] = useState(false);
  const [copiedBadge, setCopiedBadge] = useState(false);

  const handleCopy = async () => {
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(GHA_YAML_SNIPPET);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }
    } catch {
      // Clipboard unavailable
    }
  };

  const handleCopyBadge = async () => {
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(BADGE_MARKDOWN_SNIPPET);
        setCopiedBadge(true);
        setTimeout(() => setCopiedBadge(false), 2000);
      }
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <PublicLayout currentPath="/integrations">
      <section className="gt-public-hero" aria-labelledby="integrations-hub-heading">
        <div className="gt-container-public gt-stack-lg">
          <div className="gt-vibe-showcase">
            <div className="gt-stack-md">
              <span className="gt-hero-eyebrow gt-m-0">
                <Terminal size={15} aria-hidden="true" />
                <span>Open-Source Node 20 GitHub Action · Scoped CI Bridge (/api/v1/ci/release)</span>
              </span>
              <h1 id="integrations-hub-heading" className="gt-hero-h1 gt-m-0">
                Android Closed Testing{" "}
                <span className="gt-hero-highlight">CI/CD &amp; GitHub Action</span>
              </h1>
              <p className="gt-hero-sub gt-m-0">
                Automate multi-release <span className="gt-mono">versionCode</span> lineage, deterministic <span className="gt-mono">.aab</span> SHA-256 provenance, and 14-day closed testing status summaries directly from GitHub Actions, Fastlane, or EAS Build — without ever sharing Google Play Console credentials.
              </p>
              <div className="gt-row">
                <a
                  href="https://github.com/nghi25211dd1488/gootester-ci-release-action"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="gt-cta-link gt-cta-primary"
                >
                  <span>View Open-Source Action on GitHub (@v1)</span>
                  <ArrowRight size={16} aria-hidden="true" />
                </a>
                <SafeLink to={startHref} className="gt-cta-link gt-cta-secondary">
                  <span>Generate Scoped CI Key</span>
                </SafeLink>
              </div>
            </div>
            <div>
              <img
                src={LANDING_STUDIO_ASSETS.hubCicdIntegrations3d.src}
                alt={LANDING_STUDIO_ASSETS.hubCicdIntegrations3d.alt}
                width={LANDING_STUDIO_ASSETS.hubCicdIntegrations3d.width}
                height={LANDING_STUDIO_ASSETS.hubCicdIntegrations3d.height}
                loading="eager"
                decoding="async"
                className="gt-vibe-img"
              />
            </div>
          </div>

          <div className="gt-grid-3">
            <Card title="1. Multi-Release Evidence Lineage">
              <p className="gt-small gt-muted gt-m-0">
                Shipping 2–3 incremental <span className="gt-mono">.aab</span> builds during your 14-day closed test proves active bug resolution when answering Google Play&apos;s 3 Production Access questions — without resetting existing tester opt-ins.
              </p>
            </Card>
            <Card title="2. Deterministic SHA-256 Provenance">
              <p className="gt-small gt-muted gt-m-0">
                Computes the exact 64-character hex <span className="gt-mono">SHA-256</span> digest of your signed <span className="gt-mono">app-release.aab</span> locally on your GitHub runner and binds it to your campaign release record.
              </p>
            </Card>
            <Card title="3. Scoped Zero-Secret Tokens">
              <p className="gt-small gt-muted gt-m-0">
                Uses revocable <span className="gt-mono">ci:release</span> and <span className="gt-mono">ci:read</span> tokens issued in <span className="gt-mono">dashboard.gootester.com</span>. Your Google Play service account JSON and upload keystore stay strictly inside your own repo secrets.
              </p>
            </Card>
          </div>

          <div className="gt-blog-code-card">
            <div className="gt-row-between gt-blog-code-header">
              <span className="gt-small gt-mono">.github/workflows/closed-testing-sync.yml</span>
              <button type="button" className="gt-btn gt-btn--ghost gt-btn--sm" onClick={handleCopy}>
                {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
                <span>{copied ? "Copied YAML" : "Copy workflow"}</span>
              </button>
            </div>
            <pre className="gt-code-pre">
              <code>{GHA_YAML_SNIPPET}</code>
            </pre>
          </div>

          <Card
            title="REST API Endpoints for Fastlane, GitLab CI, Bitrise & Codemagic"
            subtitle="Zero-dependency HTTP JSON endpoints available on every GOOtester campaign:"
          >
            <div className="gt-grid-2">
              <div className="gt-stack-xs">
                <strong className="gt-mono gt-small">POST https://gootester.com/api/v1/ci/release</strong>
                <p className="gt-small gt-muted gt-m-0">
                  Requires <span className="gt-mono">Authorization: Bearer gt_live_...</span> (<span className="gt-mono">ci:release</span> scope) and <span className="gt-mono">Idempotency-Key</span>. Records <span className="gt-mono">app_package</span>, <span className="gt-mono">version_code</span>, <span className="gt-mono">version_name</span>, <span className="gt-mono">aab_sha256</span>, and <span className="gt-mono">release_notes</span>.
                </p>
              </div>
              <div className="gt-stack-xs">
                <strong className="gt-mono gt-small">GET https://gootester.com/api/v1/ci/status?app_package=...</strong>
                <p className="gt-small gt-muted gt-m-0">
                  Requires <span className="gt-mono">ci:read</span> scope. Returns current observed human tester opt-ins, GOOtester service clock days (distinct from Google Play Console&apos;s counter), and separate physical-device ARM64 ADB QA status.
                </p>
              </div>
            </div>
          </Card>

          <Card
            title="Embeddable GitHub README Badge & OpenAPI 3.1.0 Spec"
            subtitle="Add a zero-tracking SVG closed testing badge to your Android repository README or import our OpenAPI 3.1.0 schema into AI agents & MCP tools:"
          >
            <div className="gt-stack-md">
              <div className="gt-row">
                <img
                  src="/badge/closed-testing.svg"
                  alt="Google Play Closed Testing — 12+ Testers · 14 Days"
                  width={268}
                  height={20}
                  loading="lazy"
                />
                <a href="/openapi.json" className="gt-cta-link gt-cta-secondary">
                  <span>OpenAPI 3.1.0 (/openapi.json)</span>
                </a>
              </div>
              <div className="gt-blog-code-card">
                <div className="gt-row-between gt-blog-code-header">
                  <span className="gt-small gt-mono">README.md</span>
                  <button type="button" className="gt-btn gt-btn--ghost gt-btn--sm" onClick={handleCopyBadge}>
                    {copiedBadge ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
                    <span>{copiedBadge ? "Copied Badge" : "Copy Markdown"}</span>
                  </button>
                </div>
                <pre className="gt-code-pre">
                  <code>{BADGE_MARKDOWN_SNIPPET}</code>
                </pre>
              </div>
            </div>
          </Card>
        </div>
      </section>
    </PublicLayout>
  );
};
