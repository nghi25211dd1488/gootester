import React, { useMemo, useState } from "react";
import { AlertTriangle, ArrowRight, Search } from "lucide-react";
import { PLAY_CONSOLE_ERRORS_INDEX } from "virtual:seo-errors-index";
import { Card, PublicLayout, SafeInlineText, SafeLink } from "../../components";
import { BLOG_CLUSTER_PNG_COVERS } from "../../assets";
import "../../styles/site.css";

export const ErrorsIndexPage: React.FC = () => {
  const [query, setQuery] = useState("");
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return PLAY_CONSOLE_ERRORS_INDEX;
    return PLAY_CONSOLE_ERRORS_INDEX.filter(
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
                <span>{PLAY_CONSOLE_ERRORS_INDEX.length} Exact-Match Play Console &amp; Closed Testing Error Diagnostics</span>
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
                fetchPriority="high"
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
                  <p className="gt-small gt-muted gt-m-0">
                    <SafeInlineText text={err.subtitle} />
                  </p>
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
