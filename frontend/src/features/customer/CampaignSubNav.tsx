import React from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertBanner,
  ProvenanceBadge,
  StatusChip,
  Tabs
} from "../../components";
import type { CampaignDetailResponse } from "../../api/types";
import { getHumanStatus } from "../../lib/statusLabels";

export type CampaignTabId =
  | "overview"
  | "results"
  | "settings"
  // Legacy aliases mapped onto the 3 primary tabs cleanly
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

function resolvePrimaryTab(tab: CampaignTabId): "overview" | "results" | "settings" {
  if (tab === "overview") return "overview";
  if (tab === "results" || tab === "testers" || tab === "activity" || tab === "feedback" || tab === "report") {
    return "results";
  }
  return "settings";
}

/**
 * V12.2 Calm 3-Tab Campaign Sub-Navigation (S09..S11, UX-008, UX-022):
 * Strictly 3 primary tabs: Overview / Test results / App settings.
 * Single high-level status chip and contextual legacy notice only when applicable.
 */
export const CampaignSubNav: React.FC<CampaignSubNavProps> = ({ detail, activeTab }) => {
  const navigate = useNavigate();
  const { campaign, legacy_records = [], feedback = [] } = detail;
  const basePath = `/app/campaigns/${encodeURIComponent(campaign.id)}`;
  const isLegacy = campaign.provenance === "legacy_unverified" || legacy_records.length > 0;
  const serviceMeta = getHumanStatus(campaign.service_state);
  const primaryActive = resolvePrimaryTab(activeTab);

  const tabs = [
    { id: "overview", label: "Overview", href: basePath },
    {
      id: "results",
      label: "Test results",
      href: `${basePath}/results`,
      badge: feedback.length > 0 ? feedback.length : undefined
    },
    { id: "settings", label: "App settings", href: `${basePath}/settings` }
  ];

  const handleSelect = (id: string) => {
    const target = tabs.find((t) => t.id === id);
    if (target?.href) navigate(target.href);
  };

  return (
    <div className="gt-stack-md">
      <div className="gt-row-between">
        <div className="gt-calm-row__identity">
          <span className="gt-app-monogram" aria-hidden="true">
            {(campaign.app_name || "A").slice(0, 1).toUpperCase()}
          </span>
          <div>
            <div className="gt-row">
              <strong className="gt-card-title">{campaign.app_name}</strong>
              {campaign.provenance === "legacy_unverified" ? (
                <ProvenanceBadge provenance="legacy_unverified" />
              ) : null}
            </div>
            <p className="gt-small gt-muted gt-m-0">
              {campaign.tier.charAt(0).toUpperCase() + campaign.tier.slice(1)} plan ·{" "}
              <span className="gt-mono">{campaign.app_package}</span>
            </p>
          </div>
        </div>
        <StatusChip status={campaign.service_state} label={serviceMeta.label} tone={serviceMeta.tone} />
      </div>

      {isLegacy ? (
        <AlertBanner
          tone="warning"
          title="Older records need review"
          message="This campaign includes historical pre-V12 records whose provenance cannot be independently verified. They are preserved transparently in Test results and excluded from verified totals."
        />
      ) : null}

      <Tabs
        tabs={tabs}
        activeId={primaryActive}
        onSelect={handleSelect}
        ariaLabel="App campaign sections"
      />
    </div>
  );
};
