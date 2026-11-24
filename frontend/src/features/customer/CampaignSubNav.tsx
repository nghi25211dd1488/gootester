import React from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertBanner,
  ProvenanceBadge,
  StatusChip,
  Tabs
} from "../../components";
import type { CampaignDetailResponse } from "../../api/types";
import { formatTimestampUtc } from "../../design/tokens";
import { getHumanStatus } from "../../lib/statusLabels";

export type CampaignTabId =
  | "overview"
  | "setup"
  | "testers"
  | "activity"
  | "feedback"
  | "report"
  | "production"
  | "retest";

interface CampaignSubNavProps {
  detail: CampaignDetailResponse;
  activeTab: CampaignTabId;
}

export const CampaignSubNav: React.FC<CampaignSubNavProps> = ({ detail, activeTab }) => {
  const navigate = useNavigate();
  const { campaign, legacy_records, feedback, human_enrollments } = detail;
  const basePath = `/app/campaigns/${encodeURIComponent(campaign.id)}`;
  const isLegacy = campaign.provenance === "legacy_unverified" || legacy_records.length > 0;

  const serviceMeta = getHumanStatus(campaign.service_state);
  const paymentMeta = getHumanStatus(campaign.payment_state);

  const tabs = [
    { id: "overview", label: "Overview", href: basePath },
    { id: "setup", label: "1. Setup", href: `${basePath}/setup` },
    {
      id: "testers",
      label: "2. Testers",
      href: `${basePath}/testers`,
      badge: human_enrollments.length > 0 ? human_enrollments.length : undefined
    },
    { id: "activity", label: "Activity", href: `${basePath}/activity` },
    {
      id: "feedback",
      label: "3. Feedback",
      href: `${basePath}/feedback`,
      badge: feedback.length > 0 ? feedback.length : undefined
    },
    { id: "report", label: "Report", href: `${basePath}/report` },
    { id: "production", label: "4. Production", href: `${basePath}/production` },
    { id: "retest", label: "Retest / Refund", href: `${basePath}/retest` }
  ];

  const handleSelect = (id: string) => {
    const target = tabs.find((t) => t.id === id);
    if (target?.href) {
      navigate(target.href);
    }
  };

  return (
    <div className="gt-stack-md">
      <div className="gt-row-between">
        <div className="gt-row">
          <span className="gt-app-monogram" aria-hidden="true">
            {(campaign.app_name || "A").slice(0, 1).toUpperCase()}
          </span>
          <div>
            <div className="gt-row">
              <strong className="gt-card-title">{campaign.app_name}</strong>
              <StatusChip status={campaign.service_state} label={serviceMeta.label} tone={serviceMeta.tone} />
              <StatusChip status={campaign.payment_state} label={paymentMeta.label} tone={paymentMeta.tone} />
              {campaign.provenance ? <ProvenanceBadge provenance={campaign.provenance} /> : null}
            </div>
            <p className="gt-small gt-muted">
              <span className="gt-mono">{campaign.app_package}</span>
              {" · "}
              {campaign.tier.charAt(0).toUpperCase() + campaign.tier.slice(1)} plan
              {" · "}
              Updated {formatTimestampUtc(detail.as_of)}
            </p>
          </div>
        </div>
      </div>

      {isLegacy ? (
        <AlertBanner
          tone="warning"
          title="Legacy · Unverified records present"
          message="This campaign contains historical pre-V12 records whose provenance cannot be independently verified. Legacy entries are preserved for transparency and are never counted as V12-verified human testing."
        />
      ) : null}

      <Tabs
        tabs={tabs}
        activeId={activeTab}
        onSelect={handleSelect}
        ariaLabel="Campaign sections"
      />
    </div>
  );
};
