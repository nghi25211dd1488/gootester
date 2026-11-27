import React from "react";
import { ArrowRight, Code2 } from "lucide-react";
import { FRAMEWORK_PLAYBOOKS_INDEX } from "virtual:seo-frameworks-index";
import { PublicLayout, SafeInlineText, SafeLink } from "../../components";
import { LANDING_STUDIO_ASSETS } from "../../assets";
import { useAuth } from "../../hooks/useAuth";
import "../../styles/site.css";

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
                <span>{FRAMEWORK_PLAYBOOKS_INDEX.length} Android &amp; Vibe-Coding Stack Playbooks · Signed .aab Configs</span>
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
                fetchPriority="high"
                decoding="async"
                className="gt-vibe-img"
              />
            </div>
          </div>

          <div className="gt-grid-3">
            {FRAMEWORK_PLAYBOOKS_INDEX.map((fw) => (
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
                  <p className="gt-small gt-muted gt-m-0">
                    <SafeInlineText text={fw.subtitle} />
                  </p>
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
