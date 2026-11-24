import React, { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, RefreshCw } from "lucide-react";
import {
  AdminShell,
  AlertBanner,
  Button,
  Card,
  DataTable,
  Drawer,
  FormField,
  StatCard,
  StatusChip
} from "../../components";
import { apiClient } from "../../api/client";
import type { RegisteredDevice } from "../../api/types";
import { formatMeasuredMetric, formatTimestampUtc } from "../../design/tokens";
import { useAuth } from "../../hooks/useAuth";
import {
  OpsErrorState,
  OpsLoadingState,
  OpsStepUpBar,
  StepUpActionModal,
  deriveHeartbeatFreshness,
  formatStatusLabel,
  getOpsStatusTone
} from "../../features/ops";

export const AdminDevicesPage: React.FC = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const [statusFilter, setStatusFilter] = useState("all");
  const [approvalFilter, setApprovalFilter] = useState("all");
  const [selectedDevice, setSelectedDevice] = useState<RegisteredDevice | null>(null);
  const [deviceAction, setDeviceAction] = useState<{
    device: RegisteredDevice;
    action: "approve" | "maintenance" | "activate" | "revoke";
  } | null>(null);
  const [registerOpen, setRegisterOpen] = useState(false);

  // Register device form state (secret is ephemeral in memory only and cleared after submit)
  const [newDeviceId, setNewDeviceId] = useState("");
  const [newDeviceLabel, setNewDeviceLabel] = useState("");
  const [newDeviceSecret, setNewDeviceSecret] = useState("");
  const [newDeviceApproved, setNewDeviceApproved] = useState(false);

  const [banner, setBanner] = useState<{ tone: "success" | "warning" | "error"; message: string } | null>(null);

  const overviewQuery = useQuery({
    queryKey: ["admin", user?.id, "overview", 50, 0],
    queryFn: ({ signal }) => apiClient.getAdminOverview({ limit: 50, offset: 0 }, signal),
    enabled: Boolean(user?.id),
    retry: 1
  });

  const devices = overviewQuery.data?.registered_devices ?? [];
  const qaRuns = overviewQuery.data?.qa_runs ?? [];

  const filteredDevices = useMemo(() => {
    return devices.filter((dev) => {
      if (statusFilter !== "all" && dev.status !== statusFilter) return false;
      const isApproved = Boolean(Number(dev.owner_approved));
      if (approvalFilter === "approved" && !isApproved) return false;
      if (approvalFilter === "unapproved" && isApproved) return false;
      return true;
    });
  }, [devices, statusFilter, approvalFilter]);

  if (!user?.id || overviewQuery.isLoading) {
    return (
      <AdminShell title="Registered Hardware Devices" subtitle="Loading enrolled QA fleet...">
        <OpsLoadingState cards={4} lines={5} />
      </AdminShell>
    );
  }

  if (overviewQuery.isError || !overviewQuery.data) {
    return (
      <AdminShell title="Registered Hardware Devices">
        <OpsErrorState error={overviewQuery.error} onRetry={() => void overviewQuery.refetch()} />
      </AdminShell>
    );
  }

  const freshCount = devices.filter(
    (d) => (d.heartbeat_freshness ?? deriveHeartbeatFreshness(d.last_heartbeat_at, d.status)) === "fresh"
  ).length;
  const staleOrOfflineCount = devices.length - freshCount;
  const approvedCount = devices.filter((d) => Boolean(Number(d.owner_approved)) && d.status === "active").length;

  const selectedDeviceRuns = selectedDevice
    ? qaRuns.filter((r) => r.device_id === selectedDevice.device_id).slice(0, 10)
    : [];

  return (
    <AdminShell
      title="Registered Hardware Devices"
      subtitle="Enrolled Android QA workers authenticated via per-device HMAC · Heartbeat freshness: Fresh <= 5m, Stale 5–30m, Offline > 30m"
      actions={
        <div className="ops-toolbar-group">
          <Link to="/admin/jobs" className="ops-inline-link">
            Job Lease Queue
          </Link>
          <Button variant="primary" size="sm" onClick={() => setRegisterOpen(true)}>
            <Plus size={15} aria-hidden="true" />
            Register Device
          </Button>
          <Button variant="secondary" size="sm" onClick={() => void overviewQuery.refetch()}>
            <RefreshCw size={15} aria-hidden="true" />
            Refresh
          </Button>
        </div>
      }
    >
      <div className="ops-page">
        <OpsStepUpBar serverStepUpVerified={overviewQuery.data.stepup_verified} />

        <AlertBanner
          tone="info"
          title="Observed hardware inventory only"
          message="Only actually registered devices with verified worker heartbeats are displayed (no predefined flagship templates). Hardware QA devices never substitute for real human closed testers, and arbitrary remote shell commands are disabled."
        />

        {banner ? (
          <AlertBanner tone={banner.tone} message={banner.message} onDismiss={() => setBanner(null)} />
        ) : null}

        <div className="gt-grid-4">
          <StatCard label="Enrolled Devices" value={devices.length} />
          <StatCard label="Heartbeat Fresh (<= 5m)" value={freshCount} tone="success" />
          <StatCard
            label="Stale / Offline / Unknown"
            value={staleOrOfflineCount}
            tone={staleOrOfflineCount > 0 ? "warning" : "neutral"}
          />
          <StatCard label="Owner Approved & Active" value={approvedCount} tone="info" />
        </div>

        <div className="ops-toolbar">
          <div className="ops-toolbar-group">
            <label htmlFor="devices-status-filter" className="gt-small">
              Status
            </label>
            <select
              id="devices-status-filter"
              className="ops-select ops-select-compact"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="all">All statuses</option>
              <option value="active">Active</option>
              <option value="maintenance">Maintenance</option>
              <option value="offline">Offline</option>
              <option value="revoked">Revoked</option>
            </select>

            <label htmlFor="devices-approval-filter" className="gt-small">
              Owner Approval
            </label>
            <select
              id="devices-approval-filter"
              className="ops-select ops-select-compact"
              value={approvalFilter}
              onChange={(e) => setApprovalFilter(e.target.value)}
            >
              <option value="all">All</option>
              <option value="approved">Owner approved</option>
              <option value="unapproved">Pending approval</option>
            </select>
          </div>
        </div>

        <Card padding="sm">
          <DataTable
            caption="Registered hardware QA devices"
            rows={filteredDevices}
            rowKey={(d) => d.device_id}
            emptyTitle="No registered hardware devices"
            emptyDescription="Enroll a verified physical Android QA worker with per-device HMAC credentials."
            columns={[
              {
                key: "device",
                header: "Device",
                render: (d) => (
                  <div className="gt-stack-xs">
                    <strong>{d.label || d.device_id}</strong>
                    <span className="gt-mono gt-small gt-muted">{d.device_id}</span>
                  </div>
                )
              },
              {
                key: "observed",
                header: "Observed Model & OS",
                render: (d) => (
                  <span>
                    {d.observed_model || "— / Not reported"}
                    {d.observed_android_ver ? ` · Android ${d.observed_android_ver}` : ""}
                  </span>
                )
              },
              {
                key: "heartbeat",
                header: "Heartbeat Health",
                render: (d) => {
                  const freshness = d.heartbeat_freshness ?? deriveHeartbeatFreshness(d.last_heartbeat_at, d.status);
                  return (
                    <div className="gt-stack-xs">
                      <StatusChip
                        status={freshness}
                        label={formatStatusLabel(freshness)}
                        tone={getOpsStatusTone(freshness)}
                      />
                      <span className="gt-small gt-muted">{formatTimestampUtc(d.last_heartbeat_at)}</span>
                    </div>
                  );
                }
              },
              {
                key: "approval",
                header: "Owner Approval",
                render: (d) => {
                  const approved = Boolean(Number(d.owner_approved));
                  return (
                    <StatusChip
                      status={approved ? "approved" : "pending"}
                      label={approved ? "Owner Approved" : "Not Approved"}
                      tone={approved ? "success" : "warning"}
                    />
                  );
                }
              },
              {
                key: "status",
                header: "Status",
                render: (d) => (
                  <StatusChip status={d.status} label={formatStatusLabel(d.status)} tone={getOpsStatusTone(d.status)} />
                )
              },
              {
                key: "job",
                header: "Current Job",
                render: (d) => <span className="gt-mono">{d.current_job_id || "Idle"}</span>
              },
              {
                key: "actions",
                header: "Actions",
                render: (d) => {
                  const approved = Boolean(Number(d.owner_approved));
                  return (
                    <div className="ops-toolbar-group">
                      <Button variant="secondary" size="sm" onClick={() => setSelectedDevice(d)}>
                        Inspect
                      </Button>
                      {!approved && d.status !== "revoked" ? (
                        <Button
                          variant="primary"
                          size="sm"
                          onClick={() => setDeviceAction({ device: d, action: "approve" })}
                        >
                          Approve
                        </Button>
                      ) : null}
                      {d.status === "active" ? (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => setDeviceAction({ device: d, action: "maintenance" })}
                        >
                          Maintenance
                        </Button>
                      ) : null}
                      {d.status !== "revoked" ? (
                        <Button
                          variant="destructive"
                          size="sm"
                          onClick={() => setDeviceAction({ device: d, action: "revoke" })}
                        >
                          Revoke
                        </Button>
                      ) : null}
                    </div>
                  );
                }
              }
            ]}
          />
        </Card>

        <Drawer open={Boolean(selectedDevice)} title="Device Fleet Detail" onClose={() => setSelectedDevice(null)}>
          {selectedDevice ? (
            <div className="gt-stack-md">
              <dl className="ops-kv-list">
                <dt>Device ID</dt>
                <dd className="gt-mono">{selectedDevice.device_id}</dd>
                <dt>Label</dt>
                <dd>{selectedDevice.label || "—"}</dd>
                <dt>Observed Model</dt>
                <dd>{selectedDevice.observed_model || "— / Not reported"}</dd>
                <dt>Observed Android</dt>
                <dd>{selectedDevice.observed_android_ver || "— / Not reported"}</dd>
                <dt>Owner Approved</dt>
                <dd>{Boolean(Number(selectedDevice.owner_approved)) ? "Yes" : "No"}</dd>
                <dt>Last Heartbeat</dt>
                <dd>{formatTimestampUtc(selectedDevice.last_heartbeat_at)}</dd>
                <dt>Enrolled At</dt>
                <dd>{formatTimestampUtc(selectedDevice.created_at)}</dd>
              </dl>

              <AlertBanner
                tone="info"
                message="Credentials are hashed server-side and never displayed. Remote arbitrary ADB/shell execution is permanently disabled."
              />

              <h3 className="gt-card-title">Recent QA Runs on This Device</h3>
              <DataTable
                caption="Recent runs on selected device"
                rows={selectedDeviceRuns}
                rowKey={(r) => r.id}
                emptyTitle="No QA runs recorded on this device"
                emptyDescription="Runs executed by this hardware worker appear here."
                columns={[
                  { key: "id", header: "Run", render: (r) => <span className="gt-mono">{r.id}</span> },
                  {
                    key: "outcome",
                    header: "Outcome",
                    render: (r) => (
                      <StatusChip status={r.outcome} label={formatStatusLabel(r.outcome)} tone={getOpsStatusTone(r.outcome)} />
                    )
                  },
                  { key: "ram", header: "RAM", render: (r) => formatMeasuredMetric(r.ram_pss_mb, r.ram_status, "MB") }
                ]}
              />
            </div>
          ) : null}
        </Drawer>

        {/* Approve / Maintenance / Revoke Modal */}
        <StepUpActionModal
          open={Boolean(deviceAction)}
          title={
            deviceAction?.action === "revoke"
              ? `Revoke Device ${deviceAction.device.device_id}`
              : deviceAction?.action === "approve"
                ? `Approve Device ${deviceAction.device.device_id}`
                : `Update Device ${deviceAction?.device.device_id ?? ""}`
          }
          description={
            deviceAction?.action === "revoke"
              ? "Permanently revokes worker HMAC credentials and blocks new job leases for this device."
              : "Updates device enrollment status with mandatory step-up verification and audit logging."
          }
          confirmLabel={
            deviceAction?.action === "revoke"
              ? "Revoke Device"
              : deviceAction?.action === "approve"
                ? "Approve Device"
                : "Confirm Update"
          }
          destructive={deviceAction?.action === "revoke"}
          reasonLabel="Operational reason"
          reasonPlaceholder="e.g. Verified physical lab hardware enrollment or decommissioned device..."
          onClose={() => setDeviceAction(null)}
          onConfirm={async ({ reason }) => {
            if (!deviceAction) return;
            await apiClient.adminDeviceAction({
              action: deviceAction.action,
              device_id: deviceAction.device.device_id,
              reason
            });
            setBanner({
              tone: "success",
              message: `Device ${deviceAction.device.device_id} updated (${deviceAction.action}).`
            });
            void queryClient.invalidateQueries({ queryKey: ["admin", user?.id, "overview"] });
          }}
        />

        {/* Register New Hardware Device Modal */}
        <StepUpActionModal
          open={registerOpen}
          title="Register Hardware QA Device"
          description="Enrolls a new worker device with a per-device HMAC secret hashed server-side. Never reuse shared secrets or commit real hardware serials."
          confirmLabel="Register Device"
          reasonLabel="Enrollment authorization note"
          reasonPlaceholder="e.g. Owner-authorized lab device enrollment..."
          onClose={() => {
            setRegisterOpen(false);
            setNewDeviceId("");
            setNewDeviceLabel("");
            setNewDeviceSecret("");
            setNewDeviceApproved(false);
          }}
          extraFields={
            <div className="gt-stack-sm">
              <FormField id="dev-reg-id" label="Synthetic Device ID" required>
                <input
                  id="dev-reg-id"
                  type="text"
                  className="ops-input"
                  value={newDeviceId}
                  onChange={(e) => setNewDeviceId(e.target.value)}
                  placeholder="dev_lab_005"
                  required
                />
              </FormField>
              <FormField id="dev-reg-label" label="Device Label" required>
                <input
                  id="dev-reg-label"
                  type="text"
                  className="ops-input"
                  value={newDeviceLabel}
                  onChange={(e) => setNewDeviceLabel(e.target.value)}
                  placeholder="Lab Handset #5"
                  required
                />
              </FormField>
              <FormField
                id="dev-reg-secret"
                label="Initial Per-Device HMAC Secret"
                hint="Transmitted once over TLS to be hashed server-side; never stored in browser storage."
                required
              >
                <input
                  id="dev-reg-secret"
                  type="password"
                  className="ops-input"
                  autoComplete="new-password"
                  value={newDeviceSecret}
                  onChange={(e) => setNewDeviceSecret(e.target.value)}
                  required
                />
              </FormField>
              <label className="ops-checkbox-row">
                <input
                  type="checkbox"
                  checked={newDeviceApproved}
                  onChange={(e) => setNewDeviceApproved(e.target.checked)}
                />
                <span>Owner has explicitly authorized this device for QA job leases.</span>
              </label>
            </div>
          }
          onConfirm={async ({ reason }) => {
            await apiClient.adminDeviceAction({
              action: "register",
              device_id: newDeviceId.trim(),
              label: newDeviceLabel.trim(),
              secret: newDeviceSecret,
              owner_approved: newDeviceApproved,
              reason
            });
            setNewDeviceSecret("");
            setBanner({
              tone: "success",
              message: `Registered device ${newDeviceId.trim()}.`
            });
            void queryClient.invalidateQueries({ queryKey: ["admin", user?.id, "overview"] });
          }}
        />
      </div>
    </AdminShell>
  );
};
