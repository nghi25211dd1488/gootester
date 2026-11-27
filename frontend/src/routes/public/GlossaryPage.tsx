import React, { useMemo, useState } from "react";
import { BookMarked, Search } from "lucide-react";
import { GLOSSARY_TERMS } from "virtual:seo-glossary-data";
import { Card, PublicLayout, SafeInlineText, SafeLink } from "../../components";
import "../../styles/site.css";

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
                  placeholder={`Search ${GLOSSARY_TERMS.length} terms (e.g. 'Opt-In Continuity', 'Publishing Overview', 'SHA-1', '16 KB', 'RAM PSS', 'ANR')...`}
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
                    <strong>
                      <SafeInlineText text={item.shortDefinition} />
                    </strong>
                  </p>
                  <p className="gt-small gt-muted gt-m-0">
                    <SafeInlineText text={item.technicalDetail} />
                  </p>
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
