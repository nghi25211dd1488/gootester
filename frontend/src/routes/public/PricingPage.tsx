import React from "react";
import { Link } from "react-router-dom";
import { CheckCircle2, ExternalLink } from "lucide-react";
import {
  AlertBanner,
  Button,
  Card,
  PublicLayout,
  Skeleton,
  StatusChip
} from "../../components";
import { BRAND_COPY, TIER_DESCRIPTIONS } from "../../content/copy";
import {
  formatMoneyMinor,
  formatTimestampUtc,
  OFFICIAL_GOOGLE_CLOSED_TESTING_URL
} from "../../design/tokens";
import { extractPricingTiers, usePublicSummary } from "../../hooks/usePublicSummary";
import { useAuth } from "../../hooks/useAuth";
import "../../styles/site.css";

export const PricingPage: React.FC = () => {
  const { isAuthenticated, isVerified } = useAuth();
  const summaryQuery = usePublicSummary();
  const tiers = extractPricingTiers(summaryQuery.data);
  const allUnavailable = tiers.length > 0 && tiers.every((t) => !t.available);
  const policyUnapproved = summaryQuery.data?.policy_versions?.owner_approved === false;

  return (
    <PublicLayout currentPath="/pricing">
      <section className="gt-public-hero" aria-labelledby="pricing-page-heading">
        <div className="gt-container-public gt-stack-lg">
          <div className="gt-section-header">
            <h1 id="pricing-page-heading" className="gt-page-title">
              One-time per-app pricing
            </h1>
            <p className="gt-muted">
              Pay once per Android application package ID. All amounts are loaded directly from GOOtester&apos;s server configuration in USD; applicable taxes are calculated by Dodo Payments at checkout.
            </p>
          </div>

          {summaryQuery.isLoading ? (
            <div className="gt-grid-3">
              <div className="gt-plan-card gt-plan-card--skeleton"><Skeleton lines={8} /></div>
              <div className="gt-plan-card gt-plan-card--skeleton"><Skeleton lines={8} /></div>
              <div className="gt-plan-card gt-plan-card--skeleton"><Skeleton lines={8} /></div>
            </div>
          ) : summaryQuery.isError ? (
            <AlertBanner
              tone="error"
              title="Could not load verified server pricing"
              message="Pricing and tester capacity availability must be fetched live from the server before checkout can begin."
              action={
                <Button variant="secondary" onClick={() => void summaryQuery.refetch()}>
                  Retry loading plans
                </Button>
              }
            />
          ) : tiers.length === 0 ? (
            <AlertBanner
              tone="warning"
              title="No plans currently open for new campaigns"
              message="Closed testing capacity is currently unavailable for immediate purchase. Contact support to check upcoming availability."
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
                const planTarget = `/app/plans?tier=${plan.tier}&start=1`;
                const nextHref =
                  isAuthenticated && isVerified
                    ? planTarget
                    : `/register?plan=${plan.tier}&next=${encodeURIComponent(planTarget)}`;
                return (
                  <article key={plan.tier} className="gt-plan-card">
                    <div className="gt-stack-sm">
                      <div className="gt-row-between">
                        <h2 className="gt-card-title">{plan.name}</h2>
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
                        <span className="gt-plan-unit">{plan.currency} / app</span>
                      </div>
                      <p className="gt-small gt-muted">{desc.subtitle}</p>
                      <ul className="gt-feature-list">
                        {desc
                          .highlights(plan.testers_target, plan.duration_days, plan.buffer_days)
                          .map((item) => (
                            <li key={item}>
                              <CheckCircle2 size={16} className="gt-pill-icon" aria-hidden="true" />
                              <span>{item}</span>
                            </li>
                          ))}
                      </ul>
                    </div>

                    <div className="gt-stack-xs">
                      {plan.available ? (
                        <div className="gt-stack-xs">
                          <Link
                            to={nextHref}
                            className={`gt-cta-link gt-cta-full ${
                              plan.tier === "standard" ? "gt-cta-primary" : "gt-cta-secondary"
                            }`}
                          >
                            Choose {plan.name}
                          </Link>
                          {plan.availability_note ? (
                            <p className="gt-availability-helper">{plan.availability_note}</p>
                          ) : null}
                        </div>
                      ) : (
                        <div className="gt-stack-xs">
                          <Button variant="secondary" disabled fullWidth>
                            Capacity unavailable
                          </Button>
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

          {/* COMPARISON TABLE */}
          {summaryQuery.isLoading ? (
            <Card
              title="Plan comparison"
              subtitle="All plans include Play Console setup guidance, pseudonymous tester tracking, and honest evidence reports."
              className="gt-plan-table-skeleton"
            >
              <Skeleton lines={6} />
            </Card>
          ) : tiers.length > 0 ? (
            <Card
              title="Plan comparison"
              subtitle="All plans include Play Console setup guidance, pseudonymous tester tracking, and honest evidence reports."
            >
              <div className="gt-table-region" role="region" aria-label="Plan comparison table" tabIndex={0}>
                <table className="gt-table">
                  <caption className="gt-sr-only">Per-app plan comparison</caption>
                  <thead>
                    <tr>
                      <th scope="col">Feature</th>
                      {tiers.map((plan) => (
                        <th scope="col" key={plan.tier}>{plan.name}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <th scope="row">One-time price (USD)</th>
                      {tiers.map((plan) => (
                        <td key={plan.tier}>
                          <strong>{formatMoneyMinor(plan.amount_cents, plan.currency)}</strong>
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <th scope="row">Target consented human testers</th>
                      {tiers.map((plan) => (
                        <td key={plan.tier}>{plan.testers_target} testers</td>
                      ))}
                    </tr>
                    <tr>
                      <th scope="row">GOOtester service testing window</th>
                      {tiers.map((plan) => (
                        <td key={plan.tier}>{plan.duration_days} days</td>
                      ))}
                    </tr>
                    <tr>
                      <th scope="row">Extra schedule buffer</th>
                      {tiers.map((plan) => (
                        <td key={plan.tier}>{plan.buffer_days > 0 ? `+${plan.buffer_days} days` : "None"}</td>
                      ))}
                    </tr>
                    <tr>
                      <th scope="row">Availability</th>
                      {tiers.map((plan) => (
                        <td key={plan.tier}>
                          <StatusChip
                            status={plan.available ? "available" : "unavailable"}
                            label={plan.available ? "Open" : "Unavailable"}
                            tone={plan.available ? "success" : "neutral"}
                          />
                        </td>
                      ))}
                    </tr>
                  </tbody>
                </table>
              </div>
            </Card>
          ) : null}

          {/* SERVICE STATUS NOTICES (rendered below plan grid + comparison table to prevent above-the-fold CLS) */}
          {allUnavailable ? (
            <AlertBanner
              tone="warning"
              title="No plans currently open for new campaigns"
              message="Closed testing capacity is currently unavailable for immediate purchase. Contact support to check upcoming availability."
              action={
                <Link to="/support" className="gt-cta-link gt-cta-secondary">
                  Contact support
                </Link>
              }
            />
          ) : null}

          {policyUnapproved ? (
            <AlertBanner
              tone="info"
              title="Commercial legal terms pending owner publication sign-off"
              message="Review the current Terms of Service and Retest & Refund Policy before purchasing. Production billing stays gated until owner approval is recorded."
              action={
                <Link to="/legal/terms" className="gt-cta-link gt-cta-secondary">
                  Review terms
                </Link>
              }
            />
          ) : null}

          {/* SERVICE LIMITATIONS & TERMS */}
          <Card title="Important service disclosures">
            <ul className="gt-feature-list">
              <li>
                <CheckCircle2 size={16} className="gt-pill-icon" aria-hidden="true" />
                <span>
                  <strong>Not a Google guarantee:</strong> Google Play makes all Production Access decisions independently. Premium&apos;s 21-day window (+3 buffer) is a GOOtester service tier for iterative testing, not a Google requirement.
                </span>
              </li>
              <li>
                <CheckCircle2 size={16} className="gt-pill-icon" aria-hidden="true" />
                <span>
                  <strong>Taxes &amp; billing:</strong> Currency is USD. Exact taxes and final total are calculated and shown by Dodo Payments before you authorize payment.
                </span>
              </li>
              <li>
                <CheckCircle2 size={16} className="gt-pill-icon" aria-hidden="true" />
                <span>
                  <strong>Retest &amp; refund policy:</strong> Retest and refund eligibility depends on the active service terms. Read our{" "}
                  <Link to="/legal/refund">Retest &amp; Refund Policy</Link>,{" "}
                  <Link to="/legal/terms">Terms of Service</Link>, and{" "}
                  <Link to="/legal/privacy">Privacy Policy</Link>.
                </span>
              </li>
            </ul>
            <p className="gt-small gt-muted gt-mt-sm">
              {BRAND_COPY.googlePolicyCheckedNote}{" "}
              <a href={OFFICIAL_GOOGLE_CLOSED_TESTING_URL} target="_blank" rel="noopener noreferrer">
                Official Google Play guidance
                <ExternalLink size={12} className="gt-inline-icon" aria-hidden="true" />
              </a>
              {summaryQuery.data?.as_of ? ` · Updated ${formatTimestampUtc(summaryQuery.data.as_of)}` : ""}
            </p>
          </Card>
        </div>
      </section>
    </PublicLayout>
  );
};
