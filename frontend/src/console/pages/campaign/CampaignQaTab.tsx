import React, { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Columns2, Image as ImageIcon } from "lucide-react";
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
        </div>
      </Card>
    </div>
  );
};
