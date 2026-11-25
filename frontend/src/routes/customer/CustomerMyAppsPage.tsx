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
import { useCustomerDashboard, useCustomerEntitlements } from "../../features/customer/hooks";
import { getHumanStatus } from "../../lib/statusLabels";
import "../../features/customer/customer.css";

type FilterBucket = "all" | "action_needed" | "testing" | "completed";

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
  if (bucket === "testing") {
    return c.service_state === "recruiting" || c.service_state === "active_testing" || c.service_state === "paused";
  }
  return c.service_state === "ready_for_play_apply" || c.service_state === "completed" || c.service_state === "archived";
}

/**
 * S02 — My Apps (/app/apps)
 * - ZERO global JourneyStepper or highestStep aggregation (UX-007, UX-016)
 * - Shows ONLY legitimate apps/campaigns; unbound purchased plans appear via link to Available Plans
 * - Separates unpaid drafts clearly without manufacturing fake rows
 */
export const CustomerMyAppsPage: React.FC = () => {
  const [bucket, setBucket] = useState<FilterBucket>("all");
  const [search, setSearch] = useState("");
  const [offset, setOffset] = useState(0);
  const limit = 20;

  const dashboardQuery = useCustomerDashboard({ limit, offset });
  const entQuery = useCustomerEntitlements({ state: "available", limit: 10, offset: 0 });
  const campaigns = dashboardQuery.data?.campaigns ?? [];
  const availablePlansCount = entQuery.data?.counts?.available ?? 0;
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

  return (
    <CustomerShell
      title="My apps"
      subtitle="All connected Android apps and closed testing campaigns."
      breadcrumbs={[
        { label: "Overview", href: "/app" },
        { label: "My apps" }
      ]}
      actions={
        availablePlansCount > 0 ? (
          <Link to="/app/plans/owned" className="gt-cta-link gt-cta-primary">
            <span>Connect purchased plan ({availablePlansCount})</span>
            <ArrowRight size={16} aria-hidden="true" />
          </Link>
        ) : (
          <Link to="/app/plans" className="gt-cta-link gt-cta-primary">
            <Plus size={17} aria-hidden="true" />
            <span>Buy a plan</span>
          </Link>
        )
      }
    >
      <div className="gt-stack-lg">
        {dashboardQuery.isError ? (
          <AlertBanner
            tone="error"
            title="Could not load your apps"
            message={
              dashboardQuery.error instanceof ApiClientError
                ? dashboardQuery.error.message
                : "Unable to load your apps right now."
            }
            requestId={dashboardQuery.error instanceof ApiClientError ? dashboardQuery.error.requestId : undefined}
            action={
              <Button variant="secondary" onClick={() => void dashboardQuery.refetch()}>
                <RefreshCw size={15} aria-hidden="true" />
                <span>Retry</span>
              </Button>
            }
          />
        ) : null}

        {availablePlansCount > 0 ? (
          <AlertBanner
            tone="info"
            title={`You have ${availablePlansCount} purchased plan(s) not yet connected`}
            message="Unconnected plans stay ready in Available Plans until you attach an Android app."
            action={
              <Link to="/app/plans/owned" className="gt-cta-link gt-cta-secondary">
                Connect app
              </Link>
            }
          />
        ) : null}

        {campaigns.length > 0 ? (
          <Card padding="sm">
            <div className="gt-row-between">
              <div className="gt-filter-bar" role="group" aria-label="Filter apps by status">
                {(
                  [
                    { id: "all", label: "All" },
                    { id: "action_needed", label: "Action needed" },
                    { id: "testing", label: "Testing" },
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

        {dashboardQuery.isLoading ? (
          <Card><Skeleton lines={6} /></Card>
        ) : dashboardQuery.isError ? null : campaigns.length === 0 ? (
          <EmptyState
            title="No connected apps yet"
            description={
              availablePlansCount > 0
                ? "Connect one of your purchased plans to add your Android app."
                : "Buy a one-time testing plan first, then connect your Android app whenever you are ready."
            }
            illustration="apps"
            action={
              availablePlansCount > 0 ? (
                <Link to="/app/plans/owned" className="gt-cta-link gt-cta-primary">
                  Connect app
                </Link>
              ) : (
                <Link to="/app/plans" className="gt-cta-link gt-cta-primary">
                  Buy a plan
                </Link>
              )
            }
          />
        ) : filtered.length === 0 ? (
          <EmptyState
            title="No apps match this filter"
            description="Select All or clear your search query."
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
          <div className="gt-calm-list">
            {filtered.map((camp) => {
              const detailHref = `/app/campaigns/${encodeURIComponent(camp.id)}`;
              const isDraft = camp.payment_state === "not_started" || camp.service_state === "awaiting_payment";
              const serviceMeta = getHumanStatus(camp.service_state);
              const nextHref = safeLocalNextPath(camp.next_action?.href, detailHref);
              const tierLabel = camp.tier.charAt(0).toUpperCase() + camp.tier.slice(1);
              const durationDays = typeof camp.service_days === "number" && camp.service_days > 0 ? camp.service_days : null;

              return (
                <div key={camp.id} className="gt-calm-row">
                  <div className="gt-calm-row__identity">
                    <span className="gt-app-monogram" aria-hidden="true">
                      {(camp.app_name || "A").slice(0, 1).toUpperCase()}
                    </span>
                    <div>
                      <div className="gt-row">
                        <h2 className="gt-card-title">
                          <Link to={detailHref}>{camp.app_name}</Link>
                        </h2>
                        {isDraft ? (
                          <StatusChip status="draft" label="Draft" tone="neutral" />
                        ) : (
                          <StatusChip status={camp.service_state} label={serviceMeta.label} tone={serviceMeta.tone} />
                        )}
                        {camp.provenance === "legacy_unverified" ? (
                          <ProvenanceBadge provenance="legacy_unverified" />
                        ) : null}
                      </div>
                      <p className="gt-small gt-muted gt-m-0">
                        <span className="gt-mono">{camp.app_package}</span> · {tierLabel} plan
                        {durationDays !== null ? ` (${durationDays}-day window)` : ""}
                      </p>
                    </div>
                  </div>

                  <div className="gt-small gt-muted">
                    Updated {formatTimestampUtc(camp.updated_at || camp.created_at || camp.as_of)}
                  </div>

                  <Link to={nextHref} className="gt-cta-link gt-cta-secondary">
                    <span>{camp.next_action?.label || "Open app"}</span>
                    <ArrowRight size={15} aria-hidden="true" />
                  </Link>
                </div>
              );
            })}
          </div>
        )}

        {total !== null && total > limit ? (
          <div className="gt-row-between">
            <span className="gt-small gt-muted">
              Showing {offset + 1}–{Math.min(offset + campaigns.length, total)} of {total} apps
            </span>
            <div className="gt-row">
              <Button variant="secondary" size="sm" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - limit))}>
                Previous
              </Button>
              <Button variant="secondary" size="sm" disabled={offset + limit >= total} onClick={() => setOffset(offset + limit)}>
                Next
              </Button>
            </div>
          </div>
        ) : null}
      </div>
    </CustomerShell>
  );
};
