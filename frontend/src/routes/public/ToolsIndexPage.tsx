import React from "react";
import { ArrowRight, Sparkles, Wrench } from "lucide-react";
import { FREE_TOOLS_INDEX } from "virtual:seo-tools-index";
import { SEO_COUNTS } from "virtual:seo-counts";
import { PublicLayout, SafeInlineText, SafeLink } from "../../components";
import { LANDING_STUDIO_ASSETS } from "../../assets";
import { useAuth } from "../../hooks/useAuth";
import "../../styles/site.css";

export const ToolsIndexPage: React.FC = () => {
  const { isAuthenticated, isVerified } = useAuth();
  const startHref = isAuthenticated && isVerified ? "/app/new" : "/register?plan=standard";

  return (
    <PublicLayout currentPath="/tools">
      <section className="gt-public-hero" aria-labelledby="tools-hub-heading">
        <div className="gt-container-public gt-stack-lg">
          <div className="gt-vibe-showcase">
            <div className="gt-stack-md">
              <span className="gt-hero-eyebrow gt-m-0">
                <Wrench size={15} aria-hidden="true" />
                <span>{FREE_TOOLS_INDEX.length} Free Android Release Utilities · 100% Browser-Based · Zero Login Required</span>
              </span>
              <h1 id="tools-hub-heading" className="gt-hero-h1 gt-m-0">
                Free Google Play Closed Testing{" "}
                <span className="gt-hero-highlight">Developer Tools</span>
              </h1>
              <p className="gt-hero-sub gt-m-0">
                Calculate your 14-day closed testing timeline and dropout risk, check whether the 12-tester rule applies to your Play Console account, validate opt-in URLs, format 500-character release notes, and audit Android 15/16 (API 35/36) + 16 KB page readiness.
              </p>
              <div className="gt-row">
                <SafeLink to={startHref} className="gt-cta-link gt-cta-primary">
                  <span>Need 12–25 real testers? ($6–$20 / app)</span>
                  <ArrowRight size={16} aria-hidden="true" />
                </SafeLink>
                <SafeLink to="/blog" className="gt-cta-link gt-cta-secondary">
                  <span>Explore {SEO_COUNTS.blogCount} engineering guides</span>
                </SafeLink>
              </div>
            </div>
            <div>
              <img
                src={LANDING_STUDIO_ASSETS.hubTools3d.src}
                alt={LANDING_STUDIO_ASSETS.hubTools3d.alt}
                width={LANDING_STUDIO_ASSETS.hubTools3d.width}
                height={LANDING_STUDIO_ASSETS.hubTools3d.height}
                loading="eager"
                fetchPriority="high"
                decoding="async"
                className="gt-vibe-img"
              />
            </div>
          </div>

          <div className="gt-grid-3">
            {FREE_TOOLS_INDEX.map((tool, idx) => (
              <article key={tool.slug} className="gt-plan-card gt-blog-card">
                <div className="gt-stack-sm">
                  <span className="gt-preview-badge">
                    <Sparkles size={12} aria-hidden="true" />
                    <span>Tool #{String(idx + 1).padStart(2, "0")} · {tool.badge}</span>
                  </span>
                  <h2 className="gt-card-title">
                    <SafeLink to={`/tools/${tool.slug}`} className="gt-blog-card-title-link">
                      {tool.title}
                    </SafeLink>
                  </h2>
                  <p className="gt-small gt-muted gt-m-0">
                    <SafeInlineText text={tool.subtitle} />
                  </p>
                </div>
                <SafeLink to={`/tools/${tool.slug}`} className="gt-cta-link gt-cta-primary gt-cta-full">
                  <span>Open free tool</span>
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
