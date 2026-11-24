import React, { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  AlertBanner,
  Card,
  CustomerShell,
  DataTable,
  ProvenanceBadge,
  Skeleton,
  StatusChip,
  TruthfulMetric
} from "../../components";
import { ApiClientError, type HumanTesterEnrollment } from "../../api/types";
import { formatTimestampUtc } from "../../design/tokens";
import { CampaignSubNav } from "../../features/customer/CampaignSubNav";
import { useCampaignDetail } from "../../features/customer/hooks";
import "../../features/customer/customer.css";

const STATUS_FILTERS: Array<{ id: string; label: string }> = [
  { id: "all", label: "All participants" },
  { id: "opted_in_verified", label: "Opted-in verified" },
  { id: "opted_in_reported", label: "Opted-in reported" },
  { id: "assigned", label: "Assigned (pending opt-in)" },
  { id: "dropped", label: "Opted out / dropped" }
];

export const CustomerTestersPage: React.FC = () => {
  const { id: campaignId } = useParams<{ id: string }>();
  const detailQuery = useCampaignDetail(campaignId);
  const detail = detailQuery.data;
  const [statusFilter, setStatusFilter] = useState("all");

  const enrollments = detail?.human_enrollments ?? [];
  const filtered = useMemo(() => {
    if (statusFilter === "all") return enrollments;
    return enrollments.filter((e) => e.enrollment_status === statusFilter);
  }, [enrollments, statusFilter]);

  return (
    <CustomerShell
      title="Tester status"
      subtitle="Pseudonymous human tester enrollment and participation tracking."
      breadcrumbs={[
        { label: "My Apps", href: "/app" },
        {
          label: detail?.campaign.app_name || "Campaign",
          href: campaignId ? `/app/campaigns/${encodeURIComponent(campaignId)}` : "/app"
        },
        { label: "Testers" }
      ]}
    >
      {detailQuery.isLoading ? (
        <Card><Skeleton lines={6} /></Card>
      ) : detailQuery.isError || !detail ? (
        <AlertBanner
          tone="error"
          title="Could not load tester roster"
          message={
            detailQuery.error instanceof ApiClientError
              ? detailQuery.error.message
              : "Tester status could not be loaded."
          }
          requestId={detailQuery.error instanceof ApiClientError ? detailQuery.error.requestId : undefined}
        />
      ) : (
        <div className="gt-stack-lg">
          <CampaignSubNav detail={detail} activeTab="testers" />

          <div className="gt-grid-4">
            <TruthfulMetric
              label="Plan target humans"
              value={detail.human_testing.target_testers}
              hint="Per purchased plan snapshot"
            />
            <TruthfulMetric
              label="Assigned capacity"
              value={detail.human_testing.assigned_count}
              hint="Allocated slots (≠ opted in)"
            />
            <TruthfulMetric
              label="Confirmed opt-ins"
              value={detail.human_testing.confirmed_opt_in_count}
              hint={`Confidence: ${detail.human_testing.confidence}`}
            />
            <TruthfulMetric
              label="Active participation"
              value={detail.human_testing.active_participation_count}
              hint="Observed real participant activity"
            />
          </div>

          <AlertBanner
            tone="info"
            title="Privacy & continuity rules"
            message="Participant identifiers are pseudonymous (raw emails and device serials are never shown). Automated QA devices are never counted here. If a tester opts out, their continuous interval breaks and any replacement tester starts a fresh interval at Day 0."
          />

          <div className="gt-filter-bar" role="group" aria-label="Filter testers by enrollment status">
            {STATUS_FILTERS.map((item) => (
              <button
                key={item.id}
                type="button"
                className="gt-filter-chip"
                aria-pressed={statusFilter === item.id}
                onClick={() => setStatusFilter(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>

          <DataTable<HumanTesterEnrollment>
            caption="Pseudonymous human tester enrollment records"
            rows={filtered}
            rowKey={(row) => row.id}
            emptyTitle={
              enrollments.length === 0
                ? "Human tester recruitment not recorded yet"
                : "No participants match this filter"
            }
            emptyDescription={
              enrollments.length === 0
                ? "Real consented participants appear here only after Play Console setup review and enrollment observations are recorded. We never populate placeholder rows."
                : "Select All participants to view every recorded enrollment."
            }
            emptyAction={
              <Link
                to={`/app/support?campaign_id=${encodeURIComponent(detail.campaign.id)}&category=testing`}
                className="gt-cta-link gt-cta-secondary"
              >
                Ask support about recruitment
              </Link>
            }
            columns={[
              {
                key: "participant_ref",
                header: "Participant alias",
                render: (row) => <span className="gt-mono">{row.participant_ref}</span>
              },
              {
                key: "enrollment_status",
                header: "Enrollment status",
                render: (row) => <StatusChip status={row.enrollment_status} />
              },
              {
                key: "provenance",
                header: "Source provenance",
                render: (row) => <ProvenanceBadge provenance={row.provenance} />
              },
              {
                key: "consent_recorded_at",
                header: "Consent recorded",
                render: (row) => formatTimestampUtc(row.consent_recorded_at)
              },
              {
                key: "recorded_at",
                header: "Last observation (UTC)",
                render: (row) => formatTimestampUtc(row.recorded_at)
              },
              {
                key: "feedback_summary",
                header: "Latest note",
                render: (row) => row.feedback_summary || "— / None recorded"
              }
            ]}
          />
        </div>
      )}
    </CustomerShell>
  );
};
