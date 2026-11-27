import React from "react";
import { ArrowRight, CheckCircle2, ShieldCheck } from "lucide-react";
import { METHODOLOGY_PILLARS } from "virtual:seo-methodology-data";
import { SEO_COUNTS } from "virtual:seo-counts";
import { Card, PublicLayout, SafeInlineText, SafeLink } from "../../components";
import { CANONICAL_GOOGLE_GROUP, EDITORIAL_TEAM_NAME } from "../../../../src/lib/seo_titles.js";
import { useAuth } from "../../hooks/useAuth";
import "../../styles/site.css";

export const MethodologyPage: React.FC = () => {
  const { isAuthenticated, isVerified } = useAuth();
  const startHref = isAuthenticated && isVerified ? "/app/new" : "/register?plan=standard";

  return (
    <PublicLayout currentPath="/methodology">
      <section className="gt-public-hero" aria-labelledby="methodology-heading">
        <div className="gt-container-public gt-stack-lg">
          <div className="gt-section-header">
            <span className="gt-hero-eyebrow">
              <ShieldCheck size={15} aria-hidden="true" />
              <span>GOOtester Provenance, Security &amp; Editorial Methodology Charter</span>
            </span>
            <h1 id="methodology-heading" className="gt-hero-h1">
              Truthful Evidence &amp;{" "}
              <span className="gt-hero-highlight">Zero-Conflation</span> Methodology
            </h1>
            <p className="gt-hero-sub">
              How GOOtester verifies Play Console setups, separates consented human closed testers from physical-device ADB hardware telemetry, protects developer credentials, and maintains our {SEO_COUNTS.blogCount}-guide Android engineering library and 2026 statistical benchmark dataset.
            </p>
            <div className="gt-row">
              <SafeLink to="/sample-reports" className="gt-cta-link gt-cta-primary">
                <span>Inspect sample deliverable blueprints</span>
                <ArrowRight size={16} aria-hidden="true" />
              </SafeLink>
              <SafeLink to="/benchmarks/google-play-closed-testing-2026" className="gt-cta-link gt-cta-secondary">
                <span>2026 Closed Testing Benchmark Dataset</span>
              </SafeLink>
              <SafeLink to={startHref} className="gt-cta-link gt-cta-secondary">
                <span>Launch a campaign ($6–$20)</span>
              </SafeLink>
            </div>
          </div>

          <div className="gt-stack-lg">
            {METHODOLOGY_PILLARS.map((pillar, idx) => (
              <Card key={pillar.id}>
                <section id={pillar.id} className="gt-stack-md">
                  <h2 className="gt-section-title">
                    {idx + 1}. {pillar.heading}
                  </h2>
                  <p className="gt-muted gt-m-0">
                    <SafeInlineText text={pillar.summary} />
                  </p>
                  {pillar.paragraphs.map((p, pIdx) => (
                    <p key={pIdx} className="gt-blog-p">
                      <SafeInlineText text={p} />
                    </p>
                  ))}
                  <ul className="gt-feature-list">
                    {pillar.invariants.map((inv, iIdx) => (
                      <li key={iIdx}>
                        <CheckCircle2 size={16} className="gt-pill-icon" aria-hidden="true" />
                        <span>
                          <SafeInlineText text={inv} />
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              </Card>
            ))}

            {/* EDITORIAL TEAM & PHYSICAL HARDWARE QA PROVENANCE ANCHOR */}
            <Card>
              <section id="editorial-team" className="gt-stack-md" aria-labelledby="editorial-team-heading">
                <h2 id="editorial-team-heading" className="gt-section-title">
                  {METHODOLOGY_PILLARS.length + 1}. {EDITORIAL_TEAM_NAME} &amp; Physical Hardware QA Provenance
                </h2>
                <p className="gt-blog-p">
                  Every technical playbook, Play Console error guide, App Content declaration walkthrough, and interactive browser utility on GOOtester is authored and audited by the <strong>{EDITORIAL_TEAM_NAME}</strong>. We do not publish synthetic persona bylines or unverified policy claims.
                </p>
                <p className="gt-blog-p">
                  Technical recommendations are validated directly against official Google Play Console Help documentation, live closed-testing Google Group routing (<span className="gt-mono">{CANONICAL_GOOGLE_GROUP}</span>), and reproducible diagnostics executed on real physical ARM64 Android devices via <span className="gt-mono">adb shell dumpsys meminfo</span>, <span className="gt-mono">dumpsys gfxinfo</span>, and <span className="gt-mono">logcat</span>.
                </p>
                <ul className="gt-feature-list">
                  <li>
                    <CheckCircle2 size={16} className="gt-pill-icon" aria-hidden="true" />
                    <span>
                      <strong>Zero Approval Guarantees:</strong> Google Play evaluates Production Access eligibility independently; guides strictly reflect observable technical criteria and our <SafeLink to="/legal/refund">Retest &amp; Refund Policy</SafeLink>.
                    </span>
                  </li>
                  <li>
                    <CheckCircle2 size={16} className="gt-pill-icon" aria-hidden="true" />
                    <span>
                      <strong>First-Party Hardware Verification:</strong> Automated physical-device ADB QA runs execute on dedicated Android hardware strictly separated from consented human tester opt-in rosters.
                    </span>
                  </li>
                  <li>
                    <CheckCircle2 size={16} className="gt-pill-icon" aria-hidden="true" />
                    <span>
                      <strong>Transparent Corrections &amp; Policy Audits:</strong> Policy timelines (including API 35/36 target SDK rules, 16 KB page alignment, and Play Console verification windows) carry explicit verification dates and are audited whenever Google Play updates Console requirements.
                    </span>
                  </li>
                </ul>
              </section>
            </Card>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
};
