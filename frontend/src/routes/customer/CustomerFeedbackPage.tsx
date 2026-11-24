import React, { useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Check, MessageSquare } from "lucide-react";
import {
  AlertBanner,
  Button,
  Card,
  CustomerShell,
  EmptyState,
  ProvenanceBadge,
  Skeleton,
  StatusChip
} from "../../components";
import { apiClient } from "../../api/client";
import { ApiClientError, type TesterFeedbackItem } from "../../api/types";
import { formatTimestampUtc, safeExternalHref } from "../../design/tokens";
import { CampaignSubNav } from "../../features/customer/CampaignSubNav";
import { useCampaignDetail } from "../../features/customer/hooks";
import "../../features/customer/customer.css";

export const CustomerFeedbackPage: React.FC = () => {
  const { id: campaignId } = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  const detailQuery = useCampaignDetail(campaignId);
  const detail = detailQuery.data;

  const [severityFilter, setSeverityFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [releaseFilter, setReleaseFilter] = useState("all");
  const [draftNotes, setDraftNotes] = useState<Record<string, string>>({});
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<{ message: string; requestId?: string } | null>(null);

  const items = detail?.feedback ?? [];
  const filtered = useMemo(() => {
    return items.filter((item) => {
      if (severityFilter !== "all" && item.severity !== severityFilter) return false;
      if (statusFilter !== "all" && item.status !== statusFilter) return false;
      if (releaseFilter !== "all" && (item.release_id || "none") !== releaseFilter) return false;
      return true;
    });
  }, [items, severityFilter, statusFilter, releaseFilter]);

  const handleUpdate = async (item: TesterFeedbackItem, nextStatus: "acknowledged" | "resolved") => {
    if (!campaignId) return;
    setActionError(null);
    setUpdatingId(item.id);
    try {
      await apiClient.updateFeedbackStatus(campaignId, {
        feedback_id: item.id,
        status: nextStatus,
        customer_note: (draftNotes[item.id] ?? item.customer_note ?? "").trim() || undefined
      });
      await queryClient.invalidateQueries({ queryKey: ["customer"] });
    } catch (err) {
      if (err instanceof ApiClientError) {
        setActionError({ message: err.message, requestId: err.requestId });
      } else {
        setActionError({ message: "Could not update feedback status right now." });
      }
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <CustomerShell
      title="Tester feedback"
      subtitle="Real feedback from consented human participants — rendered safely as plain text without synthetic star ratings."
      breadcrumbs={[
        { label: "My Apps", href: "/app" },
        {
          label: detail?.campaign.app_name || "Campaign",
          href: campaignId ? `/app/campaigns/${encodeURIComponent(campaignId)}` : "/app"
        },
        { label: "Feedback" }
      ]}
    >
      {detailQuery.isLoading ? (
        <Card><Skeleton lines={5} /></Card>
      ) : detailQuery.isError || !detail ? (
        <AlertBanner
          tone="error"
          title="Could not load tester feedback"
          message={
            detailQuery.error instanceof ApiClientError
              ? detailQuery.error.message
              : "Feedback could not be loaded."
          }
          requestId={detailQuery.error instanceof ApiClientError ? detailQuery.error.requestId : undefined}
        />
      ) : (
        <div className="gt-stack-lg">
          <CampaignSubNav detail={detail} activeTab="feedback" />

          {actionError ? (
            <AlertBanner tone="error" message={actionError.message} requestId={actionError.requestId} />
          ) : null}

          {items.length > 0 ? (
            <Card padding="sm">
              <div className="gt-row">
                <div>
                  <label htmlFor="fb-severity" className="gt-small gt-label-block">Severity</label>
                  <select
                    id="fb-severity"
                    className="gt-select"
                    value={severityFilter}
                    onChange={(e) => setSeverityFilter(e.target.value)}
                  >
                    <option value="all">All severities</option>
                    <option value="blocker">Blocker</option>
                    <option value="major">Major</option>
                    <option value="minor">Minor</option>
                    <option value="info">Info</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="fb-status" className="gt-small gt-label-block">Resolution status</label>
                  <select
                    id="fb-status"
                    className="gt-select"
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                  >
                    <option value="all">All statuses</option>
                    <option value="open">Open</option>
                    <option value="acknowledged">Acknowledged</option>
                    <option value="resolved">Resolved</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="fb-release" className="gt-small gt-label-block">Release</label>
                  <select
                    id="fb-release"
                    className="gt-select"
                    value={releaseFilter}
                    onChange={(e) => setReleaseFilter(e.target.value)}
                  >
                    <option value="all">All releases</option>
                    {detail.releases.map((r) => (
                      <option key={r.id} value={r.id}>
                        v{r.version_name} ({r.version_code})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </Card>
          ) : null}

          {items.length === 0 ? (
            <EmptyState
              title="No tester feedback recorded yet"
              description="Verified feedback from consented human participants appears here once testers begin using your closed testing release. We never generate sample reviews or star ratings."
              illustration="feedback"
            />
          ) : filtered.length === 0 ? (
            <EmptyState
              title="No feedback matches your filters"
              description="Reset the severity, status, or release filters to see all recorded feedback."
              illustration="feedback"
              action={
                <Button
                  variant="secondary"
                  onClick={() => {
                    setSeverityFilter("all");
                    setStatusFilter("all");
                    setReleaseFilter("all");
                  }}
                >
                  Reset filters
                </Button>
              }
            />
          ) : (
            <div className="gt-stack-md">
              {filtered.map((item) => {
                const safeAttachment = safeExternalHref(item.attachment_ref);
                const noteVal = draftNotes[item.id] ?? item.customer_note ?? "";
                const isBusy = updatingId === item.id;
                return (
                  <Card key={item.id}>
                    <div className="gt-stack-md">
                      <div className="gt-row-between">
                        <div className="gt-row">
                          <MessageSquare size={16} aria-hidden="true" />
                          <strong>{item.participant_alias}</strong>
                          <StatusChip
                            status={item.severity}
                            tone={
                              item.severity === "blocker"
                                ? "danger"
                                : item.severity === "major"
                                  ? "warning"
                                  : "info"
                            }
                          />
                          <StatusChip status={item.category} tone="neutral" />
                          <StatusChip status={item.status} />
                          <ProvenanceBadge provenance={item.provenance} />
                        </div>
                        <span className="gt-small gt-muted">
                          {item.version_label ? `${item.version_label} · ` : ""}
                          {formatTimestampUtc(item.observed_at)}
                        </span>
                      </div>

                      {/* Pure text rendering — zero HTML interpretation */}
                      <p className="gt-m-0">{item.body}</p>

                      {safeAttachment ? (
                        <p className="gt-small gt-m-0">
                          <a href={safeAttachment} target="_blank" rel="noopener noreferrer">
                            Open consented attachment
                          </a>
                        </p>
                      ) : item.attachment_ref ? (
                        <p className="gt-small gt-muted gt-m-0">
                          Attachment reference unavailable or removed.
                        </p>
                      ) : null}

                      {item.status !== "redacted" ? (
                        <div className="gt-stack-sm gt-card-actions-bar">
                          <div>
                            <label htmlFor={`fb-note-${item.id}`} className="gt-small gt-label-block">
                              Developer fix note (used in your Production Access preparation kit)
                            </label>
                            <input
                              id={`fb-note-${item.id}`}
                              type="text"
                              className="gt-input"
                              placeholder="Optional note, e.g. Fixed crash in v1.0.2"
                              value={noteVal}
                              onChange={(e) =>
                                setDraftNotes((prev) => ({ ...prev, [item.id]: e.target.value }))
                              }
                            />
                          </div>
                          <div className="gt-row">
                            <Button
                              variant="secondary"
                              size="sm"
                              loading={isBusy}
                              disabled={isBusy}
                              onClick={() => void handleUpdate(item, "acknowledged")}
                            >
                              Acknowledge
                            </Button>
                            <Button
                              variant="primary"
                              size="sm"
                              loading={isBusy}
                              disabled={isBusy}
                              onClick={() => void handleUpdate(item, "resolved")}
                            >
                              <Check size={14} aria-hidden="true" />
                              <span>Mark resolved</span>
                            </Button>
                          </div>
                        </div>
                      ) : null}
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      )}
    </CustomerShell>
  );
};
