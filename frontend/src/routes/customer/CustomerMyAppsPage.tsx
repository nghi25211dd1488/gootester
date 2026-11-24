import React, { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Plus, RefreshCw } from "lucide-react";
import {
  AlertBanner,
  Button,
  Card,
  CustomerShell,
  EmptyState,
  ProvenanceBadge,
  Skeleton,
  StatusChip
} from "../../components";
import { ApiClientError, type CampaignSummary } from "../../api/types";
import { formatTimestampUtc, safeLocalNextPath } from "../../design/tokens";
import { JourneyStepper } from "../../features/customer/JourneyStepper";
import { useCustomerDashboard } from "../../features/customer/hooks";
import { useAuth } from "../../hooks/useAuth";
import { getCampaignJourneyState, getHumanStatus } from "../../lib/statusLabels";
import "../../features/customer/customer.css";

type FilterBucket = "all" | "action_needed" | "active" | "ready" | "completed";

function matchesBucket(c: CampaignSummary, bucket: FilterBucket): boolean {
  if (bucket === "all") return true;
  if (bucket === "action_needed") {
    return (
      c.service_state === "draft" ||
      c.service_state === "awaiting_payment" ||
      c.service_state === "setup_incomplete" ||
      c.service_state === "review_hold"
    );
  }
  if (bucket === "active") {
    return c.service_state === "recruiting" || c.service_state === "active_testing" || c.service_state === "paused";
  }
  if (bucket === "ready") {
    return c.service_state === "ready_for_play_apply";
  }
  return c.service_state === "completed" || c.service_state === "archived";
}

