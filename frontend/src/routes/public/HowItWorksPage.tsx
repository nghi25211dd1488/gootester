import React from "react";
import { Link } from "react-router-dom";
import { ArrowRight, CheckCircle2, ExternalLink, ShieldAlert, Terminal } from "lucide-react";
import { AlertBanner, Card, PublicLayout, SafeInlineText } from "../../components";
import { BRAND_ASSETS } from "../../assets";
import {
  BRAND_COPY,
  HOW_IT_WORKS_STEPS,
  SERVICE_BOUNDARIES,
  VIBE_CODER_FRAMEWORK_GUIDES
} from "../../content/copy";
import { OFFICIAL_GOOGLE_CLOSED_TESTING_URL } from "../../design/tokens";
import { useAuth } from "../../hooks/useAuth";
import "../../styles/site.css";

export const HowItWorksPage: React.FC = () => {
  const { isAuthenticated, isVerified } = useAuth();
  const startHref =
    isAuthenticated && isVerified
      ? "/app/plans"
      : `/register?plan=standard&next=${encodeURIComponent("/app/plans?tier=standard&start=1")}`;

  return (
    <PublicLayout currentPath="/how-it-works">
      <section className="gt-public-hero" aria-labelledby="how-page-heading">
        <div className="gt-container-public gt-stack-lg">
          <div className="gt-section-header">
            <h1 id="how-page-heading" className="gt-page-title">
              How Google Play Closed Testing works
            </h1>
            <p className="gt-muted">
              A transparent, six-step workflow built for indie Android developers and AI Studio / vibe-coded apps — with zero Play Console credential sharing and honest evidence tracking.
            </p>
            <div className="gt-row gt-mt-md">
              <Link to={startHref} className="gt-cta-link gt-cta-primary">
                <span>Start a campaign</span>
                <ArrowRight size={17} aria-hidden="true" />
              </Link>
              <a
                href={OFFICIAL_GOOGLE_CLOSED_TESTING_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="gt-cta-link gt-cta-secondary"
              >
                <span>Official Google Play guide</span>
                <ExternalLink size={15} aria-hidden="true" />
              </a>
            </div>
          </div>

          <AlertBanner
            tone="info"
            title="Check your Play Console eligibility first"
            message={BRAND_COPY.googlePolicyCheckedNote}
          />

          {/* 6 STEPS */}
          <div className="gt-grid-2">
            {HOW_IT_WORKS_STEPS.map((item) => {
              const stepAssets = [
                BRAND_ASSETS.stepSubmitApp,
                BRAND_ASSETS.stepCheckout,
                BRAND_ASSETS.stepPlaySetup,
                BRAND_ASSETS.stepHumanTesting,
                BRAND_ASSETS.stepFeedback,
                BRAND_ASSETS.stepProductionGuide
              ];
              const art = stepAssets[item.step - 1] ?? BRAND_ASSETS.stepSubmitApp;
              return (
                <Card key={item.id} title={`Step ${item.step}: ${item.title}`}>
                  <div className="gt-row">
                    <img
                      src={art.src}
                      width={72}
                      height={72}
                      alt=""
                      aria-hidden="true"
                      className="gt-step-spot-art"
                      loading="lazy"
                      decoding="async"
                    />
                    <div className="gt-stack-xs">
                      <p className="gt-m-0">{item.summary}</p>
                      <p className="gt-small gt-muted gt-m-0">{item.detail}</p>
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>

          {/* AI STUDIO & VIBE-CODER BUNDLE GUIDE */}
          <section id="vibe-coder-guide" aria-labelledby="vibe-guide-heading" className="gt-stack-md">
            <div>
              <h2 id="vibe-guide-heading" className="gt-section-title">
                AI Studio, Capacitor, Expo &amp; Flutter bundle guide
              </h2>
              <p className="gt-muted">
                Google Play Closed Testing requires a signed Android App Bundle (<span className="gt-mono">.aab</span>) uploaded to your Play Console Closed testing track. Here is where to find your Android package ID and build your bundle:
              </p>
            </div>
            <div className="gt-grid-2">
              {VIBE_CODER_FRAMEWORK_GUIDES.map((guide) => (
                <Card key={guide.id} title={guide.stack} subtitle={`Config file: ${guide.configFile}`}>
                  <div className="gt-stack-sm">
                    <p className="gt-small"><SafeInlineText text={guide.packageHint} /></p>
                    <div className="gt-row">
                      <Terminal size={14} aria-hidden="true" />
                      <span className="gt-small gt-muted">Release bundle command:</span>
                    </div>
                    <pre className="gt-code-pre"><code>{guide.aabCommand}</code></pre>
                    <p className="gt-small gt-muted"><SafeInlineText text={guide.tip} /></p>
                  </div>
                </Card>
              ))}
            </div>
          </section>

          {/* WHAT YOU PROVIDE VS WHAT WE DO NOT DO */}
          <div className="gt-grid-2">
            <Card title="What you provide">
              <ul className="gt-feature-list">
                {SERVICE_BOUNDARIES.whatYouProvide.map((item) => (
                  <li key={item}>
                    <CheckCircle2 size={16} className="gt-pill-icon" aria-hidden="true" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </Card>
            <Card title="What GOOtester never does">
              <ul className="gt-feature-list">
                {SERVICE_BOUNDARIES.whatWeDoNotDo.map((item) => (
                  <li key={item}>
                    <ShieldAlert size={16} className="gt-icon-danger" aria-hidden="true" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </Card>
          </div>

          <div className="gt-row">
            <Link to="/pricing" className="gt-cta-link gt-cta-primary">
              View per-app plans
            </Link>
            <Link to="/faq" className="gt-cta-link gt-cta-secondary">
              Read FAQ
            </Link>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
};
