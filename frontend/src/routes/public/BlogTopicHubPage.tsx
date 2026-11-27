import React, { useEffect, useMemo } from "react";
import { useParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, Clock, FileText, Layers, Sparkles } from "lucide-react";
import { AlertBanner, Card, PublicLayout, SafeInlineText, SafeLink } from "../../components";
import { BLOG_CLUSTER_PNG_COVERS, resolveBlogArticlePngCover } from "../../assets";
import { BLOG_CATEGORIES, BLOG_INDEX_ITEMS } from "../../lib/blogLoader";
import { BLOG_TOPIC_SEO, formatDetailSeoTitle, formatSeoDescription } from "../../../../src/lib/seo_titles.js";
import { applySeoHead } from "../../lib/seoHead";
import { useAuth } from "../../hooks/useAuth";
import "../../styles/site.css";

export const BlogTopicHubPage: React.FC = () => {
  const { category } = useParams<{ category: string }>();
  const { isAuthenticated, isVerified } = useAuth();
  const startHref = isAuthenticated && isVerified ? "/app/new" : "/register?plan=standard";

  const catMeta = BLOG_CATEGORIES.find((c) => c.id === category);
  const clusterArticles = useMemo(
    () => BLOG_INDEX_ITEMS.filter((a) => a.category === category),
    [category]
  );

  useEffect(() => {
    if (!catMeta) return;
    const topicSeo = BLOG_TOPIC_SEO[catMeta.id as keyof typeof BLOG_TOPIC_SEO];
    applySeoHead({
      title: topicSeo?.title || formatDetailSeoTitle(catMeta.label),
      description: topicSeo?.description || formatSeoDescription(catMeta.description),
      canonicalPath: `/blog/topic/${catMeta.id}`
    });
  }, [catMeta]);

  if (!catMeta) {
    return (
      <PublicLayout currentPath="/blog">
        <section className="gt-public-hero">
          <div className="gt-container-public gt-stack-md">
            <AlertBanner
              tone="warning"
              title="Topic cluster not found"
              message={`Choose one of our ${BLOG_CATEGORIES.length} Google Play Closed Testing engineering topic clusters below.`}
            />
            <SafeLink to="/blog" className="gt-cta-link gt-cta-primary">
              <ArrowLeft size={16} aria-hidden="true" />
              <span>Browse all {BLOG_INDEX_ITEMS.length} engineering guides</span>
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
                  <span>All {BLOG_INDEX_ITEMS.length} engineering guides</span>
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
                  fetchPriority="high"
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

          {clusterArticles.length === 0 ? (
            <Card title="No guides in this topic cluster yet">
              <p className="gt-muted gt-m-0">Explore all guides in our Engineering Blog.</p>
            </Card>
          ) : (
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
                      <p className="gt-small gt-muted gt-m-0">
                        <SafeInlineText text={article.subtitle} />
                      </p>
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
          )}
        </div>
      </section>
    </PublicLayout>
  );
};
