import React, { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, RefreshCw } from "lucide-react";
import {
  AdminShell,
  AlertBanner,
  Button,
  Card,
  CopyBlock,
  DataTable,
  StatusChip,
  StepTracker
} from "../../components";
import { apiClient } from "../../api/client";
import { OFFICIAL_GOOGLE_CLOSED_TESTING_URL, formatTimestampUtc } from "../../design/tokens";
import { useAuth } from "../../hooks/useAuth";
import {
  OpsErrorState,
  OpsLoadingState,
  OpsStepUpBar,
  StepUpActionModal,
  formatStatusLabel,
  getOpsStatusTone,
  safeOpsExternalHref
} from "../../features/ops";

export const AdminSetupReviewPage: React.FC = () => {
  const { id = "" } = useParams();
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const [pendingDecision, setPendingDecision] = useState<"accepted" | "changes_requested" | "pending" | null>(null);
  const [banner, setBanner] = useState<{ tone: "success" | "warning" | "error"; message: string } | null>(null);

  const detailQuery = useQuery({
    queryKey: ["admin", user?.id, "campaign", id],
    queryFn: ({ signal }) => apiClient.getAdminCampaignDetail(id, signal),
    enabled: Boolean(user?.id && id),
    retry: 1
  });

  const queueQuery = useQuery({
    queryKey: ["admin", user?.id, "setup-queue"],
    queryFn: ({ signal }) => apiClient.getAdminSetupQueue(signal),
    enabled: Boolean(user?.id),
    retry: 1
  });

  if (!user?.id || detailQuery.isLoading) {
    return (
      <AdminShell
        title="Setup Review"
        breadcrumbs={[{ label: "Campaigns", href: "/admin/campaigns" }, { label: "Setup Review" }]}
      >
        <OpsLoadingState cards={2} lines={5} />
      </AdminShell>
    );
  }

  if (detailQuery.isError || !detailQuery.data) {
    return (
      <AdminShell
        title="Setup Review"
        breadcrumbs={[{ label: "Campaigns", href: "/admin/campaigns" }, { label: "Setup Review" }]}
      >
        <OpsErrorState error={detailQuery.error} onRetry={() => void detailQuery.refetch()} />
      </AdminShell>
    );
  }

  const { campaign, setup } = detailQuery.data;
  const safeOptInUrl = safeOpsExternalHref(setup.play_optin_url);
  const packageInOptIn = Boolean(
    setup.play_optin_url && campaign.app_package && setup.play_optin_url.includes(campaign.app_package)
  );
  const canAcceptSetup = Boolean(safeOptInUrl && packageInOptIn && setup.group_saved_attested);

  const setupSteps = [
    {
      id: "app-info",
      label: "App Info",
      description: campaign.app_package,
      status: "complete" as const
    },
    {
      id: "google-group",
      label: "Google Group",
      description:
        setup.group_saved_attested && setup.admin_review_state === "accepted"
          ? "Ops verified"
          : setup.group_saved_attested
            ? "Customer attested (pending ops verification)"
            : "Not attested",
      status: (setup.group_saved_attested && setup.admin_review_state === "accepted"
        ? "complete"
        : setup.admin_review_state === "changes_requested"
          ? "blocked"
          : setup.group_saved_attested
            ? "current"
            : "pending") as "complete" | "current" | "blocked" | "pending"
    },
    {
      id: "play-console",
      label: "Play Console Opt-In",
      description: safeOptInUrl
        ? packageInOptIn
          ? setup.admin_review_state === "accepted"
            ? "Verified & matches package"
            : "Matches package (pending ops verification)"
          : "Package mismatch"
        : "Missing URL",
      status: (safeOptInUrl && packageInOptIn && setup.admin_review_state === "accepted"
        ? "complete"
        : safeOptInUrl && packageInOptIn && setup.admin_review_state === "pending"
          ? "current"
          : "blocked") as "complete" | "current" | "blocked"
    },
    {
      id: "review",
      label: "Ops Review",
      description: formatStatusLabel(setup.admin_review_state),
      status: (setup.admin_review_state === "accepted"
        ? "complete"
        : setup.admin_review_state === "changes_requested"
          ? "blocked"
          : "current") as "complete" | "blocked" | "current"
    }
  ];

  const queueItems = queueQuery.data?.items ?? [];

  return (
    <AdminShell
      title={`Setup Review — ${campaign.app_name}`}
      subtitle={`Closed-track opt-in URL & Google Group verification · Package: ${campaign.app_package}`}
      breadcrumbs={[
        { label: "Campaigns", href: "/admin/campaigns" },
        { label: campaign.app_name, href: `/admin/campaigns/${encodeURIComponent(campaign.id)}` },
        { label: "Setup Review" }
      ]}
      actions={
        <div className="ops-toolbar-group">
          <a
            href={OFFICIAL_GOOGLE_CLOSED_TESTING_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="ops-inline-link"
          >
            Google Play Closed Testing Policy
            <ExternalLink size={14} aria-hidden="true" />
          </a>
          <Button variant="secondary" size="sm" onClick={() => void detailQuery.refetch()}>
            <RefreshCw size={15} aria-hidden="true" />
            Refresh
          </Button>
        </div>
      }
    >
      <div className="ops-page">
        <OpsStepUpBar />

        {banner ? (
          <AlertBanner tone={banner.tone} message={banner.message} onDismiss={() => setBanner(null)} />
        ) : null}

        <AlertBanner
          tone="warning"
          title="Verification boundary: Reachability is not Closed-Track Eligibility"
          message="An HTTP 404 or 200 preflight response only reflects unauthenticated web reachability. HTTP 404 does NOT verify that the Google Group is linked in Play Console. Only accept setup after verifying real closed-track access evidence."
        />

        <Card padding="md">
          <StepTracker steps={setupSteps} orientation="horizontal" ariaLabel="Closed testing setup verification steps" />
        </Card>

        {/* Side-by-side cards matching Panel A04 */}
        <div className="gt-grid-2">
          <Card
            title="Google Group Configuration"
            subtitle="Customer-attested group assignment (distinct from Google-confirmed membership)"
            actions={
              <StatusChip
                status={setup.group_saved_attested ? "attested" : "missing"}
                label={setup.group_saved_attested ? "Customer Attested" : "Not Attested"}
                tone={setup.group_saved_attested ? "info" : "warning"}
              />
            }
          >
            <div className="gt-stack-md">
              <CopyBlock
                label="Configured Testing Google Group"
                value={setup.google_group}
                hint="Verify the developer added this exact Google Group to their Closed testing track."
              />
              <dl className="ops-kv-list">
                <dt>Group Saved Attestation</dt>
                <dd>{setup.group_saved_attested ? "Yes — customer attested" : "Not yet confirmed"}</dd>
                <dt>Target Countries / Regions</dt>
                <dd>
                  {setup.countries_saved_attested
                    ? "Yes — developer-selected target regions attested (no forced All-Countries requirement)"
                    : "Not yet attested (developer selects target regions; testers match compatible regions)"}
                </dd>
                <dt>Current Setup State</dt>
                <dd>
                  <StatusChip
                    status={campaign.setup_state}
                    label={formatStatusLabel(campaign.setup_state)}
                    tone={getOpsStatusTone(campaign.setup_state)}
                  />
                </dd>
              </dl>
            </div>
          </Card>

          <Card
            title="Google Play Console Closed Track"
            subtitle="Submitted opt-in URL & external preflight reachability diagnostics"
            actions={
              <StatusChip
                status={setup.admin_review_state}
                label={formatStatusLabel(setup.admin_review_state)}
                tone={getOpsStatusTone(setup.admin_review_state)}
              />
            }
          >
            <div className="gt-stack-md">
              <dl className="ops-kv-list">
                <dt>Expected Package ID</dt>
                <dd className="gt-mono">{campaign.app_package}</dd>
                <dt>Submitted Opt-In URL</dt>
                <dd className="gt-mono">
                  {safeOptInUrl ? (
                    <a href={safeOptInUrl} target="_blank" rel="noopener noreferrer">
                      {safeOptInUrl}
                    </a>
                  ) : (
                    <span>{setup.play_optin_url ? "Blocked unsafe or non-Play URL" : "Not submitted"}</span>
                  )}
                </dd>
                <dt>Package Match</dt>
                <dd>
                  <StatusChip
                    status={packageInOptIn ? "matched" : "mismatch"}
                    label={packageInOptIn ? "Matches package ID" : "Missing or mismatched"}
                    tone={packageInOptIn ? "success" : "danger"}
                  />
                </dd>
                <dt>Preflight HTTP Status</dt>
                <dd className="gt-mono">
                  {setup.preflight_http_status !== null ? `HTTP ${setup.preflight_http_status}` : "— / Not measured"}
                </dd>
                <dt>Preflight Checked At</dt>
                <dd>{formatTimestampUtc(setup.preflight_checked_at)}</dd>
                <dt>Preflight Diagnostic</dt>
                <dd>{setup.preflight_note || "No diagnostic note recorded."}</dd>
                <dt>Previous Review Note</dt>
                <dd>{setup.admin_review_note || "None"}</dd>
              </dl>
            </div>
          </Card>
        </div>

        {/* Audited Review Actions */}
        <Card
          title="Record Setup Verification Decision"
          subtitle="Requires password step-up and an explicit audit note explaining the evidence reviewed."
        >
          <div className="gt-row">
            <Button
              variant="primary"
              disabled={!canAcceptSetup}
              onClick={() => setPendingDecision("accepted")}
            >
              Accept Setup (Evidence Verified)
            </Button>
            <Button variant="destructive" onClick={() => setPendingDecision("changes_requested")}>
              Request Customer Correction
            </Button>
            <Button variant="secondary" onClick={() => setPendingDecision("pending")}>
              Return to Pending Review
            </Button>
          </div>
          {!canAcceptSetup ? (
            <p className="gt-small gt-muted">
              Accept Setup is disabled until a valid https://play.google.com opt-in URL matching {campaign.app_package} and customer Google Group attestation are present.
            </p>
          ) : null}
        </Card>

        {/* Queue of other campaigns awaiting setup verification */}
        <Card
          title={`Closed-Track Setup Verification Queue (${queueItems.length})`}
          subtitle="Other campaigns pending setup review"
        >
          <DataTable
            caption="Campaigns in setup verification queue"
            rows={queueItems}
            rowKey={(row, idx) => String(row["campaign_id"] ?? row["id"] ?? idx)}
            emptyTitle="Setup queue is clear"
            emptyDescription="No additional campaigns are currently waiting for setup verification."
            columns={[
              {
                key: "app",
                header: "App",
                render: (r) => (
                  <div className="gt-stack-xs">
                    <strong>{String(r["app_name"] || "App")}</strong>
                    <span className="gt-mono gt-small gt-muted">{String(r["app_package"] || "—")}</span>
                  </div>
                )
              },
              {
                key: "preflight",
                header: "Preflight HTTP",
                render: (r) => (r["preflight_http_status"] ? `HTTP ${String(r["preflight_http_status"])}` : "Not checked")
              },
              {
                key: "state",
                header: "Review State",
                render: (r) => {
                  const st = String(r["admin_review_state"] || r["setup_state"] || "pending");
                  return <StatusChip status={st} label={formatStatusLabel(st)} tone={getOpsStatusTone(st)} />;
                }
              },
              {
                key: "open",
                header: "Action",
                render: (r) => {
                  const cid = String(r["campaign_id"] ?? r["id"] ?? "");
                  return (
                    <Link to={`/admin/campaigns/${encodeURIComponent(cid)}/setup`} className="ops-inline-link">
                      Review setup
                    </Link>
                  );
                }
              }
            ]}
          />
        </Card>

        <StepUpActionModal
          open={Boolean(pendingDecision)}
          title={
            pendingDecision === "accepted"
              ? "Confirm Setup Acceptance"
              : pendingDecision === "changes_requested"
                ? "Request Setup Correction from Customer"
                : "Mark Setup Review Pending"
          }
          description={
            pendingDecision === "accepted"
              ? "Confirm that you have independently verified human-tester group access to the closed track (beyond HTTP reachability)."
              : "Provide clear instructions for the developer to fix their Play Console closed-testing configuration."
          }
          confirmLabel={
            pendingDecision === "accepted"
              ? "Accept Setup"
              : pendingDecision === "changes_requested"
                ? "Send Correction Request"
                : "Set Pending"
          }
          destructive={pendingDecision === "changes_requested"}
          reasonLabel="Review note & evidence reference"
          reasonPlaceholder="Document what was checked (e.g. verified tester account reached opt-in screen for package)..."
          onClose={() => setPendingDecision(null)}
          onConfirm={async ({ reason }) => {
            if (!pendingDecision) return;
            await apiClient.reviewAdminSetup({
              campaign_id: campaign.id,
              decision: pendingDecision,
              note: reason
            });
            setBanner({
              tone: "success",
              message: `Setup review decision '${formatStatusLabel(pendingDecision)}' saved and audited.`
            });
            void queryClient.invalidateQueries({ queryKey: ["admin", user?.id, "campaign", id] });
            void queryClient.invalidateQueries({ queryKey: ["admin", user?.id, "setup-queue"] });
          }}
        />
      </div>
    </AdminShell>
  );
};
