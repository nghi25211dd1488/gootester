import React, { useEffect, useMemo, useState } from "react";
import { useLocation, useParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  Calculator,
  Check,
  CheckCircle2,
  Copy,
  HelpCircle,
  ShieldAlert,
  Sparkles,
  Wrench
} from "lucide-react";
import { AlertBanner, Card, PublicLayout, SafeLink } from "../../components";
import { LANDING_STUDIO_ASSETS } from "../../assets";
import {
  FREE_TOOLS_CATALOG,
  getToolBySlug
} from "../../../../src/lib/seo_hubs_data.js";
import { useAuth } from "../../hooks/useAuth";
import "../../features/customer/customer.css";

function addDaysIso(baseIso: string, days: number): string {
  const d = new Date(`${baseIso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return baseIso;
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function nChooseK(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  let res = 1;
  for (let i = 1; i <= k; i++) {
    res = (res * (n - i + 1)) / i;
  }
  return res;
}

function probAtLeast12After14Days(cohortSize: number, dailyDropoutPct: number): number {
  const singleSurvival14d = Math.pow(1 - dailyDropoutPct / 100, 14);
  let prob = 0;
  for (let k = 12; k <= cohortSize; k++) {
    prob +=
      nChooseK(cohortSize, k) *
      Math.pow(singleSurvival14d, k) *
      Math.pow(1 - singleSurvival14d, cohortSize - k);
  }
  return Math.min(100, Math.max(0, Math.round(prob * 1000) / 10));
}

function extractAndroidPackageFromSnippet(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const testingMatch = trimmed.match(/play\.google\.com\/apps\/testing\/([a-zA-Z][a-zA-Z0-9_]*(?:\.[a-zA-Z][a-zA-Z0-9_]*)+)/);
  if (testingMatch?.[1]) return testingMatch[1];
  const storeMatch = trimmed.match(/[?&]id=([a-zA-Z][a-zA-Z0-9_]*(?:\.[a-zA-Z][a-zA-Z0-9_]*)+)/);
  if (storeMatch?.[1]) return storeMatch[1];
  const gradleMatch = trimmed.match(/(?:applicationId|namespace)\s*[=:]?\s*["']([a-zA-Z][a-zA-Z0-9_]*(?:\.[a-zA-Z][a-zA-Z0-9_]*)+)["']/);
  if (gradleMatch?.[1]) return gradleMatch[1];
  const jsonMatch = trimmed.match(/"(?:package|appId)"\s*:\s*"([a-zA-Z][a-zA-Z0-9_]*(?:\.[a-zA-Z][a-zA-Z0-9_]*)+)"/);
  if (jsonMatch?.[1]) return jsonMatch[1];
  const manifestMatch = trimmed.match(/package\s*=\s*"([a-zA-Z][a-zA-Z0-9_]*(?:\.[a-zA-Z][a-zA-Z0-9_]*)+)"/);
  if (manifestMatch?.[1]) return manifestMatch[1];
  if (/^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z][a-zA-Z0-9_]*)+$/.test(trimmed)) {
    return trimmed;
  }
  return null;
}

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
                <span>{FREE_TOOLS_CATALOG.length} Free Android Release Utilities · 100% Browser-Based · Zero Login Required</span>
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
                  <span>Explore 54 engineering guides</span>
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
                decoding="async"
                className="gt-vibe-img"
              />
            </div>
          </div>

          <div className="gt-grid-3">
            {FREE_TOOLS_CATALOG.map((tool, idx) => (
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
                  <p className="gt-small gt-muted gt-m-0">{tool.subtitle}</p>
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

export const ToolDetailPage: React.FC = () => {
  const { slug } = useParams<{ slug: string }>();
  const { isAuthenticated, isVerified } = useAuth();
  const startHref = isAuthenticated && isVerified ? "/app/new" : "/register?plan=standard";
  const tool = getToolBySlug(slug);

  useEffect(() => {
    if (typeof document === "undefined") return;
    if (tool) {
      document.title = tool.metaTitle;
      let canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
      if (!canonical) {
        canonical = document.createElement("link");
        canonical.setAttribute("rel", "canonical");
        document.head.appendChild(canonical);
      }
      canonical.setAttribute("href", `https://gootester.com/tools/${tool.slug}`);
    }
  }, [tool]);

  if (!tool) {
    return (
      <PublicLayout currentPath="/tools">
        <section className="gt-public-hero">
          <div className="gt-container-public gt-stack-md">
            <AlertBanner
              tone="warning"
              title="Developer tool not found"
              message="Choose one of the 6 free Google Play Closed Testing tools below."
            />
            <SafeLink to="/tools" className="gt-cta-link gt-cta-primary">
              <ArrowLeft size={16} aria-hidden="true" />
              <span>Back to all free tools</span>
            </SafeLink>
          </div>
        </section>
      </PublicLayout>
    );
  }

  return (
    <PublicLayout currentPath={`/tools/${tool.slug}`}>
      <section className="gt-public-hero" aria-labelledby="tool-detail-heading">
        <div className="gt-container-public gt-stack-lg">
          <nav aria-label="Breadcrumb" className="gt-blog-breadcrumb">
            <SafeLink to="/">Home</SafeLink>
            <span aria-hidden="true">/</span>
            <SafeLink to="/tools">Free Tools</SafeLink>
            <span aria-hidden="true">/</span>
            <span>{tool.shortTitle}</span>
          </nav>

          <header className="gt-blog-post-header gt-stack-sm">
            <span className="gt-hero-eyebrow gt-m-0">
              <Calculator size={14} aria-hidden="true" />
              <span>{tool.badge} · 100% Free Interactive Utility</span>
            </span>
            <h1 id="tool-detail-heading" className="gt-page-title gt-blog-h1">
              {tool.title}
            </h1>
            <p className="gt-hero-sub gt-m-0">{tool.subtitle}</p>
            {"directAnswer" in tool && typeof (tool as { directAnswer?: string }).directAnswer === "string" ? (
              <aside className="gt-blog-takeaways-box gt-mt-sm">
                <strong className="gt-small">Direct Answer Summary: </strong>
                <span className="gt-small">{(tool as { directAnswer: string }).directAnswer}</span>
              </aside>
            ) : null}
          </header>

          {/* INTERACTIVE TOOL WIDGET */}
          <InteractiveToolSwitch slug={tool.slug} startHref={startHref} />

          {/* HOW TO USE STEPS */}
          <Card title={`How to use the ${tool.shortTitle}`}>
            <ol className="gt-blog-steps">
              {tool.howToSteps.map((st, idx) => (
                <li key={idx} className="gt-blog-step-item">
                  <span className="gt-blog-step-badge">{idx + 1}</span>
                  <div className="gt-stack-xs">
                    <strong>{st.title}</strong>
                    <p className="gt-small gt-muted gt-m-0">{st.detail}</p>
                  </div>
                </li>
              ))}
            </ol>
          </Card>

          {/* DEEP ENGINEERING DOCUMENTATION */}
          <div className="gt-split-layout">
            <div className="gt-stack-lg">
              {tool.guideSections.map((sec, idx) => (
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
                  {tool.faqs.map((f, fIdx) => (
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
                title="Need Managed Human Testers?"
                subtitle="One-time USD per app · Zero subscriptions"
              >
                <div className="gt-stack-sm">
                  <p className="gt-small gt-muted gt-m-0">
                    Skip P2P churn. GOOtester coordinates 12 to 25 real consented human testers for 14–24 days with separate physical-device ADB QA.
                  </p>
                  <SafeLink to={startHref} className="gt-cta-link gt-cta-primary gt-cta-full">
                    <span>Get started ($6–$20 / app)</span>
                    <ArrowRight size={15} aria-hidden="true" />
                  </SafeLink>
                </div>
              </Card>

              <Card title={`All ${FREE_TOOLS_CATALOG.length} Free Developer Tools`}>
                <ul className="gt-legal-toc">
                  {FREE_TOOLS_CATALOG.map((t) => (
                    <li key={t.slug}>
                      <SafeLink to={`/tools/${t.slug}`} className="gt-small">
                        {t.shortTitle}
                      </SafeLink>
                    </li>
                  ))}
                </ul>
              </Card>

              {tool.relatedBlogSlugs.length > 0 ? (
                <Card title="Related Deep Guides">
                  <ul className="gt-legal-toc">
                    {tool.relatedBlogSlugs.map((bSlug) => (
                      <li key={bSlug}>
                        <SafeLink to={`/blog/${bSlug}`} className="gt-small">
                          /blog/{bSlug}
                        </SafeLink>
                      </li>
                    ))}
                  </ul>
                </Card>
              ) : null}
            </aside>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
};

const InteractiveToolSwitch: React.FC<{ slug: string; startHref: string }> = ({ slug, startHref }) => {
  if (slug === "closed-testing-timeline-calculator") {
    return <TimelineCalculatorWidget startHref={startHref} />;
  }
  if (slug === "do-i-need-12-testers-checker") {
    return <EligibilityCheckerWidget startHref={startHref} />;
  }
  if (slug === "play-testing-link-validator") {
    return <OptInLinkValidatorWidget />;
  }
  if (slug === "production-access-questionnaire-builder") {
    return <QuestionnaireBuilderWidget />;
  }
  if (slug === "release-notes-changelog-generator") {
    return <ReleaseNotesFormatterWidget />;
  }
  if (slug === "google-play-privacy-policy-data-deletion-generator") {
    return <PrivacyPolicyDataDeletionWidget />;
  }
  if (slug === "play-store-data-safety-sdk-mapper") {
    return <DataSafetySdkMapperWidget />;
  }
  if (slug === "digital-asset-links-assetlinks-generator") {
    return <AssetLinksGeneratorWidget />;
  }
  if (slug === "app-ads-txt-admob-validator") {
    return <AppAdsTxtValidatorWidget />;
  }
  if (slug === "closed-testing-cost-roi-calculator") {
    return <ClosedTestingCostCalculatorWidget startHref={startHref} />;
  }
  if (slug === "play-store-metadata-character-policy-checker") {
    return <PlayMetadataPolicyLinterWidget />;
  }
  if (slug === "google-play-pre-submission-readiness-audit") {
    return <PreSubmissionReadinessAuditWidget startHref={startHref} />;
  }
  if (slug === "android-developer-verification-2027-checker") {
    return <DeveloperVerification2027CheckerWidget startHref={startHref} />;
  }
  if (slug === "play-console-app-content-declaration-finder") {
    return <AppContentDeclarationFinderWidget />;
  }
  if (slug === "aab-version-code-abi-scheme-calculator") {
    return <VersionCodeAbiCalculatorWidget />;
  }
  return <AndroidBundleAuditorWidget />;
};

const TimelineCalculatorWidget: React.FC<{ startHref: string }> = ({ startHref }) => {
  const location = useLocation();
  const initialParams = useMemo(() => new URLSearchParams(location.search), [location.search]);
  const [startDate, setStartDate] = useState(() => initialParams.get("start") || "2026-11-26");
  const [initialReviewDays, setInitialReviewDays] = useState(() => {
    const v = Number(initialParams.get("init"));
    return v >= 1 && v <= 10 ? v : 2;
  });
  const [cohortPlan, setCohortPlan] = useState<"12" | "15" | "25">(() => {
    const c = initialParams.get("cohort");
    return c === "12" || c === "15" || c === "25" ? c : "15";
  });
  const [dailyChurnPct, setDailyChurnPct] = useState(() => {
    const ch = Number(initialParams.get("churn"));
    return !Number.isNaN(ch) && ch >= 0 && ch <= 6 ? ch : 1.5;
  });
  const [prodReviewDays, setProdReviewDays] = useState(4);
  const [copiedShareUrl, setCopiedShareUrl] = useState(false);

  const testers = Number(cohortPlan);
  const serviceDays = cohortPlan === "25" ? 21 : 14;
  const bufferDays = cohortPlan === "15" ? 2 : cohortPlan === "25" ? 3 : 0;

  const trackApprovedDate = addDaysIso(startDate, initialReviewDays);
  const day14MetDate = addDaysIso(trackApprovedDate, 14);
  const bufferCompleteDate = addDaysIso(trackApprovedDate, serviceDays + bufferDays);
  const prodLiveDate = addDaysIso(bufferCompleteDate, prodReviewDays);
  const survivalProb = probAtLeast12After14Days(testers, dailyChurnPct);

  return (
    <Card title="Interactive 14-Day Timeline & Quorum Survival Simulator">
      <div className="gt-grid-2">
        <div className="gt-stack-md">
          <div>
            <label htmlFor="calc-start-date" className="gt-label-block">
              1. Planned AAB Upload Date (UTC)
            </label>
            <input
              id="calc-start-date"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="gt-input"
            />
          </div>

          <div>
            <label htmlFor="calc-cohort" className="gt-label-block">
              2. Tester Cohort Size &amp; Buffer Strategy
            </label>
            <select
              id="calc-cohort"
              value={cohortPlan}
              onChange={(e) => setCohortPlan(e.target.value as "12" | "15" | "25")}
              className="gt-select"
            >
              <option value="12">12 Testers · 14 Days · 0 Buffer Days (Zero Dropout Margin — $6 Basic)</option>
              <option value="15">15 Testers · 14 Days + 2 Buffer Days (Recommended — $12 Standard)</option>
              <option value="25">25 Testers · 21 Days + 3 Buffer Days (Multi-Release — $20 Premium)</option>
            </select>
          </div>

          <div className="gt-grid-2">
            <div>
              <label htmlFor="calc-init-rev" className="gt-label-block">
                Initial Track Review (Days)
              </label>
              <input
                id="calc-init-rev"
                type="number"
                min={1}
                max={10}
                value={initialReviewDays}
                onChange={(e) => setInitialReviewDays(Math.max(1, Math.min(10, Number(e.target.value) || 2)))}
                className="gt-input"
              />
            </div>
            <div>
              <label htmlFor="calc-prod-rev" className="gt-label-block">
                Production Review (Days)
              </label>
              <input
                id="calc-prod-rev"
                type="number"
                min={1}
                max={10}
                value={prodReviewDays}
                onChange={(e) => setProdReviewDays(Math.max(1, Math.min(10, Number(e.target.value) || 4)))}
                className="gt-input"
              />
            </div>
          </div>

          <div>
            <label htmlFor="calc-churn" className="gt-label-block">
              Estimated Daily Individual Tester Dropout Rate: {dailyChurnPct}% / day
            </label>
            <input
              id="calc-churn"
              type="range"
              min={0}
              max={6}
              step={0.5}
              value={dailyChurnPct}
              onChange={(e) => setDailyChurnPct(Number(e.target.value))}
              className="gt-input"
            />
            <p className="gt-small gt-muted gt-m-0">
              P2P credit-exchange apps typically exhibit 2.5%–5% daily churn; managed consented cohorts stay near 0%–0.5%.
            </p>
          </div>
        </div>

        <div className="gt-stack-md">
          <div className="gt-blog-takeaways-box">
            <h3 className="gt-card-title">Calculated Launch Schedule &amp; Quorum Probability</h3>
            <dl className="gt-meta-list gt-mt-sm">
              <div>
                <dt>Closed Track Approved &amp; Opt-In Day 1</dt>
                <dd className="gt-mono">{trackApprovedDate}</dd>
              </div>
              <div>
                <dt>Google 14-Day Minimum Met</dt>
                <dd className="gt-mono">{day14MetDate}</dd>
              </div>
              <div>
                <dt>Recommended Apply Date (+Buffer)</dt>
                <dd className="gt-mono">{bufferCompleteDate}</dd>
              </div>
              <div>
                <dt>Projected Google Play Live Date</dt>
                <dd className="gt-mono">{prodLiveDate}</dd>
              </div>
            </dl>
            <hr className="gt-customer-nav__divider" />
            <p className="gt-small gt-m-0">
              <strong>14-Day Unbroken Quorum Survival Probability (&ge;12 Active Testers):</strong>{" "}
              <span className="gt-mono">{survivalProb}%</span>
            </p>
          </div>

          {survivalProb < 85 ? (
            <AlertBanner
              tone="warning"
              title="High clock-reset risk detected"
              message={`With ${testers} testers and ${dailyChurnPct}% daily dropout, there is a ${(100 - survivalProb).toFixed(1)}% chance of dipping below 12 testers before Day 14. Switching to 15+ testers adds a 3-tester safety cushion.`}
            />
          ) : (
            <AlertBanner
              tone="info"
              title="Strong continuity margin"
              message={`With ${testers} testers, your campaign has ${testers - 12} spare tester slots above Google Play's 12-tester floor plus ${bufferDays} schedule buffer days.`}
            />
          )}

          <div className="gt-row">
            <SafeLink to={startHref} className="gt-cta-link gt-cta-primary">
              <span>Lock in {testers} real human testers now</span>
              <ArrowRight size={16} aria-hidden="true" />
            </SafeLink>
            <button
              type="button"
              className="gt-cta-link gt-cta-secondary"
              onClick={async () => {
                const shareUrl = `https://gootester.com/tools/closed-testing-timeline-calculator?start=${encodeURIComponent(startDate)}&cohort=${cohortPlan}&churn=${dailyChurnPct}&init=${initialReviewDays}`;
                if (navigator?.clipboard?.writeText) {
                  await navigator.clipboard.writeText(shareUrl);
                  setCopiedShareUrl(true);
                  setTimeout(() => setCopiedShareUrl(false), 2000);
                }
              }}
            >
              {copiedShareUrl ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
              <span>{copiedShareUrl ? "Copied share link" : "Share scenario URL"}</span>
            </button>
          </div>
        </div>
      </div>
    </Card>
  );
};

const EligibilityCheckerWidget: React.FC<{ startHref: string }> = ({ startHref }) => {
  const [accountType, setAccountType] = useState<"personal" | "organization">("personal");
  const [createdAfterNov2023, setCreatedAfterNov2023] = useState<"yes" | "no">("yes");
  const [appScenario, setAppScenario] = useState<"new_app" | "second_app" | "update_live">("new_app");

  const requiresClosedTest =
    accountType === "personal" &&
    createdAfterNov2023 === "yes" &&
    (appScenario === "new_app" || appScenario === "second_app");

  return (
    <Card title="Google Play 12-Tester Mandate Eligibility Checker">
      <div className="gt-grid-2">
        <div className="gt-stack-md">
          <div>
            <label htmlFor="elig-type" className="gt-label-block">
              1. Google Play Developer Account Type
            </label>
            <select
              id="elig-type"
              value={accountType}
              onChange={(e) => setAccountType(e.target.value as "personal" | "organization")}
              className="gt-select"
            >
              <option value="personal">Personal Developer Account (Individual)</option>
              <option value="organization">Organization Account (D-U-N-S Verified Legal Entity)</option>
            </select>
          </div>

          <div>
            <label htmlFor="elig-date" className="gt-label-block">
              2. When was your Play Console account created?
            </label>
            <select
              id="elig-date"
              value={createdAfterNov2023}
              onChange={(e) => setCreatedAfterNov2023(e.target.value as "yes" | "no")}
              className="gt-select"
            >
              <option value="yes">On or after November 13, 2023</option>
              <option value="no">Before November 13, 2023 (Legacy Personal Account)</option>
            </select>
          </div>

          <div>
            <label htmlFor="elig-scenario" className="gt-label-block">
              3. What are you publishing right now?
            </label>
            <select
              id="elig-scenario"
              value={appScenario}
              onChange={(e) => setAppScenario(e.target.value as "new_app" | "second_app" | "update_live")}
              className="gt-select"
            >
              <option value="new_app">My 1st brand-new Android app</option>
              <option value="second_app">My 2nd, 3rd, or Nth new app on this account</option>
              <option value="update_live">An update (.aab) to an app ALREADY live in Production</option>
            </select>
          </div>
        </div>

        <div className="gt-stack-md">
          {requiresClosedTest ? (
            <div className="gt-blog-takeaways-box">
              <h3 className="gt-card-title">
                Verdict: YES — Mandatory 12 Testers for 14 Consecutive Days Applies
              </h3>
              <p className="gt-small gt-mt-xs">
                {appScenario === "second_app"
                  ? "Important: Google Play enforces the 12-tester / 14-day closed testing requirement PER NEW APP on post-November 2023 personal accounts. Unlocking Production on your first app does NOT exempt your second or third app."
                  : "Because your account is a Personal Developer Account created on or after November 13, 2023, Production Access is locked until at least 12 testers stay continuously opted-in to your Closed Testing track for 14 consecutive days."}
              </p>
              <SafeLink to={startHref} className="gt-cta-link gt-cta-dark gt-cta-full gt-mt-sm">
                <span>Coordinate 12–25 testers ($6–$20 one-time)</span>
                <ArrowRight size={16} aria-hidden="true" />
              </SafeLink>
            </div>
          ) : (
            <AlertBanner
              tone="info"
              title="Verdict: Exempt from Mandatory 12-Tester Production Lock"
              message={
                accountType === "organization"
                  ? "D-U-N-S verified Organization accounts are exempt from the mandatory 12-tester / 14-day Production lock, though running a closed test and physical-device ADB QA is still strongly recommended before staged rollout."
                  : appScenario === "update_live"
                    ? "Updates to an app that has ALREADY earned Production Access do not require repeating the 14-day lock."
                    : "Personal accounts created prior to November 13, 2023 (and kept active in good standing) are generally grandfathered out of the 12-tester lock. Always double-check your Play Console Dashboard banner."
              }
            />
          )}
        </div>
      </div>
    </Card>
  );
};

const OptInLinkValidatorWidget: React.FC = () => {
  const [rawInput, setRawInput] = useState(
    'https://play.google.com/apps/testing/com.example.vibeapp'
  );

  const parsedPkg = useMemo(() => extractAndroidPackageFromSnippet(rawInput), [rawInput]);
  const isWebTestingUrl = rawInput.includes("play.google.com/apps/testing/");

  return (
    <Card title="Google Play Opt-In URL & Config Snippet Validator">
      <div className="gt-grid-2">
        <div className="gt-stack-md">
          <label htmlFor="optin-raw" className="gt-label-block">
            Paste Opt-In URL, Store URL, or build.gradle / app.json / pubspec.yaml / capacitor.config.json
          </label>
          <textarea
            id="optin-raw"
            value={rawInput}
            onChange={(e) => setRawInput(e.target.value)}
            className="gt-textarea gt-mono"
            rows={5}
          />
          <p className="gt-small gt-muted gt-m-0">
            Runs 100% locally in your browser — zero project files leave your machine.
          </p>
        </div>

        <div className="gt-stack-md">
          {parsedPkg ? (
            <div className="gt-blog-takeaways-box gt-stack-sm">
              <h3 className="gt-card-title">Valid Android Package ID Detected</h3>
              <p className="gt-mono gt-m-0">
                <strong>applicationId:</strong> {parsedPkg}
              </p>
              <div className="gt-small">
                <strong>Canonical Web Opt-In URL:</strong>
                <div className="gt-mono">https://play.google.com/apps/testing/{parsedPkg}</div>
              </div>
              <div className="gt-small">
                <strong>Android Play Store Link:</strong>
                <div className="gt-mono">https://play.google.com/store/apps/details?id={parsedPkg}</div>
              </div>
              {!isWebTestingUrl ? (
                <p className="gt-small gt-muted gt-m-0">
                  Tip: Share the <span className="gt-mono">/apps/testing/</span> web opt-in link first so testers join the closed track before opening Play Store.
                </p>
              ) : null}
            </div>
          ) : (
            <AlertBanner
              tone="warning"
              title="No valid Android package identifier detected"
              message="An Android package name must have at least two dot-separated segments starting with letters (e.g. com.company.appname)."
            />
          )}

          <Card title="If your link shows HTTP 404 / 'Item Not Found', check:">
            <ul className="gt-feature-list">
              <li>
                <HelpCircle size={15} className="gt-pill-icon" aria-hidden="true" />
                <span>Did you click <strong>Send changes for review</strong> inside Play Console &rarr; Publishing Overview?</span>
              </li>
              <li>
                <HelpCircle size={15} className="gt-pill-icon" aria-hidden="true" />
                <span>Is <span className="gt-mono">testers@gootester.com</span> saved and checked under Closed Testing &rarr; Testers?</span>
              </li>
              <li>
                <HelpCircle size={15} className="gt-pill-icon" aria-hidden="true" />
                <span>Are all 170+ countries enabled on the Closed Testing track&apos;s Countries/Regions tab?</span>
              </li>
            </ul>
          </Card>
        </div>
      </div>
    </Card>
  );
};

const QuestionnaireBuilderWidget: React.FC = () => {
  const [testersCount, setTestersCount] = useState("15");
  const [releasesSummary, setReleasesSummary] = useState("v1.0.0 (Code 1), v1.0.1 (Code 2), and v1.0.2 (Code 3)");
  const [bugsFixed, setBugsFixed] = useState(
    "resolved Android 15 edge-to-edge bottom navigation inset overlap, improved empty-state onboarding clarity, and eliminated a slow network retry timeout"
  );
  const [qaSummary, setQaSummary] = useState(
    "verified 0 crashes and 0 ANRs across Android Vitals and physical-device ADB memory/frame profiling"
  );
  const [copied, setCopied] = useState(false);

  const draft = useMemo(() => {
    const q1 = `Prompt 1 (Recruitment & Tester Cohort): We coordinated ${testersCount} consented human testers via a managed Google Group closed testing track across diverse physical Android devices and OS versions over 14+ consecutive days, giving testers structured onboarding and core-workflow tasks.`;
    const q2 = `Prompt 2 (Feedback Collected & Iterative Releases): Across ${releasesSummary}, testers submitted structured severity-tagged feedback. Based on their observations, we ${bugsFixed}, verifying every fix in subsequent closed-track builds.`;
    const q3 = `Prompt 3 (Production Readiness): Our release candidate completed 14+ consecutive days of unbroken tester opt-in continuity, ${qaSummary}, and adheres to Google Play Data Safety, Privacy Policy, and Target SDK requirements.`;
    return `${q1}\n\n${q2}\n\n${q3}`;
  }, [testersCount, releasesSummary, bugsFixed, qaSummary]);

  return (
    <Card title="Google Play Production Access 3-Question Evidence Draft Builder">
      <div className="gt-grid-2">
        <div className="gt-stack-md">
          <div>
            <label htmlFor="qb-testers" className="gt-label-block">
              Active Human Testers Retained
            </label>
            <input
              id="qb-testers"
              type="text"
              value={testersCount}
              onChange={(e) => setTestersCount(e.target.value)}
              className="gt-input"
            />
          </div>
          <div>
            <label htmlFor="qb-releases" className="gt-label-block">
              Closed Testing Releases Shipped (versionName &amp; versionCode)
            </label>
            <input
              id="qb-releases"
              type="text"
              value={releasesSummary}
              onChange={(e) => setReleasesSummary(e.target.value)}
              className="gt-input"
            />
          </div>
          <div>
            <label htmlFor="qb-fixes" className="gt-label-block">
              Concrete UX / Functional Fixes Implemented From Tester Feedback
            </label>
            <textarea
              id="qb-fixes"
              value={bugsFixed}
              onChange={(e) => setBugsFixed(e.target.value)}
              className="gt-textarea"
              rows={3}
            />
          </div>
          <div>
            <label htmlFor="qb-qa" className="gt-label-block">
              Stability &amp; Pre-Launch Verification Summary
            </label>
            <input
              id="qb-qa"
              type="text"
              value={qaSummary}
              onChange={(e) => setQaSummary(e.target.value)}
              className="gt-input"
            />
          </div>
        </div>

        <div className="gt-stack-md">
          <div className="gt-blog-code-card">
            <div className="gt-row-between gt-blog-code-header">
              <span className="gt-small gt-mono">Generated Draft ({draft.length} chars)</span>
              <button
                type="button"
                className="gt-btn gt-btn--ghost gt-btn--sm"
                onClick={async () => {
                  if (navigator?.clipboard?.writeText) {
                    await navigator.clipboard.writeText(draft);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 2000);
                  }
                }}
              >
                {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
                <span>{copied ? "Copied" : "Copy Draft"}</span>
              </button>
            </div>
            <pre className="gt-code-pre">
              <code>{draft}</code>
            </pre>
          </div>
          <p className="gt-small gt-muted gt-m-0">
            Always customize with your app&apos;s real observed `versionCode` numbers and actual resolved bug items — never submit fabricated claims.
          </p>
        </div>
      </div>
    </Card>
  );
};

const ReleaseNotesFormatterWidget: React.FC = () => {
  const [locale, setLocale] = useState("en-US");
  const [versionLabel, setVersionLabel] = useState("v1.0.2 (Build 3)");
  const [notes, setNotes] = useState(
    "- Fixed Android 15 edge-to-edge bottom inset padding on gesture navigation.\n- Improved sign-in error recovery and offline state banner.\n- Optimized startup memory footprint based on closed tester feedback."
  );
  const [copied, setCopied] = useState(false);

  const body = `${versionLabel}\n${notes}`.trim();
  const xmlOutput = `<${locale}>\n${body}\n</${locale}>`;
  const overLimit = body.length > 500;

  return (
    <Card title="Play Console 500-Character Release Notes XML Formatter">
      <div className="gt-grid-2">
        <div className="gt-stack-md">
          <div className="gt-grid-2">
            <div>
              <label htmlFor="rn-locale" className="gt-label-block">
                Play Console Locale Tag
              </label>
              <select
                id="rn-locale"
                value={locale}
                onChange={(e) => setLocale(e.target.value)}
                className="gt-select"
              >
                <option value="en-US">en-US (English US)</option>
                <option value="vi">vi (Vietnamese)</option>
                <option value="pt-BR">pt-BR (Portuguese Brazil)</option>
                <option value="es-419">es-419 (Spanish LATAM)</option>
                <option value="id">id (Indonesian)</option>
                <option value="tr-TR">tr-TR (Turkish)</option>
              </select>
            </div>
            <div>
              <label htmlFor="rn-ver" className="gt-label-block">
                Release Header
              </label>
              <input
                id="rn-ver"
                type="text"
                value={versionLabel}
                onChange={(e) => setVersionLabel(e.target.value)}
                className="gt-input"
              />
            </div>
          </div>

          <div>
            <label htmlFor="rn-body" className="gt-label-block">
              Changelog Items ({body.length} / 500 chars)
            </label>
            <textarea
              id="rn-body"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="gt-textarea"
              rows={5}
            />
          </div>

          {overLimit ? (
            <AlertBanner
              tone="error"
              title="Exceeds Google Play 500-character limit"
              message={`Trim ${body.length - 500} characters so Play Console accepts this release block without truncation errors.`}
            />
          ) : null}
        </div>

        <div className="gt-blog-code-card">
          <div className="gt-row-between gt-blog-code-header">
            <span className="gt-small gt-mono">Play Console Paste-Ready Block</span>
            <button
              type="button"
              className="gt-btn gt-btn--ghost gt-btn--sm"
              onClick={async () => {
                if (navigator?.clipboard?.writeText) {
                  await navigator.clipboard.writeText(xmlOutput);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 2000);
                }
              }}
            >
              {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
              <span>{copied ? "Copied" : "Copy XML"}</span>
            </button>
          </div>
          <pre className="gt-code-pre">
            <code>{xmlOutput}</code>
          </pre>
        </div>
      </div>
    </Card>
  );
};

const AndroidBundleAuditorWidget: React.FC = () => {
  const [configText, setConfigText] = useState(`android {
  namespace = "com.example.indieapp"
  compileSdk = 35
  defaultConfig {
    applicationId = "com.example.indieapp"
    minSdk = 24
    targetSdk = 35
    versionCode = 3
    versionName = "1.0.2"
  }
}`);

  const findings = useMemo(() => {
    const items: { ok: boolean; label: string; detail: string }[] = [];
    const pkg = extractAndroidPackageFromSnippet(configText);
    items.push({
      ok: Boolean(pkg && !pkg.startsWith("com.example.")),
      label: pkg ? `Package ID: ${pkg}` : "Missing Package ID",
      detail:
        pkg && pkg.startsWith("com.example.")
          ? "Replace placeholder 'com.example.*' namespace before uploading to Google Play Console."
          : pkg
            ? "Valid reverse-DNS Android package identifier."
            : "Add applicationId / expo.android.package / appId."
    });

    const targetMatch = configText.match(/targetSdk(?:Version)?\s*[=:]?\s*(\d+)/);
    const targetNum = targetMatch ? Number(targetMatch[1]) : null;
    items.push({
      ok: targetNum === null || targetNum >= 35,
      label: targetNum ? `Target SDK Level: API ${targetNum}` : "Target SDK Not Explicitly Shown",
      detail:
        targetNum !== null && targetNum < 35
          ? "Google Play requires new apps and updates to target API 35 (Android 15) or API 36 (Android 16)."
          : "Meets Android 15/16 (API 35+) target SDK baseline."
    });

    const hasLegacyJni = /useLegacyPackaging\s*[=:]\s*true/i.test(configText);
    items.push({
      ok: !hasLegacyJni,
      label: "16 KB Native Memory Page Alignment",
      detail: hasLegacyJni
        ? "useLegacyPackaging = true detected! Disable legacy JNI compression or upgrade AGP 8.5.1+ / NDK r28+ for Android 15+ 16 KB page devices."
        : "No legacy uncompressed JNI override detected; verify native .so ELF alignment with zipalign -c -P 16."
    });

    const hasBroadMediaPerm = /READ_MEDIA_IMAGES|READ_MEDIA_VIDEO|MANAGE_EXTERNAL_STORAGE/.test(configText);
    items.push({
      ok: !hasBroadMediaPerm,
      label: "High-Risk Restricted Permissions Check",
      detail: hasBroadMediaPerm
        ? "READ_MEDIA_IMAGES / VIDEO or MANAGE_EXTERNAL_STORAGE triggers automatic Play Console rejection for one-time pickers. Migrate to Android Photo Picker."
        : "Zero high-rejection broad media/storage permissions detected in snippet."
    });

    return items;
  }, [configText]);

  return (
    <Card title="Android 15/16 (API 35/36) & 16 KB Page Readiness Config Auditor">
      <div className="gt-grid-2">
        <div className="gt-stack-md">
          <label htmlFor="audit-cfg" className="gt-label-block">
            Paste build.gradle(.kts), AndroidManifest.xml, app.json, or pubspec.yaml
          </label>
          <textarea
            id="audit-cfg"
            value={configText}
            onChange={(e) => setConfigText(e.target.value)}
            className="gt-textarea gt-mono"
            rows={9}
          />
        </div>

        <div className="gt-stack-sm">
          <h3 className="gt-card-title">Static Pre-Flight Audit Results</h3>
          <ul className="gt-feature-list">
            {findings.map((f, idx) => (
              <li key={idx} className="gt-blog-step-item">
                {f.ok ? (
                  <CheckCircle2 size={18} className="gt-pill-icon" aria-hidden="true" />
                ) : (
                  <ShieldAlert size={18} className="gt-icon-danger" aria-hidden="true" />
                )}
                <div className="gt-stack-xs">
                  <strong>{f.label}</strong>
                  <p className="gt-small gt-muted gt-m-0">{f.detail}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Card>
  );
};

/* ============================================================================
 * WAVE 6 NEW INTERACTIVE DEVELOPER TOOLS (TOOLS #07 - #12)
 * ========================================================================== */

const PrivacyPolicyDataDeletionWidget: React.FC = () => {
  const [appName, setAppName] = useState("My Indie Android App");
  const [pkgId, setPkgId] = useState("com.example.myapp");
  const [studioName, setStudioName] = useState("Example Indie Studio");
  const [supportEmail, setSupportEmail] = useState("support@example.com");
  const [retentionDays, setRetentionDays] = useState(30);
  const [tab, setTab] = useState<"deletion" | "privacy">("deletion");
  const [copied, setCopied] = useState(false);

  const deletionMarkdown = `# Account & Data Deletion Request — ${appName} (${pkgId})

**Developer / Publisher:** ${studioName}  
**Support Contact:** ${supportEmail}

## How to Request Account & Associated Data Deletion
Users of **${appName}** (\`${pkgId}\`) can permanently delete their account and associated personal data using either method below:

1. **In-App Instant Deletion:** Open **${appName}** → **Settings** → **Account** → **Delete Account** and confirm deletion.
2. **Web / Email Deletion Request (No App Install Needed):** Send an email to **${supportEmail}** with the subject line \`Delete Account — ${pkgId}\` from the email address registered with your account.

## Data Deleted vs. Retained
- **Permanently Deleted Within ${retentionDays} Days:** Authentication profile, user-generated content, saved preferences, and cloud sync records.
- **Retained Only Where Legally Required:** Aggregated non-identifiable crash telemetry and statutory tax/payment invoice records required by applicable financial regulations.`;

  const privacyMarkdown = `# Privacy Policy — ${appName} (${pkgId})

**Effective Date:** 2026-11-26  
**Publisher:** ${studioName} (${supportEmail})

## 1. Information We Collect
**${appName}** (\`${pkgId}\`) collects only the minimum information required to provide core application functionality, authenticate registered users (where applicable), and diagnose technical crashes/ANRs.

## 2. Data Security & Encryption in Transit
All network communication between **${appName}** and backend services is encrypted in transit using HTTPS / TLS 1.2+. We do not sell personal user data to third-party data brokers.

## 3. Account & Data Deletion Rights
You may delete your account at any time inside the app (**Settings → Delete Account**) or via our public web deletion instructions by emailing **${supportEmail}** (processed within ${retentionDays} days).

## 4. Contact Us
For privacy inquiries regarding **${appName}**, contact **${studioName}** at **${supportEmail}**.`;

  const activeDoc = tab === "deletion" ? deletionMarkdown : privacyMarkdown;

  return (
    <Card title="Google Play Privacy Policy & Mandatory Account Deletion URL Generator">
      <div className="gt-grid-2">
        <div className="gt-stack-sm">
          <div>
            <label htmlFor="pp-app" className="gt-label-block">App Display Name</label>
            <input id="pp-app" className="gt-input" value={appName} onChange={(e) => setAppName(e.target.value)} />
          </div>
          <div>
            <label htmlFor="pp-pkg" className="gt-label-block">Android Package ID</label>
            <input id="pp-pkg" className="gt-input gt-mono" value={pkgId} onChange={(e) => setPkgId(e.target.value)} />
          </div>
          <div>
            <label htmlFor="pp-studio" className="gt-label-block">Developer / Studio Name</label>
            <input id="pp-studio" className="gt-input" value={studioName} onChange={(e) => setStudioName(e.target.value)} />
          </div>
          <div className="gt-grid-2">
            <div>
              <label htmlFor="pp-email" className="gt-label-block">Support Email</label>
              <input id="pp-email" className="gt-input" value={supportEmail} onChange={(e) => setSupportEmail(e.target.value)} />
            </div>
            <div>
              <label htmlFor="pp-days" className="gt-label-block">Deletion SLA (Days)</label>
              <input
                id="pp-days"
                type="number"
                min={7}
                max={90}
                className="gt-input"
                value={retentionDays}
                onChange={(e) => setRetentionDays(Math.max(7, Math.min(90, Number(e.target.value) || 30)))}
              />
            </div>
          </div>
          <div className="gt-filter-bar" role="group" aria-label="Document type">
            <button
              type="button"
              className="gt-filter-chip"
              aria-pressed={tab === "deletion"}
              onClick={() => setTab("deletion")}
            >
              Web Account Deletion Page
            </button>
            <button
              type="button"
              className="gt-filter-chip"
              aria-pressed={tab === "privacy"}
              onClick={() => setTab("privacy")}
            >
              Privacy Policy Markdown
            </button>
          </div>
        </div>

        <div className="gt-blog-code-card">
          <div className="gt-row-between gt-blog-code-header">
            <span className="gt-small gt-mono">{tab === "deletion" ? "delete-account.md" : "privacy-policy.md"}</span>
            <button
              type="button"
              className="gt-btn gt-btn--ghost gt-btn--sm"
              onClick={async () => {
                if (navigator?.clipboard?.writeText) {
                  await navigator.clipboard.writeText(activeDoc);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 2000);
                }
              }}
            >
              {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
              <span>{copied ? "Copied" : "Copy Markdown"}</span>
            </button>
          </div>
          <pre className="gt-code-pre"><code>{activeDoc}</code></pre>
        </div>
      </div>
    </Card>
  );
};

const SDK_DATA_SAFETY_RULES = [
  { id: "firebase_auth", label: "Firebase Auth / Google Sign-In", category: "Personal info (Email, Name, User IDs)", shared: "No (Service provider)", purpose: "Account management, App functionality", deletionRequired: true },
  { id: "crashlytics", label: "Firebase Crashlytics / Sentry", category: "App info and performance (Crash logs, Diagnostics)", shared: "No", purpose: "Analytics, App functionality", deletionRequired: false },
  { id: "analytics", label: "Google Analytics / PostHog", category: "App activity (App interactions) + Device or other IDs", shared: "Optional (check ad link)", purpose: "Analytics", deletionRequired: false },
  { id: "admob", label: "Google AdMob (Mobile Ads SDK)", category: "Device or other IDs (Advertising ID), Approximate location, App interactions", shared: "Yes (Advertising / marketing)", purpose: "Advertising or marketing, Fraud prevention", deletionRequired: false },
  { id: "revenuecat", label: "RevenueCat / Play Billing", category: "Financial info (Purchase history) + User IDs", shared: "No", purpose: "App functionality, Analytics", deletionRequired: false },
  { id: "ai_proxy", label: "Gemini / OpenAI Backend Proxy", category: "Messages or User-generated in-app prompts (if stored)", shared: "Check provider retention", purpose: "App functionality", deletionRequired: false }
] as const;

const DataSafetySdkMapperWidget: React.FC = () => {
  const [selected, setSelected] = useState<string[]>(["firebase_auth", "crashlytics"]);

  const toggle = (id: string) => {
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const activeRules = SDK_DATA_SAFETY_RULES.filter((r) => selected.includes(r.id));
  const needsDeletionUrl = activeRules.some((r) => r.deletionRequired);

  return (
    <Card title="Interactive Play Console Data Safety SDK Checkbox Mapper">
      <div className="gt-stack-md">
        <div className="gt-filter-bar" role="group" aria-label="Select integrated Android SDKs">
          {SDK_DATA_SAFETY_RULES.map((sdk) => (
            <button
              key={sdk.id}
              type="button"
              className="gt-filter-chip"
              aria-pressed={selected.includes(sdk.id)}
              onClick={() => toggle(sdk.id)}
            >
              {sdk.label}
            </button>
          ))}
        </div>

        {needsDeletionUrl ? (
          <AlertBanner
            tone="warning"
            title="Mandatory Account Deletion URL triggered"
            message="Because your app includes account authentication (Firebase Auth / Google Sign-In), Play Console Data Safety requires BOTH in-app deletion AND an external web Account Deletion URL."
          />
        ) : null}

        <div className="gt-table-region">
          <table className="gt-table">
            <thead>
              <tr>
                <th scope="col">SDK</th>
                <th scope="col">Play Console Data Types to Tick</th>
                <th scope="col">Collected vs. Shared</th>
                <th scope="col">Required Purpose Checkboxes</th>
              </tr>
            </thead>
            <tbody>
              {activeRules.length === 0 ? (
                <tr>
                  <td colSpan={4}>Select at least one SDK above to generate your Play Console Data Safety mapping.</td>
                </tr>
              ) : (
                activeRules.map((r) => (
                  <tr key={r.id}>
                    <td><strong>{r.label}</strong></td>
                    <td>{r.category}</td>
                    <td>Collected: Yes · Shared: {r.shared}</td>
                    <td>{r.purpose}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </Card>
  );
};

const AssetLinksGeneratorWidget: React.FC = () => {
  const [pkg, setPkg] = useState("com.example.myapp");
  const [sha256Raw, setSha256Raw] = useState("FA:C6:17:45:DC:09:03:78:6F:B9:ED:E6:2A:96:2B:39:9F:73:48:F0:BB:6F:89:9B:83:32:66:75:91:03:3B:9C");
  const [copied, setCopied] = useState(false);

  const normalizedSha = useMemo(() => {
    const hex = sha256Raw.replace(/[^a-fA-F0-9]/g, "").toUpperCase();
    if (hex.length !== 64) return sha256Raw.trim().toUpperCase();
    return (hex.match(/.{1,2}/g) || []).join(":");
  }, [sha256Raw]);

  const isValidSha = /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(normalizedSha);

  const jsonOut = JSON.stringify(
    [
      {
        relation: ["delegate_permission/common.handle_all_urls"],
        target: {
          namespace: "android_app",
          package_name: pkg.trim() || "com.example.myapp",
          sha256_cert_fingerprints: [normalizedSha]
        }
      }
    ],
    null,
    2
  );

  return (
    <Card title="Android App Links /.well-known/assetlinks.json Generator">
      <div className="gt-grid-2">
        <div className="gt-stack-sm">
          <div>
            <label htmlFor="al-pkg" className="gt-label-block">Android Package Name</label>
            <input id="al-pkg" className="gt-input gt-mono" value={pkg} onChange={(e) => setPkg(e.target.value)} />
          </div>
          <div>
            <label htmlFor="al-sha" className="gt-label-block">Play App Signing Key SHA-256 Fingerprint</label>
            <textarea
              id="al-sha"
              rows={3}
              className="gt-textarea gt-mono"
              value={sha256Raw}
              onChange={(e) => setSha256Raw(e.target.value)}
            />
          </div>
          <AlertBanner
            tone={isValidSha ? "info" : "warning"}
            title={isValidSha ? "Valid 32-byte SHA-256 certificate fingerprint" : "SHA-256 must contain 64 hex characters"}
            message="Important: Copy the SHA-256 from Play Console -> App integrity -> Play app signing ('App signing key certificate'), NOT your local upload keystore."
          />
        </div>
        <div className="gt-blog-code-card">
          <div className="gt-row-between gt-blog-code-header">
            <span className="gt-small gt-mono">https://yourdomain.com/.well-known/assetlinks.json</span>
            <button
              type="button"
              className="gt-btn gt-btn--ghost gt-btn--sm"
              onClick={async () => {
                if (navigator?.clipboard?.writeText) {
                  await navigator.clipboard.writeText(jsonOut);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 2000);
                }
              }}
            >
              {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
              <span>{copied ? "Copied" : "Copy JSON"}</span>
            </button>
          </div>
          <pre className="gt-code-pre"><code>{jsonOut}</code></pre>
        </div>
      </div>
    </Card>
  );
};

const AppAdsTxtValidatorWidget: React.FC = () => {
  const [pubId, setPubId] = useState("pub-3940256099942544");
  const [familiesDirected, setFamiliesDirected] = useState(false);

  const cleanPub = pubId.trim().startsWith("pub-") ? pubId.trim() : `pub-${pubId.trim().replace(/^ca-app-pub-/, "").split("/")[0]}`;
  const validPub = /^pub-\d{16}$/.test(cleanPub);
  const appAdsLine = `google.com, ${cleanPub}, DIRECT, f08c47fec0942fa0`;
  const manifestXml = familiesDirected
    ? `<!-- Families / Child-Directed Policy: Strip AD_ID injected by transitive SDKs -->\n<uses-permission android:name="com.google.android.gms.permission.AD_ID" tools:node="remove" />`
    : `<!-- Standard Android 13+ (API 33-36) AdMob / Analytics AD_ID Declaration -->\n<uses-permission android:name="com.google.android.gms.permission.AD_ID" />`;

  return (
    <Card title="AdMob app-ads.txt & Android AD_ID Manifest Snippet Generator">
      <div className="gt-grid-2">
        <div className="gt-stack-sm">
          <div>
            <label htmlFor="ad-pub" className="gt-label-block">AdMob Publisher ID (pub-16digits)</label>
            <input id="ad-pub" className="gt-input gt-mono" value={pubId} onChange={(e) => setPubId(e.target.value)} />
          </div>
          <div className="gt-filter-bar" role="group" aria-label="Target audience mode">
            <button
              type="button"
              className="gt-filter-chip"
              aria-pressed={!familiesDirected}
              onClick={() => setFamiliesDirected(false)}
            >
              General Audience (13+ / 18+)
            </button>
            <button
              type="button"
              className="gt-filter-chip"
              aria-pressed={familiesDirected}
              onClick={() => setFamiliesDirected(true)}
            >
              Families / Children Under 13
            </button>
          </div>
          <AlertBanner
            tone={validPub ? "info" : "warning"}
            title={validPub ? "Publisher ID syntax valid" : "Expected pub- followed by 16 digits"}
            message="Host app-ads.txt at the root domain registered under Play Console -> Store settings -> Website."
          />
        </div>
        <div className="gt-blog-code-card">
          <div className="gt-blog-code-header">
            <span className="gt-small gt-mono">app-ads.txt + AndroidManifest.xml</span>
          </div>
          <pre className="gt-code-pre"><code>{`# 1. Host at https://yourdomain.com/app-ads.txt\n${appAdsLine}\n\n# 2. Merge inside android/app/src/main/AndroidManifest.xml\n${manifestXml}`}</code></pre>
        </div>
      </div>
    </Card>
  );
};

const ClosedTestingCostCalculatorWidget: React.FC<{ startHref: string }> = ({ startHref }) => {
  const [hourlyRate, setHourlyRate] = useState(35);
  const [diyHours, setDiyHours] = useState(12);
  const [monthlyRevTarget, setMonthlyRevTarget] = useState(300);
  const [resetProbabilityPct, setResetProbabilityPct] = useState(35);

  const diyTimeCost = Math.round(hourlyRate * diyHours);
  const expectedDelayRevenueLoss = Math.round((monthlyRevTarget / 2) * (resetProbabilityPct / 100));
  const totalHiddenDiyCost = diyTimeCost + expectedDelayRevenueLoss;

  return (
    <Card title="2026 Google Play Closed Testing True Cost & Delay Opportunity Calculator">
      <div className="gt-grid-2">
        <div className="gt-stack-sm">
          <div>
            <label htmlFor="cost-rate" className="gt-label-block">Your Developer Time Value ($/hour): ${hourlyRate}</label>
            <input id="cost-rate" type="range" min={10} max={120} step={5} className="gt-input" value={hourlyRate} onChange={(e) => setHourlyRate(Number(e.target.value))} />
          </div>
          <div>
            <label htmlFor="cost-hrs" className="gt-label-block">Hours Spent on P2P Swaps / Reddit Recruiting: {diyHours}h</label>
            <input id="cost-hrs" type="range" min={2} max={30} step={1} className="gt-input" value={diyHours} onChange={(e) => setDiyHours(Number(e.target.value))} />
          </div>
          <div>
            <label htmlFor="cost-rev" className="gt-label-block">Projected Monthly App Revenue ($/mo): ${monthlyRevTarget}</label>
            <input id="cost-rev" type="range" min={0} max={3000} step={50} className="gt-input" value={monthlyRevTarget} onChange={(e) => setMonthlyRevTarget(Number(e.target.value))} />
          </div>
          <div>
            <label htmlFor="cost-risk" className="gt-label-block">14-Day Dropout / Rejection Reset Risk: {resetProbabilityPct}%</label>
            <input id="cost-risk" type="range" min={0} max={80} step={5} className="gt-input" value={resetProbabilityPct} onChange={(e) => setResetProbabilityPct(Number(e.target.value))} />
          </div>
        </div>
        <div className="gt-stack-md">
          <div className="gt-blog-takeaways-box">
            <h3 className="gt-card-title">Total Cost Comparison (1 Android App Launch)</h3>
            <dl className="gt-meta-list gt-mt-sm">
              <div>
                <dt>Google Play Console Registration (One-Time)</dt>
                <dd className="gt-mono">$25</dd>
              </div>
              <div>
                <dt>Hidden DIY / P2P Time + Delay Cost</dt>
                <dd className="gt-mono">${totalHiddenDiyCost} ({diyHours}h labor + ${expectedDelayRevenueLoss} delay risk)</dd>
              </div>
              <div>
                <dt>GOOtester Managed Standard Plan (15 Testers + ADB QA)</dt>
                <dd className="gt-mono">$12 one-time ($0 recurring)</dd>
              </div>
            </dl>
          </div>
          <SafeLink to={startHref} className="gt-cta-link gt-cta-primary gt-cta-full">
            <span>Save {diyHours} hours — Start for $6–$20 one-time</span>
            <ArrowRight size={16} aria-hidden="true" />
          </SafeLink>
        </div>
      </div>
    </Card>
  );
};

const PlayMetadataPolicyLinterWidget: React.FC = () => {
  const [title, setTitle] = useState("FocusFlow: Daily Habit Tracker");
  const [shortDesc, setShortDesc] = useState("Track daily habits, streaks, and offline reminders with clean weekly charts.");
  const [fullDesc, setFullDesc] = useState("FocusFlow helps solo builders and students track recurring daily habits without ads or clutter.");

  const checks = useMemo(() => {
    const combined = `${title} ${shortDesc} ${fullDesc}`;
    const bannedMatch = combined.match(/\b(#1|number one|best app|top rated|100% free|download now|award winning)\b/i);
    const capsMatch = title.match(/\b[A-Z]{5,}\b/);
    return [
      {
        ok: title.length > 0 && title.length <= 30,
        label: `App Title Length: ${title.length} / 30 characters`,
        detail: title.length > 30 ? `Trim ${title.length - 30} characters to fit Google Play's strict 30-char title limit.` : "Within Google Play's 30-character title limit."
      },
      {
        ok: shortDesc.length > 0 && shortDesc.length <= 80,
        label: `Short Description: ${shortDesc.length} / 80 characters`,
        detail: shortDesc.length > 80 ? `Trim ${shortDesc.length - 80} characters.` : "Within Google Play's 80-character short description limit."
      },
      {
        ok: fullDesc.length > 0 && fullDesc.length <= 4000,
        label: `Full Description: ${fullDesc.length} / 4000 characters`,
        detail: "Avoid repeating keyword lists vertically at the bottom of your description (Keyword Spam policy)."
      },
      {
        ok: !bannedMatch && !capsMatch,
        label: "Metadata Superlatives, Price Claims & ALL-CAPS Scan",
        detail: bannedMatch
          ? `Flagged phrase "${bannedMatch[0]}" — Google Play Store Listing policy prohibits unverified ranking/price claims (#1, Best, Free, Download Now) in titles & short descriptions.`
          : capsMatch
            ? `Flagged ALL-CAPS word "${capsMatch[0]}" in title — use standard title case unless it is a registered acronym.`
            : "Zero prohibited superlatives, price claims, or ALL-CAPS spam detected."
      }
    ];
  }, [title, shortDesc, fullDesc]);

  return (
    <Card title="Google Play Store Listing Metadata Character & Policy Linter">
      <div className="gt-grid-2">
        <div className="gt-stack-sm">
          <div>
            <label htmlFor="ml-title" className="gt-label-block">App Title ({title.length}/30)</label>
            <input id="ml-title" className="gt-input" value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div>
            <label htmlFor="ml-short" className="gt-label-block">Short Description ({shortDesc.length}/80)</label>
            <input id="ml-short" className="gt-input" value={shortDesc} onChange={(e) => setShortDesc(e.target.value)} />
          </div>
          <div>
            <label htmlFor="ml-full" className="gt-label-block">Full Description ({fullDesc.length}/4000)</label>
            <textarea id="ml-full" rows={4} className="gt-textarea" value={fullDesc} onChange={(e) => setFullDesc(e.target.value)} />
          </div>
        </div>
        <div className="gt-stack-sm">
          <h3 className="gt-card-title">Store Listing Policy Audit</h3>
          <ul className="gt-feature-list">
            {checks.map((c, idx) => (
              <li key={idx} className="gt-blog-step-item">
                {c.ok ? (
                  <CheckCircle2 size={18} className="gt-pill-icon" aria-hidden="true" />
                ) : (
                  <ShieldAlert size={18} className="gt-icon-danger" aria-hidden="true" />
                )}
                <div className="gt-stack-xs">
                  <strong>{c.label}</strong>
                  <p className="gt-small gt-muted gt-m-0">{c.detail}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Card>
  );
};

/* ============================================================================
 * WAVE 7 INTERACTIVE DEVELOPER TOOLS (#13–#16)
 * ========================================================================== */
const READINESS_ITEMS = [
  { id: "closed_track", weight: 15, label: "Release uploaded to Closed Testing track (NOT Internal Testing)" },
  { id: "pub_overview", weight: 15, label: "Google Group & countries pushed live in Publishing Overview (zero HTTP 404)" },
  { id: "buffer_cohort", weight: 15, label: "15 to 25 consented human testers queued (+3 to +13 dropout buffer above 12)" },
  { id: "health_decl", weight: 10, label: "Mandatory Health Apps declaration submitted in App Content (even if none)" },
  { id: "data_safety", weight: 10, label: "Data Safety + public web Account Deletion URL submitted (if app has login)" },
  { id: "app_access", weight: 10, label: "Non-expiring demo credentials / OTP bypass provided in App Access" },
  { id: "elf_16kb", weight: 10, label: "Signed .aab built with AGP 8.5.1+ / NDK r28+ for 16 KB (0x4000) ELF alignment" },
  { id: "dual_sha", weight: 5, label: "Both Play App Signing & Upload Key SHA-1/SHA-256 registered in OAuth / assetlinks.json" },
  { id: "multi_release", weight: 5, label: "Plan for 2–3 iterative versionCode updates during the 14-day window" },
  { id: "dev_verified", weight: 5, label: "Play Console Identity & Payments profile name match verified (2026/2027 mandate)" }
] as const;

const PreSubmissionReadinessAuditWidget: React.FC<{ startHref: string }> = ({ startHref }) => {
  const [checkedIds, setCheckedIds] = useState<Record<string, boolean>>({
    closed_track: true,
    health_decl: true,
    elf_16kb: true,
    dev_verified: true
  });
  const [copied, setCopied] = useState(false);

  const toggleItem = (id: string) => {
    setCheckedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const score = useMemo(
    () => READINESS_ITEMS.reduce((acc, item) => acc + (checkedIds[item.id] ? item.weight : 0), 0),
    [checkedIds]
  );

  const missingItems = useMemo(
    () => READINESS_ITEMS.filter((item) => !checkedIds[item.id]),
    [checkedIds]
  );

  const reportMd = useMemo(() => {
    const lines = [
      `# Google Play Pre-Submission Readiness Audit (${score}/100)`,
      "",
      ...READINESS_ITEMS.map((item) => `- [${checkedIds[item.id] ? "x" : " "}] (${item.weight} pts) ${item.label}`),
      "",
      "Generated via https://gootester.com/tools/google-play-pre-submission-readiness-audit"
    ];
    return lines.join("\n");
  }, [checkedIds, score]);

  return (
    <Card title="Interactive 100-Point Google Play Closed Testing Readiness Scorer">
      <div className="gt-grid-2">
        <div className="gt-stack-xs">
          {READINESS_ITEMS.map((item) => (
            <label key={item.id} className="gt-row gt-small">
              <input
                type="checkbox"
                checked={Boolean(checkedIds[item.id])}
                onChange={() => toggleItem(item.id)}
              />
              <span>
                <strong>+{item.weight} pts:</strong> {item.label}
              </span>
            </label>
          ))}
        </div>
        <div className="gt-stack-md">
          <div className="gt-blog-takeaways-box">
            <h3 className="gt-card-title">Readiness Score: {score} / 100</h3>
            <p className="gt-small gt-muted gt-m-0">
              {score >= 90
                ? "Launch-ready: High protection against HTTP 404 stalls, Day-9 dropouts, and App Content rejections."
                : score >= 70
                  ? `Almost ready: Resolve the remaining ${missingItems.length} checkpoint(s) before inviting testers so your 14-day clock never stalls.`
                  : `High rejection risk: ${missingItems.length} critical pre-flight gates are still open.`}
            </p>
          </div>
          <div className="gt-row">
            <button
              type="button"
              className="gt-btn gt-btn--secondary gt-btn--sm"
              onClick={async () => {
                if (navigator?.clipboard?.writeText) {
                  await navigator.clipboard.writeText(reportMd);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 2000);
                }
              }}
            >
              {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
              <span>{copied ? "Copied Audit Markdown" : "Copy Audit Report"}</span>
            </button>
            <SafeLink to={startHref} className="gt-cta-link gt-cta-primary">
              <span>Start 14-Day Cohort ($6–$20)</span>
              <ArrowRight size={15} aria-hidden="true" />
            </SafeLink>
          </div>
        </div>
      </div>
    </Card>
  );
};

const DeveloperVerification2027CheckerWidget: React.FC<{ startHref: string }> = ({ startHref }) => {
  const [region, setRegion] = useState<"wave1" | "global">("wave1");
  const [tier, setTier] = useState<"personal_post2023" | "org_duns" | "limited_hobbyist">("personal_post2023");
  const [playSigning, setPlaySigning] = useState(true);

  const evaluation = useMemo(() => {
    const enforcementStatus =
      region === "wave1"
        ? "ACTIVE NOW (Enforced since September 30, 2026 on certified Android 8+ devices in Brazil, Indonesia, Singapore & Thailand)."
        : "GLOBAL ROLLOUT (Enforced starting January 2027 across certified Android devices worldwide).";

    const closedTestingRule =
      tier === "personal_post2023"
        ? "REQUIRED: Must complete 12+ consented human testers for 14 consecutive days on a Closed Testing track before Production Access unlocks."
        : tier === "org_duns"
          ? "EXEMPT from 12-tester gate once D-U-N-S Organization verification is approved (optional pre-release QA still recommended)."
          : "LIMITED TIER: Restricted device cap for student/hobbyist testing; full government ID verification + 14-day closed testing required before public Play Store distribution.";

    const packageRegStatus = playSigning
      ? "AUTOMATICALLY COVERED: Apps enrolled in Play App Signing have their package name & signing key ownership registered automatically in Play Console."
      : "MANUAL REGISTRATION REQUIRED: Sideloaded or externally signed APKs must manually register package ownership & signing key certificates in Google's Developer Console or Android OS blocks installation.";

    return { enforcementStatus, closedTestingRule, packageRegStatus };
  }, [region, tier, playSigning]);

  return (
    <Card title="2026–2027 Certified Android Developer & Package Verification Evaluator">
      <div className="gt-grid-2">
        <div className="gt-stack-sm">
          <div>
            <label htmlFor="dv-region" className="gt-label-block">Target User Region</label>
            <select
              id="dv-region"
              className="gt-select"
              value={region}
              onChange={(e) => setRegion(e.target.value as "wave1" | "global")}
            >
              <option value="wave1">Brazil, Indonesia, Singapore, or Thailand (Wave 1)</option>
              <option value="global">Global / US / EU / Korea / Japan / India (Jan 2027 Wave)</option>
            </select>
          </div>
          <div>
            <label htmlFor="dv-tier" className="gt-label-block">Developer Account Tier</label>
            <select
              id="dv-tier"
              className="gt-select"
              value={tier}
              onChange={(e) => setTier(e.target.value as "personal_post2023" | "org_duns" | "limited_hobbyist")}
            >
              <option value="personal_post2023">Personal Play Console Account (Created Nov 13, 2023+)</option>
              <option value="org_duns">D-U-N-S Organization Play Console Account</option>
              <option value="limited_hobbyist">Student / Hobbyist Limited Distribution Account</option>
            </select>
          </div>
          <label className="gt-row gt-small">
            <input
              type="checkbox"
              checked={playSigning}
              onChange={(e) => setPlaySigning(e.target.checked)}
            />
            <span>Distributed via Google Play App Signing (.aab)</span>
          </label>
        </div>

        <div className="gt-stack-sm">
          <div className="gt-blog-takeaways-box">
            <h3 className="gt-card-title">Compliance & Verification Matrix</h3>
            <dl className="gt-meta-list gt-mt-sm">
              <div>
                <dt>Certified Android OS Gate</dt>
                <dd className="gt-small">{evaluation.enforcementStatus}</dd>
              </div>
              <div>
                <dt>12-Tester / 14-Day Closed Track Rule</dt>
                <dd className="gt-small">{evaluation.closedTestingRule}</dd>
              </div>
              <div>
                <dt>Package & Signing Key Registration</dt>
                <dd className="gt-small">{evaluation.packageRegStatus}</dd>
              </div>
            </dl>
          </div>
          <SafeLink to={startHref} className="gt-cta-link gt-cta-primary gt-cta-full">
            <span>Coordinate 12–25 Verified Testers ($6–$20)</span>
            <ArrowRight size={15} aria-hidden="true" />
          </SafeLink>
        </div>
      </div>
    </Card>
  );
};

const AppContentDeclarationFinderWidget: React.FC = () => {
  const [hasAuth, setHasAuth] = useState(true);
  const [hasAi, setHasAi] = useState(true);
  const [hasUgc, setHasUgc] = useState(false);
  const [hasHealth, setHasHealth] = useState(false);
  const [hasFinance, setHasFinance] = useState(false);
  const [hasAds, setHasAds] = useState(true);
  const [hasFgs, setHasFgs] = useState(false);

  const requiredDeclarations = useMemo(() => {
    const list: Array<{ title: string; path: string; note: string; requiresOrg?: boolean }> = [
      {
        title: "Health Apps Declaration (Mandatory for ALL Apps)",
        path: "/declarations/health-apps-declaration",
        note: hasHealth
          ? "Clinical, medical, or Health Connect features trigger strict review and often require a D-U-N-S Organization account."
          : "Even with zero health features, you MUST open Health Apps in App Content and declare 'My app does not provide any health features'.",
        requiresOrg: hasHealth
      },
      {
        title: "Target Audience & Content",
        path: "/declarations/target-audience-and-families-policy",
        note: "Select 18+ unless you intentionally comply with Google Play Families Policy SDK restrictions."
      }
    ];
    if (hasAuth) {
      list.push({
        title: "Data Safety + Web Account Deletion URL",
        path: "/declarations/data-safety-and-account-deletion",
        note: "Apps allowing account creation must provide BOTH in-app deletion AND a public web deletion request link."
      });
    }
    if (hasAi) {
      list.push({
        title: "AI-Generated Content Declaration",
        path: "/declarations/ai-generated-content-policy",
        note: "Requires in-app user reporting/flagging of offensive AI outputs and Data Safety disclosure for third-party LLM APIs."
      });
    }
    if (hasUgc) {
      list.push({
        title: "Child Safety Standards (Anti-CSAE Self-Certification)",
        path: "/declarations/child-safety-standards-csae",
        note: "Mandatory for social, chat, dating, or community apps with user-generated content."
      });
    }
    if (hasFinance) {
      list.push({
        title: "Financial Features Declaration",
        path: "/declarations/financial-features-declaration",
        note: "Regulated banking, lending, EWA, or tokenized digital assets require explicit licensing/Organization verification.",
        requiresOrg: true
      });
    }
    if (hasAds) {
      list.push({
        title: "Advertising ID (AD_ID) Declaration",
        path: "/declarations/advertising-id-ad-id-declaration",
        note: "Must match com.google.android.gms.permission.AD_ID in your merged AndroidManifest.xml."
      });
    }
    if (hasFgs) {
      list.push({
        title: "Foreground Service (FGS) Permissions & Video Proof",
        path: "/declarations/foreground-service-permissions",
        note: "Android 14/15/16 requires exact foregroundServiceType justification + screen-recorded demo URL."
      });
    }
    return list;
  }, [hasAuth, hasAi, hasUgc, hasHealth, hasFinance, hasAds, hasFgs]);

  return (
    <Card title="Interactive Play Console App Content Declaration Finder">
      <div className="gt-grid-2">
        <div className="gt-stack-xs">
          <p className="gt-small gt-muted gt-m-0">Select every capability present in your `.aab` build:</p>
          <label className="gt-row gt-small"><input type="checkbox" checked={hasAuth} onChange={(e) => setHasAuth(e.target.checked)} /><span>User sign-up / OAuth / Email / Phone login</span></label>
          <label className="gt-row gt-small"><input type="checkbox" checked={hasAi} onChange={(e) => setHasAi(e.target.checked)} /><span>Generative AI / LLM chat, text, or image output</span></label>
          <label className="gt-row gt-small"><input type="checkbox" checked={hasUgc} onChange={(e) => setHasUgc(e.target.checked)} /><span>Social feed, user-generated posts, or messaging</span></label>
          <label className="gt-row gt-small"><input type="checkbox" checked={hasHealth} onChange={(e) => setHasHealth(e.target.checked)} /><span>Fitness, sleep, nutrition, medical, or Health Connect</span></label>
          <label className="gt-row gt-small"><input type="checkbox" checked={hasFinance} onChange={(e) => setHasFinance(e.target.checked)} /><span>Loans, crypto/NFTs, wallets, or regulated finance</span></label>
          <label className="gt-row gt-small"><input type="checkbox" checked={hasAds} onChange={(e) => setHasAds(e.target.checked)} /><span>AdMob, Firebase Analytics, or Advertising ID SDKs</span></label>
          <label className="gt-row gt-small"><input type="checkbox" checked={hasFgs} onChange={(e) => setHasFgs(e.target.checked)} /><span>Background audio, location, sync, or Foreground Service</span></label>
        </div>
        <div className="gt-stack-sm">
          <h3 className="gt-card-title">{requiredDeclarations.length} Required Play Console Declarations</h3>
          <ul className="gt-feature-list">
            {requiredDeclarations.map((d) => (
              <li key={d.path} className="gt-blog-step-item">
                {d.requiresOrg ? (
                  <ShieldAlert size={18} className="gt-icon-danger" aria-hidden="true" />
                ) : (
                  <CheckCircle2 size={18} className="gt-pill-icon" aria-hidden="true" />
                )}
                <div className="gt-stack-xs">
                  <SafeLink to={d.path} className="gt-blog-card-title-link">
                    <strong>{d.title}</strong>
                  </SafeLink>
                  <p className="gt-small gt-muted gt-m-0">{d.note}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Card>
  );
};

const VersionCodeAbiCalculatorWidget: React.FC = () => {
  const [major, setMajor] = useState(1);
  const [minor, setMinor] = useState(2);
  const [patch, setPatch] = useState(0);
  const [buildNum, setBuildNum] = useState(3);
  const [copied, setCopied] = useState(false);

  const semanticVersionCode = major * 1000000 + minor * 10000 + patch * 100 + buildNum;
  const versionName = `${major}.${minor}.${patch}`;
  const validRange = semanticVersionCode >= 1 && semanticVersionCode <= 2100000000;

  const gradleSnippet = `// android/app/build.gradle.kts (Monotonic Play Console versionCode)
android {
    defaultConfig {
        versionCode = ${semanticVersionCode} // ${major}*1_000_000 + ${minor}*10_000 + ${patch}*100 + ${buildNum}
        versionName = "${versionName}"
    }
}`;

  return (
    <Card title="Android Monotonic versionCode & CI Release Calculator">
      <div className="gt-grid-2">
        <div className="gt-stack-sm">
          <div className="gt-grid-2">
            <div>
              <label htmlFor="vc-major" className="gt-label-block">Major (0–2000)</label>
              <input id="vc-major" type="number" min={0} max={2000} className="gt-input" value={major} onChange={(e) => setMajor(Math.max(0, Number(e.target.value) || 0))} />
            </div>
            <div>
              <label htmlFor="vc-minor" className="gt-label-block">Minor (0–99)</label>
              <input id="vc-minor" type="number" min={0} max={99} className="gt-input" value={minor} onChange={(e) => setMinor(Math.min(99, Math.max(0, Number(e.target.value) || 0)))} />
            </div>
          </div>
          <div className="gt-grid-2">
            <div>
              <label htmlFor="vc-patch" className="gt-label-block">Patch (0–99)</label>
              <input id="vc-patch" type="number" min={0} max={99} className="gt-input" value={patch} onChange={(e) => setPatch(Math.min(99, Math.max(0, Number(e.target.value) || 0)))} />
            </div>
            <div>
              <label htmlFor="vc-build" className="gt-label-block">Closed Track Iteration (0–99)</label>
              <input id="vc-build" type="number" min={0} max={99} className="gt-input" value={buildNum} onChange={(e) => setBuildNum(Math.min(99, Math.max(0, Number(e.target.value) || 0)))} />
            </div>
          </div>
          <p className="gt-small gt-muted gt-m-0">
            Computed <span className="gt-mono">versionCode</span>: <strong className="gt-mono">{semanticVersionCode}</strong> ({validRange ? "Valid <= 2,100,000,000 Play limit" : "EXCEEDS Play Console 2.1B ceiling!"})
          </p>
        </div>
        <div className="gt-blog-code-card">
          <div className="gt-row-between gt-blog-code-header">
            <span className="gt-small gt-mono">build.gradle.kts</span>
            <button
              type="button"
              className="gt-btn gt-btn--ghost gt-btn--sm"
              onClick={async () => {
                if (navigator?.clipboard?.writeText) {
                  await navigator.clipboard.writeText(gradleSnippet);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 2000);
                }
              }}
            >
              {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
              <span>{copied ? "Copied" : "Copy Kotlin DSL"}</span>
            </button>
          </div>
          <pre className="gt-code-pre">
            <code>{gradleSnippet}</code>
          </pre>
        </div>
      </div>
    </Card>
  );
};
