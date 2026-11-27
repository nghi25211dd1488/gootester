import React from "react";
import { Link, useParams } from "react-router-dom";
import { Printer } from "lucide-react";
import {
  AlertBanner,
  Button,
  Card,
  PublicLayout,
  StatusChip
} from "../../components";
import { LEGAL_DOCUMENTS } from "../../content/copy";
import { usePublicSummary } from "../../hooks/usePublicSummary";
import "../../styles/site.css";

function normalizeLegalSlug(raw: string | undefined): "terms" | "privacy" | "refunds" | null {
  const norm = (raw || "").trim().toLowerCase();
  if (norm === "terms") return "terms";
  if (norm === "privacy") return "privacy";
  if (norm === "refunds" || norm === "refund") return "refunds";
  return null;
}

export const LegalDocumentPage: React.FC = () => {
  const { document: docParam } = useParams<{ document: string }>();
  const slug = normalizeLegalSlug(docParam);
  const summaryQuery = usePublicSummary();
  const policyVersions = summaryQuery.data?.policy_versions;

  if (!slug) {
    return (
      <PublicLayout currentPath="/legal/terms">
        <section className="gt-public-hero">
          <div className="gt-container-public gt-stack-md">
            <h1 className="gt-page-title">Legal document not found</h1>
            <AlertBanner
              tone="warning"
              title="Unknown policy path"
              message="Choose one of the published GOOtester policy documents below."
            />
            <div className="gt-row">
              <Link to="/legal/terms" className="gt-cta-link gt-cta-secondary">Terms of Service</Link>
              <Link to="/legal/privacy" className="gt-cta-link gt-cta-secondary">Privacy Policy</Link>
              <Link to="/legal/refund" className="gt-cta-link gt-cta-secondary">Retest &amp; Refund Policy</Link>
            </div>
          </div>
        </section>
      </PublicLayout>
    );
  }

  const canonicalPath = slug === "refunds" ? "/legal/refund" : `/legal/${slug}`;
  const doc = LEGAL_DOCUMENTS[slug];
  const versionStr =
    slug === "terms"
      ? policyVersions?.terms
      : slug === "privacy"
        ? policyVersions?.privacy
        : policyVersions?.refund;
  const ownerApproved = policyVersions?.owner_approved === true;
  const explicitlyUnapproved =
    summaryQuery.isSuccess && policyVersions !== undefined && policyVersions.owner_approved !== true;

  return (
    <PublicLayout currentPath={canonicalPath}>
      <section className="gt-public-hero" aria-labelledby="legal-doc-heading">
        <div className="gt-container-public gt-stack-lg">
          <div className="gt-row-between">
            <div>
              <h1 id="legal-doc-heading" className="gt-page-title">
                {doc.title}
              </h1>
              <div className="gt-legal-meta-row">
                <StatusChip
                  status={explicitlyUnapproved ? "pending" : "verified"}
                  label={
                    explicitlyUnapproved
                      ? "Pending owner sign-off"
                      : ownerApproved
                        ? "Owner approved"
                        : "Published policy"
                  }
                  tone={explicitlyUnapproved ? "warning" : "success"}
                />
                <p className="gt-small gt-muted gt-legal-version-line">
                  Policy version: <span className="gt-mono">{versionStr || "v2026.1"}</span>
                </p>
              </div>
              <p className="gt-small gt-muted gt-mt-xs">
                {doc.summary}
              </p>
            </div>
            <div className="gt-row">
              <Button variant="secondary" onClick={() => window.print()}>
                <Printer size={16} aria-hidden="true" />
                <span>Print</span>
              </Button>
              <Link to="/pricing" className="gt-cta-link gt-cta-secondary">
                Back to pricing
              </Link>
            </div>
          </div>

          <div className="gt-split-layout">
            <article className="gt-legal-article">
              <Card>
                {doc.sections.map((sec) => (
                  <section key={sec.id} id={sec.id}>
                    <h2>{sec.heading}</h2>
                    {sec.paragraphs.map((para, idx) => (
                      <p key={idx}>{para}</p>
                    ))}
                  </section>
                ))}
              </Card>
            </article>

            <aside className="gt-sticky-panel gt-stack-md" aria-label="Document navigation">
              <Card title="Table of contents">
                <ul className="gt-legal-toc">
                  {doc.sections.map((sec) => (
                    <li key={sec.id}>
                      <a href={`#${sec.id}`}>{sec.heading}</a>
                    </li>
                  ))}
                </ul>
              </Card>
              <Card title="All policy documents">
                <ul className="gt-legal-toc">
                  <li><Link to="/legal/terms">Terms of Service</Link></li>
                  <li><Link to="/legal/privacy">Privacy Policy</Link></li>
                  <li><Link to="/legal/refund">Retest &amp; Refund Policy</Link></li>
                </ul>
              </Card>
            </aside>
          </div>

          {explicitlyUnapproved ? (
            <AlertBanner
              tone="warning"
              title="Approval-gated legal text"
              message={`${doc.lastReviewedNote} Live commercial purchases require owner-approved legal terms and jurisdiction confirmation.`}
            />
          ) : null}
        </div>
      </section>
    </PublicLayout>
  );
};
