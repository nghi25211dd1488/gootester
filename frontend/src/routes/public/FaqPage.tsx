import React, { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { ChevronDown, ChevronUp, Search } from "lucide-react";
import { Button, Card, EmptyState, PublicLayout, SafeInlineText } from "../../components";
import { FAQ_ITEMS, type FaqItem } from "../../content/copy";
import "../../styles/site.css";

const CATEGORIES: Array<{ id: "all" | FaqItem["category"]; label: string }> = [
  { id: "all", label: "All topics" },
  { id: "eligibility", label: "Eligibility" },
  { id: "setup", label: "Play Console setup" },
  { id: "payment", label: "Payment & billing" },
  { id: "testing", label: "Testing & evidence" },
  { id: "retest", label: "Production & retest" }
];

export const FaqPage: React.FC = () => {
  const location = useLocation();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<"all" | FaqItem["category"]>("all");
  const [openIds, setOpenIds] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    for (const item of FAQ_ITEMS) {
      initial[item.id] = true;
    }
    return initial;
  });

  // Deep link support (#faq-<id>)
  useEffect(() => {
    const hash = location.hash.replace(/^#/, "");
    if (!hash) return;
    const match = FAQ_ITEMS.find((item) => `faq-${item.id}` === hash || item.id === hash);
    if (match) {
      setOpenIds((prev) => ({ ...prev, [match.id]: true }));
    }
  }, [location.hash]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return FAQ_ITEMS.filter((item) => {
      if (category !== "all" && item.category !== category) return false;
      if (!q) return true;
      return item.question.toLowerCase().includes(q) || item.answer.toLowerCase().includes(q);
    });
  }, [query, category]);

  const toggleItem = (id: string) => {
    setOpenIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <PublicLayout currentPath="/faq">
      <section className="gt-public-hero" aria-labelledby="faq-page-heading">
        <div className="gt-container-public gt-stack-lg">
          <div className="gt-section-header">
            <h1 id="faq-page-heading" className="gt-page-title">
              Frequently asked questions
            </h1>
            <p className="gt-muted">
              Plain-language answers aligned with our Terms of Service and Retest &amp; Refund Policy. Available even when offline.
            </p>
          </div>

          <Card>
            <div className="gt-stack-md">
              <div>
                <label htmlFor="faq-search" className="gt-small gt-label-block">
                  Search questions
                </label>
                <div className="gt-password-wrap">
                  <input
                    id="faq-search"
                    type="search"
                    className="gt-input"
                    placeholder="Filter by keyword (e.g., 404, Dodo, AI Studio, refund, password)"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                </div>
              </div>

              <div className="gt-filter-bar" role="group" aria-label="FAQ categories">
                {CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    className="gt-filter-chip"
                    aria-pressed={category === cat.id}
                    onClick={() => setCategory(cat.id)}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
            </div>
          </Card>

          {filtered.length === 0 ? (
            <EmptyState
              title="No matching questions found"
              description={`No FAQ entries matched "${query.trim()}". Clear the filter or contact support directly.`}
              illustration="support"
              action={
                <Button
                  variant="secondary"
                  onClick={() => {
                    setQuery("");
                    setCategory("all");
                  }}
                >
                  Clear search filters
                </Button>
              }
            />
          ) : (
            <div className="gt-faq-list" role="region" aria-label="FAQ results">
              {filtered.map((item) => {
                const isOpen = Boolean(openIds[item.id]);
                return (
                  <article key={item.id} id={`faq-${item.id}`} className="gt-faq-item">
                    <h2 className="gt-heading-inherit">
                      <button
                        type="button"
                        className="gt-faq-trigger"
                        aria-expanded={isOpen}
                        aria-controls={`faq-panel-${item.id}`}
                        onClick={() => toggleItem(item.id)}
                      >
                        <span>{item.question}</span>
                        {isOpen ? (
                          <ChevronUp size={18} aria-hidden="true" />
                        ) : (
                          <ChevronDown size={18} aria-hidden="true" />
                        )}
                      </button>
                    </h2>
                    {isOpen ? (
                      <div id={`faq-panel-${item.id}`} className="gt-faq-panel">
                        <p><SafeInlineText text={item.answer} /></p>
                        <p className="gt-small">
                          <a href={`#faq-${item.id}`} className="gt-muted">
                            <Search size={12} className="gt-inline-icon-left" aria-hidden="true" />
                            Direct link to this answer
                          </a>
                        </p>
                      </div>
                    ) : null}
                  </article>
                );
              })}
            </div>
          )}

          <Card
            title="Still have a question?"
            subtitle="Check our setup guide or reach our support desk without sharing any Play Console passwords."
          >
            <div className="gt-row">
              <Link to="/support" className="gt-cta-link gt-cta-primary">
                Go to Support
              </Link>
              <Link to="/legal/refund" className="gt-cta-link gt-cta-secondary">
                Read Retest &amp; Refund Policy
              </Link>
            </div>
          </Card>
        </div>
      </section>
    </PublicLayout>
  );
};
