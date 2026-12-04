import React, { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Columns2, Image as ImageIcon, KeyRound, Plus, Trash2 } from "lucide-react";
import { Alert, Button, Card, Modal, Skeleton, StatusBadge } from "../../components/Primitives";
import { consoleApi, createTrackedObjectUrl, revokeTrackedObjectUrl } from "../../lib/api";
import { formatDate, formatDateTime } from "../../lib/format";
import type { CampaignArtifactItem, CampaignDetailResponse, TesterFeedbackItem } from "../../lib/types";
import { fetchWithConcurrency, plainEnrollmentStatus } from "./campaignHelpers";

export interface CampaignQaTabProps {
  campaignId: string;
  detail: CampaignDetailResponse;
  feedbackItems: TesterFeedbackItem[];
  fbFilter: "all" | "open" | "resolved";
  onFbFilterChange: (next: "all" | "open" | "resolved") => void;
  fbNotes: Record<string, string>;
  onFbNoteChange: (id: string, note: string) => void;
  fbBusyId: string | null;
  fbErr: string | null;
  onDismissFbErr: () => void;
  onFeedbackUpdate: (id: string, status: "acknowledged" | "resolved") => void;
}

type CohortFilter = "all" | "verified" | "assigned" | "dropped";

const ScreenshotsGallery: React.FC<{ campaignId: string }> = ({ campaignId }) => {
  const artifactsQuery = useQuery({
    queryKey: ["console", "artifacts", campaignId],
    queryFn: ({ signal }) => consoleApi.getArtifacts(campaignId, "screenshot", signal)
  });

  const screenshots = useMemo(() => {
    const items = artifactsQuery.data?.artifacts ?? [];
    return items.filter(
      (a) => a.content_type?.startsWith("image/") || a.kind?.toLowerCase().includes("screenshot")
    );
  }, [artifactsQuery.data?.artifacts]);

  const [blobUrls, setBlobUrls] = useState<Record<string, string>>({});
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);
  const [compareMode, setCompareMode] = useState(false);
  const [compareIdx, setCompareIdx] = useState<number>(1);
  const blobUrlsRef = useRef<Record<string, string>>({});

  useEffect(() => {
    if (screenshots.length === 0) return;
    let cancelled = false;
    const controller = new AbortController();

    const loadAll = async () => {
      const pending = screenshots.slice(0, 16).filter((item) => !blobUrlsRef.current[item.id]);
      await fetchWithConcurrency(
        pending,
        async (item) => {
          const blob = await consoleApi.fetchArtifactBlob(item.id, controller.signal);
          if (cancelled) return;
          const url = createTrackedObjectUrl(blob);
          blobUrlsRef.current[item.id] = url;
          setBlobUrls((prev) => ({ ...prev, [item.id]: url }));
        },
        4
      );
    };
    void loadAll();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [screenshots]);

  useEffect(() => {
    return () => {
      for (const url of Object.values(blobUrlsRef.current)) {
        revokeTrackedObjectUrl(url);
      }
      blobUrlsRef.current = {};
    };
  }, []);

  useEffect(() => {
    if (lightboxIdx === null || screenshots.length === 0) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "ArrowRight") {
        setLightboxIdx((i) => (i === null ? null : (i + 1) % screenshots.length));
      } else if (ev.key === "ArrowLeft") {
        setLightboxIdx((i) => (i === null ? null : (i - 1 + screenshots.length) % screenshots.length));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lightboxIdx, screenshots.length]);

  if (artifactsQuery.isLoading) {
    return (
      <div className="c-gallery">
        <Skeleton variant="card" />
        <Skeleton variant="card" />
      </div>
    );
  }

  if (screenshots.length === 0) {
    return (
      <p className="c-muted">
        No device screenshots captured yet. Upload an APK build in Play Setup to run automated visual checks.
      </p>
    );
  }

  const activeItem: CampaignArtifactItem | null =
    lightboxIdx !== null ? (screenshots[lightboxIdx] ?? null) : null;
  const safeCompareIdx = compareIdx % Math.max(1, screenshots.length);
  const compareItem: CampaignArtifactItem | null =
    compareMode && screenshots.length > 1 ? (screenshots[safeCompareIdx] ?? null) : null;

  return (
    <>
      <div className="c-gallery">
        {screenshots.map((item, idx) => {
          const url = blobUrls[item.id];
          return (
            <button
              key={item.id}
              type="button"
              className="c-shot-card"
              onClick={() => {
                setLightboxIdx(idx);
                setCompareIdx((idx + 1) % Math.max(1, screenshots.length));
              }}
              aria-label={`View screenshot ${idx + 1}${item.observed_version_name ? ` (v${item.observed_version_name})` : ""}`}
            >
              {url ? (
                <img
                  src={url}
                  alt={`Automated device check screenshot ${idx + 1}`}
                  className="c-shot-thumb"
                  loading="lazy"
                />
              ) : (
                <div className="c-shot-thumb" aria-hidden="true" />
              )}
              <div className="c-shot-caption">
                {item.case_id ? <span className="c-shot-case-badge">{item.case_id}</span> : null}
                <div>{item.observed_version_name ? `v${item.observed_version_name}` : "Device Check"}</div>
                <div className="c-subtle">{formatDateTime(item.created_at)}</div>
              </div>
            </button>
          );
        })}
      </div>

      <Modal
        open={lightboxIdx !== null && Boolean(activeItem)}
        onClose={() => {
          setLightboxIdx(null);
          setCompareMode(false);
        }}
        title={
          activeItem
            ? `Screenshot ${(lightboxIdx ?? 0) + 1} of ${screenshots.length}${activeItem.observed_version_name ? ` · v${activeItem.observed_version_name}` : ""}`
            : "Screenshot"
        }
        wide
      >
        {activeItem ? (
          <div className="c-stack">
            {compareMode && compareItem ? (
              <div className="c-compare-grid">
                <div className="c-compare-pane">
                  <div className="c-row-between">
                    <strong className="c-subtle">
                      Primary #{(lightboxIdx ?? 0) + 1}
                      {activeItem.case_id ? ` · ${activeItem.case_id}` : ""}
                    </strong>
                    <span className="c-subtle">{formatDateTime(activeItem.created_at)}</span>
                  </div>
                  {blobUrls[activeItem.id] ? (
                    <img
                      src={blobUrls[activeItem.id]}
                      alt="Primary automated device screenshot"
                      className="c-lightbox-img"
                    />
                  ) : (
                    <Skeleton variant="card" />
                  )}
                </div>

                <div className="c-compare-pane">
                  <div className="c-row-between">
                    <label htmlFor="compare-shot-select" className="c-subtle">
                      Compare with
                    </label>
                    <select
                      id="compare-shot-select"
                      className="c-select"
                      value={safeCompareIdx}
                      onChange={(e) => setCompareIdx(Number.parseInt(e.target.value, 10) || 0)}
                    >
                      {screenshots.map((s, idx) => (
                        <option key={s.id} value={idx}>
                          #{idx + 1} {s.case_id || (s.observed_version_name ? `v${s.observed_version_name}` : "Capture")}
                        </option>
                      ))}
                    </select>
                  </div>
                  {blobUrls[compareItem.id] ? (
                    <img
                      src={blobUrls[compareItem.id]}
                      alt="Comparison automated device screenshot"
                      className="c-lightbox-img"
                    />
                  ) : (
                    <Skeleton variant="card" />
                  )}
                </div>
              </div>
            ) : blobUrls[activeItem.id] ? (
              <img
                src={blobUrls[activeItem.id]}
                alt="Full size automated device screenshot"
                className="c-lightbox-img"
              />
            ) : (
              <Skeleton variant="card" />
            )}

            <div className="c-row-between">
              <span className="c-subtle">
                {activeItem.case_id ? `${activeItem.case_id} · ` : ""}Captured {formatDateTime(activeItem.created_at)}
              </span>
              {screenshots.length > 1 ? (
                <div className="c-row">
                  <Button
                    size="sm"
                    variant={compareMode ? "primary" : "secondary"}
                    aria-pressed={compareMode}
                    onClick={() => setCompareMode((m) => !m)}
                  >
                    <Columns2 size={14} aria-hidden="true" />
                    {compareMode ? "Single view" : "Compare side-by-side"}
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      setLightboxIdx((i) => (i === null ? 0 : (i - 1 + screenshots.length) % screenshots.length))
                    }
                  >
                    <ChevronLeft size={15} aria-hidden="true" />
                    Previous
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => setLightboxIdx((i) => (i === null ? 0 : (i + 1) % screenshots.length))}
                  >
                    Next
                    <ChevronRight size={15} aria-hidden="true" />
                  </Button>
                </div>
              ) : null}
            </div>
          </div>
        ) : null}
      </Modal>
    </>
  );
};

