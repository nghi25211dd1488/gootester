import React, { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw, UserPlus } from "lucide-react";
import {
  AdminShell,
  AlertBanner,
  Button,
  Card,
  DataTable,
  FormField,
  StatCard,
  StatusChip
} from "../../components";
import { apiClient } from "../../api/client";
import type { TesterRegistryProfile } from "../../api/types";
import { formatTimestampUtc } from "../../design/tokens";
import { useAuth } from "../../hooks/useAuth";
import {
  OpsErrorState,
  OpsLoadingState,
  OpsStepUpBar,
  StepUpActionModal,
  formatStatusLabel,
  getOpsStatusTone
} from "../../features/ops";
import "../../styles/wave2.css";

const REGION_PRESETS = ["US", "VN", "JP", "GB", "DE", "CA", "AU", "IN", "BR", "KR"] as const;
const ISO2_RE = /^[A-Z]{2}$/;

function parseIso2Regions(raw: string): { regions: string[]; invalid: string[] } {
  const parts = raw
    .split(/[,\s;]+/)
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean);
  const regions: string[] = [];
  const invalid: string[] = [];
  const seen = new Set<string>();
  for (const token of parts) {
    if (!ISO2_RE.test(token)) {
      invalid.push(token);
      continue;
    }
    if (!seen.has(token)) {
      seen.add(token);
      regions.push(token);
    }
  }
  return { regions, invalid };
}

