import React, { useMemo, useState } from "react";
import { ArrowRight, BookMarked, FileCheck2, Search, ShieldCheck } from "lucide-react";
import { AlertBanner, Card, PublicLayout, SafeLink } from "../../components";
import {
  GLOSSARY_TERMS,
  SAMPLE_REPORTS_BLUEPRINTS
} from "../../../../src/lib/seo_hubs_data.js";
import { useAuth } from "../../hooks/useAuth";
import "../../features/customer/customer.css";

export const SampleReportsPage: React.FC = () => {
  const { isAuthenticated, isVerified } = useAuth();
  const startHref = isAuthenticated && isVerified ? "/app/new" : "/register?plan=standard";

  return (
    <PublicLayout currentPath="/sample-reports">
      <section className="gt-public-hero" aria-labelledby="sample-reports-heading">
        <div className="gt-container-public gt-stack-lg">
          <div className="gt-section-header">
            <span className="gt-hero-eyebrow">
              <FileCheck2 size={15} aria-hidden="true" />
              <span>Illustrative Reference Deliverable Blueprints · Truthful Provenance Architecture</span>
            </span>
            <h1 id="sample-reports-heading" className="gt-hero-h1">
              Sample Closed Testing &amp;{" "}
              <span className="gt-hero-highlight">Evidence Report Blueprints</span>
            </h1>
            <p className="gt-hero-sub">
              Inspect the exact structure of what GOOtester tracks and exports during a campaign: strictly separated human tester opt-in continuity, version-bound feedback lineage, physical-device ADB hardware diagnostics, and Production Access questionnaire drafts.
            </p>
            <div className="gt-row">
              <SafeLink to={startHref} className="gt-cta-link gt-cta-primary">
                <span>Start your app campaign ($6–$20)</span>
                <ArrowRight size={16} aria-hidden="true" />
              </SafeLink>
              <SafeLink to="/pricing" className="gt-cta-link gt-cta-secondary">
                <span>Compare Basic, Standard &amp; Premium</span>
              </SafeLink>
            </div>
          </div>

          <AlertBanner
            tone="info"
            title="Truthfulness & Provenance Disclosure"
            message="Every blueprint below is an explicitly labelled Illustrative Reference Deliverable Blueprint showing schema structure and field formatting using synthetic package identifiers (com.example.*). In live campaigns, GOOtester populates reports exclusively from observed timestamps and never fabricates counters."
          />

          <div className="gt-stack-xl">
            {SAMPLE_REPORTS_BLUEPRINTS.map((bp, idx) => (
              <Card key={bp.id}>
                <section id={bp.id} className="gt-stack-md">
                  <div className="gt-row-between">
                    <span className="gt-preview-badge">
                      <ShieldCheck size={13} aria-hidden="true" />
                      <span>Blueprint #{idx + 1} · {bp.badge}</span>
                    </span>
                  </div>

                  <h2 className="gt-section-title">{bp.title}</h2>
                  <p className="gt-muted gt-m-0">{bp.summary}</p>

                  {bp.explanationParagraphs.map((p, pIdx) => (
                    <p key={pIdx} className="gt-blog-p">
                      {p}
                    </p>
                  ))}

                  <div className="gt-table-region">
                    <table className="gt-table">
                      <thead>
                        <tr>
                          {bp.sampleTable.headers.map((h, hIdx) => (
                            <th key={hIdx} scope="col">
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {bp.sampleTable.rows.map((row, rIdx) => (
                          <tr key={rIdx}>
                            {row.map((cell, cIdx) => (
                              <td key={cIdx}>{cell}</td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="gt-blog-code-card">
                    <div className="gt-blog-code-header">
                      <span className="gt-small gt-mono">
                        Reference Export Payload ({bp.badge})
                      </span>
                    </div>
                    <pre className="gt-code-pre">
                      <code>{bp.sampleJsonOrText}</code>
                    </pre>
                  </div>
                </section>
              </Card>
            ))}
          </div>
        </div>
      </section>
    </PublicLayout>
  );
};

export const GlossaryPage: React.FC = () => {
  const [query, setQuery] = useState("");
  const [selectedCat, setSelectedCat] = useState<string>("All");

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const item of GLOSSARY_TERMS) {
      set.add(item.category);
    }
    return ["All", ...Array.from(set)];
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return GLOSSARY_TERMS.filter((item) => {
      if (selectedCat !== "All" && item.category !== selectedCat) return false;
      if (!q) return true;
      return (
        item.term.toLowerCase().includes(q) ||
        item.shortDefinition.toLowerCase().includes(q) ||
        item.technicalDetail.toLowerCase().includes(q)
      );
    });
  }, [query, selectedCat]);

  return (
    <PublicLayout currentPath="/glossary">
      <section className="gt-public-hero" aria-labelledby="glossary-heading">
        <div className="gt-container-public gt-stack-lg">
          <div className="gt-section-header">
            <span className="gt-hero-eyebrow">
              <BookMarked size={15} aria-hidden="true" />
              <span>{GLOSSARY_TERMS.length} Authoritative Definitions · Play Console, App Signing &amp; Android Vitals</span>
            </span>
            <h1 id="glossary-heading" className="gt-hero-h1">
              Google Play Closed Testing &amp;{" "}
              <span className="gt-hero-highlight">Android QA Glossary</span>
            </h1>
            <p className="gt-hero-sub">
              Clear, engineering-grade definitions for every Google Play Console track rule, cryptographic signing concept, Android Vitals threshold, and closed testing policy term.
            </p>
          </div>

          <Card>
            <div className="gt-stack-md">
              <div className="gt-blog-search-input-wrap">
                <Search size={18} className="gt-blog-search-icon" aria-hidden="true" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search 45+ terms (e.g. 'Opt-In Continuity', 'Publishing Overview', 'SHA-1', '16 KB', 'RAM PSS', 'ANR')..."
                  aria-label="Search glossary terms"
                  className="gt-input gt-blog-search-input"
                />
              </div>

              <div className="gt-filter-bar" role="group" aria-label="Filter glossary by category">
                {categories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    className="gt-filter-chip"
                    aria-pressed={selectedCat === cat}
                    onClick={() => setSelectedCat(cat)}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>
          </Card>

          <div className="gt-grid-2">
            {filtered.map((item) => (
              <Card key={item.slug} title={item.term} subtitle={item.category}>
                <div id={item.slug} className="gt-stack-sm">
                  <p className="gt-m-0">
                    <strong>{item.shortDefinition}</strong>
                  </p>
                  <p className="gt-small gt-muted gt-m-0">{item.technicalDetail}</p>
                  {item.relatedBlogSlug ? (
                    <div>
                      <SafeLink to={`/blog/${item.relatedBlogSlug}`} className="gt-small gt-blog-cluster-link">
                        Deep-dive guide: /blog/{item.relatedBlogSlug} &rarr;
                      </SafeLink>
                    </div>
                  ) : null}
                </div>
              </Card>
            ))}
          </div>
        </div>
      </section>
    </PublicLayout>
  );
};
