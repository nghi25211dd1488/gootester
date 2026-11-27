import React from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Mail, MessageSquare, ShieldCheck } from "lucide-react";
import {
  AlertBanner,
  Card,
  CopyBlock,
  PublicLayout,
  Skeleton
} from "../../components";
import { usePublicSummary } from "../../hooks/usePublicSummary";
import { useAuth } from "../../hooks/useAuth";
import "../../styles/site.css";

const SUPPORT_TOPICS = [
  {
    title: "Play Console closed-track setup",
    detail: "Google Group email questions, opt-in URL mismatches, and preflight reachability diagnostics."
  },
  {
    title: "Campaign status & evidence",
    detail: "Questions about human opt-ins, observed service days, tester feedback, or automated QA runs."
  },
  {
    title: "Payment & order reconciliation",
    detail: "Pending Dodo Payments confirmations, billing receipts, or duplicate payment reviews."
  },
  {
    title: "Retest & refund review",
    detail: "Submitting Google Play Production Access feedback for service-terms review."
  }
] as const;

export const PublicSupportPage: React.FC = () => {
  const { isAuthenticated, isVerified } = useAuth();
  const summaryQuery = usePublicSummary();
  const channel = summaryQuery.data?.support_channel;
  const channelEnabled = channel?.enabled === true;
  const supportEmail = channel?.email || "";

  return (
    <PublicLayout currentPath="/support">
      <section className="gt-public-hero" aria-labelledby="public-support-heading">
        <div className="gt-container-public gt-stack-lg">
          <div className="gt-section-header">
            <h1 id="public-support-heading" className="gt-page-title">
              Support
            </h1>
            <p className="gt-muted">
              Get help with Google Play closed testing setup, billing reconciliation, or active campaigns. For security, guest pages never display customer ticket history.
            </p>
          </div>

          <AlertBanner
            tone="info"
            title="Account safety reminder"
            message="GOOtester support will NEVER ask for your Google Play Console password, 2FA codes, signing keystore, or raw API keys."
          />

          <div className="gt-grid-2">
            <Card
              title="Signed-in campaign support"
              subtitle="Fastest path for existing orders, setup checks, and retest reviews."
            >
              <div className="gt-stack-md gt-support-contact-slot">
                <p className="gt-small gt-muted">
                  Authenticated developers can open campaign-linked tickets, track replies, and review order status inside the customer console.
                </p>
                {isAuthenticated && isVerified ? (
                  <Link to="/app/support" className="gt-cta-link gt-cta-primary">
                    <MessageSquare size={16} aria-hidden="true" />
                    <span>Open Customer Support Inbox</span>
                    <ArrowRight size={16} aria-hidden="true" />
                  </Link>
                ) : (
                  <Link to="/login?next=%2Fapp%2Fsupport" className="gt-cta-link gt-cta-primary">
                    <span>Sign in to open a campaign ticket</span>
                    <ArrowRight size={16} aria-hidden="true" />
                  </Link>
                )}
              </div>
            </Card>

            <Card
              title="Direct pre-sales & guest contact"
              subtitle="Verified channel status loaded from server configuration."
            >
              <div className="gt-support-contact-slot">
                {summaryQuery.isLoading ? (
                  <Skeleton lines={4} />
                ) : summaryQuery.isError || !channelEnabled || !supportEmail ? (
                  <AlertBanner
                    tone="warning"
                    title="Public guest contact channel unavailable"
                    message="Direct guest email support is currently unavailable or unconfigured. Please sign in to use your account support desk or review the FAQ and setup guides."
                  />
                ) : (
                  <div className="gt-stack-md">
                    <p className="gt-small gt-muted">
                      Include your Android package ID (if applicable) and never include secrets or passwords.
                    </p>
                    <CopyBlock label="Support email" value={supportEmail} />
                    <a href={`mailto:${supportEmail}`} className="gt-cta-link gt-cta-secondary">
                      <Mail size={16} aria-hidden="true" />
                      <span>Email {supportEmail}</span>
                    </a>
                  </div>
                )}
              </div>
            </Card>
          </div>

          <Card title="Common support topics">
            <div className="gt-grid-2">
              {SUPPORT_TOPICS.map((topic) => (
                <div key={topic.title} className="gt-stack-xs">
                  <div className="gt-row">
                    <ShieldCheck size={16} className="gt-pill-icon" aria-hidden="true" />
                    <strong>{topic.title}</strong>
                  </div>
                  <p className="gt-small gt-muted">{topic.detail}</p>
                </div>
              ))}
            </div>
          </Card>

          <div className="gt-row">
            <Link to="/how-it-works" className="gt-cta-link gt-cta-secondary">
              Read How It Works
            </Link>
            <Link to="/faq" className="gt-cta-link gt-cta-secondary">
              Browse FAQ
            </Link>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
};