export const AdminTestersPage: React.FC = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const [consentFilter, setConsentFilter] = useState("all");
  const [availabilityFilter, setAvailabilityFilter] = useState("all");
  const [searchText, setSearchText] = useState("");
  const [banner, setBanner] = useState<{ tone: "success" | "warning" | "error"; message: string } | null>(null);

  // Register new consented human tester modal
  const [createOpen, setCreateOpen] = useState(false);
  const [newAlias, setNewAlias] = useState("");
  const [newRef, setNewRef] = useState("");
  const [newMaxConcurrent, setNewMaxConcurrent] = useState("3");
  const [newRegionsInput, setNewRegionsInput] = useState("");
  const [newDeviceClass, setNewDeviceClass] = useState("");
  const [newAndroidVer, setNewAndroidVer] = useState("");
  const [newConsentChecked, setNewConsentChecked] = useState(false);

  const toggleRegionPreset = (code: string) => {
    const { regions } = parseIso2Regions(newRegionsInput);
    const exists = regions.includes(code);
    const next = exists ? regions.filter((r) => r !== code) : [...regions, code];
    setNewRegionsInput(next.join(", "));
  };

  // Assign / Withdraw modal target
  const [assignTarget, setAssignTarget] = useState<TesterRegistryProfile | null>(null);
  const [assignCampaignId, setAssignCampaignId] = useState("");
  const [withdrawTarget, setWithdrawTarget] = useState<TesterRegistryProfile | null>(null);

  const testersQuery = useQuery({
    queryKey: ["admin", user?.id, "testers"],
    queryFn: ({ signal }) => apiClient.getAdminTesters(signal),
    enabled: Boolean(user?.id),
    retry: 1
  });

  const filteredItems = useMemo(() => {
    const items = testersQuery.data?.items ?? [];
    const q = searchText.trim().toLowerCase();
    return items.filter((t) => {
      if (consentFilter !== "all" && t.consent_status !== consentFilter) return false;
      if (availabilityFilter !== "all" && t.availability_status !== availabilityFilter) return false;
      if (q && !t.display_alias.toLowerCase().includes(q) && !t.participant_ref.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [testersQuery.data?.items, consentFilter, availabilityFilter, searchText]);

  if (!user?.id || testersQuery.isLoading) {
    return (
      <AdminShell title="Tester Registry & Assignment" subtitle="Loading consented human tester roster...">
        <OpsLoadingState cards={4} lines={5} />
      </AdminShell>
    );
  }

  if (testersQuery.isError || !testersQuery.data) {
    return (
      <AdminShell title="Tester Registry & Assignment">
        <OpsErrorState error={testersQuery.error} onRetry={() => void testersQuery.refetch()} />
      </AdminShell>
    );
  }

  const summary = testersQuery.data.capacity_summary;

  return (
    <AdminShell
      title="Tester Registry & Assignment"
      subtitle={`Real consented human participants · Updated ${formatTimestampUtc(testersQuery.data.as_of)}`}
      actions={
        <div className="ops-toolbar-group">
          <Button variant="primary" size="sm" onClick={() => setCreateOpen(true)}>
            <UserPlus size={15} aria-hidden="true" />
            Register Consented Tester
          </Button>
          <Button variant="secondary" size="sm" onClick={() => void testersQuery.refetch()}>
            <RefreshCw size={15} aria-hidden="true" />
            Refresh
          </Button>
        </div>
      }
    >
      <div className="ops-page">
        <OpsStepUpBar />

        <AlertBanner
          tone="info"
          title="Human tester privacy & integrity policy (Gated Ops Scope)"
          message="Only real, distinct consented human participants may be registered or assigned. Identifiers are masked to pseudonyms; raw personal Google account emails and device serials are excluded. Assignments enforce server-side workload limits to prevent conflicts."
        />

        {banner ? (
          <AlertBanner tone={banner.tone} message={banner.message} onDismiss={() => setBanner(null)} />
        ) : null}

        <div className="gt-grid-4">
          <StatCard label="Total Profiles" value={summary["total"] ?? summary["total_registered"] ?? testersQuery.data.items.length} />
          <StatCard label="Consented Active" value={summary["consented"] ?? summary["consented_available"] ?? 0} tone="success" />
          <StatCard label="Available Capacity" value={summary["available"] ?? summary["consented_available"] ?? 0} tone="info" />
          <StatCard label="Withdrawn / Paused" value={summary["withdrawn"] ?? summary["withdrawn_consent"] ?? 0} tone="warning" />
        </div>

        <div className="ops-toolbar">
          <div className="ops-toolbar-group">
            <label htmlFor="testers-consent-filter" className="gt-small">
              Consent
            </label>
            <select
              id="testers-consent-filter"
              className="ops-select ops-select-compact"
              value={consentFilter}
              onChange={(e) => setConsentFilter(e.target.value)}
            >
              <option value="all">All consent states</option>
              <option value="consented">Consented</option>
              <option value="pending">Pending</option>
              <option value="withdrawn">Withdrawn</option>
            </select>

            <label htmlFor="testers-avail-filter" className="gt-small">
              Availability
            </label>
            <select
              id="testers-avail-filter"
              className="ops-select ops-select-compact"
              value={availabilityFilter}
              onChange={(e) => setAvailabilityFilter(e.target.value)}
            >
              <option value="all">All availability</option>
              <option value="available">Available</option>
              <option value="at_capacity">At capacity</option>
              <option value="paused">Paused</option>
              <option value="inactive">Inactive</option>
            </select>
          </div>

          <div className="ops-search-wrap">
            <label htmlFor="testers-search" className="gt-sr-only">
              Search tester alias or reference
            </label>
            <input
              id="testers-search"
              type="search"
              className="ops-input"
              placeholder="Search display alias or participant ref..."
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
            />
          </div>
        </div>

        <Card padding="sm">
          <DataTable
            caption="Consented human tester profiles and assignment capacity"
            rows={filteredItems}
            rowKey={(t) => t.id}
            emptyTitle="No consented testers match filters"
            emptyDescription="Register verified human participants with documented consent before assigning closed-testing workloads."
            columns={[
              {
                key: "alias",
                header: "Pseudonym & Ref",
                render: (t) => (
                  <div className="gt-stack-xs">
                    <strong>{t.display_alias}</strong>
                    <span className="gt-mono gt-small gt-muted">{t.participant_ref}</span>
                  </div>
                )
              },
              {
                key: "consent",
                header: "Consent",
                render: (t) => (
                  <div className="gt-stack-xs">
                    <StatusChip
                      status={t.consent_status}
                      label={formatStatusLabel(t.consent_status)}
                      tone={getOpsStatusTone(t.consent_status)}
                    />
                    <span className="gt-small gt-muted">{formatTimestampUtc(t.consent_recorded_at)}</span>
                  </div>
                )
              },
              {
                key: "availability",
                header: "Availability",
                render: (t) => (
                  <StatusChip
                    status={t.availability_status}
                    label={formatStatusLabel(t.availability_status)}
                    tone={getOpsStatusTone(t.availability_status)}
                  />
                )
              },
              {
                key: "workload",
                header: "Workload",
                render: (t) => (
                  <span className="gt-mono">
                    {t.active_assignments_count} / {t.max_concurrent_assignments}
                  </span>
                )
              },
              {
                key: "device",
                header: "Observed Environment",
                render: (t) => (
                  <div className="gt-stack-xs">
                    <span>
                      {t.device_class_label || "—"}
                      {t.android_version_observed
                        ? ` (${/^android/i.test(t.android_version_observed) ? t.android_version_observed : `Android ${t.android_version_observed}`})`
                        : ""}
                    </span>
                    {Array.isArray(t.regions) && t.regions.length > 0 ? (
                      <span className="gt-mono gt-small gt-muted">Regions: {t.regions.join(", ")}</span>
                    ) : null}
                  </div>
                )
              },
              {
                key: "actions",
                header: "Actions",
                render: (t) => {
                  const eligible =
                    t.consent_status === "consented" &&
                    t.availability_status === "available" &&
                    t.active_assignments_count < t.max_concurrent_assignments;
                  return (
                    <div className="ops-toolbar-group">
                      <Button variant="primary" size="sm" disabled={!eligible} onClick={() => setAssignTarget(t)}>
                        Assign
                      </Button>
                      <Button
                        variant="destructive"
                        size="sm"
                        disabled={t.consent_status === "withdrawn"}
                        onClick={() => setWithdrawTarget(t)}
                      >
                        Withdraw
                      </Button>
                    </div>
                  );
                }
              }
            ]}
          />
        </Card>

        {/* Register Consented Tester Modal */}
        <StepUpActionModal
          open={createOpen}
          title="Register Real Consented Human Tester"
          description="Only add distinct real individuals who have explicitly consented to participate in Google Play closed testing."
          confirmLabel="Register Profile"
          reasonLabel="Consent verification record"
          reasonPlaceholder="Reference the signed consent record or onboarding verification..."
          onClose={() => {
            setCreateOpen(false);
            setNewAlias("");
            setNewRef("");
            setNewRegionsInput("");
            setNewDeviceClass("");
            setNewAndroidVer("");
            setNewConsentChecked(false);
          }}
          extraFields={
            <div className="gt-stack-sm">
              <FormField id="tester-new-alias" label="Display alias (pseudonym)" required>
                <input
                  id="tester-new-alias"
                  type="text"
                  className="ops-input"
                  value={newAlias}
                  onChange={(e) => setNewAlias(e.target.value)}
                  placeholder="Indie Tester #18"
                  required
                />
              </FormField>
              <FormField id="tester-new-ref" label="Masked participant reference" required>
                <input
                  id="tester-new-ref"
                  type="text"
                  className="ops-input"
                  value={newRef}
                  onChange={(e) => setNewRef(e.target.value)}
                  placeholder="pt_human_018"
                  required
                />
              </FormField>
              <FormField
                id="tester-new-regions"
                label="Play Store Country / Regions (ISO-2)"
                hint="Required comma-separated 2-letter Play Store country codes (e.g. US, VN, JP, GB, DE). Never defaults silently."
                required
              >
                <input
                  id="tester-new-regions"
                  type="text"
                  className="ops-input gt-mono"
                  value={newRegionsInput}
                  onChange={(e) => setNewRegionsInput(e.target.value)}
                  placeholder="US, VN, JP, GB, DE"
                  required
                />
                <div className="gt-region-preset-row" role="group" aria-label="Quick Play Store country presets">
                  {REGION_PRESETS.map((code) => {
                    const active = parseIso2Regions(newRegionsInput).regions.includes(code);
                    return (
                      <button
                        key={code}
                        type="button"
                        className="gt-region-chip"
                        aria-pressed={active}
                        onClick={() => toggleRegionPreset(code)}
                      >
                        {code}
                      </button>
                    );
                  })}
                </div>
              </FormField>
              <div className="gt-grid-2">
                <FormField id="tester-new-max" label="Max concurrent campaigns" required>
                  <input
                    id="tester-new-max"
                    type="number"
                    min={1}
                    max={10}
                    className="ops-input"
                    value={newMaxConcurrent}
                    onChange={(e) => setNewMaxConcurrent(e.target.value)}
                    required
                  />
                </FormField>
                <FormField id="tester-new-android" label="Observed Android version">
                  <input
                    id="tester-new-android"
                    type="text"
                    className="ops-input"
                    value={newAndroidVer}
                    onChange={(e) => setNewAndroidVer(e.target.value)}
                    placeholder="14"
                  />
                </FormField>
              </div>
              <FormField id="tester-new-device" label="Device class (non-identifying)">
                <input
                  id="tester-new-device"
                  type="text"
                  className="ops-input"
                  value={newDeviceClass}
                  onChange={(e) => setNewDeviceClass(e.target.value)}
                  placeholder="Mid-range ARM64 handset"
                />
              </FormField>
              <label className="ops-checkbox-row">
                <input
                  type="checkbox"
                  checked={newConsentChecked}
                  onChange={(e) => setNewConsentChecked(e.target.checked)}
                  required
                />
                <span>Explicit human participation consent has been recorded and verified.</span>
              </label>
            </div>
          }
          onConfirm={async ({ reason }) => {
            if (!newConsentChecked) {
              throw new Error("Consent confirmation is required.");
            }
            const parsedRegions = parseIso2Regions(newRegionsInput);
            if (parsedRegions.invalid.length > 0) {
              throw new Error(
                `Invalid ISO-2 country code(s): ${parsedRegions.invalid.join(", ")}. Use 2-letter codes like US, VN, JP, GB, DE.`
              );
            }
            if (parsedRegions.regions.length === 0) {
              throw new Error("Enter at least one Play Store ISO-2 country/region code (e.g. US, VN, JP).");
            }
            await apiClient.adminTesterAction({
              action: "register",
              display_alias: newAlias.trim(),
              participant_ref: newRef.trim(),
              regions: parsedRegions.regions,
              max_concurrent_assignments: Number(newMaxConcurrent) || 3,
              device_class_label: newDeviceClass.trim() || undefined,
              android_version_observed: newAndroidVer.trim() || undefined,
              consent_status: "consented",
              reason
            });
            setBanner({
              tone: "success",
              message: `Consented tester profile '${newAlias.trim()}' registered (${parsedRegions.regions.join(", ")}).`
            });
            void queryClient.invalidateQueries({ queryKey: ["admin", user?.id, "testers"] });
          }}
        />

        {/* Assign Eligible Tester Modal */}
        <StepUpActionModal
          open={Boolean(assignTarget)}
          title={`Assign ${assignTarget?.display_alias ?? "Tester"} to Campaign`}
          description="Assigns this consented human participant to a campaign. Server enforces atomic capacity checks and prevents duplicate assignment."
          confirmLabel="Confirm Assignment"
          reasonLabel="Assignment note"
          reasonPlaceholder="e.g. Filling Standard plan cohort slot..."
          onClose={() => {
            setAssignTarget(null);
            setAssignCampaignId("");
          }}
          extraFields={
            <FormField id="assign-campaign-id" label="Target Campaign ID" required>
              <input
                id="assign-campaign-id"
                type="text"
                className="ops-input"
                value={assignCampaignId}
                onChange={(e) => setAssignCampaignId(e.target.value)}
                placeholder="camp_..."
                required
              />
            </FormField>
          }
          onConfirm={async ({ reason }) => {
            if (!assignTarget || !assignCampaignId.trim()) return;
            await apiClient.adminTesterAction({
              action: "assign",
              tester_id: assignTarget.id,
              campaign_id: assignCampaignId.trim(),
              reason
            });
            setBanner({
              tone: "success",
              message: `Assigned ${assignTarget.display_alias} to campaign ${assignCampaignId.trim()}.`
            });
            void queryClient.invalidateQueries({ queryKey: ["admin", user?.id, "testers"] });
          }}
        />

        {/* Withdraw Consent Modal */}
        <StepUpActionModal
          open={Boolean(withdrawTarget)}
          title={`Record Consent Withdrawal — ${withdrawTarget?.display_alias ?? ""}`}
          description="Marks consent as withdrawn and prevents any new campaign assignments. Historical evidence remains append-only."
          confirmLabel="Withdraw Consent"
          destructive
          reasonLabel="Withdrawal reason"
          reasonPlaceholder="e.g. Participant requested removal from testing pool..."
          onClose={() => setWithdrawTarget(null)}
          onConfirm={async ({ reason }) => {
            if (!withdrawTarget) return;
            await apiClient.adminTesterAction({
              action: "withdraw_consent",
              tester_id: withdrawTarget.id,
              reason
            });
            setBanner({
              tone: "warning",
              message: `Consent withdrawn for ${withdrawTarget.display_alias}; future assignments disabled.`
            });
            void queryClient.invalidateQueries({ queryKey: ["admin", user?.id, "testers"] });
          }}
        />
      </div>
    </AdminShell>
  );
};
