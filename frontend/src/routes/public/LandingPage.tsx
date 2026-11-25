import React, { useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  ShieldCheck,
  Smartphone,
  Sparkles
} from "lucide-react";
import {
  AlertBanner,
  Card,
  PublicLayout,
  Skeleton,
  StatusChip
} from "../../components";
import { BRAND_ASSETS } from "../../assets";
import {
  BRAND_COPY,
  FAQ_ITEMS,
  HOW_IT_WORKS_STEPS,
  TIER_DESCRIPTIONS,
  VALUE_PILLARS
} from "../../content/copy";
import {
  formatMoneyMinor,
  formatTimestampUtc,
  OFFICIAL_GOOGLE_CLOSED_TESTING_URL
} from "../../design/tokens";
import { extractPricingTiers, usePublicSummary } from "../../features/customer/hooks";
import { useAuth } from "../../hooks/useAuth";
import "../../features/customer/customer.css";

export const LandingPage: React.FC = () => {
  const { isAuthenticated, isVerified } = useAuth();
  const summaryQuery = usePublicSummary();
  const tiers = extractPricingTiers(summaryQuery.data);
  const [openFaqId, setOpenFaqId] = useState<string | null>(FAQ_ITEMS[0]?.id ?? null);

  const primaryHref = isAuthenticated && isVerified ? "/app" : "/register?plan=standard";
  const primaryLabel = isAuthenticated && isVerified ? BRAND_COPY.heroSignedInCta : BRAND_COPY.heroPrimaryCta;

  return (
    <PublicLayout>
      {/* HERO SECTION (P01 / C01 storyboard direction) */}
      <section className="gt-public-hero" aria-labelledby="landing-hero-heading">
        <div className="gt-container-public gt-hero-grid">
          <div>
            <p className="gt-hero-eyebrow">
              <Sparkles size={15} aria-hidden="true" />
              <span>{BRAND_COPY.tagline}</span>
            </p>
            <h1 id="landing-hero-heading" className="gt-hero-h1">
              {BRAND_COPY.heroHeadlineLine1}{" "}
              <span className="gt-hero-highlight">{BRAND_COPY.heroHeadlineLine2}</span>
            </h1>
            <p className="gt-hero-sub">{BRAND_COPY.heroSubheading}</p>

            <ul className="gt-pill-list" aria-label="Core service highlights">
              {BRAND_COPY.heroPills.map((pill) => (
                <li key={pill} className="gt-pill-item">
                  <CheckCircle2 size={16} className="gt-pill-icon" aria-hidden="true" />
                  <span>{pill}</span>
                </li>
              ))}
            </ul>

            <div className="gt-row">
              <Link to={primaryHref} className="gt-cta-link gt-cta-primary">
                <span>{primaryLabel}</span>
                <ArrowRight size={17} aria-hidden="true" />
              </Link>
              <a href="#how-it-works" className="gt-cta-link gt-cta-secondary">
                <span>{BRAND_COPY.heroSecondaryCta}</span>
              </a>
            </div>

            <p className="gt-small gt-muted gt-mt-md">
              {BRAND_COPY.googlePolicyCheckedNote}{" "}
              <a
                href={OFFICIAL_GOOGLE_CLOSED_TESTING_URL}
                target="_blank"
                rel="noopener noreferrer"
              >
                {BRAND_COPY.googlePolicyReferenceLabel}
                <ExternalLink size={12} className="gt-inline-icon" aria-hidden="true" />
              </a>
            </p>
          </div>

          {/* RIGHT ILLUSTRATIVE WORKFLOW PREVIEW (Explicitly labeled!) */}
          <aside className="gt-hero-preview-shell" aria-label="Illustrative workflow preview">
            <div className="gt-row-between">
              <span className="gt-preview-badge">
                <Smartphone size={13} aria-hidden="true" />
                <span>{BRAND_COPY.illustrativeBadge}</span>
              </span>
              <span className="gt-small gt-muted">Android Closed Testing</span>
            </div>

            <div className="gt-hero-phone-frame">
              <div className="gt-hero-phone-notch" aria-hidden="true" />
              <img
                src={BRAND_ASSETS.heroPhoneChecklist.src}
                width={BRAND_ASSETS.heroPhoneChecklist.width}
                height={BRAND_ASSETS.heroPhoneChecklist.height}
                alt={BRAND_ASSETS.heroPhoneChecklist.alt}
                className="gt-hero-illustration"
                loading="eager"
                decoding="async"
              />
              <div className="gt-row-between gt-mt-sm">
                <div>
                  <strong className="gt-card-title">Sample Indie App</strong>
                  <div className="gt-small gt-mono gt-muted">com.indiedev.sampleapp</div>
                </div>
                <StatusChip status="recruiting" label="Workflow sample" tone="info" />
              </div>

              <ul className="gt-checklist-sample">
                <li>
                  <span>1. Package ID imported safely</span>
                  <StatusChip status="complete" label="Step 1" tone="success" />
                </li>
                <li>
                  <span>2. One-time Dodo payment verified</span>
                  <StatusChip status="paid_verified" label="Step 2" tone="success" />
                </li>
                <li>
                  <span>3. Play Console group configured</span>
                  <StatusChip status="attested" label="Step 3" tone="info" />
                </li>
                <li>
                  <span>4. Human opt-ins & QA tracked separately</span>
                  <StatusChip status="ongoing" label="Step 4" tone="lime" />
                </li>
              </ul>
            </div>

            <p className="gt-small gt-muted gt-mt-sm gt-mb-0">
              {BRAND_COPY.illustrativeCaption}
            </p>
          </aside>
        </div>
      </section>

      {/* THREE VALUE PILLARS */}
      <section className="gt-public-section" aria-labelledby="value-pillars-heading">
        <div className="gt-container-public">
          <div className="gt-section-header">
            <h2 id="value-pillars-heading" className="gt-section-title">
              Designed for independent Android publishers — not enterprise QA bloat
            </h2>
            <p className="gt-muted">
              A focused workflow that helps solo developers and vibe coders run honest Google Play closed testing without sharing Play Console passwords.
            </p>
          </div>
          <div className="gt-grid-3">
            {VALUE_PILLARS.map((pillar) => (
              <Card key={pillar.id} title={pillar.title}>
                <p className="gt-muted">{pillar.description}</p>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* HOW IT WORKS PREVIEW */}
      <section id="how-it-works" className="gt-public-section" aria-labelledby="how-it-works-heading">
        <div className="gt-container-public">
          <div className="gt-row-between gt-section-header">
            <div>
              <h2 id="how-it-works-heading" className="gt-section-title">
                How Google Play Closed Testing works with GOOtester
              </h2>
              <p className="gt-muted">
                Three core phases from package registration to preparing your Production Access application.
              </p>
            </div>
            <Link to="/how-it-works" className="gt-cta-link gt-cta-secondary">
              Full step-by-step &amp; AI Studio guide
            </Link>
          </div>

          <div className="gt-grid-3">
            {HOW_IT_WORKS_STEPS.slice(0, 3).map((step) => (
              <Card key={step.id} title={`${step.step}. ${step.title}`}>
                <p className="gt-muted">{step.summary}</p>
              </Card>
            ))}
          </div>
          <div className="gt-grid-3 gt-mt-lg">
            {HOW_IT_WORKS_STEPS.slice(3, 6).map((step) => (
              <Card key={step.id} title={`${step.step}. ${step.title}`}>
                <p className="gt-muted">{step.summary}</p>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* PRICING PREVIEW (Server-derived!) */}
      <section id="pricing" className="gt-public-section" aria-labelledby="pricing-preview-heading">
        <div className="gt-container-public">
          <div className="gt-row-between gt-section-header">
            <div>
              <h2 id="pricing-preview-heading" className="gt-section-title">
                Simple one-time pricing per Android app
              </h2>
              <p className="gt-muted">
                Live USD pricing loaded directly from server configuration. Taxes are calculated transparently by Dodo Payments at checkout.
              </p>
            </div>
            <Link to="/pricing" className="gt-cta-link gt-cta-secondary">
              Compare all plans
            </Link>
          </div>

          {summaryQuery.isLoading ? (
            <div className="gt-grid-3">
              <Card><Skeleton lines={5} /></Card>
              <Card><Skeleton lines={5} /></Card>
              <Card><Skeleton lines={5} /></Card>
            </div>
          ) : summaryQuery.isError || tiers.length === 0 ? (
            <AlertBanner
              tone="warning"
              title="Live pricing temporarily unavailable"
              message="We could not verify current plan pricing and availability from the server. Please refresh or contact support before starting checkout."
              action={
                <Link to="/support" className="gt-cta-link gt-cta-secondary">
                  Contact support
                </Link>
              }
            />
          ) : (
            <div className="gt-grid-3">
              {tiers.map((plan) => {
                const desc = TIER_DESCRIPTIONS[plan.tier];
                const ctaTarget =
                  isAuthenticated && isVerified
                    ? `/app/new?plan=${plan.tier}`
                    : `/register?plan=${plan.tier}`;
                return (
                  <article key={plan.tier} className="gt-plan-card">
                    <div className="gt-stack-sm">
                      <div className="gt-row-between">
                        <h3 className="gt-card-title">{plan.name}</h3>
                        <StatusChip
                          status={plan.available ? "active" : "unavailable"}
                          label={plan.available ? desc.badge : "Unavailable"}
                          tone={plan.available ? "lime" : "neutral"}
                        />
                      </div>
                      <div>
                        <span className="gt-plan-price">
                          {formatMoneyMinor(plan.amount_cents, plan.currency)}
                        </span>{" "}
                        <span className="gt-plan-unit">{plan.currency} / app · one-time</span>
                      </div>
                      <p className="gt-small gt-muted">{desc.subtitle}</p>
                      <ul className="gt-feature-list">
                        {desc
                          .highlights(plan.testers_target, plan.duration_days, plan.buffer_days)
                          .map((bullet) => (
                            <li key={bullet}>
                              <CheckCircle2 size={16} className="gt-pill-icon" aria-hidden="true" />
                              <span>{bullet}</span>
                            </li>
                          ))}
                      </ul>
                    </div>

                    <div className="gt-stack-xs">
                      {plan.available ? (
                        <div className="gt-stack-xs">
                          <Link
                            to={ctaTarget}
                            className={`gt-cta-link gt-cta-full ${
                              plan.tier === "standard" ? "gt-cta-primary" : "gt-cta-secondary"
                            }`}
                          >
                            Select {plan.name}
                          </Link>
                          {plan.availability_note ? (
                            <p className="gt-availability-helper">{plan.availability_note}</p>
                          ) : null}
                        </div>
                      ) : (
                        <div className="gt-stack-xs">
                          <Link to="/support" className="gt-cta-link gt-cta-secondary gt-cta-full">
                            Capacity unavailable · Contact support
                          </Link>
                          {plan.availability_note ? (
                            <p className="gt-small gt-muted">{plan.availability_note}</p>
                          ) : null}
                        </div>
                      )}
                      <p className="gt-small gt-muted">{desc.note}</p>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {summaryQuery.data?.as_of ? (
            <p className="gt-small gt-muted gt-mt-md">
              Pricing verified as of {formatTimestampUtc(summaryQuery.data.as_of)}.{" "}
              <Link to="/legal/refund">Retest and refund eligibility depends on the service terms.</Link>
            </p>
          ) : null}
        </div>
      </section>

      {/* TRUST & EVIDENCE TRANSPARENCY */}
      <section className="gt-public-section" aria-labelledby="trust-heading">
        <div className="gt-container-public">
          <Card
            title="Transparent evidence & clear boundaries"
            subtitle="No approval guarantees, no inflated tester counters, and no Play Console credential sharing."
          >
            <div className="gt-grid-2">
              <div className="gt-stack-xs">
                <div className="gt-row">
                  <ShieldCheck size={18} className="gt-pill-icon" aria-hidden="true" />
                  <strong>Strict metric separation</strong>
                </div>
                <p className="gt-small gt-muted">
                  Assigned tester slots are never shown as confirmed human opt-ins. Automated hardware QA checks are tracked in a separate panel and never count toward human tester totals.
                </p>
              </div>
              <div className="gt-stack-xs">
                <div className="gt-row">
                  <ShieldCheck size={18} className="gt-pill-icon" aria-hidden="true" />
                  <strong>Google makes the final decision</strong>
                </div>
                <p className="gt-small gt-muted">
                  GOOtester displays observed service days separately from Google Play Console&apos;s own consecutive day counter. You review your evidence kit and submit Production Access directly in Google Play Console.
                </p>
              </div>
            </div>
          </Card>
        </div>
      </section>

      {/* FAQ PREVIEW */}
      <section id="faq" className="gt-public-section" aria-labelledby="faq-preview-heading">
        <div className="gt-container-public">
          <div className="gt-row-between gt-section-header">
            <div>
              <h2 id="faq-preview-heading" className="gt-section-title">
                Frequently asked questions
              </h2>
              <p className="gt-muted">Clear answers about Google Play rules, payment verification, and evidence tracking.</p>
            </div>
            <Link to="/faq" className="gt-cta-link gt-cta-secondary">
              View all FAQs
            </Link>
          </div>

          <div className="gt-faq-list">
            {FAQ_ITEMS.slice(0, 5).map((item) => {
              const isOpen = openFaqId === item.id;
              return (
                <div key={item.id} className="gt-faq-item">
                  <button
                    type="button"
                    className="gt-faq-trigger"
                    aria-expanded={isOpen}
                    aria-controls={`landing-faq-panel-${item.id}`}
                    onClick={() => setOpenFaqId(isOpen ? null : item.id)}
                  >
                    <span>{item.question}</span>
                    {isOpen ? <ChevronUp size={18} aria-hidden="true" /> : <ChevronDown size={18} aria-hidden="true" />}
                  </button>
                  {isOpen ? (
                    <div id={`landing-faq-panel-${item.id}`} className="gt-faq-panel">
                      <p>{item.answer}</p>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ENGINEERING BLOG & PLAY CONSOLE GUIDES PREVIEW */}
      <section id="blog-preview" className="gt-public-section" aria-labelledby="blog-preview-heading">
        <div className="gt-container-public gt-stack-lg">
          <div className="gt-row-between gt-section-header">
            <div>
              <h2 id="blog-preview-heading" className="gt-section-title">
                Google Play Closed Testing &amp; Release Engineering Guides
              </h2>
              <p className="gt-muted">
                Explore 36 long-form technical guides on the 12-tester / 14-day rule, opt-in 404 troubleshooting, rejection recovery, and framework builds.
              </p>
            </div>
            <Link to="/blog" className="gt-cta-link gt-cta-secondary">
              <span>Explore all 36 guides</span>
              <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </div>

          <div className="gt-grid-3">
            {[
              {
                num: "01",
                slug: "google-play-12-testers-14-days-complete-guide",
                category: "Play Console Policy",
                title: "Google Play 12 Testers for 14 Days: Complete 2026 Compliance Blueprint",
                summary:
                  "How the 14-consecutive-day opt-in counter works, setting up testers@gootester.com, and preparing your Production Access application.",
                img: "/assets/blog/google-play-12-testers-14-days-complete-guide.svg"
              },
              {
                num: "07",
                slug: "fix-google-play-closed-testing-item-not-found-404-error",
                category: "Error Troubleshooting",
                title: "How to Fix Google Play Closed Testing 'Item Not Found' & HTTP 404 Errors",
                summary:
                  "Diagnose all 7 causes of opt-in link failures: unpublished Google Group changes, Publishing Overview holds, and country locks.",
                img: "/assets/blog/fix-google-play-closed-testing-item-not-found-404-error.svg"
              },
              {
                num: "13",
                slug: "fix-google-play-production-access-rejected-more-testing-required",
                category: "Rejection Recovery",
                title: "Google Play Production Access Rejected ('More Testing Required'): Recovery Playbook",
                summary:
                  "Forensic recovery protocol using a 15-to-25 tester buffer, 2–3 iterative AAB releases, and evidence-backed questionnaire answers.",
                img: "/assets/blog/fix-google-play-production-access-rejected-more-testing-required.svg"
              }
            ].map((post) => (
              <article key={post.slug} className="gt-plan-card gt-blog-card">
                <div className="gt-stack-sm">
                  <Link to={`/blog/${post.slug}`} className="gt-blog-card-thumb-link">
                    <img
                      src={post.img}
                      alt={post.title}
                      width={800}
                      height={450}
                      loading="lazy"
                      decoding="async"
                      className="gt-blog-card-img"
                    />
                  </Link>
                  <span className="gt-preview-badge">
                    Guide #{post.num} · {post.category}
                  </span>
                  <h3 className="gt-card-title">
                    <Link to={`/blog/${post.slug}`} className="gt-blog-card-title-link">
                      {post.title}
                    </Link>
                  </h3>
                  <p className="gt-small gt-muted gt-m-0">{post.summary}</p>
                </div>
                <Link to={`/blog/${post.slug}`} className="gt-cta-link gt-cta-secondary gt-cta-full">
                  <span>Read complete guide</span>
                  <ArrowRight size={15} aria-hidden="true" />
                </Link>
              </article>
            ))}
          </div>
        </div>
      </section>
    </PublicLayout>
  );
};
