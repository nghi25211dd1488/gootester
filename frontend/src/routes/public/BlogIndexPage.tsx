import React, { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, BookOpen, Clock, FileText, Search, Sparkles, Tag } from "lucide-react";
import { Card, PublicLayout, SafeInlineText, SafeLink } from "../../components";
import { resolveBlogArticlePngCover } from "../../assets";
import { BLOG_CATEGORIES, BLOG_INDEX_ITEMS, type BlogIndexItem } from "../../lib/blogLoader";
import type { BlogCategoryId } from "../../../../src/lib/blog_articles.js";
import { useAuth } from "../../hooks/useAuth";
import "../../styles/site.css";

const PAGE_SIZE = 12;

export const BlogIndexPage: React.FC = () => {
  const { isAuthenticated, isVerified } = useAuth();
  const startHref = isAuthenticated && isVerified ? "/app/new" : "/register?plan=standard";
  const [searchParams, setSearchParams] = useSearchParams();

  const [selectedCategory, setSelectedCategory] = useState<BlogCategoryId | "all">("all");
  const [searchQuery, setSearchQuery] = useState("");

  const totalWords = useMemo(
    () => BLOG_INDEX_ITEMS.reduce((acc, art) => acc + (art.wordCount || 1250), 0),
    []
  );

  const filteredArticles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return BLOG_INDEX_ITEMS.filter((art) => {
      if (selectedCategory !== "all" && art.category !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      const haystack = [
        art.title,
        art.subtitle,
        art.metaDescription,
        art.categoryLabel,
        ...(art.tags || [])
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [selectedCategory, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredArticles.length / PAGE_SIZE));
  const rawPage = Number.parseInt(searchParams.get("page") || "1", 10);
  const currentPage = Number.isFinite(rawPage) ? Math.min(totalPages, Math.max(1, rawPage)) : 1;

  const paginatedArticles = useMemo(() => {
    const start = (currentPage - 1) * PAGE_SIZE;
    return filteredArticles.slice(start, start + PAGE_SIZE);
  }, [filteredArticles, currentPage]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { all: BLOG_INDEX_ITEMS.length };
    for (const cat of BLOG_CATEGORIES) {
      counts[cat.id] = BLOG_INDEX_ITEMS.filter((a) => a.category === cat.id).length;
    }
    return counts;
  }, []);

  const isFiltered = selectedCategory !== "all" || Boolean(searchQuery.trim());

  const handlePageChange = (nextPage: number) => {
    const clamped = Math.min(totalPages, Math.max(1, nextPage));
    if (clamped <= 1) {
      setSearchParams({}, { replace: false });
    } else {
      setSearchParams({ page: String(clamped) }, { replace: false });
    }
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const handleCategoryChange = (cat: BlogCategoryId | "all") => {
    setSelectedCategory(cat);
    if (currentPage !== 1) {
      setSearchParams({}, { replace: true });
    }
  };

  const handleSearchChange = (val: string) => {
    setSearchQuery(val);
    if (currentPage !== 1) {
      setSearchParams({}, { replace: true });
    }
  };

  const pageNumbers = useMemo(() => {
    const pages: number[] = [];
    for (let i = 1; i <= totalPages; i++) {
      pages.push(i);
    }
    return pages;
  }, [totalPages]);

  return (
    <PublicLayout currentPath="/blog">
      {/* HERO HEADER */}
      <section className="gt-public-hero" aria-labelledby="blog-hero-heading">
        <div className="gt-container-public gt-stack-lg">
          <div className="gt-section-header">
            <span className="gt-hero-eyebrow">
              <BookOpen size={15} aria-hidden="true" />
              <span>
                {BLOG_INDEX_ITEMS.length} In-Depth Engineering Guides · {totalWords.toLocaleString("en-US")}+ Words · 2026 Play Console Mandate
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
                    onChange={(e) => handleSearchChange(e.target.value)}
                    placeholder={`Search ${BLOG_INDEX_ITEMS.length} guides by keyword (e.g. 'Item not found 404', '12 testers vs 20', 'SHA-1', 'API 36', 'Expo', 'Flutter')...`}
                    aria-label="Search engineering blog guides"
                    className="gt-input gt-blog-search-input"
                  />
                </div>
                {searchQuery ? (
                  <button
                    type="button"
                    className="gt-btn gt-btn--secondary gt-btn--sm"
                    onClick={() => handleSearchChange("")}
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
                  onClick={() => handleCategoryChange("all")}
                >
                  All Guides ({categoryCounts.all})
                </button>
                {BLOG_CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    className="gt-filter-chip"
                    aria-pressed={selectedCategory === cat.id}
                    onClick={() => handleCategoryChange(cat.id)}
                  >
                    {cat.shortLabel} ({categoryCounts[cat.id] || 0})
                  </button>
                ))}
              </div>
            </div>
          </Card>

          {/* PAGINATED ARTICLES DIRECTORY (12 PER PAGE) */}
          <section aria-labelledby="all-guides-heading" className="gt-stack-md">
            <div className="gt-row-between">
              <div>
                <h2 id="all-guides-heading" className="gt-section-title">
                  {selectedCategory === "all"
                    ? `Engineering Guides Library (${filteredArticles.length} Guides · Page ${currentPage} of ${totalPages})`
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
                    No engineering articles matched &ldquo;{searchQuery}&rdquo;. Try clearing the search filter or browsing all {BLOG_CATEGORIES.length} topic clusters.
                  </p>
                  <div className="gt-row">
                    <button
                      type="button"
                      className="gt-btn gt-btn--primary gt-btn--sm"
                      onClick={() => {
                        handleSearchChange("");
                        handleCategoryChange("all");
                      }}
                    >
                      Show all {BLOG_INDEX_ITEMS.length} guides
                    </button>
                  </div>
                </div>
              </Card>
            ) : (
              <>
                <div className="gt-grid-3">
                  {paginatedArticles.map((art, idx) => (
                    <BlogCard key={art.slug} article={art} isPillar={art.featured} eager={idx === 0 && currentPage === 1} />
                  ))}
                </div>

                {totalPages > 1 ? (
                  <nav aria-label="Blog pagination" className="gt-blog-pagination">
                    {!isFiltered && currentPage > 1 ? (
                      <SafeLink
                        to={currentPage === 2 ? "/blog" : `/blog?page=${currentPage - 1}`}
                        className="gt-blog-page-btn"
                      >
                        <ArrowLeft size={14} aria-hidden="true" />
                        <span>Previous</span>
                      </SafeLink>
                    ) : (
                      <button
                        type="button"
                        className="gt-blog-page-btn"
                        disabled={currentPage <= 1}
                        onClick={() => handlePageChange(currentPage - 1)}
                      >
                        <ArrowLeft size={14} aria-hidden="true" />
                        <span>Previous</span>
                      </button>
                    )}

                    {pageNumbers.map((pageNum) =>
                      !isFiltered ? (
                        <SafeLink
                          key={pageNum}
                          to={pageNum === 1 ? "/blog" : `/blog?page=${pageNum}`}
                          aria-current={pageNum === currentPage ? "page" : undefined}
                          className={`gt-blog-page-btn ${pageNum === currentPage ? "gt-blog-page-btn--active" : ""}`}
                        >
                          {pageNum}
                        </SafeLink>
                      ) : (
                        <button
                          key={pageNum}
                          type="button"
                          aria-current={pageNum === currentPage ? "page" : undefined}
                          className={`gt-blog-page-btn ${pageNum === currentPage ? "gt-blog-page-btn--active" : ""}`}
                          onClick={() => handlePageChange(pageNum)}
                        >
                          {pageNum}
                        </button>
                      )
                    )}

                    {!isFiltered && currentPage < totalPages ? (
                      <SafeLink
                        to={`/blog?page=${currentPage + 1}`}
                        className="gt-blog-page-btn"
                      >
                        <span>Next</span>
                        <ArrowRight size={14} aria-hidden="true" />
                      </SafeLink>
                    ) : (
                      <button
                        type="button"
                        className="gt-blog-page-btn"
                        disabled={currentPage >= totalPages}
                        onClick={() => handlePageChange(currentPage + 1)}
                      >
                        <span>Next</span>
                        <ArrowRight size={14} aria-hidden="true" />
                      </button>
                    )}
                  </nav>
                ) : null}
              </>
            )}
          </section>

          {/* CONCISE TOPIC CLUSTER HUBS (6 LINKS, NO 80-LINK DUPLICATE DUMP) */}
          <section className="gt-public-section" aria-labelledby="cluster-map-heading">
            <div className="gt-stack-md">
              <div>
                <h2 id="cluster-map-heading" className="gt-section-title">
                  Explore by Google Play Engineering Topic Cluster
                </h2>
                <p className="gt-muted gt-m-0">
                  Browse focused pillar hubs covering verifiable Play Console setup steps, configuration snippets, and Android release engineering workflows.
                </p>
              </div>
              <div className="gt-grid-3">
                {BLOG_CATEGORIES.map((cat) => (
                  <Card
                    key={cat.id}
                    title={cat.label}
                    subtitle={`${categoryCounts[cat.id] || 0} technical guides`}
                  >
                    <div className="gt-stack-sm">
                      <p className="gt-small gt-muted gt-m-0">{cat.description}</p>
                      <SafeLink to={`/blog/topic/${cat.id}`} className="gt-cta-link gt-cta-secondary gt-cta-full">
                        <span>Open {cat.shortLabel} Hub</span>
                        <ArrowRight size={15} aria-hidden="true" />
                      </SafeLink>
                    </div>
                  </Card>
                ))}
              </div>
            </div>
          </section>
        </div>
      </section>
    </PublicLayout>
  );
};

interface BlogCardProps {
  article: BlogIndexItem;
  isPillar?: boolean;
  eager?: boolean;
}

const BlogCard: React.FC<BlogCardProps> = ({ article, isPillar = false, eager = false }) => {
  const pngCover = resolveBlogArticlePngCover(article.slug, article.category);
  const imgSrc = pngCover.src;
  const imgAlt = article.title;
  const imgW = pngCover.width;
  const imgH = pngCover.height;

  return (
    <article className={`gt-plan-card gt-blog-card ${isPillar ? "gt-plan-card-selected" : ""}`}>
      <div className="gt-stack-sm">
        <SafeLink to={`/blog/${article.slug}`} className="gt-blog-card-thumb-link" aria-label={article.title}>
          <img
            src={imgSrc}
            alt={imgAlt}
            width={imgW}
            height={imgH}
            loading={eager ? "eager" : "lazy"}
            fetchPriority={eager ? "high" : undefined}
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

        <p className="gt-small gt-muted gt-m-0">
          <SafeInlineText text={article.subtitle} />
        </p>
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
