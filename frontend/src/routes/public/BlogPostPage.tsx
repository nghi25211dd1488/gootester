import React, { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  FileText,
  Sparkles,
  Tag,
  Terminal
} from "lucide-react";
import { AlertBanner, Card, PublicLayout, SafeLink } from "../../components";
import { resolveBlogArticlePngCover } from "../../assets";
import {
  BLOG_ARTICLES,
  getBlogArticleBySlug,
  getRelatedBlogArticles,
  type BlogArticle
} from "../../../../src/lib/blog_articles.js";
import { useAuth } from "../../hooks/useAuth";
import "../../features/customer/customer.css";

export const BlogPostPage: React.FC = () => {
  const { slug } = useParams<{ slug: string }>();
  const { isAuthenticated, isVerified } = useAuth();
  const startHref = isAuthenticated && isVerified ? "/app/new" : "/register?plan=standard";

  const article = getBlogArticleBySlug(slug);
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);
  const [copiedCodeKey, setCopiedCodeKey] = useState<string | null>(null);

  useEffect(() => {
    if (typeof document === "undefined") return;
    if (article) {
      document.title = article.metaTitle || `${article.title} — GOOtester`;
      let canonicalLink = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
      if (!canonicalLink) {
        canonicalLink = document.createElement("link");
        canonicalLink.setAttribute("rel", "canonical");
        document.head.appendChild(canonicalLink);
      }
      canonicalLink.setAttribute("href", `https://gootester.com/blog/${article.slug}`);
    } else {
      document.title = "Guide Not Found — GOOtester Engineering Blog";
    }
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
    }
  }, [article]);

  if (!article) {
    return (
      <PublicLayout currentPath="/blog">
        <section className="gt-public-hero">
          <div className="gt-container-public gt-stack-lg">
            <AlertBanner
              tone="warning"
              title="Engineering guide not found (HTTP 404)"
              message="The requested blog guide slug does not exist. Browse our complete 54-guide Google Play Closed Testing library below."
            />
            <div className="gt-row">
              <SafeLink to="/blog" className="gt-cta-link gt-cta-primary">
                <ArrowLeft size={16} aria-hidden="true" />
                <span>Browse all {BLOG_ARTICLES.length} engineering guides</span>
              </SafeLink>
              <SafeLink to="/pricing" className="gt-cta-link gt-cta-secondary">
                <span>View per-app plans ($6–$20)</span>
              </SafeLink>
            </div>
          </div>
        </section>
      </PublicLayout>
    );
  }

  const relatedArticles = getRelatedBlogArticles(article, 3);
  const sameClusterArticles = BLOG_ARTICLES.filter(
    (a) => a.category === article.category && a.slug !== article.slug
  );

  const handleCopyCode = async (code: string, key: string) => {
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(code);
        setCopiedCodeKey(key);
        setTimeout(() => setCopiedCodeKey(null), 2000);
      }
    } catch {
      // Clipboard API unavailable
    }
  };

  return (
    <PublicLayout currentPath={`/blog/${article.slug}`}>
      <section className="gt-public-hero" aria-labelledby="blog-post-title">
        <div className="gt-container-public gt-stack-lg">
          {/* BREADCRUMB NAVIGATION */}
          <nav aria-label="Breadcrumb" className="gt-blog-breadcrumb">
            <SafeLink to="/">Home</SafeLink>
            <span aria-hidden="true">/</span>
            <SafeLink to="/blog">Engineering Blog</SafeLink>
            <span aria-hidden="true">/</span>
            <SafeLink to={`/blog/topic/${article.category}`}>{article.categoryLabel}</SafeLink>
            <span aria-hidden="true">/</span>
            <span className="gt-mono">Guide #{String(article.guideNumber).padStart(2, "0")}</span>
          </nav>

          {/* ARTICLE HEADER */}
          <header className="gt-blog-post-header gt-stack-md">
            <div className="gt-row">
              <span className="gt-hero-eyebrow gt-m-0">
                <Sparkles size={14} aria-hidden="true" />
                <span>
                  Guide #{String(article.guideNumber).padStart(2, "0")} · {article.categoryLabel}
                </span>
              </span>
              <span className="gt-preview-badge">
                <Clock size={13} aria-hidden="true" />
                <span>{article.readingTimeMinutes} min read</span>
              </span>
              <span className="gt-preview-badge">
                <FileText size={13} aria-hidden="true" />
                <span>{(article.wordCount || 1350).toLocaleString("en-US")} words</span>
              </span>
              <span className="gt-preview-badge">
                <Calendar size={13} aria-hidden="true" />
                <span>Verified {article.updatedAt}</span>
              </span>
            </div>

            <h1 id="blog-post-title" className="gt-page-title gt-blog-h1">
              {article.title}
            </h1>

            <p className="gt-hero-sub gt-m-0">{article.subtitle}</p>

            {(article as { directAnswer?: string }).directAnswer ? (
              <div className="gt-callout-card">
                <strong className="gt-small">Direct Answer Summary: </strong>
                <span className="gt-small gt-muted">
                  {(article as { directAnswer?: string }).directAnswer}
                </span>
              </div>
            ) : null}

            <div className="gt-row-between gt-blog-author-bar">
              <div className="gt-row">
                <div className="gt-app-monogram" aria-hidden="true">
                  GT
                </div>
                <div>
                  <div className="gt-small">
                    <strong>{article.author.name}</strong>
                  </div>
                  <div className="gt-small gt-muted">{article.author.role}</div>
                </div>
              </div>
              <div className="gt-blog-tag-row">
                {article.tags.map((tag) => (
                  <span key={tag} className="gt-blog-tag-pill">
                    <Tag size={11} aria-hidden="true" />
                    <span>{tag}</span>
                  </span>
                ))}
              </div>
            </div>
          </header>

          {/* HERO STUDIO 3D PNG ILLUSTRATION */}
          {(() => {
            const heroPng = resolveBlogArticlePngCover(article.slug, article.category);
            return (
              <figure className="gt-blog-figure">
                <img
                  src={heroPng.src}
                  alt={article.heroImage.alt || heroPng.alt}
                  width={heroPng.width}
                  height={heroPng.height}
                  className="gt-blog-hero-img"
                  loading="eager"
                  decoding="async"
                />
                <figcaption className="gt-blog-figcaption">{article.heroImage.caption}</figcaption>
              </figure>
            );
          })()}

          {/* GEO CITATION-READY TL;DR KEY TAKEAWAYS */}
          <section className="gt-blog-takeaways-box" aria-labelledby="key-takeaways-heading">
            <div className="gt-row">
              <BookOpen size={18} aria-hidden="true" />
              <h2 id="key-takeaways-heading" className="gt-card-title gt-m-0">
                Executive Summary &amp; Citation-Ready Key Takeaways (TL;DR)
              </h2>
            </div>
            <ul className="gt-feature-list gt-mt-sm">
              {article.keyTakeaways.map((item, idx) => (
                <li key={idx}>
                  <CheckCircle2 size={17} className="gt-pill-icon" aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </section>

          {/* MAIN ARTICLE BODY + STICKY SIDEBAR */}
          <div className="gt-split-layout">
            <article className="gt-blog-article gt-stack-lg">
              {article.sections.map((sec, secIdx) => (
                <React.Fragment key={sec.id}>
                  <Card>
                    <section id={sec.id} className="gt-stack-md">
                      <h2 className="gt-section-title">
                        {secIdx + 1}. {sec.heading}
                      </h2>

                      {sec.paragraphs.map((para, pIdx) => (
                        <p key={pIdx} className="gt-blog-p">
                          {para}
                        </p>
                      ))}

                      {sec.callout ? (
                        <AlertBanner
                          tone={sec.callout.tone}
                          title={sec.callout.title}
                          message={sec.callout.body}
                        />
                      ) : null}

                      {sec.numberedSteps && sec.numberedSteps.length > 0 ? (
                        <ol className="gt-blog-steps">
                          {sec.numberedSteps.map((st, sIdx) => (
                            <li key={sIdx} className="gt-blog-step-item">
                              <span className="gt-blog-step-badge">{sIdx + 1}</span>
                              <div className="gt-stack-xs">
                                <strong>{st.title}</strong>
                                <p className="gt-small gt-muted gt-m-0">{st.detail}</p>
                              </div>
                            </li>
                          ))}
                        </ol>
                      ) : null}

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

                      {sec.table ? (
                        <div className="gt-table-region">
                          <table className="gt-table">
                            {sec.table.caption ? (
                              <caption className="gt-blog-table-caption">{sec.table.caption}</caption>
                            ) : null}
                            <thead>
                              <tr>
                                {sec.table.headers.map((h, hIdx) => (
                                  <th key={hIdx} scope="col">
                                    {h}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {sec.table.rows.map((row, rIdx) => (
                                <tr key={rIdx}>
                                  {row.map((cell, cIdx) => (
                                    <td key={cIdx}>{cell}</td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ) : null}

                      {sec.codeBlock ? (
                        <div className="gt-blog-code-card">
                          <div className="gt-row-between gt-blog-code-header">
                            <span className="gt-row gt-small gt-mono">
                              <Terminal size={14} aria-hidden="true" />
                              <span>{sec.codeBlock.filename || sec.codeBlock.language}</span>
                            </span>
                            <button
                              type="button"
                              className="gt-btn gt-btn--ghost gt-btn--sm"
                              onClick={() => handleCopyCode(sec.codeBlock!.code, `${sec.id}-code`)}
                            >
                              {copiedCodeKey === `${sec.id}-code` ? (
                                <>
                                  <Check size={14} aria-hidden="true" />
                                  <span>Copied</span>
                                </>
                              ) : (
                                <>
                                  <Copy size={14} aria-hidden="true" />
                                  <span>Copy</span>
                                </>
                              )}
                            </button>
                          </div>
                          <pre className="gt-code-pre">
                            <code>{sec.codeBlock.code}</code>
                          </pre>
                        </div>
                      ) : null}

                      {sec.subsections && sec.subsections.length > 0
                        ? sec.subsections.map((sub, subIdx) => (
                            <div key={subIdx} className="gt-blog-subsection gt-stack-sm">
                              <h3 className="gt-card-title">{sub.subheading}</h3>
                              {sub.paragraphs.map((sp, spIdx) => (
                                <p key={spIdx} className="gt-blog-p">
                                  {sp}
                                </p>
                              ))}
                              {sub.bullets && sub.bullets.length > 0 ? (
                                <ul className="gt-feature-list">
                                  {sub.bullets.map((sb, sbIdx) => (
                                    <li key={sbIdx}>
                                      <CheckCircle2 size={15} className="gt-pill-icon" aria-hidden="true" />
                                      <span>{sb}</span>
                                    </li>
                                  ))}
                                </ul>
                              ) : null}
                              {sub.codeBlock ? (
                                <div className="gt-blog-code-card">
                                  <div className="gt-row-between gt-blog-code-header">
                                    <span className="gt-row gt-small gt-mono">
                                      <Terminal size={14} aria-hidden="true" />
                                      <span>{sub.codeBlock.filename || sub.codeBlock.language}</span>
                                    </span>
                                  </div>
                                  <pre className="gt-code-pre">
                                    <code>{sub.codeBlock.code}</code>
                                  </pre>
                                </div>
                              ) : null}
                              {sub.callout ? (
                                <AlertBanner
                                  tone={sub.callout.tone}
                                  title={sub.callout.title}
                                  message={sub.callout.body}
                                />
                              ) : null}
                            </div>
                          ))
                        : null}
                    </section>
                  </Card>

                  {/* INLINE ARCHITECTURAL WORKFLOW DIAGRAM AFTER SECTION 2 */}
                  {secIdx === 1 && article.diagramImage ? (
                    <figure className="gt-blog-figure">
                      <img
                        src={article.diagramImage.src}
                        alt={article.diagramImage.alt}
                        width={800}
                        height={300}
                        loading="lazy"
                        decoding="async"
                        className="gt-blog-diagram-img"
                      />
                      <figcaption className="gt-blog-figcaption">
                        {article.diagramImage.caption}
                      </figcaption>
                    </figure>
                  ) : null}
                </React.Fragment>
              ))}

              {/* VERIFICATION CHECKLIST */}
              {article.checklist && article.checklist.length > 0 ? (
                <Card>
                  <section id="verification-checklist" className="gt-stack-md">
                    <h2 className="gt-section-title">
                      Actionable Pre-Submission Verification Checklist
                    </h2>
                    <p className="gt-small gt-muted gt-m-0">
                      Run through every verification checkpoint below before starting your 14-day closed testing window or submitting your Production Access questionnaire in Google Play Console:
                    </p>
                    <ul className="gt-feature-list">
                      {article.checklist.map((item, idx) => (
                        <li key={idx}>
                          <CheckCircle2 size={17} className="gt-pill-icon" aria-hidden="true" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </section>
                </Card>
              ) : null}

              {/* ARTICLE-SPECIFIC FAQ ACCORDION */}
              {article.faqs && article.faqs.length > 0 ? (
                <Card>
                  <section id="article-faq" className="gt-stack-md">
                    <h2 className="gt-section-title">
                      Frequently Asked Questions: {article.title.split(":")[0]}
                    </h2>
                    <div className="gt-faq-list">
                      {article.faqs.map((faq, idx) => {
                        const isOpen = openFaqIndex === idx;
                        return (
                          <div key={idx} className="gt-faq-item">
                            <button
                              type="button"
                              className="gt-faq-trigger"
                              aria-expanded={isOpen}
                              onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                            >
                              <span>{faq.question}</span>
                              {isOpen ? (
                                <ChevronUp size={18} aria-hidden="true" />
                              ) : (
                                <ChevronDown size={18} aria-hidden="true" />
                              )}
                            </button>
                            {isOpen ? <div className="gt-faq-panel">{faq.answer}</div> : null}
                          </div>
                        );
                      })}
                    </div>
                  </section>
                </Card>
              ) : null}

              {/* BOTTOM CONVERSION CTA BANNER */}
              <div className="gt-next-action-card">
                <div className="gt-stack-xs">
                  <h2 className="gt-card-title gt-m-0">
                    Ready to complete your 12-tester, 14-day Google Play Closed Test?
                  </h2>
                  <p className="gt-small gt-muted gt-m-0">
                    One-time per-app plans ($6 Basic · $12 Standard · $20 Premium). Service clock starts only after Play Console Google Group (testers@gootester.com) setup verification.
                  </p>
                </div>
                <div className="gt-row">
                  <SafeLink to={startHref} className="gt-cta-link gt-cta-dark">
                    <span>Get started ($6–$20 / app)</span>
                    <ArrowRight size={16} aria-hidden="true" />
                  </SafeLink>
                  <SafeLink to="/pricing" className="gt-cta-link gt-cta-secondary">
                    <span>Compare plans</span>
                  </SafeLink>
                </div>
              </div>
            </article>

            {/* STICKY TABLE OF CONTENTS & CLUSTER SIDEBAR */}
            <aside className="gt-sticky-panel gt-stack-md" aria-label="Article table of contents">
              <Card title="Table of contents">
                <ol className="gt-legal-toc">
                  {article.sections.map((sec, idx) => (
                    <li key={sec.id}>
                      <a href={`#${sec.id}`} className="gt-small">
                        {idx + 1}. {sec.heading}
                      </a>
                    </li>
                  ))}
                  {article.checklist && article.checklist.length > 0 ? (
                    <li>
                      <a href="#verification-checklist" className="gt-small">
                        Verification Checklist
                      </a>
                    </li>
                  ) : null}
                  {article.faqs && article.faqs.length > 0 ? (
                    <li>
                      <a href="#article-faq" className="gt-small">
                        Article FAQs ({article.faqs.length})
                      </a>
                    </li>
                  ) : null}
                </ol>
              </Card>

              <Card
                title="Per-App Closed Testing Plans"
                subtitle="One-time USD payment per app · Zero subscriptions"
              >
                <div className="gt-stack-sm">
                  <ul className="gt-feature-list">
                    <li>
                      <CheckCircle2 size={15} className="gt-pill-icon" aria-hidden="true" />
                      <span>
                        <strong>Basic ($6)</strong>: 12 human testers · 14 days
                      </span>
                    </li>
                    <li>
                      <CheckCircle2 size={15} className="gt-pill-icon" aria-hidden="true" />
                      <span>
                        <strong>Standard ($12)</strong>: 15 human testers · 14d + 2 buffer days + ADB QA
                      </span>
                    </li>
                    <li>
                      <CheckCircle2 size={15} className="gt-pill-icon" aria-hidden="true" />
                      <span>
                        <strong>Premium ($20)</strong>: 25 human testers · 21d + 3 buffer days
                      </span>
                    </li>
                  </ul>
                  <SafeLink to={startHref} className="gt-cta-link gt-cta-primary gt-cta-full">
                    <span>Launch campaign</span>
                    <ArrowRight size={15} aria-hidden="true" />
                  </SafeLink>
                </div>
              </Card>

              <Card title={`More in ${article.categoryLabel}`}>
                <ul className="gt-legal-toc">
                  {sameClusterArticles.map((cArt) => (
                    <li key={cArt.slug}>
                      <SafeLink to={`/blog/${cArt.slug}`} className="gt-small">
                        #{String(cArt.guideNumber).padStart(2, "0")} · {cArt.title}
                      </SafeLink>
                    </li>
                  ))}
                  <li>
                    <SafeLink to="/blog" className="gt-small">
                      <strong>View all {BLOG_ARTICLES.length} engineering guides →</strong>
                    </SafeLink>
                  </li>
                </ul>
              </Card>
            </aside>
          </div>

          {/* RELATED GUIDES GRID */}
          <section className="gt-public-section" aria-labelledby="related-guides-heading">
            <div className="gt-stack-md">
              <div className="gt-row-between">
                <h2 id="related-guides-heading" className="gt-section-title">
                  Related Google Play Engineering Guides
                </h2>
                <SafeLink to="/blog" className="gt-cta-link gt-cta-secondary">
                  <span>All {BLOG_ARTICLES.length} guides</span>
                  <ArrowRight size={15} aria-hidden="true" />
                </SafeLink>
              </div>
              <div className="gt-grid-3">
                {relatedArticles.map((rel: BlogArticle) => {
                  const relPng = resolveBlogArticlePngCover(rel.slug, rel.category);
                  return (
                  <article key={rel.slug} className="gt-plan-card gt-blog-card">
                    <div className="gt-stack-sm">
                      <SafeLink to={`/blog/${rel.slug}`} className="gt-blog-card-thumb-link">
                        <img
                          src={relPng.src}
                          alt={rel.title}
                          width={relPng.width}
                          height={relPng.height}
                          loading="lazy"
                          decoding="async"
                          className="gt-blog-card-img"
                        />
                      </SafeLink>
                      <span className="gt-preview-badge">
                        Guide #{String(rel.guideNumber).padStart(2, "0")} · {rel.categoryLabel}
                      </span>
                      <h3 className="gt-card-title">
                        <SafeLink to={`/blog/${rel.slug}`} className="gt-blog-card-title-link">
                          {rel.title}
                        </SafeLink>
                      </h3>
                      <p className="gt-small gt-muted gt-m-0">{rel.subtitle}</p>
                    </div>
                    <SafeLink to={`/blog/${rel.slug}`} className="gt-cta-link gt-cta-secondary gt-cta-full">
                      <span>Read guide ({rel.readingTimeMinutes} min)</span>
                      <ArrowRight size={15} aria-hidden="true" />
                    </SafeLink>
                  </article>
                  );
                })}
              </div>
            </div>
          </section>
        </div>
      </section>
    </PublicLayout>
  );
};
