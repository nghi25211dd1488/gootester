import React, { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw, ShieldCheck } from "lucide-react";
import {
  AdminShell,
  AlertBanner,
  Button,
  Card,
  DataTable,
  DualCounterCard,
  EmptyState,
  FormField,
  ProvenanceBadge,
  StatCard,
  StatusChip,
  StepTracker,
  Tabs
} from "../../components";
import { apiClient, getAdminStepUpToken } from "../../api/client";
import { androidPackageSchema } from "../../api/schemas";
import { formatMeasuredMetric, formatMoneyMinor, formatTimestampUtc } from "../../design/tokens";
import { useAuth } from "../../hooks/useAuth";
import {
  OpsErrorState,
  OpsLoadingState,
  OpsStepUpBar,
  StepUpActionModal,
  formatStatusLabel,
  getOpsStatusTone,
  maskEmail
} from "../../features/ops";
import "../../styles/wave2.css";

type DetailTab = "overview" | "testers" | "qa" | "legacy" | "orders";

export const AdminCampaignDetailPage: React.FC = () => {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState<DetailTab>("overview");
  const [waiverModalOpen, setWaiverModalOpen] = useState(false);
  const [enrollModalOpen, setEnrollModalOpen] = useState(false);
  const [dispatchModalOpen, setDispatchModalOpen] = useState(false);
  const [startWindowModalOpen, setStartWindowModalOpen] = useState(false);
  const [extendWindowModalOpen, setExtendWindowModalOpen] = useState(false);
  const [correctPackageModalOpen, setCorrectPackageModalOpen] = useState(false);

  // Service window & package correction form fields
  const [allowZeroAssigned, setAllowZeroAssigned] = useState(false);
  const [extraDays, setExtraDays] = useState("2");
  const [newPackageId, setNewPackageId] = useState("");

  // Human enrollment form fields
  const [participantRef, setParticipantRef] = useState("");
  const [enrollmentStatus, setEnrollmentStatus] = useState<"assigned" | "opted_in_reported" | "opted_in_verified">(
    "opted_in_verified"
  );
  const [evidenceRef, setEvidenceRef] = useState("");
  const [consentConfirmed, setConsentConfirmed] = useState(false);

  // Automated QA dispatch form fields (canonical operation_type values)
  const [selectedReleaseId, setSelectedReleaseId] = useState("");
  const [operationType, setOperationType] = useState("launch_smoke_tour");

  const [banner, setBanner] = useState<{ tone: "success" | "info" | "warning" | "error"; message: string } | null>(
    null
  );

  const detailQuery = useQuery({
    queryKey: ["admin", user?.id, "campaign", id],
    queryFn: ({ signal }) => apiClient.getAdminCampaignDetail(id, signal),
    enabled: Boolean(user?.id && id),
    retry: 1
  });

  const invalidateCampaign = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin", user?.id, "campaign", id] });
    void queryClient.invalidateQueries({ queryKey: ["admin", user?.id, "pipeline"] });
    void queryClient.invalidateQueries({ queryKey: ["admin", user?.id, "overview"] });
  };

  if (!user?.id || detailQuery.isLoading) {
    return (
      <AdminShell
        title="Campaign Detail"
        breadcrumbs={[{ label: "Campaigns", href: "/admin/campaigns" }, { label: id }]}
      >
        <OpsLoadingState cards={4} lines={6} />
      </AdminShell>
    );
  }

  if (detailQuery.isError || !detailQuery.data) {
    return (
      <AdminShell
        title="Campaign Detail"
        breadcrumbs={[{ label: "Campaigns", href: "/admin/campaigns" }, { label: id }]}
      >
        <OpsErrorState error={detailQuery.error} onRetry={() => void detailQuery.refetch()} />
      </AdminShell>
    );
  }

  const data = detailQuery.data;
  const { campaign, human_testing: human, qa_summary: qa, entitlement, setup } = data;
  const canGrantWaiver = !entitlement || entitlement.status !== "active";
  const serviceClock = human.service_clock;
  const isServiceWindowStarted = Boolean(serviceClock?.started_at);
  const verifiedOptInCount = Math.max(
    Number(human.confirmed_opt_in_count || 0),
    data.human_enrollments.filter((h) => h.enrollment_status === "opted_in_verified").length
  );
  const canCorrectPackage = !isServiceWindowStarted && verifiedOptInCount === 0;

  const milestones = [
    {
      id: "payment",
      label: "Entitlement verified",
      description: entitlement
        ? `${entitlement.source_type === "admin_waiver" ? "Admin waiver (non-revenue)" : "Dodo paid"} · ${formatStatusLabel(entitlement.status)}`
        : "No active entitlement",
      status: (entitlement?.status === "active" ? "complete" : "current") as "complete" | "current"
    },
    {
      id: "group",
      label: "Google Group configured",
      description: setup.group_saved_attested
        ? setup.admin_review_state === "accepted"
          ? `Verified (${setup.google_group})`
          : `Customer attested — pending ops verification (${setup.google_group})`
        : "Pending customer setup",
      status: (setup.group_saved_attested && setup.admin_review_state === "accepted"
        ? "complete"
        : setup.admin_review_state === "changes_requested"
          ? "blocked"
          : setup.group_saved_attested
            ? "current"
            : "pending") as "complete" | "current" | "blocked" | "pending"
    },
    {
      id: "play",
      label: "Play Console setup review",
      description: `Review: ${formatStatusLabel(setup.admin_review_state)}`,
      status: (setup.admin_review_state === "accepted"
        ? "complete"
        : setup.admin_review_state === "changes_requested"
          ? "blocked"
          : "pending") as "complete" | "blocked" | "pending",
      href: `/admin/campaigns/${encodeURIComponent(campaign.id)}/setup`
    },
    {
      id: "testing",
      label: `${human.service_target_days}-day human testing window`,
      description:
        human.observed_days !== null
          ? `${human.observed_days} / ${human.service_target_days} observed local days`
          : "No observed days recorded yet",
      status: (campaign.service_state === "completed" || campaign.service_state === "ready_for_play_apply"
        ? "complete"
        : campaign.service_state === "active_testing"
          ? "current"
          : "pending") as "complete" | "current" | "pending"
    },
    {
      id: "google",
      label: "Google Play production access",
      description: data.latest_google_decision
        ? `${formatStatusLabel(data.latest_google_decision.decision_state)} (${formatStatusLabel(data.latest_google_decision.source)})`
        : "Not reported (Google decides independently)",
      status: (data.latest_google_decision?.decision_state === "verified_outcome"
        ? "complete"
        : data.latest_google_decision?.decision_state === "reported_rejected"
          ? "blocked"
          : data.latest_google_decision?.decision_state === "reported_approved" ||
              data.latest_google_decision?.decision_state === "reported_submitted"
            ? "current"
            : "pending") as "complete" | "current" | "blocked" | "pending"
    }
  ];

  const navTabs = [
    { id: "overview", label: "Overview" },
    { id: "setup_route", label: "Setup Review", href: `/admin/campaigns/${encodeURIComponent(campaign.id)}/setup` },
    { id: "testers", label: `Human Testers (${data.human_enrollments.length})` },
    {
      id: "activity_route",
      label: "Activity & Feedback",
      href: `/admin/campaigns/${encodeURIComponent(campaign.id)}/activity`
    },
    { id: "qa", label: `Automated QA (${data.qa_runs.length})` },
    { id: "legacy", label: `Legacy Provenance (${data.legacy_records.length})` },
    { id: "orders", label: `Orders (${data.orders.length})` }
  ];

  return (
    <AdminShell
      title={campaign.app_name}
      subtitle={`Campaign #${campaign.id} · ${campaign.app_package} · Updated ${formatTimestampUtc(data.as_of)}`}
      breadcrumbs={[
        { label: "Campaigns", href: "/admin/campaigns" },
        { label: campaign.app_name }
      ]}
      actions={
        <div className="ops-toolbar-group">
          <Button variant="secondary" size="sm" onClick={() => navigate(`/admin/campaigns/${encodeURIComponent(campaign.id)}/setup`)}>
            Setup Review
          </Button>
          <Button variant="secondary" size="sm" onClick={() => navigate(`/admin/campaigns/${encodeURIComponent(campaign.id)}/activity`)}>
            Activity & Evidence
          </Button>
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

        {/* Hero Summary matching Panel A03 */}
        <section className="ops-detail-hero" aria-label="Campaign identity summary">
          <div className="gt-row">
            <div className="ops-app-icon" aria-hidden="true">
              {campaign.app_name.slice(0, 1).toUpperCase()}
            </div>
            <div className="gt-stack-xs">
              <div className="gt-row">
                <h2 className="gt-card-title">{campaign.app_name}</h2>
                <StatusChip
                  status={campaign.service_state}
                  label={formatStatusLabel(campaign.service_state)}
                  tone={getOpsStatusTone(campaign.service_state)}
                />
                <StatusChip
                  status={campaign.payment_state}
                  label={formatStatusLabel(campaign.payment_state)}
                  tone={getOpsStatusTone(campaign.payment_state)}
                />
                {campaign.provenance ? <ProvenanceBadge provenance={campaign.provenance} /> : null}
              </div>
              <span className="gt-mono gt-small gt-muted">
                {campaign.app_package} · Owner: {maskEmail(data.owner_email || campaign.owner_email_masked)}
              </span>
            </div>
          </div>

          <div className="gt-row">
            <StatusChip status={campaign.tier} label={`${formatStatusLabel(campaign.tier)} Plan`} tone="lime" />
            {entitlement ? (
              <StatusChip
                status={entitlement.source_type}
                label={entitlement.source_type === "admin_waiver" ? "Admin Waiver (Non-Revenue)" : "Paid Entitlement"}
                tone={entitlement.source_type === "admin_waiver" ? "info" : "success"}
              />
            ) : (
              <StatusChip status="unpaid" label="No Active Entitlement" tone="warning" />
            )}
          </div>
        </section>

        <Tabs
          ariaLabel="Campaign detail sections"
          tabs={navTabs}
          activeId={activeTab}
          onSelect={(tabId) => {
            if (tabId === "setup_route") {
              navigate(`/admin/campaigns/${encodeURIComponent(campaign.id)}/setup`);
            } else if (tabId === "activity_route") {
              navigate(`/admin/campaigns/${encodeURIComponent(campaign.id)}/activity`);
            } else {
              setActiveTab(tabId as DetailTab);
            }
          }}
        />

        {activeTab === "overview" ? (
          <div className="gt-grid-2">
            {/* Left column: Testing Progress + Milestones */}
            <div className="gt-stack-md">
              <DualCounterCard
                title="Testing Progress (Local vs Google Play)"
                subtitle="Service clock begins only after setup is verified and recruitment starts (never at checkout). Strictly separated from Google Play Console's consecutive-day counter."
                leftLabel="Observed Service Days"
                leftValue={human.observed_days}
                leftDenominator={human.service_target_days}
                leftSource="GOOtester observed human evidence"
                rightLabel="Google Reported Consecutive Days"
                rightValue={human.google_reported_consecutive_days}
                rightDenominator={14}
                rightSource={human.google_status_source ? formatStatusLabel(human.google_status_source) : "Not reported"}
                footnote="Google Play independently determines production access eligibility. If a tester opts out, continuity resets and replacements start at day 0. Synthetic day advancement is permanently disabled."
              />

              <Card title="Campaign Milestones" subtitle="Derived from server records and customer/ops attestations">
                <StepTracker steps={milestones} orientation="vertical" ariaLabel="Campaign fulfillment milestones" />
              </Card>
            </div>

            {/* Right column: Human Enrollment + Entitlement/Audited Actions */}
            <div className="gt-stack-md">
              <Card
                title="Human Tester Enrollment & Consent"
                subtitle="Distinct real human participants only — automated QA runs never count here"
                actions={
                  <Button variant="primary" size="sm" onClick={() => setEnrollModalOpen(true)}>
                    Record Human Attestation
                  </Button>
                }
              >
                <div className="gt-grid-2">
                  <StatCard
                    label="Assigned Capacity"
                    value={human.assigned_count}
                    denominator={`Target: ${human.target_testers} testers`}
                  />
                  <StatCard
                    label="Confirmed Opt-Ins"
                    value={human.confirmed_opt_in_count}
                    hint="Requires attested or exported evidence"
                    tone={human.confirmed_opt_in_count ? "success" : "neutral"}
                  />
                  <StatCard
                    label="Active Participation"
                    value={human.active_participation_count}
                    hint={`Confidence: ${formatStatusLabel(human.confidence)}`}
                  />
                  <StatCard
                    label="Evidence Records"
                    value={human.evidence_count}
                    asOf={formatTimestampUtc(human.as_of)}
                  />
                </div>
                {human.gaps.length > 0 ? (
                  <AlertBanner
                    tone="warning"
                    title="Evidence gaps identified"
                    message={human.gaps.join(" · ")}
                  />
                ) : null}
              </Card>

              <Card
                title="14-Day Service Window Control"
                subtitle="Audited step-up controls for contractual service window activation and buffer extensions (separate from Google Play Console)"
              >
                <div className="gt-stack-sm">
                  <div className="gt-row-between">
                    <div className="gt-stack-xs">
                      <div className="gt-row">
                        <strong>Window status</strong>
                        <StatusChip
                          status={isServiceWindowStarted ? "active" : "pending"}
                          label={isServiceWindowStarted ? "Active window" : "Not started"}
                          tone={isServiceWindowStarted ? "success" : "info"}
                        />
                      </div>
                      <span className="gt-small gt-muted">
                        {isServiceWindowStarted
                          ? `Started ${formatTimestampUtc(serviceClock?.started_at)} · Service end ${formatTimestampUtc(
                              serviceClock?.service_end_at
                            )} · Buffer end ${formatTimestampUtc(serviceClock?.buffer_end_at)}`
                          : "Starts only after Play Console setup is reviewed and recruitment begins (never automatically at checkout)."}
                      </span>
                    </div>
                    {!isServiceWindowStarted ? (
                      <Button variant="primary" size="sm" onClick={() => setStartWindowModalOpen(true)}>
                        Start 14-Day Service Window
                      </Button>
                    ) : (
                      <Button variant="secondary" size="sm" onClick={() => setExtendWindowModalOpen(true)}>
                        Extend Window (+Buffer Days)
                      </Button>
                    )}
                  </div>
                </div>
              </Card>

              <Card
                title="Audited Operational Actions"
                subtitle="All privilege-sensitive changes require step-up auth, explicit reason, and append-only audit logging"
              >
                <div className="gt-stack-sm">
                  <div className="gt-row-between">
                    <div className="gt-stack-xs">
                      <strong>Automated Device QA Dispatch</strong>
                      <span className="gt-small gt-muted">
                        Queue a device-agnostic QA job to any owner-approved registered hardware device (separate from human testing).
                      </span>
                    </div>
                    <Button variant="secondary" size="sm" onClick={() => setDispatchModalOpen(true)}>
                      Dispatch QA Job
                    </Button>
                  </div>

                  <hr />

                  <div className="gt-row-between">
                    <div className="gt-stack-xs">
                      <strong>Audited Admin Waiver (Non-Revenue)</strong>
                      <span className="gt-small gt-muted">
                        Grant testing entitlement without a Dodo order. Strictly tagged as admin_waiver and excluded from revenue.
                      </span>
                    </div>
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={!canGrantWaiver}
                      onClick={() => setWaiverModalOpen(true)}
                    >
                      <ShieldCheck size={15} aria-hidden="true" />
                      {canGrantWaiver ? "Grant Admin Waiver" : "Entitlement Active"}
                    </Button>
                  </div>

                  {canCorrectPackage ? (
                    <>
                      <hr />
                      <div className="gt-row-between">
                        <div className="gt-stack-xs">
                          <strong>Correct Package ID</strong>
                          <span className="gt-small gt-muted">
                            Available only before the service window starts and while 0 verified opted-in testers exist.
                          </span>
                        </div>
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => {
                            setNewPackageId(campaign.app_package);
                            setCorrectPackageModalOpen(true);
                          }}
                        >
                          Correct Package ID
                        </Button>
                      </div>
                    </>
                  ) : null}

                  <p className="gt-small gt-muted">
                    Integrity guard: Synthetic day advancement and hardcoded single-device dispatch are permanently disabled in V12.
                  </p>
                </div>
              </Card>
            </div>
          </div>
        ) : null}

        {activeTab === "testers" ? (
          <Card
            title="Recorded Human Tester Enrollments"
            subtitle="Pseudonymous participant references with consent timestamps and provenance"
            actions={
              <Button variant="primary" size="sm" onClick={() => setEnrollModalOpen(true)}>
                Record Human Attestation
              </Button>
            }
          >
            <DataTable
              caption="Human tester enrollments for this campaign"
              rows={data.human_enrollments}
              rowKey={(row) => row.id}
              emptyTitle="No human tester enrollments recorded"
              emptyDescription="Assign consented human testers or record attested opt-in evidence."
              columns={[
                { key: "ref", header: "Participant Alias", render: (r) => <span className="gt-mono">{r.participant_ref}</span> },
                {
                  key: "status",
                  header: "Enrollment Status",
                  render: (r) => (
                    <StatusChip
                      status={r.enrollment_status}
                      label={formatStatusLabel(r.enrollment_status)}
                      tone={getOpsStatusTone(r.enrollment_status)}
                    />
                  )
                },
                {
                  key: "provenance",
                  header: "Provenance",
                  render: (r) => <ProvenanceBadge provenance={r.provenance} />
                },
                {
                  key: "consent",
                  header: "Consent Recorded",
                  render: (r) => formatTimestampUtc(r.consent_recorded_at)
                },
                {
                  key: "evidence",
                  header: "Evidence Ref",
                  render: (r) => <span className="gt-mono">{r.evidence_ref || "—"}</span>
                },
                {
                  key: "feedback",
                  header: "Summary",
                  render: (r) => <span>{r.feedback_summary || "—"}</span>
                }
              ]}
            />
          </Card>
        ) : null}

        {activeTab === "qa" ? (
          <div className="gt-stack-md">
            <div className="gt-grid-4">
              <StatCard label="Automated QA Runs" value={qa.run_count} hint="Never counted as human check-ins" />
              <StatCard
                label="Measured RAM PSS"
                value={formatMeasuredMetric(qa.measured_ram_mb, qa.ram_status, "MB")}
                status={qa.ram_status}
              />
              <StatCard
                label="Measured Jank"
                value={formatMeasuredMetric(qa.measured_jank_pct, qa.jank_status, "%")}
                status={qa.jank_status}
              />
              <StatCard
                label="Observed Crashes / ANRs"
                value={
                  qa.crash_status === "measured"
                    ? `${qa.observed_crashes ?? 0} / ${qa.observed_anrs ?? 0}`
                    : "— / Not measured"
                }
                status={qa.crash_status}
              />
            </div>

            <Card
              title="Automated QA Runs"
              subtitle="Verified telemetry strictly preserves null/not_measured instead of fabricating zeros"
              actions={
                <Button variant="secondary" size="sm" onClick={() => setDispatchModalOpen(true)}>
                  Dispatch QA Job
                </Button>
              }
            >
              <DataTable
                caption="Automated device QA runs"
                rows={data.qa_runs}
                rowKey={(r) => r.id}
                emptyTitle="No automated QA runs recorded"
                emptyDescription="Dispatch a device-agnostic QA job to collect real telemetry from an approved registered device."
                columns={[
                  { key: "id", header: "Run ID", render: (r) => <span className="gt-mono">{r.id}</span> },
                  { key: "device", header: "Device", render: (r) => <span className="gt-mono">{r.device_id}</span> },
                  {
                    key: "version",
                    header: "Observed Version",
                    render: (r) =>
                      r.observed_version_name
                        ? `${r.observed_version_name} (${r.observed_version_code ?? "—"})`
                        : "— / Not measured"
                  },
                  {
                    key: "outcome",
                    header: "Outcome",
                    render: (r) => (
                      <StatusChip status={r.outcome} label={formatStatusLabel(r.outcome)} tone={getOpsStatusTone(r.outcome)} />
                    )
                  },
                  {
                    key: "evidence",
                    header: "Evidence",
                    render: (r) => (
                      <StatusChip
                        status={r.evidence_status}
                        label={formatStatusLabel(r.evidence_status)}
                        tone={getOpsStatusTone(r.evidence_status)}
                      />
                    )
                  },
                  {
                    key: "ram",
                    header: "RAM PSS",
                    render: (r) => formatMeasuredMetric(r.ram_pss_mb, r.ram_status, "MB")
                  },
                  {
                    key: "jank",
                    header: "Jank",
                    render: (r) => formatMeasuredMetric(r.jank_pct, r.jank_status, "%")
                  }
                ]}
              />
            </Card>
          </div>
        ) : null}

        {activeTab === "legacy" ? (
          <Card
            title="Legacy Provenance Inspector"
            subtitle="Pre-V12 historical records are preserved read-only with explicit legacy_unverified provenance and are never promoted to verified human evidence."
          >
            {data.legacy_records.length === 0 ? (
              <EmptyState
                title="No legacy records attached"
                description="This campaign has no quarantined or unverified pre-V12 check-in rows."
                illustration="report"
              />
            ) : (
              <DataTable
                caption="Legacy check-in provenance records"
                rows={data.legacy_records}
                rowKey={(r, idx) => `${r.date_str}-${r.day_number}-${idx}`}
                columns={[
                  { key: "day", header: "Day #", render: (r) => r.day_number },
                  { key: "date", header: "Recorded Date", render: (r) => <span className="gt-mono">{r.date_str}</span> },
                  { key: "orig", header: "Original Status", render: (r) => formatStatusLabel(r.original_status) },
                  { key: "prov", header: "Provenance", render: (r) => <ProvenanceBadge provenance={r.provenance} /> }
                ]}
              />
            )}
          </Card>
        ) : null}

        {activeTab === "orders" ? (
          <Card title="Linked Payment Orders" subtitle="Immutable payment records for this campaign">
            <DataTable
              caption="Orders associated with campaign"
              rows={data.orders}
              rowKey={(o) => o.id}
              emptyTitle="No payment orders for this campaign"
              emptyDescription="Campaign has not initiated Dodo checkout or uses an audited admin waiver."
              columns={[
                { key: "id", header: "Order ID", render: (o) => <span className="gt-mono">{o.id}</span> },
                {
                  key: "amount",
                  header: "Amount",
                  render: (o) => <span className="gt-mono">{formatMoneyMinor(o.amount_minor, o.currency)}</span>
                },
                {
                  key: "state",
                  header: "Provider State",
                  render: (o) => (
                    <StatusChip
                      status={o.provider_state}
                      label={formatStatusLabel(o.provider_state)}
                      tone={getOpsStatusTone(o.provider_state)}
                    />
                  )
                },
                {
                  key: "rec",
                  header: "Reconciliation",
                  render: (o) => (
                    <StatusChip
                      status={o.reconciliation_state}
                      label={formatStatusLabel(o.reconciliation_state)}
                      tone={getOpsStatusTone(o.reconciliation_state)}
                    />
                  )
                },
                { key: "paid", header: "Verified Paid", render: (o) => formatTimestampUtc(o.paid_at) }
              ]}
            />
            <div className="gt-row">
              <Link to="/admin/orders" className="ops-inline-link">
                Open Orders Ledger
              </Link>
            </div>
          </Card>
        ) : null}

        {/* Audited Admin Waiver Modal */}
        <StepUpActionModal
          open={waiverModalOpen}
          title="Grant Audited Admin Waiver"
          description="Grants an admin_waiver entitlement to unlock closed testing setup without a paid Dodo order. Waivers are permanently separated from paid orders and excluded from revenue reporting."
          confirmLabel="Grant Admin Waiver"
          reasonLabel="Waiver justification"
          reasonPlaceholder="e.g. Approved indie scholarship grant or policy-approved retest waiver..."
          onClose={() => setWaiverModalOpen(false)}
          onConfirm={async ({ reason }) => {
            await apiClient.runAdminCampaignAction(
              {
                action: "waive_payment",
                campaign_id: campaign.id,
                reason
              },
              true
            );
            setBanner({
              tone: "success",
              message: "Audited admin_waiver entitlement recorded. Excluded from verified paid revenue."
            });
            invalidateCampaign();
          }}
        />

        {/* Record Consented Human Tester Enrollment Modal */}
        <StepUpActionModal
          open={enrollModalOpen}
          title="Record Human Tester Enrollment Attestation"
          description="Record a real consented human tester enrollment with explicit provenance. Do not enter synthetic identities, raw Google passwords, or device-only accounts."
          confirmLabel="Record Attestation"
          reasonLabel="Attestation & verification note"
          reasonPlaceholder="Describe the opt-in evidence observed (e.g. Play Console closed-track export)..."
          onClose={() => {
            setEnrollModalOpen(false);
            setParticipantRef("");
            setEvidenceRef("");
            setConsentConfirmed(false);
          }}
          extraFields={
            <div className="gt-stack-sm">
              <FormField
                id="enroll-participant-ref"
                label="Pseudonymous participant reference"
                hint="Use an internal masked alias (e.g. tester_h_014), never a raw customer email."
                required
              >
                <input
                  id="enroll-participant-ref"
                  type="text"
                  className="ops-input"
                  value={participantRef}
                  onChange={(e) => setParticipantRef(e.target.value)}
                  placeholder="tester_h_014"
                  required
                />
              </FormField>

              <FormField id="enroll-status" label="Observed enrollment status" required>
                <select
                  id="enroll-status"
                  className="ops-select"
                  value={enrollmentStatus}
                  onChange={(e) =>
                    setEnrollmentStatus(e.target.value as "assigned" | "opted_in_reported" | "opted_in_verified")
                  }
                >
                  <option value="assigned">Assigned (opt-in pending)</option>
                  <option value="opted_in_reported">Opted-in reported (unverified)</option>
                  <option value="opted_in_verified">Opted-in verified (with evidence)</option>
                </select>
              </FormField>

              <FormField id="enroll-evidence-ref" label="Evidence reference (optional)">
                <input
                  id="enroll-evidence-ref"
                  type="text"
                  className="ops-input"
                  value={evidenceRef}
                  onChange={(e) => setEvidenceRef(e.target.value)}
                  placeholder="play_export_2026_11_24"
                />
              </FormField>

              <label className="ops-checkbox-row">
                <input
                  type="checkbox"
                  checked={consentConfirmed}
                  onChange={(e) => setConsentConfirmed(e.target.checked)}
                  required
                />
                <span>I confirm this entry represents a distinct, consented human participant.</span>
              </label>
            </div>
          }
          onConfirm={async ({ reason }) => {
            if (!participantRef.trim() || !consentConfirmed) {
              throw new Error("Participant alias and explicit consent confirmation are required.");
            }
            await apiClient.postAdminFeedbackOrEvidenceAction({
              action: "record_human_enrollment",
              campaign_id: campaign.id,
              participant_ref: participantRef.trim(),
              enrollment_status: enrollmentStatus,
              evidence_ref: evidenceRef.trim() || undefined,
              provenance: "human_attested",
              consent_confirmed: true,
              reason
            });
            setBanner({
              tone: "success",
              message: `Human tester attestation recorded for ${participantRef.trim()}.`
            });
            invalidateCampaign();
          }}
        />

        {/* Dispatch Device-Agnostic Automated QA Job Modal */}
        <StepUpActionModal
          open={dispatchModalOpen}
          title="Dispatch Automated QA Job"
          description="Enqueues a device-agnostic QA run for any owner-approved registered hardware worker. Automated QA evaluates crash/RAM/jank stability only and never counts toward human opt-in."
          confirmLabel="Queue QA Job"
          reasonLabel="Dispatch note"
          reasonPlaceholder="e.g. Initial release stability smoke check on approved hardware fleet..."
          onClose={() => setDispatchModalOpen(false)}
          extraFields={
            <div className="gt-stack-sm">
              <FormField id="dispatch-operation" label="Operation type" required>
                <select
                  id="dispatch-operation"
                  className="ops-select"
                  value={operationType}
                  onChange={(e) => setOperationType(e.target.value)}
                >
                  <option value="launch_smoke_tour">Launch &amp; stability smoke tour (launch_smoke_tour)</option>
                  <option value="smoke_qa">Install &amp; smoke QA verification (smoke_qa)</option>
                  <option value="daily_patrol">Daily automated patrol run (daily_patrol)</option>
                </select>
              </FormField>
              {data.releases.length > 0 ? (
                <FormField id="dispatch-release" label="Target release (optional)">
                  <select
                    id="dispatch-release"
                    className="ops-select"
                    value={selectedReleaseId}
                    onChange={(e) => setSelectedReleaseId(e.target.value)}
                  >
                    <option value="">Latest release</option>
                    {data.releases.map((rel) => (
                      <option key={rel.id} value={rel.id}>
                        {rel.version_name} ({rel.version_code})
                      </option>
                    ))}
                  </select>
                </FormField>
              ) : null}
            </div>
          }
          onConfirm={async ({ reason }) => {
            await apiClient.adminJobAction({
              action: "enqueue_qa_job",
              campaign_id: campaign.id,
              release_id: selectedReleaseId || undefined,
              operation_type: operationType,
              reason
            });
            setBanner({
              tone: "success",
              message: "Device-agnostic QA job enqueued for owner-approved registered devices."
            });
            invalidateCampaign();
          }}
        />

        {/* Start 14-Day Service Window Modal */}
        <StepUpActionModal
          open={startWindowModalOpen}
          title="Start 14-Day Service Window"
          description="Activates the contractual service window after Play Console setup review and tester recruitment verification. Never advances days synthetically."
          confirmLabel="Start 14-Day Service Window"
          reasonLabel="Window activation note"
          reasonPlaceholder="e.g. Play Console closed track verified and consented human testers assigned..."
          onClose={() => {
            setStartWindowModalOpen(false);
            setAllowZeroAssigned(false);
          }}
          extraFields={
            <label className="ops-checkbox-row">
              <input
                type="checkbox"
                checked={allowZeroAssigned}
                onChange={(e) => setAllowZeroAssigned(e.target.checked)}
              />
              <span className="gt-small">
                Allow start before initial assignment sync completes (managed on-demand override)
              </span>
            </label>
          }
          onConfirm={async ({ reason }) => {
            const nowIso = new Date().toISOString();
            await apiClient.adminAssignmentsAction(
              {
                action: "start_service_window",
                campaign_id: campaign.id,
                recruitment_started_at: nowIso,
                started_at: nowIso,
                allow_zero_assigned: allowZeroAssigned || undefined,
                reason
              },
              getAdminStepUpToken() || undefined
            );
            setBanner({
              tone: "success",
              message: "Contractual service window started and recorded in the audit log."
            });
            invalidateCampaign();
          }}
        />

        {/* Extend Service Window (+Buffer Days) Modal */}
        <StepUpActionModal
          open={extendWindowModalOpen}
          title="Extend Window (+Buffer Days)"
          description="Adds audited buffer days to the active contractual service window to preserve tester continuity without fabricating check-in evidence."
          confirmLabel="Extend Service Window"
          reasonLabel="Extension justification"
          reasonPlaceholder="e.g. Adding buffer days after mid-window tester replacement..."
          onClose={() => {
            setExtendWindowModalOpen(false);
            setExtraDays("2");
          }}
          extraFields={
            <FormField
              id="extend-extra-days"
              label="Extra buffer days (1–7)"
              hint="Extends service_end_at and buffer_end_at with an append-only audit entry."
              required
            >
              <select
                id="extend-extra-days"
                className="ops-select"
                value={extraDays}
                onChange={(e) => setExtraDays(e.target.value)}
              >
                <option value="1">1 day</option>
                <option value="2">2 days</option>
                <option value="3">3 days</option>
                <option value="4">4 days</option>
                <option value="5">5 days</option>
                <option value="6">6 days</option>
                <option value="7">7 days</option>
              </select>
            </FormField>
          }
          onConfirm={async ({ reason }) => {
            const parsedDays = Math.max(1, Math.min(7, Number.parseInt(extraDays, 10) || 1));
            let serviceWindowId = serviceClock?.service_window_id || "";
            if (!serviceWindowId) {
              try {
                const assignRes = await apiClient.getAdminAssignments(campaign.id);
                const firstWithWindow = (assignRes.assignments || []).find(
                  (a) => typeof a.service_window_id === "string" && a.service_window_id.trim()
                );
                if (firstWithWindow && typeof firstWithWindow.service_window_id === "string") {
                  serviceWindowId = firstWithWindow.service_window_id;
                }
              } catch {
                // Backend may resolve active window from campaign_id directly
              }
            }
            await apiClient.adminAssignmentsAction(
              {
                action: "extend_service_window",
                campaign_id: campaign.id,
                service_window_id: serviceWindowId || undefined,
                extra_days: parsedDays,
                added_days: parsedDays,
                reason
              },
              getAdminStepUpToken() || undefined
            );
            setBanner({
              tone: "success",
              message: `Extended service window by ${parsedDays} buffer day${parsedDays === 1 ? "" : "s"}.`
            });
            invalidateCampaign();
          }}
        />

        {/* Audited Correct Package ID Modal */}
        <StepUpActionModal
          open={correctPackageModalOpen}
          title="Correct Package ID"
          description={`Updates the bound Android package ID from '${campaign.app_package}' before testing begins (0 verified opted-in testers, unstarted service clock).`}
          confirmLabel="Save Corrected Package ID"
          destructive
          reasonLabel="Correction reason"
          reasonPlaceholder="e.g. Developer entered typo in applicationId before Play setup review..."
          onClose={() => {
            setCorrectPackageModalOpen(false);
            setNewPackageId("");
          }}
          extraFields={
            <FormField
              id="correct-package-id"
              label="Corrected Android Package ID"
              hint="Must be a valid Android applicationId (e.g. com.company.myapp)."
              required
            >
              <input
                id="correct-package-id"
                type="text"
                className="ops-input gt-mono"
                value={newPackageId}
                onChange={(e) => setNewPackageId(e.target.value)}
                placeholder="com.company.myapp"
                required
              />
            </FormField>
          }
          onConfirm={async ({ reason }) => {
            const parsedPkg = androidPackageSchema.safeParse(newPackageId);
            if (!parsedPkg.success) {
              throw new Error(parsedPkg.error.issues[0]?.message || "Enter a valid Android package ID.");
            }
            if (parsedPkg.data === campaign.app_package) {
              throw new Error("Enter a different package ID than the current one.");
            }
            await apiClient.adminCorrectCampaignPackage(
              campaign.id,
              {
                new_app_package: parsedPkg.data,
                app_package: parsedPkg.data,
                reason
              },
              getAdminStepUpToken() || undefined
            );
            setBanner({
              tone: "success",
              message: `Package ID corrected to ${parsedPkg.data}.`
            });
            invalidateCampaign();
          }}
        />
      </div>
    </AdminShell>
  );
};