export const CustomerMyAppsPage: React.FC = () => {
  const { user } = useAuth();
  const [bucket, setBucket] = useState<FilterBucket>("all");
  const [search, setSearch] = useState("");
  const [offset, setOffset] = useState(0);
  const limit = 20;

  const dashboardQuery = useCustomerDashboard({ limit, offset });
  const campaigns = dashboardQuery.data?.campaigns ?? [];
  const total = dashboardQuery.data?.pagination?.total ?? null;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return campaigns.filter((c) => {
      if (!matchesBucket(c, bucket)) return false;
      if (!q) return true;
      return (
        c.app_name.toLowerCase().includes(q) ||
        c.app_package.toLowerCase().includes(q) ||
        c.tier.toLowerCase().includes(q)
      );
    });
  }, [campaigns, bucket, search]);

  const greetingName = user?.name ? `, ${user.name}` : "";
  const highestStep = useMemo<1 | 2 | 3 | 4>(() => {
    if (campaigns.length === 0) return 1;
    let maxStep: 1 | 2 | 3 | 4 = 2;
    for (const c of campaigns) {
      const s = getCampaignJourneyState(c).step;
      if (s > maxStep) maxStep = s;
    }
    return maxStep;
  }, [campaigns]);

  return (
    <CustomerShell
      title={`My apps${greetingName}`}
      subtitle="Follow your calm 4-step path from adding your Android app to Google Play Production Access."
      actions={
        <Link to="/app/new" className="gt-cta-link gt-cta-primary">
          <Plus size={17} aria-hidden="true" />
          <span>Add app</span>
        </Link>
      }
    >
      <div className="gt-stack-lg">
        <JourneyStepper currentStep={highestStep} />

        {dashboardQuery.isError ? (
          <AlertBanner
            tone="error"
            title="Could not load your apps"
            message={
              dashboardQuery.error instanceof ApiClientError
                ? dashboardQuery.error.message
                : "Unable to load your campaign workspace right now."
            }
            requestId={
              dashboardQuery.error instanceof ApiClientError ? dashboardQuery.error.requestId : undefined
            }
            action={
              <Button variant="secondary" onClick={() => void dashboardQuery.refetch()}>
                <RefreshCw size={15} aria-hidden="true" />
                <span>Retry</span>
              </Button>
            }
          />
        ) : null}

        {/* FILTER & SEARCH BAR */}
        {campaigns.length > 0 ? (
          <Card padding="sm">
            <div className="gt-row-between">
              <div className="gt-filter-bar" role="group" aria-label="Filter apps by status">
                {(
                  [
                    { id: "all", label: "All apps" },
                    { id: "action_needed", label: "Action needed" },
                    { id: "active", label: "Recruiting / Testing" },
                    { id: "ready", label: "Ready for Play" },
                    { id: "completed", label: "Completed" }
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className="gt-filter-chip"
                    aria-pressed={bucket === item.id}
                    onClick={() => setBucket(item.id)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <div>
                <label htmlFor="my-apps-search" className="gt-sr-only">
                  Search apps by name or package ID
                </label>
                <input
                  id="my-apps-search"
                  type="search"
                  className="gt-input"
                  placeholder="Search app or package..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
            </div>
          </Card>
        ) : null}

        {/* LOADING / EMPTY / CAMPAIGN GRID */}
        {dashboardQuery.isLoading ? (
          <div className="gt-grid-2">
            <Card><Skeleton lines={5} /></Card>
            <Card><Skeleton lines={5} /></Card>
          </div>
        ) : campaigns.length === 0 ? (
          <EmptyState
            title="No Android apps added yet"
            description="Register your Android package ID (or import from build.gradle, Expo app.json, or Capacitor config) to start organizing Google Play closed testing."
            illustration="apps"
            action={
              <Link to="/app/new" className="gt-cta-link gt-cta-primary">
                <Plus size={17} aria-hidden="true" />
                <span>Add your first app</span>
              </Link>
            }
          />
        ) : filtered.length === 0 ? (
          <EmptyState
            title="No campaigns match this filter"
            description="Try selecting All apps or clearing your search query."
            illustration="apps"
            action={
              <Button
                variant="secondary"
                onClick={() => {
                  setBucket("all");
                  setSearch("");
                }}
              >
                Reset filters
              </Button>
            }
          />
        ) : (
          <div className="gt-grid-2">
            {filtered.map((camp) => {
              const detailHref = `/app/campaigns/${encodeURIComponent(camp.id)}`;
              const journey = getCampaignJourneyState(camp);
              const serviceMeta = getHumanStatus(camp.service_state);
              const paymentMeta = getHumanStatus(camp.payment_state);
              const nextHref = safeLocalNextPath(camp.next_action?.href, journey.primaryCtaHref);
              const nextLabel = camp.next_action?.label || journey.primaryCtaLabel;
              const tierLabel = camp.tier.charAt(0).toUpperCase() + camp.tier.slice(1);
              return (
                <Card key={camp.id}>
                  <div className="gt-stack-md">
                    {/* 1. App Identity + Single Plain-English Status */}
                    <div className="gt-campaign-card-header">
                      <div className="gt-row">
                        <span className="gt-app-monogram" aria-hidden="true">
                          {(camp.app_name || "A").slice(0, 1).toUpperCase()}
                        </span>
                        <div>
                          <h2 className="gt-card-title">
                            <Link to={detailHref}>{camp.app_name}</Link>
                          </h2>
                          <div className="gt-small gt-mono gt-muted">{camp.app_package}</div>
                        </div>
                      </div>
                      <StatusChip
                        status={camp.service_state}
                        label={serviceMeta.label}
                        tone={serviceMeta.tone}
                      />
                    </div>

                    {/* 2. Calm 4-Step Progress Bar */}
                    <div className="gt-progress-wrap">
                      <div className="gt-row-between">
                        <strong className="gt-small">{journey.stepTitle}</strong>
                        <span className="gt-small gt-muted">
                          {tierLabel} plan · {paymentMeta.label}
                        </span>
                      </div>
                      <div
                        className="gt-progress-segments"
                        role="progressbar"
                        aria-label={`${camp.app_name} journey progress`}
                        aria-valuemin={1}
                        aria-valuemax={4}
                        aria-valuenow={journey.step}
                        aria-valuetext={journey.stepTitle}
                      >
                        {[1, 2, 3, 4].map((seg) => (
                          <span
                            key={seg}
                            className={`gt-progress-segment ${
                              seg <= journey.segmentsCompleted
                                ? "gt-progress-segment--done"
                                : seg === journey.step
                                  ? "gt-progress-segment--active"
                                  : ""
                            }`}
                          />
                        ))}
                      </div>
                    </div>

                    {/* 3. Plain-English Next-Step Summary */}
                    <p className="gt-small gt-muted gt-m-0">{journey.summary}</p>

                    {camp.provenance === "legacy_unverified" ? (
                      <div>
                        <ProvenanceBadge provenance="legacy_unverified" />
                      </div>
                    ) : null}

                    {/* 4. Single Contextual Primary CTA + Subtle Overview Link */}
                    <div className="gt-row-between gt-card-actions-bar">
                      <span className="gt-small gt-muted">
                        Updated {formatTimestampUtc(camp.as_of)}
                      </span>
                      <div className="gt-row">
                        <Link to={detailHref} className="gt-small">
                          Overview
                        </Link>
                        <Link to={nextHref} className="gt-cta-link gt-cta-primary">
                          <span>{nextLabel}</span>
                          <ArrowRight size={15} aria-hidden="true" />
                        </Link>
                      </div>
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        )}

        {/* PAGINATION */}
        {total !== null && total > limit ? (
          <div className="gt-row-between">
            <span className="gt-small gt-muted">
              Showing {offset + 1}–{Math.min(offset + campaigns.length, total)} of {total} apps
            </span>
            <div className="gt-row">
              <Button
                variant="secondary"
                disabled={offset === 0}
                onClick={() => setOffset((prev) => Math.max(0, prev - limit))}
              >
                Previous
              </Button>
              <Button
                variant="secondary"
                disabled={offset + limit >= total}
                onClick={() => setOffset((prev) => prev + limit)}
              >
                Next
              </Button>
            </div>
          </div>
        ) : null}
      </div>
    </CustomerShell>
  );
};
