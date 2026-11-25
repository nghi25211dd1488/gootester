import React, { useEffect } from "react";
import { useLocation, useParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, CheckCircle2, Scale, Sparkles } from "lucide-react";
import { AlertBanner, Card, PublicLayout, SafeLink } from "../../components";
import { BLOG_CLUSTER_PNG_COVERS, LANDING_STUDIO_ASSETS } from "../../assets";
import {
  BOFU_SOLUTIONS_CATALOG,
  COMPARE_GUIDES_CATALOG,
  getBofuSolutionBySlug,
  getCompareGuideBySlug
} from "../../../../src/lib/seo_hubs_data.js";
import { useAuth } from "../../hooks/useAuth";
import "../../features/customer/customer.css";

export const CompareIndexPage: React.FC = () => {
  const { isAuthenticated, isVerified } = useAuth();
  const startHref = isAuthenticated && isVerified ? "/app/new" : "/register?plan=standard";

  return (
    <PublicLayout currentPath="/compare">
      <section className="gt-public-hero" aria-labelledby="compare-hub-heading">
        <div className="gt-container-public gt-stack-lg">
          <div className="gt-vibe-showcase">
            <div className="gt-stack-md">
              <span className="gt-hero-eyebrow gt-m-0">
                <Scale size={15} aria-hidden="true" />
                <span>6 Objective Testing Model Comparisons · Transparent Cost, Churn &amp; Security Matrices</span>
              </span>
              <h1 id="compare-hub-heading" className="gt-hero-h1 gt-m-0">
                Google Play Closed Testing{" "}
                <span className="gt-hero-highlight">Models Compared</span>
              </h1>
              <p className="gt-hero-sub gt-m-0">
                Evaluate every approach to Google Play&apos;s 12-tester, 14-day closed testing requirement — comparing managed per-app cohorts ($6–$20 one-time), free P2P credit-exchange apps, freelance device farms, Reddit DIY recruitment, and D-U-N-S incorporation.
              </p>
              <div className="gt-row">
                <SafeLink to={startHref} className="gt-cta-link gt-cta-primary">
                  <span>Start managed campaign ($6–$20)</span>
                  <ArrowRight size={16} aria-hidden="true" />
                </SafeLink>
                <SafeLink to="/pricing" className="gt-cta-link gt-cta-secondary">
                  <span>View live per-app pricing</span>
                </SafeLink>
              </div>
            </div>
            <div>
              <img
                src={BLOG_CLUSTER_PNG_COVERS["strategy-comparisons"]!.src}
                alt={BLOG_CLUSTER_PNG_COVERS["strategy-comparisons"]!.alt}
                width={BLOG_CLUSTER_PNG_COVERS["strategy-comparisons"]!.width}
                height={BLOG_CLUSTER_PNG_COVERS["strategy-comparisons"]!.height}
                loading="eager"
                decoding="async"
                className="gt-vibe-img"
              />
            </div>
          </div>

          <div className="gt-grid-2">
            {COMPARE_GUIDES_CATALOG.map((guide, idx) => (
              <article key={guide.slug} className="gt-plan-card gt-blog-card">
                <div className="gt-stack-sm">
                  <span className="gt-preview-badge">
                    <Sparkles size={12} aria-hidden="true" />
                    <span>Comparison #{String(idx + 1).padStart(2, "0")}</span>
                  </span>
                  <h2 className="gt-card-title">
                    <SafeLink to={`/compare/${guide.slug}`} className="gt-blog-card-title-link">
                      {guide.title}
                    </SafeLink>
                  </h2>
                  <p className="gt-small gt-muted gt-m-0">{guide.subtitle}</p>
                </div>
                <SafeLink to={`/compare/${guide.slug}`} className="gt-cta-link gt-cta-secondary gt-cta-full">
                  <span>View full comparison matrix</span>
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

export const CompareDetailPage: React.FC = () => {
  const { slug } = useParams<{ slug: string }>();
  const { isAuthenticated, isVerified } = useAuth();
  const startHref = isAuthenticated && isVerified ? "/app/new" : "/register?plan=standard";
  const guide = getCompareGuideBySlug(slug);

  useEffect(() => {
    if (typeof document === "undefined" || !guide) return;
    document.title = guide.metaTitle;
    let canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement("link");
      canonical.setAttribute("rel", "canonical");
      document.head.appendChild(canonical);
    }
    canonical.setAttribute("href", `https://gootester.com/compare/${guide.slug}`);
  }, [guide]);

  if (!guide) {
    return (
      <PublicLayout currentPath="/compare">
        <section className="gt-public-hero">
          <div className="gt-container-public gt-stack-md">
            <AlertBanner
              tone="warning"
              title="Comparison guide not found"
              message="Browse all 6 objective Google Play closed testing model comparisons below."
            />
            <SafeLink to="/compare" className="gt-cta-link gt-cta-primary">
              <ArrowLeft size={16} aria-hidden="true" />
              <span>All comparison matrices</span>
            </SafeLink>
          </div>
        </section>
      </PublicLayout>
    );
  }

  return (
    <PublicLayout currentPath={`/compare/${guide.slug}`}>
      <section className="gt-public-hero" aria-labelledby="compare-detail-heading">
        <div className="gt-container-public gt-stack-lg">
          <nav aria-label="Breadcrumb" className="gt-blog-breadcrumb">
            <SafeLink to="/">Home</SafeLink>
            <span aria-hidden="true">/</span>
            <SafeLink to="/compare">Comparisons</SafeLink>
            <span aria-hidden="true">/</span>
            <span>{guide.title.split(":")[0]}</span>
          </nav>

          <header className="gt-blog-post-header gt-stack-sm">
            <span className="gt-hero-eyebrow gt-m-0">
              <Scale size={14} aria-hidden="true" />
              <span>Objective Solution-Model Matrix · 2026 Play Console Policy</span>
            </span>
            <h1 id="compare-detail-heading" className="gt-page-title gt-blog-h1">
              {guide.title}
            </h1>
            <p className="gt-hero-sub gt-m-0">{guide.subtitle}</p>
          </header>

          <div className="gt-blog-takeaways-box">
            <h2 className="gt-card-title">Executive Verdict</h2>
            <p className="gt-blog-p gt-mt-xs">{guide.verdictSummary}</p>
          </div>

          {/* SIDE-BY-SIDE MATRIX */}
          <div className="gt-table-region">
            <table className="gt-table">
              <caption className="gt-blog-table-caption">
                Side-by-Side Operational, Security &amp; Cost Matrix
              </caption>
              <thead>
                <tr>
                  {guide.matrix.headers.map((h, idx) => (
                    <th key={idx} scope="col">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {guide.matrix.rows.map((row, rIdx) => (
                  <tr key={rIdx}>
                    {row.map((cell, cIdx) => (
                      <td key={cIdx}>{cell}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="gt-split-layout">
            <div className="gt-stack-lg">
              {guide.sections.map((sec, idx) => (
                <Card key={idx}>
                  <section className="gt-stack-md">
                    <h2 className="gt-section-title">{sec.heading}</h2>
                    {sec.paragraphs.map((p, pIdx) => (
                      <p key={pIdx} className="gt-blog-p">
                        {p}
                      </p>
                    ))}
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
                  </section>
                </Card>
              ))}

              <Card title="Frequently Asked Questions">
                <div className="gt-stack-md">
                  {guide.faqs.map((f, fIdx) => (
                    <div key={fIdx} className="gt-stack-xs">
                      <h3 className="gt-card-title">{f.question}</h3>
                      <p className="gt-small gt-muted gt-m-0">{f.answer}</p>
                    </div>
                  ))}
                </div>
              </Card>
            </div>

            <aside className="gt-sticky-panel gt-stack-md">
              <Card
                title="One-Time Per-App Plans"
                subtitle="Zero subscriptions · Zero Play Console credential sharing"
              >
                <div className="gt-stack-sm">
                  <ul className="gt-feature-list">
                    <li>
                      <CheckCircle2 size={15} className="gt-pill-icon" aria-hidden="true" />
                      <span>Basic ($6): 12 testers · 14 days</span>
                    </li>
                    <li>
                      <CheckCircle2 size={15} className="gt-pill-icon" aria-hidden="true" />
                      <span>Standard ($12): 15 testers · 16d + ADB QA</span>
                    </li>
                    <li>
                      <CheckCircle2 size={15} className="gt-pill-icon" aria-hidden="true" />
                      <span>Premium ($20): 25 testers · 24d</span>
                    </li>
                  </ul>
                  <SafeLink to={startHref} className="gt-cta-link gt-cta-primary gt-cta-full">
                    <span>Get started</span>
                    <ArrowRight size={15} aria-hidden="true" />
                  </SafeLink>
                </div>
              </Card>

              <Card title="All 6 Model Comparisons">
                <ul className="gt-legal-toc">
                  {COMPARE_GUIDES_CATALOG.map((c) => (
                    <li key={c.slug}>
                      <SafeLink to={`/compare/${c.slug}`} className="gt-small">
                        {c.title.split(":")[0]}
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

export const BofuSolutionPage: React.FC = () => {
  const location = useLocation();
  const { isAuthenticated, isVerified } = useAuth();
  const startHref = isAuthenticated && isVerified ? "/app/new" : "/register?plan=standard";

  const cleanSlug = location.pathname.replace(/^\/+|\/+$/g, "").toLowerCase();
  const page = getBofuSolutionBySlug(cleanSlug);

  useEffect(() => {
    if (typeof document === "undefined" || !page) return;
    document.title = page.metaTitle;
    let canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement("link");
      canonical.setAttribute("rel", "canonical");
      document.head.appendChild(canonical);
    }
    canonical.setAttribute("href", `https://gootester.com${page.canonicalPath}`);
  }, [page]);

  if (!page) {
    return (
      <PublicLayout>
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
              <p className="gt-hero-sub gt-m-0">{page.subtitle}</p>

              {"directAnswer" in page && typeof (page as { directAnswer?: string }).directAnswer === "string" ? (
                <aside className="gt-blog-takeaways-box">
                  <strong className="gt-small">Direct Answer Summary: </strong>
                  <span className="gt-small">{(page as { directAnswer: string }).directAnswer}</span>
                </aside>
              ) : null}

              <ul className="gt-pill-list gt-m-0">
                {page.heroBullets.map((b, idx) => (
                  <li key={idx} className="gt-pill-item">
                    <CheckCircle2 size={15} className="gt-pill-icon" aria-hidden="true" />
                    <span>{b}</span>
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
                        {p}
                      </p>
                    ))}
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
                  </section>
                </Card>
              ))}

              <Card title="Frequently Asked Questions">
                <div className="gt-stack-md">
                  {page.faqs.map((f, fIdx) => (
                    <div key={fIdx} className="gt-stack-xs">
                      <h3 className="gt-card-title">{f.question}</h3>
                      <p className="gt-small gt-muted gt-m-0">{f.answer}</p>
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
