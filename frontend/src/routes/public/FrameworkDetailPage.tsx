import React, { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Terminal
} from "lucide-react";
import {
  FRAMEWORK_PLAYBOOKS,
  getFrameworkPlaybookBySlug
} from "virtual:seo-frameworks-data";
import { AlertBanner, Card, PublicLayout, SafeInlineText, SafeLink } from "../../components";
import { formatDetailSeoTitle, formatSeoDescription } from "../../../../src/lib/seo_titles.js";
import { applySeoHead } from "../../lib/seoHead";
import { useAuth } from "../../hooks/useAuth";
import "../../styles/site.css";

export const FrameworkDetailPage: React.FC = () => {
  const { slug } = useParams<{ slug: string }>();
  const { isAuthenticated, isVerified } = useAuth();
  const startHref = isAuthenticated && isVerified ? "/app/new" : "/register?plan=standard";
  const fw = getFrameworkPlaybookBySlug(slug);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!fw) return;
    applySeoHead({
      title: formatDetailSeoTitle(fw.metaTitle || fw.title),
      description: formatSeoDescription(fw.metaDescription || fw.subtitle),
      canonicalPath: `/frameworks/${fw.slug}`
    });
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
            <p className="gt-hero-sub gt-m-0">
              <SafeInlineText text={fw.subtitle} />
            </p>

            {fw.directAnswer ? (
              <div className="gt-callout-card">
                <strong className="gt-small">Direct Answer Summary: </strong>
                <span className="gt-small gt-muted">
                  <SafeInlineText text={fw.directAnswer} />
                </span>
              </div>
            ) : null}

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
              <Card title={`${fw.gotchas.length} Critical Play Console Gotchas for ${fw.stackName} Apps`}>
                <ol className="gt-blog-steps">
                  {fw.gotchas.map((g, idx) => (
                    <li key={idx} className="gt-blog-step-item">
                      <span className="gt-blog-step-badge">{idx + 1}</span>
                      <div className="gt-stack-xs">
                        <strong>
                          <SafeInlineText text={g.title} />
                        </strong>
                        <p className="gt-small gt-muted gt-m-0">
                          <SafeInlineText text={g.detail} />
                        </p>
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
                        <SafeInlineText text={p} />
                      </p>
                    ))}
                    {sec.bullets && sec.bullets.length > 0 ? (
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
                    ) : null}
                  </section>
                </Card>
              ))}

              {/* FAQS */}
              <Card title={`${fw.stackName} Closed Testing FAQs`}>
                <div className="gt-stack-md">
                  {fw.faqs.map((f, fIdx) => (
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