const MultiAccountPoolSection: React.FC<{ campaignId: string }> = ({ campaignId }) => {
  const queryClient = useQueryClient();
  const poolQuery = useQuery({
    queryKey: ["console", "qa-pool", campaignId],
    queryFn: ({ signal }) => consoleApi.getCampaignQaPool(campaignId, signal)
  });

  const [opaqueId, setOpaqueId] = useState("");
  const [recipeMode, setRecipeMode] = useState<"ui_credential_form" | "deeplink_token_auth" | "intent_qa_fixture">(
    "ui_credential_form"
  );
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [deeplinkUri, setDeeplinkUri] = useState("");
  const [saving, setSaving] = useState(false);
  const [poolErr, setPoolErr] = useState<string | null>(null);
  const [poolOk, setPoolOk] = useState<string | null>(null);

  const accounts = poolQuery.data?.accounts ?? [];
  const rollups = poolQuery.data?.daily_rollups ?? [];
  const qaConfig = poolQuery.data?.qa_config;

  const handleAddAccount = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setPoolErr(null);
    setPoolOk(null);
    const cleanId = opaqueId.trim() || `qa_acct_${String(accounts.length + 1).padStart(2, "0")}`;
    const credentials: Record<string, string> = {};
    if (recipeMode === "ui_credential_form") {
      if (!username.trim() || !password.trim()) {
        setPoolErr("Enter both test username/email and password for UI login rotation.");
        return;
      }
      credentials.username = username.trim();
      credentials.password = password;
    } else if (recipeMode === "deeplink_token_auth") {
      if (!deeplinkUri.trim()) {
        setPoolErr("Enter a deep-link authentication URI.");
        return;
      }
      credentials.deeplink_uri = deeplinkUri.trim();
    }
    setSaving(true);
    try {
      await consoleApi.provisionCampaignQaAccounts(campaignId, {
        opaque_id: cleanId,
        display_label: cleanId,
        login_recipe_mode: recipeMode,
        ...(Object.keys(credentials).length > 0 ? { credentials } : {})
      });
      setOpaqueId("");
      setUsername("");
      setPassword("");
      setDeeplinkUri("");
      setPoolOk(`Encrypted test account "${cleanId}" added to the real-device rotation pool.`);
      await queryClient.invalidateQueries({ queryKey: ["console", "qa-pool", campaignId] });
    } catch (err) {
      setPoolErr(err instanceof Error ? err.message : "Could not save test account.");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteAccount = async (accountId: string) => {
    setPoolErr(null);
    try {
      await consoleApi.deleteCampaignQaAccount(campaignId, accountId);
      await queryClient.invalidateQueries({ queryKey: ["console", "qa-pool", campaignId] });
    } catch (err) {
      setPoolErr(err instanceof Error ? err.message : "Could not delete account.");
    }
  };

  return (
    <div className="c-stack">
      {/* Daily Automated Patrol Timeline (Day 1 -> Day N) */}
      <div className="c-stack-xs">
        <div className="c-row-between">
          <h3 className="c-section-title">Daily Automation Timeline</h3>
          <StatusBadge
            label={`${rollups.length} day(s) logged`}
            tone={rollups.length > 0 ? "success" : "neutral"}
          />
        </div>
        {rollups.length === 0 ? (
          <p className="c-subtle">
            Daily real-device reports will populate here automatically after the first completed patrol.
          </p>
        ) : (
          <div className="c-table-wrap">
            <table className="c-table">
              <thead>
                <tr>
                  <th>Date (UTC)</th>
                  <th>Day</th>
                  <th>Status</th>
                  <th>Accounts</th>
                  <th>Vitals</th>
                </tr>
              </thead>
              <tbody>
                {rollups.slice(0, 14).map((row) => (
                  <tr key={row.id}>
                    <td data-label="Date">{row.patrol_date}</td>
                    <td data-label="Day">Day {row.day_number}</td>
                    <td data-label="Status">
                      <StatusBadge
                        label={
                          row.outcome === "smoke_passed"
                            ? "Smoke Passed"
                            : row.outcome === "passed"
                              ? "Passed"
                              : row.outcome === "missed_offline"
                                ? "Device Offline"
                                : row.outcome
                        }
                        tone={
                          row.outcome === "passed" || row.outcome === "smoke_passed"
                            ? "success"
                            : row.outcome === "failed"
                              ? "danger"
                              : "warning"
                        }
                      />
                    </td>
                    <td data-label="Accounts">
                      {row.session_mode === "anonymous_smoke"
                        ? "Guest smoke"
                        : `${row.accounts_passed}/${row.accounts_planned || row.accounts_passed}`}
                      {row.screenshots_count > 0 ? ` · ${row.screenshots_count} shots` : ""}
                    </td>
                    <td data-label="Vitals">
                      {row.ram_pss_mb != null ? `${Math.round(row.ram_pss_mb)} MB` : "—"}
                      {row.jank_pct != null ? ` · ${row.jank_pct.toFixed(1)}% jank` : ""}
                      {row.crash_count != null ? ` · ${row.crash_count} crash` : ""}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Encrypted Multi-Account Test Pool for Real-Device Rotation */}
      <div className="c-stack-xs">
        <div className="c-row-between">
          <div className="c-row">
            <KeyRound size={15} aria-hidden="true" />
            <h3 className="c-section-title">Multi-Account Rotation Pool</h3>
          </div>
          <StatusBadge
            label={
              accounts.length > 0
                ? `${accounts.length} account(s) · Target ${qaConfig?.target_accounts_per_day ?? 12}/day`
                : "Guest Smoke Mode (0 accounts)"
            }
            tone={accounts.length > 0 ? "success" : "info"}
          />
        </div>
        <p className="c-subtle">
          Add app-scoped test accounts (encrypted with AES-256-GCM at rest) so our managed Android device automatically clears sessions, logs in
          sequentially, and captures per-account evidence every day of your contract.
        </p>

        {poolErr ? (
          <Alert tone="danger" onDismiss={() => setPoolErr(null)}>
            {poolErr}
          </Alert>
        ) : null}
        {poolOk ? (
          <Alert tone="success" onDismiss={() => setPoolOk(null)}>
            {poolOk}
          </Alert>
        ) : null}

        <form className="c-card c-card-subtle c-card-tight c-stack-sm" onSubmit={(ev) => void handleAddAccount(ev)}>
          <div className="c-grid-2">
            <input
              type="text"
              className="c-input c-mono"
              placeholder={`Account ID (e.g. qa_acct_${String(accounts.length + 1).padStart(2, "0")})`}
              value={opaqueId}
              onChange={(e) => setOpaqueId(e.target.value)}
            />
            <select
              className="c-select"
              value={recipeMode}
              onChange={(e) =>
                setRecipeMode(e.target.value as "ui_credential_form" | "deeplink_token_auth" | "intent_qa_fixture")
              }
            >
              <option value="ui_credential_form">UI Login Form (Email/Password)</option>
              <option value="deeplink_token_auth">Deep-Link Token Auth</option>
              <option value="intent_qa_fixture">QA Intent Fixture</option>
            </select>
          </div>

          {recipeMode === "ui_credential_form" ? (
            <div className="c-grid-2">
              <input
                type="text"
                className="c-input"
                placeholder="Test login email / username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
              />
              <input
                type="password"
                className="c-input"
                placeholder="Test password (AES-256-GCM encrypted)"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
          ) : recipeMode === "deeplink_token_auth" ? (
            <input
              type="text"
              className="c-input c-mono"
              placeholder="myapp://auth?token=..."
              value={deeplinkUri}
              onChange={(e) => setDeeplinkUri(e.target.value)}
            />
          ) : null}

          <div className="c-row-between">
            <span className="c-subtle">Credentials are encrypted immediately and never displayed again.</span>
            <Button type="submit" size="sm" variant="primary" loading={saving}>
              <Plus size={14} aria-hidden="true" />
              Add Test Account
            </Button>
          </div>
        </form>

        {accounts.length > 0 ? (
          <div className="c-table-wrap">
            <table className="c-table">
              <thead>
                <tr>
                  <th>Account ID</th>
                  <th>Mode</th>
                  <th>Status</th>
                  <th>Runs</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {accounts.map((acc) => (
                  <tr key={acc.id}>
                    <td data-label="Account ID" className="c-mono">
                      {acc.opaque_id}
                    </td>
                    <td data-label="Mode">{acc.login_recipe_mode}</td>
                    <td data-label="Status">
                      <StatusBadge
                        label={acc.status}
                        tone={acc.status === "available" ? "success" : acc.status === "quarantined" ? "danger" : "info"}
                      />
                    </td>
                    <td data-label="Runs">
                      {acc.successful_runs} ok / {acc.failed_runs} err
                    </td>
                    <td>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => void handleDeleteAccount(acc.id)}
                        aria-label={`Remove ${acc.opaque_id}`}
                      >
                        <Trash2 size={13} aria-hidden="true" />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </div>
    </div>
  );
};

export const CampaignQaTab: React.FC<CampaignQaTabProps> = ({
  campaignId,
  detail,
  feedbackItems,
  fbFilter,
  onFbFilterChange,
  fbNotes,
  onFbNoteChange,
  fbBusyId,
  fbErr,
  onDismissFbErr,
  onFeedbackUpdate
}) => {
  const [cohortFilter, setCohortFilter] = useState<CohortFilter>("all");
  const [cohortQuery, setCohortQuery] = useState("");

  const filteredEnrollments = useMemo(() => {
    const q = cohortQuery.trim().toLowerCase();
    return detail.human_enrollments.filter((h) => {
      if (cohortFilter === "verified" && h.enrollment_status !== "opted_in_verified" && h.enrollment_status !== "opted_in_reported") {
        return false;
      }
      if (cohortFilter === "assigned" && h.enrollment_status !== "assigned") return false;
      if (cohortFilter === "dropped" && h.enrollment_status !== "dropped") return false;
      if (q && !h.participant_ref.toLowerCase().includes(q) && !(h.feedback_summary || "").toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [cohortFilter, cohortQuery, detail.human_enrollments]);

  const filteredFeedback = useMemo(() => {
    if (fbFilter === "open") return feedbackItems.filter((f) => f.status !== "resolved");
    if (fbFilter === "resolved") return feedbackItems.filter((f) => f.status === "resolved");
    return feedbackItems;
  }, [feedbackItems, fbFilter]);

  return (
    <div className="c-bento-2">
      {/* Left Column: Real Human Testers (Filterable) + Tester Feedback */}
      <div className="c-stack">
        <Card>
          <div className="c-stack-sm">
            <div className="c-row-between">
              <div>
                <h2 className="c-section-title">Real Human Testers</h2>
                <p className="c-subtle">
                  {detail.human_testing.confirmed_opt_in_count ?? 0} of {detail.human_testing.target_testers} target
                  human testers observed in your closed testing track.
                </p>
              </div>
              <StatusBadge
                label={`${detail.human_enrollments.length} enrolled`}
                tone={detail.human_enrollments.length > 0 ? "success" : "neutral"}
              />
            </div>

            {detail.human_enrollments.length > 0 ? (
              <div className="c-filter-bar">
                <div className="c-filter-pills" role="group" aria-label="Filter human testers">
                  {(
                    [
                      { id: "all", label: "All" },
                      { id: "verified", label: "Opted In" },
                      { id: "assigned", label: "Invited" },
                      { id: "dropped", label: "Left" }
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      className="c-filter-pill"
                      aria-pressed={cohortFilter === f.id}
                      onClick={() => setCohortFilter(f.id)}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
                <div className="c-filter-search">
                  <label htmlFor="cohort-search-input" className="c-sr-only">
                    Search human testers
                  </label>
                  <input
                    id="cohort-search-input"
                    type="search"
                    className="c-input"
                    placeholder="Filter tester ID or note..."
                    value={cohortQuery}
                    onChange={(e) => setCohortQuery(e.target.value)}
                  />
                </div>
              </div>
            ) : null}

            {detail.human_enrollments.length === 0 ? (
              <p className="c-muted">
                Human testers will appear here once onboarding begins after your Play Console track is verified.
              </p>
            ) : filteredEnrollments.length === 0 ? (
              <p className="c-muted">No human testers match the selected filter.</p>
            ) : (
              <div className="c-table-wrap">
                <table className="c-table">
                  <thead>
                    <tr>
                      <th>Tester</th>
                      <th>Status</th>
                      <th>Joined</th>
                      <th>Latest note</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredEnrollments.map((h) => {
                      const st = plainEnrollmentStatus(h.enrollment_status);
                      return (
                        <tr key={h.id}>
                          <td data-label="Tester">
                            <strong>{h.participant_ref}</strong>
                          </td>
                          <td data-label="Status">
                            <StatusBadge label={st.label} tone={st.tone} />
                          </td>
                          <td data-label="Joined">{formatDate(h.recorded_at)}</td>
                          <td data-label="Latest note">{h.feedback_summary || "Active check-in"}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </Card>

        {/* Tester Feedback */}
        <Card>
          <div className="c-stack-sm">
            <div className="c-row-between">
              <div>
                <h2 className="c-section-title">Tester Feedback</h2>
                <p className="c-subtle">
                  Track bug reports and suggestions from human testers and note what you fixed.
                </p>
              </div>
              <div className="c-row" role="group" aria-label="Filter feedback">
                {(["all", "open", "resolved"] as const).map((f) => (
                  <Button
                    key={f}
                    size="sm"
                    variant={fbFilter === f ? "primary" : "secondary"}
                    onClick={() => onFbFilterChange(f)}
                  >
                    {f === "all" ? "All" : f === "open" ? "Open" : "Resolved"}
                  </Button>
                ))}
              </div>
            </div>

            {fbErr ? (
              <Alert tone="danger" onDismiss={onDismissFbErr}>
                {fbErr}
              </Alert>
            ) : null}

            {filteredFeedback.length === 0 ? (
              <p className="c-muted">No feedback items match this filter yet.</p>
            ) : (
              <div className="c-stack-sm">
                {filteredFeedback.map((item) => {
                  const isResolved = item.status === "resolved";
                  const isBusy = fbBusyId === item.id;
                  return (
                    <div key={item.id} className="c-card c-card-subtle c-card-tight c-stack-sm">
                      <div className="c-row-between">
                        <div className="c-row">
                          <strong>{item.participant_alias}</strong>
                          <StatusBadge
                            label={isResolved ? "Resolved" : item.status === "acknowledged" ? "Acknowledged" : "Open"}
                            tone={isResolved ? "success" : item.status === "acknowledged" ? "info" : "warning"}
                          />
                          <StatusBadge label={item.severity} tone={item.severity === "blocker" ? "danger" : "neutral"} />
                        </div>
                        <span className="c-subtle">{formatDateTime(item.observed_at || item.created_at)}</span>
                      </div>

                      <p className="c-msg-body">{item.body}</p>

                      {item.customer_note ? (
                        <p className="c-subtle">
                          <strong>Your fix note:</strong> {item.customer_note}
                        </p>
                      ) : null}

                      <div className="c-inline-form">
                        <input
                          type="text"
                          className="c-input"
                          aria-label={`Fix note for feedback from ${item.participant_alias}`}
                          placeholder="Optional note on what you fixed..."
                          value={fbNotes[item.id] ?? item.customer_note ?? ""}
                          disabled={isBusy}
                          onChange={(e) => onFbNoteChange(item.id, e.target.value)}
                        />
                        {!isResolved ? (
                          <Button
                            size="sm"
                            variant="primary"
                            loading={isBusy}
                            onClick={() => onFeedbackUpdate(item.id, "resolved")}
                          >
                            Mark resolved
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            variant="secondary"
                            loading={isBusy}
                            onClick={() => onFeedbackUpdate(item.id, "acknowledged")}
                          >
                            Re-open
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </Card>
      </div>

      {/* Right Column: Automated Real-Device QA Checks + Hardware Vitals Strip + Screenshots Gallery */}
      <Card>
        <div className="c-stack-sm">
          <div>
            <h2 className="c-section-title">Automated Real-Device QA Checks</h2>
            <p className="c-subtle">
              Automated device checks complement — and are counted separately from — your real human testers.
            </p>
          </div>

          <div className="c-vitals-strip" role="region" aria-label="Automated hardware vitals summary">
            <div className="c-vital-tile">
              <span className="c-vital-label">Checks Run</span>
              <span className="c-vital-val">{detail.qa_summary.run_count ?? 0}</span>
            </div>
            <div className="c-vital-tile">
              <span className="c-vital-label">Passed</span>
              <span className="c-vital-val">{detail.qa_summary.passed_count}</span>
            </div>
            <div className="c-vital-tile">
              <span className="c-vital-label">Avg RAM PSS</span>
              <span className="c-vital-val">
                {detail.qa_summary.measured_ram_mb != null ? `${Math.round(detail.qa_summary.measured_ram_mb)} MB` : "—"}
              </span>
            </div>
            <div className="c-vital-tile">
              <span className="c-vital-label">Observed Crashes</span>
              <span
                className="c-vital-val"
                data-alert={(detail.qa_summary.observed_crashes ?? 0) > 0 ? "true" : undefined}
              >
                {detail.qa_summary.observed_crashes ?? "—"}
              </span>
            </div>
            <div className="c-vital-tile">
              <span className="c-vital-label">Observed ANRs</span>
              <span
                className="c-vital-val"
                data-alert={(detail.qa_summary.observed_anrs ?? 0) > 0 ? "true" : undefined}
              >
                {detail.qa_summary.observed_anrs ?? "—"}
              </span>
            </div>
          </div>

          <div className="c-stack-xs">
            <div className="c-row">
              <ImageIcon size={15} aria-hidden="true" />
              <h3 className="c-section-title">Visual Screenshots Gallery</h3>
            </div>
            <ScreenshotsGallery campaignId={campaignId} />
          </div>

          <MultiAccountPoolSection campaignId={campaignId} />
        </div>
      </Card>
    </div>
  );
};
