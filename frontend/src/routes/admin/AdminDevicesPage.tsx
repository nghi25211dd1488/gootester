import React, { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Play, Plus, Power, RefreshCw, Sliders } from "lucide-react";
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
import type { RegisteredDevice, V12cQaJob } from "../../api/types";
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

function formatNullableMeasurement(value: number | null | undefined, unit: string): string {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) {
    return "Not measured";
  }
  return `${value} ${unit}`.trim();
}

function formatCaseMetricsSummary(metrics: Record<string, unknown> | null): string {
  if (!metrics || typeof metrics !== "object") {
    return "RAM: Not measured · Crashes: Not measured · ANRs: Not measured";
  }
  const ram =
    typeof metrics.ram_pss_mb === "number" && Number.isFinite(metrics.ram_pss_mb)
      ? `${metrics.ram_pss_mb} MB`
      : "Not measured";
  const crashes =
    typeof metrics.crash_count === "number" && Number.isFinite(metrics.crash_count)
      ? String(metrics.crash_count)
      : "Not measured";
  const anrs =
    typeof metrics.anr_count === "number" && Number.isFinite(metrics.anr_count)
      ? String(metrics.anr_count)
      : "Not measured";
  return `RAM: ${ram} · Crashes: ${crashes} · ANRs: ${anrs}`;
}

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

  // V12-C Engine controls & modal state
  const [v12cLimitInput, setV12cLimitInput] = useState<string>("");
  const [v12cToggleTarget, setV12cToggleTarget] = useState<boolean | null>(null);
  const [v12cLimitModalOpen, setV12cLimitModalOpen] = useState(false);
  const [v12cJobAction, setV12cJobAction] = useState<{
    job: V12cQaJob;
    action: "pause" | "resume" | "cancel" | "retry_eligible";
  } | null>(null);
  const [dispatchOpen, setDispatchOpen] = useState(false);
  const [dispatchCampaignId, setDispatchCampaignId] = useState("");
  const [dispatchDeviceId, setDispatchDeviceId] = useState("");
  const [dispatchMode, setDispatchMode] = useState<"all_approved" | "explicit_list" | "single_identity">("all_approved");
  const [dispatchIdentitiesCsv, setDispatchIdentitiesCsv] = useState("");
  const [dispatchMaxLimit, setDispatchMaxLimit] = useState("20");
  const [dispatchAllowAnonSmoke, setDispatchAllowAnonSmoke] = useState(false);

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

  // Resilient secondary query for V12-C Sequential Hardware QA Engine overview
  const v12cQuery = useQuery({
    queryKey: ["admin", user?.id, "hardware-v12c", 25],
    queryFn: async ({ signal }) => {
      try {
        const res = await apiClient.getAdminV12cHardwareOverview({ limit: 25 }, signal);
        return res && res.ok ? res : null;
      } catch {
        return null;
      }
    },
    enabled: Boolean(user?.id),
    retry: false
  });

  const devices = overviewQuery.data?.registered_devices ?? [];
  const qaRuns = overviewQuery.data?.qa_runs ?? [];
  const campaigns = overviewQuery.data?.campaigns ?? [];
  const v12cData = v12cQuery.data ?? null;

  const effectiveLimitValue = v12cLimitInput || String(v12cData?.config.qa_max_identities_limit ?? 20);

  const invalidateDeviceQueries = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin", user?.id, "overview"] });
    void queryClient.invalidateQueries({ queryKey: ["admin", user?.id, "hardware-v12c"] });
  };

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
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              void overviewQuery.refetch();
              void v12cQuery.refetch();
            }}
          >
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

        {v12cData ? (
          <section className="gt-stack-md" aria-labelledby="v12c-hardware-engine-heading">
            <Card padding="md">
              <div className="gt-stack-md">
                <div className="gt-row-between">
                  <div className="gt-stack-xs">
                    <h2 id="v12c-hardware-engine-heading" className="gt-card-title">
                      V12-C Sequential Hardware QA Engine
                    </h2>
                    <p className="gt-small gt-muted">
                      Automated Device QA only · Never counts toward real human closed testers (
                      <code>counts_toward_human_testers: false</code>) · Opaque identity IDs only (zero emails or raw
                      serials).
                    </p>
                  </div>
                  <div className="ops-toolbar-group">
                    <StatusChip
                      status={v12cData.config.qa_v12c_engine_enabled ? "active" : "disabled"}
                      label={v12cData.config.qa_v12c_engine_enabled ? "V12-C Engine Enabled" : "V12-C Engine Disabled"}
                      tone={v12cData.config.qa_v12c_engine_enabled ? "success" : "warning"}
                    />
                    <Button
                      variant={v12cData.config.qa_v12c_engine_enabled ? "destructive" : "primary"}
                      size="sm"
                      onClick={() => setV12cToggleTarget(!v12cData.config.qa_v12c_engine_enabled)}
                    >
                      <Power size={15} aria-hidden="true" />
                      {v12cData.config.qa_v12c_engine_enabled ? "Disable Engine" : "Enable Engine"}
                    </Button>
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={!v12cData.config.qa_v12c_engine_enabled}
                      onClick={() => {
                        if (!dispatchCampaignId && campaigns.length > 0) {
                          const firstId = String(campaigns[0]?.id || "");
                          setDispatchCampaignId(firstId);
                        }
                        if (!dispatchDeviceId && v12cData.devices.length > 0) {
                          setDispatchDeviceId(v12cData.devices[0]?.device_id || "");
                        }
                        setDispatchMaxLimit(String(v12cData.config.qa_max_identities_limit));
                        setDispatchOpen(true);
                      }}
                    >
                      <Play size={15} aria-hidden="true" />
                      Dispatch V12-C Job
                    </Button>
                  </div>
                </div>

                <div className="ops-toolbar">
                  <div className="ops-toolbar-group">
                    <label htmlFor="v12c-max-identities-select" className="gt-small">
                      Max Identities Limit (1–{v12cData.config.hard_max_limit})
                    </label>
                    <select
                      id="v12c-max-identities-select"
                      className="ops-select ops-select-compact"
                      value={effectiveLimitValue}
                      onChange={(e) => setV12cLimitInput(e.target.value)}
                    >
                      {Array.from(
                        { length: v12cData.config.hard_max_limit - v12cData.config.min_limit + 1 },
                        (_, idx) => v12cData.config.min_limit + idx
                      ).map((num) => (
                        <option key={num} value={String(num)}>
                          {num}
                        </option>
                      ))}
                    </select>
                    <Button variant="secondary" size="sm" onClick={() => setV12cLimitModalOpen(true)}>
                      <Sliders size={14} aria-hidden="true" />
                      Update Limit
                    </Button>
                  </div>
                </div>

                <div className="gt-grid-4">
                  <StatCard label="V12-C Queued / Paused" value={`${v12cData.queue_summary.queued_count} / ${v12cData.queue_summary.paused_count}`} />
                  <StatCard label="Active Leased" value={v12cData.queue_summary.active_leased_count} tone="info" />
                  <StatCard label="Completed Jobs" value={v12cData.queue_summary.completed_count} tone="success" />
                  <StatCard
                    label="Blocked / Partial / Failed"
                    value={`${v12cData.queue_summary.blocked_count} / ${v12cData.queue_summary.partial_count} / ${v12cData.queue_summary.failed_count}`}
                    tone={v12cData.queue_summary.failed_count > 0 || v12cData.queue_summary.blocked_count > 0 ? "warning" : "neutral"}
                  />
                </div>
              </div>
            </Card>

            {v12cData.v12d_engine ? (
              <Card padding="md">
                <div className="gt-stack-md" aria-labelledby="v12d-engine-heading">
                  <div className="gt-row-between">
                    <div className="gt-stack-xs">
                      <h3 id="v12d-engine-heading" className="gt-card-title">
                        V12-D High-Throughput Single-Device Engine ({v12cData.v12d_engine.target_device})
                      </h3>
                      <p className="gt-small gt-muted">
                        3-Lane WFQ Scheduler (50% / 35% / 15%) · Express Preemption Yield · 15-App Hybrid Hot-Cache ·
                        Flexible 1 / 3 / 5 / 20 Account Rotation · Cloudflare R2 Offload (C-025 isolated).
                      </p>
                    </div>
                    <div className="ops-toolbar-group">
                      <StatusChip
                        status="active"
                        label={v12cData.v12d_engine.capacity_estimate.daily_standard_range}
                        tone="success"
                      />
                      <StatusChip
                        status={v12cData.v12d_engine.r2_offload.r2_binding_configured ? "r2_live" : "r2_fallback"}
                        label={
                          v12cData.v12d_engine.r2_offload.r2_binding_configured
                            ? "R2 Offload Active"
                            : "R2 Local Fallback"
                        }
                        tone={v12cData.v12d_engine.r2_offload.r2_binding_configured ? "info" : "neutral"}
                      />
                    </div>
                  </div>

                  <div className="gt-grid-4">
                    <StatCard
                      label="L0 Express (50% · 1 acct)"
                      value={`${v12cData.v12d_engine.three_lane_queues.L0_express.queued} queued / ${v12cData.v12d_engine.three_lane_queues.L0_express.active} active`}
                      tone="info"
                    />
                    <StatCard
                      label="L1 Standard (35% · 3 accounts)"
                      value={`${v12cData.v12d_engine.three_lane_queues.L1_standard.queued} queued / ${v12cData.v12d_engine.three_lane_queues.L1_standard.active} active`}
                      tone="success"
                    />
                    <StatCard
                      label="L2 Deep (15% · 20 accounts)"
                      value={`${v12cData.v12d_engine.three_lane_queues.L2_deep.queued} queued / ${v12cData.v12d_engine.three_lane_queues.L2_deep.active} active`}
                    />
                    <StatCard
                      label="Quantitative RAM Budget"
                      value={`3,474 MB · max_cached_processes = ${v12cData.v12d_engine.ram_budget.max_cached_processes}`}
                      tone="info"
                    />
                  </div>

                  <div className="gt-grid-3">
                    <div className="gt-stack-xs">
                      <strong>15-App Hybrid Hot-Cache &amp; Protected Guard</strong>
                      <p className="gt-small gt-muted">
                        Cached patrol apps:{" "}
                        <span className="gt-mono">
                          {v12cData.v12d_engine.hot_cache.active_cached_count} /{" "}
                          {v12cData.v12d_engine.hot_cache.max_hot_cache_apps}
                        </span>{" "}
                        · Storage floor:{" "}
                        <span className="gt-mono">
                          {v12cData.v12d_engine.hot_cache.min_free_data_storage_mb} MB
                        </span>{" "}
                        · Hits: <span className="gt-mono">{v12cData.v12d_engine.hot_cache.total_cache_hits}</span>
                      </p>
                      <p className="gt-small gt-muted">
                        <code>PROTECTED_RESIDENT_PACKAGES</code>:{" "}
                        <span className="gt-mono">
                          {v12cData.v12d_engine.hot_cache.protected_resident_packages.slice(0, 6).join(", ")}
                        </span>
                      </p>
                    </div>

                    <div className="gt-stack-xs">
                      <strong>Account Rotation Pool ({v12cData.v12d_engine.account_pool.vault_encryption})</strong>
                      <p className="gt-small gt-muted">
                        Profiles:{" "}
                        <span className="gt-mono">
                          {v12cData.v12d_engine.rotation_profiles.valid_counts.join(" / ")}
                        </span>{" "}
                        · Available:{" "}
                        <span className="gt-mono">{v12cData.v12d_engine.account_pool.available}</span> · Leased:{" "}
                        <span className="gt-mono">{v12cData.v12d_engine.account_pool.leased}</span> · Cooldown:{" "}
                        <span className="gt-mono">{v12cData.v12d_engine.account_pool.cooldown}</span> · Quarantined:{" "}
                        <span className="gt-mono">{v12cData.v12d_engine.account_pool.quarantined}</span>
                      </p>
                      <p className="gt-small gt-muted">
                        RAM Floor: <span className="gt-mono">&gt;= {v12cData.v12d_engine.ram_budget.min_mem_available_mb} MB</span>{" "}
                        · Target Headroom:{" "}
                        <span className="gt-mono">{v12cData.v12d_engine.ram_budget.target_mem_available_mb} MB</span> ·
                        AUT Ceiling: <span className="gt-mono">{v12cData.v12d_engine.ram_budget.max_aut_large_heap_pss_mb} MB</span>
                      </p>
                    </div>

                    <div className="gt-stack-xs">
                      <strong>Cloudflare R2 Storage Offload</strong>
                      <p className="gt-small gt-muted">
                        R2 Evidence Artifacts:{" "}
                        <span className="gt-mono">{v12cData.v12d_engine.r2_offload.r2_artifact_count}</span> (
                        <span className="gt-mono">
                          {Math.round(v12cData.v12d_engine.r2_offload.r2_artifact_bytes / 1024)} KiB
                        </span>
                        ) · Local Refs:{" "}
                        <span className="gt-mono">{v12cData.v12d_engine.r2_offload.local_ref_artifact_count}</span>
                      </p>
                      <p className="gt-small gt-muted">
                        Verified R2 APK Releases:{" "}
                        <span className="gt-mono">{v12cData.v12d_engine.r2_offload.r2_verified_apk_releases}</span> ·
                        Mode: <span className="gt-mono">{v12cData.v12d_engine.r2_offload.bucket_mode}</span>
                      </p>
                    </div>
                  </div>
                </div>
              </Card>
            ) : null}

            <Card padding="sm">
              <div className="gt-stack-sm">
                <h3 className="gt-card-title">Latest Physical Device Health Telemetry</h3>
                <DataTable
                  caption="V12-C physical device health telemetry"
                  rows={v12cData.devices}
                  rowKey={(d) => d.device_id}
                  emptyTitle="No V12-C device telemetry yet"
                  emptyDescription="Signed device heartbeats populate battery, thermal, storage, and connectivity metrics here."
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
                      key: "connection",
                      header: "Connection",
                      render: (d) => (
                        <StatusChip
                          status={d.health.connection_state}
                          label={formatStatusLabel(d.health.connection_state)}
                          tone={d.health.connection_state === "ready" ? "success" : "warning"}
                        />
                      )
                    },
                    {
                      key: "battery",
                      header: "Battery",
                      render: (d) => formatNullableMeasurement(d.health.battery_pct, "%")
                    },
                    {
                      key: "thermal",
                      header: "Thermal",
                      render: (d) => formatNullableMeasurement(d.health.thermal_c, "°C")
                    },
                    {
                      key: "storage",
                      header: "Free Storage",
                      render: (d) => formatNullableMeasurement(d.health.free_storage_mb, "MB")
                    },
                    {
                      key: "connectivity",
                      header: "Connectivity",
                      render: (d) => d.health.connectivity || "Not measured"
                    },
                    {
                      key: "halt",
                      header: "Unsafe Halt",
                      render: (d) =>
                        d.health.unsafe_halt_reason ? (
                          <StatusChip status="halt" label={d.health.unsafe_halt_reason} tone="danger" />
                        ) : (
                          <span className="gt-small gt-muted">None</span>
                        )
                    },
                    {
                      key: "identities",
                      header: "Approved Identities",
                      render: (d) => (
                        <span className="gt-small">
                          {d.identity_inventory.enabled} enabled · {d.identity_inventory.disabled} disabled ·{" "}
                          {d.identity_inventory.revoked} revoked
                        </span>
                      )
                    }
                  ]}
                />
              </div>
            </Card>

            <Card padding="sm">
              <div className="gt-stack-sm">
                <h3 className="gt-card-title">Approved Opaque QA Identities ({v12cData.approved_identities.length})</h3>
                <DataTable
                  caption="Approved opaque QA identities"
                  rows={v12cData.approved_identities}
                  rowKey={(i) => i.id}
                  emptyTitle="No approved opaque QA identities"
                  emptyDescription="Register operator-approved opaque IDs (never email addresses or credentials)."
                  columns={[
                    { key: "opaque_id", header: "Opaque ID", render: (i) => <span className="gt-mono">{i.opaque_id}</span> },
                    { key: "label", header: "Display Label", render: (i) => i.display_label },
                    { key: "device", header: "Device", render: (i) => <span className="gt-mono">{i.device_id}</span> },
                    {
                      key: "status",
                      header: "Status",
                      render: (i) => (
                        <StatusChip
                          status={i.status}
                          label={formatStatusLabel(i.status)}
                          tone={i.status === "enabled" ? "success" : "warning"}
                        />
                      )
                    }
                  ]}
                />
              </div>
            </Card>

            <Card padding="sm">
              <div className="gt-stack-sm">
                <h3 className="gt-card-title">V12-C Sequential QA Jobs ({v12cData.jobs.length})</h3>
                <DataTable
                  caption="V12-C sequential hardware QA jobs"
                  rows={v12cData.jobs}
                  rowKey={(j) => j.job_id}
                  emptyTitle="No V12-C QA jobs yet"
                  emptyDescription="Dispatch a sequential multi-identity job when an approved hardware unit is online."
                  columns={[
                    {
                      key: "job",
                      header: "Job",
                      render: (j) => (
                        <div className="gt-stack-xs">
                          <span className="gt-mono">{j.job_id}</span>
                          <span className="gt-small gt-muted">{j.app_package}</span>
                        </div>
                      )
                    },
                    {
                      key: "mode",
                      header: "Scope & Fence",
                      render: (j) => (
                        <span className="gt-small">
                          {j.selection_mode || "legacy"} · fence #{j.fencing_token}
                        </span>
                      )
                    },
                    {
                      key: "status",
                      header: "Status / Outcome",
                      render: (j) => (
                        <div className="gt-stack-xs">
                          <StatusChip
                            status={j.paused_at ? "paused" : j.status}
                            label={j.paused_at ? "Paused" : formatStatusLabel(j.status)}
                            tone={getOpsStatusTone(j.paused_at ? "paused" : j.status)}
                          />
                          {j.aggregate_outcome ? (
                            <span className="gt-small gt-muted">Outcome: {j.aggregate_outcome}</span>
                          ) : null}
                        </div>
                      )
                    },
                    {
                      key: "counts",
                      header: "Identity Progress",
                      render: (j) => {
                        const totalPlanned =
                          j.identity_counts.requested ?? j.identity_counts.planned ?? j.requested_identities.length;
                        const anonCount = Number(j.identity_counts.anonymous_smoke || 0);
                        return (
                          <span className="gt-small">
                            {j.identity_counts.completed}/{totalPlanned} verified · {j.identity_counts.blocked} blocked ·{" "}
                            {j.identity_counts.failed} failed
                            {anonCount > 0 ? ` · ${anonCount} anon smoke` : ""}
                          </span>
                        );
                      }
                    },
                    {
                      key: "actions",
                      header: "Controls",
                      render: (j) => (
                        <div className="ops-toolbar-group">
                          {j.status === "queued" && !j.paused_at ? (
                            <Button variant="secondary" size="sm" onClick={() => setV12cJobAction({ job: j, action: "pause" })}>
                              Pause
                            </Button>
                          ) : null}
                          {j.status === "queued" && j.paused_at ? (
                            <Button variant="primary" size="sm" onClick={() => setV12cJobAction({ job: j, action: "resume" })}>
                              Resume
                            </Button>
                          ) : null}
                          {["queued", "leased", "running"].includes(j.status) ? (
                            <Button
                              variant="destructive"
                              size="sm"
                              onClick={() => setV12cJobAction({ job: j, action: "cancel" })}
                            >
                              Cancel
                            </Button>
                          ) : null}
                        </div>
                      )
                    }
                  ]}
                />
              </div>
            </Card>

            <Card padding="sm">
              <div className="gt-stack-sm">
                <h3 className="gt-card-title">Latest Attempt Identities ({v12cData.attempt_identities.length})</h3>
                <DataTable
                  caption="V12-C per-identity execution checkpoints"
                  rows={v12cData.attempt_identities.slice(0, 25)}
                  rowKey={(a) => a.id}
                  emptyTitle="No identity checkpoints recorded yet"
                  emptyDescription="Sequential identity progress checkpoints appear here."
                  columns={[
                    { key: "job", header: "Job / Seq", render: (a) => <span className="gt-mono">{a.job_id} #{a.sequence_no}</span> },
                    { key: "opaque", header: "Opaque ID", render: (a) => <span className="gt-mono">{a.opaque_id}</span> },
                    {
                      key: "state",
                      header: "State",
                      render: (a) => (
                        <StatusChip
                          status={a.lifecycle_state}
                          label={formatStatusLabel(a.lifecycle_state)}
                          tone={a.lifecycle_state === "completed" ? "success" : a.lifecycle_state === "blocked" || a.lifecycle_state === "failed" ? "warning" : "neutral"}
                        />
                      )
                    },
                    {
                      key: "verified",
                      header: "Session",
                      render: (a) =>
                        a.session_verified ? "Verified" : a.anonymous_smoke ? "Anonymous smoke" : "Unverified"
                    },
                    {
                      key: "reason",
                      header: "Detail",
                      render: (a) => a.block_or_fail_reason || "—"
                    }
                  ]}
                />
              </div>
            </Card>

            <Card padding="sm">
              <div className="gt-stack-sm">
                <h3 className="gt-card-title">Latest Case Results ({v12cData.case_results.length})</h3>
                <DataTable
                  caption="V12-C deterministic case results"
                  rows={v12cData.case_results.slice(0, 25)}
                  rowKey={(c) => c.id}
                  emptyTitle="No case results recorded yet"
                  emptyDescription="Real measured RAM, crash, and ANR case results appear here."
                  columns={[
                    { key: "case", header: "Case / Identity", render: (c) => <span className="gt-mono">{c.case_id} ({c.opaque_id})</span> },
                    {
                      key: "outcome",
                      header: "Outcome",
                      render: (c) => (
                        <StatusChip
                          status={c.outcome}
                          label={formatStatusLabel(c.outcome)}
                          tone={c.outcome === "passed" ? "success" : "warning"}
                        />
                      )
                    },
                    {
                      key: "metrics",
                      header: "Measured Metrics",
                      render: (c) => <span className="gt-small">{formatCaseMetricsSummary(c.metrics)}</span>
                    },
                    {
                      key: "duration",
                      header: "Duration",
                      render: (c) => formatNullableMeasurement(c.duration_ms, "ms")
                    }
                  ]}
                />
              </div>
            </Card>

            <Card padding="sm">
              <div className="gt-stack-sm">
                <h3 className="gt-card-title">Evidence Artifacts &amp; SHA-256 Verification ({v12cData.evidence_artifacts.length})</h3>
                <DataTable
                  caption="V12-C redacted evidence artifacts"
                  rows={v12cData.evidence_artifacts.slice(0, 25)}
                  rowKey={(a) => a.id}
                  emptyTitle="No V12-C evidence artifacts yet"
                  emptyDescription="SHA-256 verified redacted artifacts appear here."
                  columns={[
                    { key: "kind", header: "Artifact", render: (a) => <span className="gt-mono">{a.kind} ({a.opaque_id || "run"})</span> },
                    {
                      key: "status",
                      header: "Integrity",
                      render: (a) => {
                        const shaVerified =
                          a.artifact_status === "present" &&
                          Boolean(a.sha256) &&
                          (!a.expected_sha256 || a.sha256 === a.expected_sha256);
                        return (
                          <StatusChip
                            status={shaVerified ? "verified" : a.artifact_status}
                            label={shaVerified ? "SHA-256 Verified" : formatStatusLabel(a.artifact_status)}
                            tone={shaVerified ? "success" : "warning"}
                          />
                        );
                      }
                    },
                    {
                      key: "redacted",
                      header: "Redacted",
                      render: (a) => (a.redacted ? "Yes" : "No")
                    },
                    {
                      key: "sha",
                      header: "SHA-256 Prefix",
                      render: (a) => <span className="gt-mono">{a.sha256 ? `${a.sha256.slice(0, 16)}…` : "Not measured"}</span>
                    }
                  ]}
                />
              </div>
            </Card>
          </section>
        ) : null}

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
            invalidateDeviceQueries();
          }}
        />

        {/* V12-C Engine Flag Toggle Modal */}
        <StepUpActionModal
          open={v12cToggleTarget !== null}
          title={v12cToggleTarget ? "Enable V12-C Hardware QA Engine" : "Disable V12-C Hardware QA Engine"}
          description={
            v12cToggleTarget
              ? "Re-enables sequential V12-C job dispatch for approved hardware units."
              : "Halts new V12-C dispatch and safely cancels active leases while preserving 100% of completed runs and artifacts."
          }
          confirmLabel={v12cToggleTarget ? "Enable V12-C Engine" : "Disable V12-C Engine"}
          destructive={v12cToggleTarget === false}
          reasonLabel="Operational toggle reason"
          reasonPlaceholder="e.g. Scheduled hardware maintenance or re-enabling after calibration..."
          onClose={() => setV12cToggleTarget(null)}
          onConfirm={async ({ reason }) => {
            if (v12cToggleTarget === null) return;
            await apiClient.toggleV12cEngine({ enabled: v12cToggleTarget, reason });
            setBanner({
              tone: "success",
              message: `V12-C Hardware QA Engine ${v12cToggleTarget ? "enabled" : "disabled"}.`
            });
            invalidateDeviceQueries();
          }}
        />

        {/* V12-C Max Identities Limit Update Modal */}
        <StepUpActionModal
          open={v12cLimitModalOpen}
          title="Update V12-C Max Identities Limit"
          description={`Sets operator-configured qa_max_identities_limit to ${effectiveLimitValue} (range 1..20).`}
          confirmLabel="Save Limit"
          reasonLabel="Configuration change reason"
          reasonPlaceholder="e.g. Adjusting sequential identity ceiling for P780 lab run..."
          onClose={() => setV12cLimitModalOpen(false)}
          onConfirm={async ({ reason }) => {
            const parsed = Number.parseInt(effectiveLimitValue, 10);
            await apiClient.updateV12cConfig({ qa_max_identities_limit: parsed, reason });
            setBanner({
              tone: "success",
              message: `Updated V12-C max identities limit to ${parsed}.`
            });
            invalidateDeviceQueries();
          }}
        />

        {/* V12-C Job Action Modal (Pause / Resume / Cancel / Retry) */}
        <StepUpActionModal
          open={Boolean(v12cJobAction)}
          title={v12cJobAction ? `${formatStatusLabel(v12cJobAction.action)} V12-C Job ${v12cJobAction.job.job_id}` : ""}
          description="Applies audited V12-C job control while preserving monotonic fencing and all completed checkpoints."
          confirmLabel={v12cJobAction ? `Confirm ${formatStatusLabel(v12cJobAction.action)}` : "Confirm"}
          destructive={v12cJobAction?.action === "cancel"}
          reasonLabel="Job control reason"
          reasonPlaceholder="e.g. Pausing queue during USB inspection..."
          onClose={() => setV12cJobAction(null)}
          onConfirm={async ({ reason }) => {
            if (!v12cJobAction) return;
            await apiClient.actionV12cQaJob(v12cJobAction.job.job_id, {
              action: v12cJobAction.action,
              reason
            });
            setBanner({
              tone: "success",
              message: `V12-C job ${v12cJobAction.job.job_id} updated (${v12cJobAction.action}).`
            });
            invalidateDeviceQueries();
          }}
        />

        {/* V12-C Dispatch Sequential QA Job Modal */}
        <StepUpActionModal
          open={dispatchOpen}
          title="Dispatch V12-C Sequential QA Job"
          description="Enqueues a sequential hardware QA job against approved opaque identities. Does not count toward human closed testers."
          confirmLabel="Dispatch V12-C Job"
          requireReason={false}
          onClose={() => setDispatchOpen(false)}
          extraFields={
            <div className="gt-stack-sm">
              <FormField id="v12c-dispatch-campaign" label="Campaign ID" required>
                <input
                  id="v12c-dispatch-campaign"
                  type="text"
                  className="ops-input"
                  value={dispatchCampaignId}
                  onChange={(e) => setDispatchCampaignId(e.target.value)}
                  placeholder="camp_demo_01"
                  required
                />
              </FormField>
              <FormField id="v12c-dispatch-device" label="Target Device ID (optional)">
                <input
                  id="v12c-dispatch-device"
                  type="text"
                  className="ops-input"
                  value={dispatchDeviceId}
                  onChange={(e) => setDispatchDeviceId(e.target.value)}
                  placeholder="dev_tinno_p780_01"
                />
              </FormField>
              <FormField id="v12c-dispatch-mode" label="Identity Selection Mode" required>
                <select
                  id="v12c-dispatch-mode"
                  className="ops-select"
                  value={dispatchMode}
                  onChange={(e) =>
                    setDispatchMode(e.target.value as "all_approved" | "explicit_list" | "single_identity")
                  }
                >
                  <option value="all_approved">All approved opaque identities</option>
                  <option value="explicit_list">Explicit list (comma-separated opaque IDs)</option>
                  <option value="single_identity">Single opaque identity</option>
                </select>
              </FormField>
              {dispatchMode !== "all_approved" ? (
                <FormField id="v12c-dispatch-identities" label="Requested Opaque IDs" required>
                  <input
                    id="v12c-dispatch-identities"
                    type="text"
                    className="ops-input"
                    value={dispatchIdentitiesCsv}
                    onChange={(e) => setDispatchIdentitiesCsv(e.target.value)}
                    placeholder="qa_acct_01, qa_acct_02"
                    required
                  />
                </FormField>
              ) : null}
              <FormField id="v12c-dispatch-limit" label="Max Identities Limit (1–20)">
                <input
                  id="v12c-dispatch-limit"
                  type="number"
                  min={1}
                  max={20}
                  className="ops-input"
                  value={dispatchMaxLimit}
                  onChange={(e) => setDispatchMaxLimit(e.target.value)}
                />
              </FormField>
              <label className="ops-checkbox-row">
                <input
                  type="checkbox"
                  checked={dispatchAllowAnonSmoke}
                  onChange={(e) => setDispatchAllowAnonSmoke(e.target.checked)}
                />
                <span>Allow anonymous smoke run when app identity verification is unavailable.</span>
              </label>
            </div>
          }
          onConfirm={async () => {
            const parsedLimit = Number.parseInt(dispatchMaxLimit, 10);
            const requestedList = dispatchIdentitiesCsv
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean);
            const res = await apiClient.createV12cQaJob({
              campaign_id: dispatchCampaignId.trim(),
              device_id: dispatchDeviceId.trim() || undefined,
              selection_mode: dispatchMode,
              requested_identities: dispatchMode === "all_approved" ? undefined : requestedList,
              max_identities_limit: Number.isFinite(parsedLimit) ? parsedLimit : undefined,
              allow_anonymous_smoke: dispatchAllowAnonSmoke
            });
            setBanner({
              tone: "success",
              message: `Dispatched V12-C job ${res.job.job_id} (${res.job.status}).`
            });
            invalidateDeviceQueries();
          }}
        />
      </div>
    </AdminShell>
  );
};
