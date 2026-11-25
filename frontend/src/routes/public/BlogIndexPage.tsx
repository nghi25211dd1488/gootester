import React, { useMemo, useState } from "react";
import { ArrowRight, BookOpen, CheckCircle2, Clock, FileText, Search, Sparkles, Tag } from "lucide-react";
import { Card, PublicLayout, SafeLink } from "../../components";
import { BLOG_CLUSTER_PNG_COVERS } from "../../assets";
import {
  BLOG_ARTICLES,
  BLOG_CATEGORIES,
  type BlogArticle,
  type BlogCategoryId
} from "../../../../src/lib/blog_articles.js";
import { useAuth } from "../../hooks/useAuth";
import "../../features/customer/customer.css";

export const BlogIndexPage: React.FC = () => {
  const { isAuthenticated, isVerified } = useAuth();
  const startHref = isAuthenticated && isVerified ? "/app/new" : "/register?plan=standard";

  const [selectedCategory, setSelectedCategory] = useState<BlogCategoryId | "all">("all");
  const [searchQuery, setSearchQuery] = useState("");

  const totalWords = useMemo(
    () => BLOG_ARTICLES.reduce((acc, art) => acc + (art.wordCount || 1250), 0),
    []
  );

  const featuredArticles = useMemo(
    () => BLOG_ARTICLES.filter((art) => art.featured),
    []
  );

  const filteredArticles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return BLOG_ARTICLES.filter((art) => {
      if (selectedCategory !== "all" && art.category !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      const haystack = [
        art.title,
        art.subtitle,
        art.metaDescription,
        art.categoryLabel,
        ...(art.tags || []),
        ...(art.keyTakeaways || [])
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [selectedCategory, searchQuery]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { all: BLOG_ARTICLES.length };
    for (const cat of BLOG_CATEGORIES) {
      counts[cat.id] = BLOG_ARTICLES.filter((a) => a.category === cat.id).length;
    }
    return counts;
  }, []);

  return (
    <PublicLayout currentPath="/blog">
      {/* HERO HEADER */}
      <section className="gt-public-hero" aria-labelledby="blog-hero-heading">
        <div className="gt-container-public gt-stack-lg">
          <div className="gt-section-header">
            <span className="gt-hero-eyebrow">
              <BookOpen size={15} aria-hidden="true" />
              <span>
                {BLOG_ARTICLES.length} In-Depth Engineering Guides · {totalWords.toLocaleString("en-US")}+ Words · 2026 Play Console Mandate
              </span>
            </span>
            <h1 id="blog-hero-heading" className="gt-hero-h1">
              Google Play Closed Testing &amp;{" "}
              <span className="gt-hero-highlight">Android Release Engineering</span> Hub
            </h1>
            <p className="gt-hero-sub">
              Deep technical guides on Google Play&apos;s 12-tester / 14-day closed testing rule (formerly 20 testers), fixing &ldquo;Item not found&rdquo; HTTP 404 opt-in errors, recovering from &ldquo;More testing required&rdquo; rejections, physical-device ADB QA, and shipping Expo, Flutter, Capacitor, and AI Studio apps to production.
            </p>
            <div className="gt-row">
              <SafeLink to={startHref} className="gt-cta-link gt-cta-primary">
                <span>Start a 14-day campaign ($6–$20)</span>
                <ArrowRight size={17} aria-hidden="true" />
              </SafeLink>
              <SafeLink to="/how-it-works" className="gt-cta-link gt-cta-secondary">
                <span>See 6-step workflow</span>
              </SafeLink>
              <SafeLink to="/pricing" className="gt-cta-link gt-cta-secondary">
                <span>Compare per-app plans</span>
              </SafeLink>
            </div>
          </div>

          {/* SEARCH & TOPIC CLUSTER FILTER BAR */}
          <Card>
            <div className="gt-stack-md">
              <div className="gt-blog-search-row">
                <div className="gt-blog-search-input-wrap">
                  <Search size={18} className="gt-blog-search-icon" aria-hidden="true" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={`Search ${BLOG_ARTICLES.length} guides by keyword (e.g. 'Item not found 404', '12 testers vs 20', 'SHA-1', 'API 36', 'Expo', 'Flutter')...`}
                    aria-label="Search engineering blog guides"
                    className="gt-input gt-blog-search-input"
                  />
                </div>
                {searchQuery ? (
                  <button
                    type="button"
                    className="gt-btn gt-btn--secondary gt-btn--sm"
                    onClick={() => setSearchQuery("")}
                  >
                    Clear search
                  </button>
                ) : null}
              </div>

              <div className="gt-filter-bar" role="group" aria-label="Filter blog guides by topic cluster">
                <button
                  type="button"
                  className="gt-filter-chip"
                  aria-pressed={selectedCategory === "all"}
                  onClick={() => setSelectedCategory("all")}
                >
                  All Guides ({categoryCounts.all})
                </button>
                {BLOG_CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    className="gt-filter-chip"
                    aria-pressed={selectedCategory === cat.id}
                    onClick={() => setSelectedCategory(cat.id)}
                  >
                    {cat.shortLabel} ({categoryCounts[cat.id] || 0})
                  </button>
                ))}
              </div>
            </div>
          </Card>

          {/* FEATURED PILLAR GUIDES (When showing All with no search filter) */}
          {selectedCategory === "all" && !searchQuery.trim() ? (
            <section aria-labelledby="featured-pillar-heading" className="gt-stack-md">
              <div className="gt-row-between">
                <div>
                  <h2 id="featured-pillar-heading" className="gt-section-title">
                    Core Pillar Playbooks (6 Topic Clusters)
                  </h2>
                  <p className="gt-small gt-muted gt-m-0">
                    Start with the flagship cornerstone guide for each Google Play closed testing &amp; Android QA domain.
                  </p>
                </div>
              </div>

              <div className="gt-grid-3">
                {featuredArticles.map((art) => (
                  <BlogCard key={art.slug} article={art} isPillar />
                ))}
              </div>
            </section>
          ) : null}

          {/* ALL MATCHING ARTICLES DIRECTORY */}
          <section aria-labelledby="all-guides-heading" className="gt-stack-md">
            <div className="gt-row-between">
              <div>
                <h2 id="all-guides-heading" className="gt-section-title">
                  {selectedCategory === "all"
                    ? `Complete Engineering Library (${filteredArticles.length} Guides)`
                    : `${BLOG_CATEGORIES.find((c) => c.id === selectedCategory)?.label || "Topic Cluster"} (${filteredArticles.length} Guides)`}
                </h2>
                {selectedCategory !== "all" ? (
                  <p className="gt-small gt-muted gt-m-0">
                    {BLOG_CATEGORIES.find((c) => c.id === selectedCategory)?.description}
                  </p>
                ) : null}
              </div>
            </div>

            {filteredArticles.length === 0 ? (
              <Card title="No matching guides found">
                <div className="gt-stack-sm">
                  <p className="gt-muted gt-m-0">
                    No engineering articles matched &ldquo;{searchQuery}&rdquo;. Try clearing the search filter or browsing all 6 topic clusters.
                  </p>
                  <div className="gt-row">
                    <button
                      type="button"
                      className="gt-btn gt-btn--primary gt-btn--sm"
                      onClick={() => {
                        setSearchQuery("");
                        setSelectedCategory("all");
                      }}
                    >
                      Show all {BLOG_ARTICLES.length} guides
                    </button>
                  </div>
                </div>
              </Card>
            ) : (
              <div className="gt-grid-3">
                {filteredArticles.map((art) => (
                  <BlogCard key={art.slug} article={art} />
                ))}
              </div>
            )}
          </section>

          {/* TOPIC CLUSTER ARCHITECTURE OVERVIEW */}
          <section className="gt-public-section" aria-labelledby="cluster-map-heading">
            <div className="gt-stack-md">
              <div>
                <h2 id="cluster-map-heading" className="gt-section-title">
                  Explore by Google Play Engineering Topic Cluster
                </h2>
                <p className="gt-muted gt-m-0">
                  Every guide in our library includes verifiable Play Console setup steps, real configuration snippets, custom architectural diagrams, and citation-ready takeaways.
                </p>
              </div>
              <div className="gt-grid-2">
                {BLOG_CATEGORIES.map((cat) => {
                  const clusterArts = BLOG_ARTICLES.filter((a) => a.category === cat.id);
                  return (
                    <Card key={cat.id} title={cat.label} subtitle={cat.description}>
                      <div className="gt-stack-sm">
                        <ul className="gt-feature-list">
                          {clusterArts.map((a) => (
                            <li key={a.slug}>
                              <CheckCircle2 size={15} className="gt-pill-icon" aria-hidden="true" />
                              <SafeLink to={`/blog/${a.slug}`} className="gt-blog-cluster-link">
                                <span className="gt-mono gt-small">#{String(a.guideNumber).padStart(2, "0")}</span>{" "}
                                {a.title}
                              </SafeLink>
                            </li>
                          ))}
                        </ul>
                        <SafeLink to={`/blog/topic/${cat.id}`} className="gt-small gt-blog-cluster-link">
                          Open {cat.shortLabel} Pillar Hub ({clusterArts.length} guides) &rarr;
                        </SafeLink>
                      </div>
                    </Card>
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

interface BlogCardProps {
  article: BlogArticle;
  isPillar?: boolean;
}

const BlogCard: React.FC<BlogCardProps> = ({ article, isPillar = false }) => {
  const pillarCover = isPillar ? BLOG_CLUSTER_PNG_COVERS[article.category] : undefined;
  const imgSrc = pillarCover ? pillarCover.src : article.heroImage.src;
  const imgAlt = pillarCover ? pillarCover.alt : article.heroImage.alt;
  const imgW = pillarCover ? pillarCover.width : 800;
  const imgH = pillarCover ? pillarCover.height : 450;

  return (
    <article className={`gt-plan-card gt-blog-card ${isPillar ? "gt-plan-card-selected" : ""}`}>
      <div className="gt-stack-sm">
        <SafeLink to={`/blog/${article.slug}`} className="gt-blog-card-thumb-link" aria-label={article.title}>
          <img
            src={imgSrc}
            alt={imgAlt}
            width={imgW}
            height={imgH}
            loading="lazy"
            decoding="async"
            className="gt-blog-card-img"
          />
        </SafeLink>

        <div className="gt-row-between">
          <span className="gt-preview-badge">
            <Sparkles size={12} aria-hidden="true" />
            <span>Guide #{String(article.guideNumber).padStart(2, "0")} · {article.categoryLabel}</span>
          </span>
        </div>

        <h3 className="gt-card-title">
          <SafeLink to={`/blog/${article.slug}`} className="gt-blog-card-title-link">
            {article.title}
          </SafeLink>
        </h3>

        <p className="gt-small gt-muted gt-m-0">{article.subtitle}</p>
      </div>

      <div className="gt-stack-sm">
        <div className="gt-row gt-small gt-muted">
          <span className="gt-row">
            <Clock size={13} aria-hidden="true" />
            <span>{article.readingTimeMinutes} min read</span>
          </span>
          <span>·</span>
          <span className="gt-row">
            <FileText size={13} aria-hidden="true" />
            <span>{(article.wordCount || 1300).toLocaleString("en-US")} words</span>
          </span>
        </div>

        {article.tags && article.tags.length > 0 ? (
          <div className="gt-blog-tag-row">
            {article.tags.slice(0, 3).map((tag) => (
              <span key={tag} className="gt-blog-tag-pill">
                <Tag size={10} aria-hidden="true" />
                <span>{tag}</span>
              </span>
            ))}
          </div>
        ) : null}

        <SafeLink
          to={`/blog/${article.slug}`}
          className={`gt-cta-link ${isPillar ? "gt-cta-primary" : "gt-cta-secondary"} gt-cta-full`}
        >
          <span>Read complete guide</span>
          <ArrowRight size={15} aria-hidden="true" />
        </SafeLink>
      </div>
    </article>
  );
};
