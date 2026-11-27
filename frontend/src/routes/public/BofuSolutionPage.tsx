import React, { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { ArrowRight, CheckCircle2, Sparkles } from "lucide-react";
import {
  BOFU_SOLUTIONS_CATALOG,
  getBofuSolutionBySlug
} from "virtual:seo-bofu-data";
import { AlertBanner, Card, PublicLayout, SafeInlineText, SafeLink } from "../../components";
import { BLOG_CLUSTER_PNG_COVERS, LANDING_STUDIO_ASSETS } from "../../assets";
import { formatDetailSeoTitle, formatSeoDescription } from "../../../../src/lib/seo_titles.js";
import { applySeoHead } from "../../lib/seoHead";
import { useAuth } from "../../hooks/useAuth";
import "../../styles/site.css";

export const BofuSolutionPage: React.FC = () => {
  const location = useLocation();
  const { isAuthenticated, isVerified } = useAuth();
  const startHref = isAuthenticated && isVerified ? "/app/new" : "/register?plan=standard";

  const cleanSlug = location.pathname.replace(/^\/+|\/+$/g, "").toLowerCase();
  const page = getBofuSolutionBySlug(cleanSlug);

  useEffect(() => {
    if (!page) return;
    applySeoHead({
      title: formatDetailSeoTitle(page.metaTitle || page.title),
      description: formatSeoDescription(page.metaDescription || page.subtitle),
      canonicalPath: page.canonicalPath
    });
  }, [page]);

  if (!page) {
    return (
      <PublicLayout currentPath="/pricing">
        <section className="gt-public-hero">
          <div className="gt-container-public gt-stack-md">
            <AlertBanner
              tone="warning"
              title="Solution page not found"
              message="Explore our Google Play closed testing coordination services below."
            />
            <SafeLink to="/pricing" className="gt-cta-link gt-cta-primary">
              <span>View per-app plans ($6–$20)</span>
            </SafeLink>
          </div>
        </section>
      </PublicLayout>
    );
  }

  const bofuHeroImg = (() => {
    if (page.slug.includes("agencies")) return LANDING_STUDIO_ASSETS.bofuAgencies3d;
    if (page.slug.includes("game")) return LANDING_STUDIO_ASSETS.bofuGamestudios3d;
    if (page.slug.includes("ai-agent") || page.slug.includes("vibe-coding")) return LANDING_STUDIO_ASSETS.hubCicdIntegrations3d;
    if (page.slug.includes("cost")) return LANDING_STUDIO_ASSETS.hubTools3d;
    if (page.slug.includes("physical-device")) return LANDING_STUDIO_ASSETS.pillarPhysicalAdbQa;
    if (page.slug.includes("rejection")) return BLOG_CLUSTER_PNG_COVERS["rejection-recovery"]!;
    return LANDING_STUDIO_ASSETS.pillarHumanTesters;
  })();

  return (
    <PublicLayout currentPath={page.canonicalPath}>
      <section className="gt-public-hero" aria-labelledby="bofu-hero-heading">
        <div className="gt-container-public gt-stack-lg">
          <header className="gt-vibe-showcase">
            <div className="gt-stack-md">
              <span className="gt-hero-eyebrow gt-m-0">
                <Sparkles size={15} aria-hidden="true" />
                <span>{page.eyebrow}</span>
              </span>
              <h1 id="bofu-hero-heading" className="gt-hero-h1 gt-m-0">
                {page.title}
              </h1>
              <p className="gt-hero-sub gt-m-0">
                <SafeInlineText text={page.subtitle} />
              </p>

              {page.directAnswer ? (
                <aside className="gt-blog-takeaways-box">
                  <strong className="gt-small">Direct Answer Summary: </strong>
                  <span className="gt-small">
                    <SafeInlineText text={page.directAnswer} />
                  </span>
                </aside>
              ) : null}

              <ul className="gt-pill-list gt-m-0">
                {page.heroBullets.map((b, idx) => (
                  <li key={idx} className="gt-pill-item">
                    <CheckCircle2 size={15} className="gt-pill-icon" aria-hidden="true" />
                    <span>
                      <SafeInlineText text={b} />
                    </span>
                  </li>
                ))}
              </ul>

              <div className="gt-row">
                <SafeLink to={startHref} className="gt-cta-link gt-cta-primary">
                  <span>Launch campaign ($6–$20 / app)</span>
                  <ArrowRight size={16} aria-hidden="true" />
                </SafeLink>
                <SafeLink to="/sample-reports" className="gt-cta-link gt-cta-secondary">
                  <span>Sample blueprints</span>
                </SafeLink>
                <SafeLink to="/tools" className="gt-cta-link gt-cta-secondary">
                  <span>Free tools</span>
                </SafeLink>
              </div>
            </div>
            <div>
              <img
                src={bofuHeroImg.src}
                alt={bofuHeroImg.alt}
                width={bofuHeroImg.width}
                height={bofuHeroImg.height}
                loading="eager"
                fetchPriority="high"
                decoding="async"
                className="gt-vibe-img"
              />
            </div>
          </header>

          <div className="gt-split-layout">
            <div className="gt-stack-lg">
              {page.sections.map((sec, idx) => (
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
                    {sec.table ? (
                      <div className="gt-table-region">
                        <table className="gt-table">
                          <thead>
                            <tr>
                              {sec.table.headers.map((h, hIdx) => (
                                <th key={hIdx} scope="col">
                                  <SafeInlineText text={h} />
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {sec.table.rows.map((row, rIdx) => (
                              <tr key={rIdx}>
                                {row.map((cell, cIdx) => (
                                  <td key={cIdx}>
                                    <SafeInlineText text={cell} />
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : null}
                  </section>
                </Card>
              ))}

              <Card title="Frequently Asked Questions">
                <div className="gt-stack-md">
                  {page.faqs.map((f, fIdx) => (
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
                title="Simple One-Time USD Pricing"
                subtitle="Service clock starts after setup verification"
              >
                <div className="gt-stack-sm">
                  <p className="gt-small gt-m-0">
                    <strong>Basic ($6)</strong>: 12 consented human testers · 14 consecutive days.
                  </p>
                  <p className="gt-small gt-m-0">
                    <strong>Standard ($12 · Popular)</strong>: 15 human testers · 14d + 2 buffer days + separate physical-device ADB QA.
                  </p>
                  <p className="gt-small gt-m-0">
                    <strong>Premium ($20)</strong>: 25 human testers · 21d + 3 buffer days + multi-release lineage.
                  </p>
                  <SafeLink to={startHref} className="gt-cta-link gt-cta-primary gt-cta-full">
                    <span>Get started now</span>
                    <ArrowRight size={15} aria-hidden="true" />
                  </SafeLink>
                </div>
              </Card>

              <Card title="Explore Specialized Workflows">
                <ul className="gt-legal-toc">
                  {BOFU_SOLUTIONS_CATALOG.map((s) => (
                    <li key={s.slug}>
                      <SafeLink to={s.canonicalPath} className="gt-small">
                        {(s.title.split("(")[0] ?? s.title).trim()}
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
