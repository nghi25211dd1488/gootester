import React from "react";
import { ArrowRight, FileCheck2, ShieldCheck } from "lucide-react";
import { SAMPLE_REPORTS_BLUEPRINTS } from "virtual:seo-sample-reports-data";
import { AlertBanner, Card, PublicLayout, SafeInlineText, SafeLink } from "../../components";
import { useAuth } from "../../hooks/useAuth";
import "../../styles/site.css";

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
                  <p className="gt-muted gt-m-0">
                    <SafeInlineText text={bp.summary} />
                  </p>

                  {bp.explanationParagraphs.map((p, pIdx) => (
                    <p key={pIdx} className="gt-blog-p">
                      <SafeInlineText text={p} />
                    </p>
                  ))}

                  <div className="gt-table-region">
                    <table className="gt-table">
                      <thead>
                        <tr>
                          {bp.sampleTable.headers.map((h, hIdx) => (
                            <th key={hIdx} scope="col">
                              <SafeInlineText text={h} />
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {bp.sampleTable.rows.map((row, rIdx) => (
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
