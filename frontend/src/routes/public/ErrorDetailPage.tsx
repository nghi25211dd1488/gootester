import React, { useEffect } from "react";
import { useParams } from "react-router-dom";
import { AlertTriangle, ArrowLeft, ArrowRight } from "lucide-react";
import {
  PLAY_CONSOLE_ERRORS,
  getPlayConsoleErrorBySlug
} from "virtual:seo-errors-data";
import { AlertBanner, Card, PublicLayout, SafeInlineText, SafeLink } from "../../components";
import { formatDetailSeoTitle, formatSeoDescription } from "../../../../src/lib/seo_titles.js";
import { applySeoHead } from "../../lib/seoHead";
import { useAuth } from "../../hooks/useAuth";
import "../../styles/site.css";

export const ErrorDetailPage: React.FC = () => {
  const { slug } = useParams<{ slug: string }>();
  const { isAuthenticated, isVerified } = useAuth();
  const startHref = isAuthenticated && isVerified ? "/app/new" : "/register?plan=standard";
  const errItem = getPlayConsoleErrorBySlug(slug);

  useEffect(() => {
    if (!errItem) return;
    applySeoHead({
      title: formatDetailSeoTitle(errItem.metaTitle || errItem.title),
      description: formatSeoDescription(errItem.metaDescription || errItem.subtitle),
      canonicalPath: `/errors/${errItem.slug}`
    });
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
            <p className="gt-hero-sub gt-m-0">
              <SafeInlineText text={errItem.subtitle} />
            </p>
            {errItem.directAnswer ? (
              <div className="gt-callout-card">
                <strong className="gt-small">Direct Answer Summary: </strong>
                <span className="gt-small gt-muted">
                  <SafeInlineText text={errItem.directAnswer} />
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
                        <strong>
                          <SafeInlineText text={rc.title} />
                        </strong>
                        <p className="gt-small gt-muted gt-m-0">
                          <SafeInlineText text={rc.detail} />
                        </p>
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
                        <strong>
                          <SafeInlineText text={st.title} />
                        </strong>
                        <p className="gt-small gt-muted gt-m-0">
                          <SafeInlineText text={st.detail} />
                        </p>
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
                        <SafeInlineText text={p} />
                      </p>
                    ))}
                  </section>
                </Card>
              ))}

              <Card title="Frequently Asked Questions">
                <div className="gt-stack-md">
                  {errItem.faqs.map((f, fIdx) => (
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
