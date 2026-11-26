import React, { useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw, ShieldCheck } from "lucide-react";
import {
  AlertBanner,
  Button,
  Card,
  CustomerShell,
  DataTable,
  FormField,
  InlineErrorSummary,
  Skeleton,
  StatusChip
} from "../../components";
import { apiClient } from "../../api/client";
import { retestRefundCreateSchema } from "../../api/schemas";
import { ApiClientError, type RetestRefundRequest } from "../../api/types";
import { formatTimestampUtc } from "../../design/tokens";
import { CampaignSubNav } from "../../features/customer/CampaignSubNav";
import { useCampaignDetail } from "../../features/customer/hooks";
import { useAuth } from "../../hooks/useAuth";
import "../../features/customer/customer.css";

const OPEN_STATES = new Set(["requested", "reviewing", "scheduled", "processing"]);

function makeRetestIdempotencyKey(campaignId?: string): string {
  return `rr_${campaignId || "c"}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export const CustomerRetestPage: React.FC = () => {
  const { id: campaignId } = useParams<{ id: string }>();
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const detailQuery = useCampaignDetail(campaignId);
  const requestsQuery = useQuery({
    queryKey: ["customer", user?.id ?? "anon", "retest", campaignId || "missing"],
    queryFn: ({ signal }) => {
      if (!campaignId) throw new Error("Missing campaign ID.");
      return apiClient.getRetestRefundRequests(campaignId, signal);
    },
    enabled: Boolean(user?.id && campaignId),
    staleTime: 15_000,
    retry: 1
  });

  const [requestType, setRequestType] = useState<"retest" | "refund">("retest");
  const [reason, setReason] = useState("");
  const [rejectionReason, setRejectionReason] = useState("");
  const [policyAck, setPolicyAck] = useState(false);
  const [formErrors, setFormErrors] = useState<string[]>([]);
  const [submitError, setSubmitError] = useState<{ message: string; requestId?: string } | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const idempotencyKeyRef = useRef<string>(makeRetestIdempotencyKey(campaignId));

  const rotateIdempotencyKey = () => {
    idempotencyKeyRef.current = makeRetestIdempotencyKey(campaignId);
  };

  const detail = detailQuery.data;
  const requests = requestsQuery.data?.items ?? detail?.retest_requests ?? [];
  const hasOpenRequest = requests.some((r) => OPEN_STATES.has(r.state));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!campaignId || submitting || hasOpenRequest) return;
    setFormErrors([]);
    setSubmitError(null);
    setSubmitSuccess(false);

    const parsed = retestRefundCreateSchema.safeParse({
      request_type: requestType,
      reason,
      google_rejection_reason: rejectionReason
    });

    const errs: string[] = [];
    if (!parsed.success) {
      for (const issue of parsed.error.issues) errs.push(issue.message);
    }
    if (!policyAck) {
      errs.push("Confirm that you understand retest and refund requests require manual review under our service terms.");
    }

    if (errs.length > 0 || !parsed.success) {
      setFormErrors(errs);
      return;
    }

    setSubmitting(true);
    try {
      await apiClient.submitRetestRefundRequest(
        campaignId,
        {
          request_type: parsed.data.request_type,
          reason: parsed.data.reason,
          google_rejection_reason: parsed.data.google_rejection_reason || undefined
        },
        idempotencyKeyRef.current
      );
      setReason("");
      setRejectionReason("");
      setPolicyAck(false);
      setSubmitSuccess(true);
      rotateIdempotencyKey();
      await queryClient.invalidateQueries({ queryKey: ["customer"] });
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (err.status >= 400 && err.status < 500) {
          rotateIdempotencyKey();
        }
        setSubmitError({ message: err.message, requestId: err.requestId });
      } else {
        setSubmitError({ message: "Could not submit your request right now. Check status before retrying." });
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <CustomerShell
      title="Retest & refund review"
      subtitle="Submit a retest or refund review request under GOOtester's transparent service terms."
      breadcrumbs={[
        { label: "My Apps", href: "/app" },
        {
          label: detail?.campaign.app_name || "Campaign",
          href: campaignId ? `/app/campaigns/${encodeURIComponent(campaignId)}` : "/app"
        },
        { label: "Retest & Refund" }
      ]}
    >
      {detailQuery.isLoading || requestsQuery.isLoading ? (
        <Card><Skeleton lines={5} /></Card>
      ) : detailQuery.isError || !detail ? (
        <AlertBanner
          tone="error"
          title="Could not load retest & refund eligibility"
          message={
            detailQuery.error instanceof ApiClientError
              ? detailQuery.error.message
              : "Campaign data could not be loaded."
          }
          requestId={detailQuery.error instanceof ApiClientError ? detailQuery.error.requestId : undefined}
        />
      ) : (
        <div className="gt-stack-lg">
          <CampaignSubNav detail={detail} activeTab="retest" />

          <Card
            title="Current eligibility & policy context"
            subtitle={`Policy version: ${requestsQuery.data?.policy_version || "Current service terms"}`}
            actions={
              <StatusChip
                status={requestsQuery.data?.owner_approved_policy ? "verified" : "pending"}
                label={requestsQuery.data?.owner_approved_policy ? "Approved policy active" : "Pending owner policy sign-off"}
                tone={requestsQuery.data?.owner_approved_policy ? "success" : "warning"}
              />
            }
          >
            <div className="gt-stack-sm">
              <p className="gt-small gt-m-0">
                {requestsQuery.data?.eligibility_summary ||
                  "Retest and refund eligibility depends on the active service terms, verified payment status, and documented campaign evidence. Refunds are never triggered automatically by the client."}
              </p>
              <div className="gt-row">
                <span className="gt-small gt-muted">Current Google Play decision:</span>
                <StatusChip status={detail.latest_google_decision?.decision_state ?? "not_reported"} />
                <Link to="/legal/refunds" className="gt-small">
                  Read full Retest &amp; Refund Policy
                </Link>
              </div>
            </div>
          </Card>

          {/* OPTION CARDS */}
          <div className="gt-grid-2">
            <Card title="Option 1: Request Retest Review">
              <div className="gt-stack-sm">
                <p className="gt-small gt-muted gt-m-0">
                  If Google Play requested additional closed testing or operational tester coverage fell short, request a reviewed retest cycle linked to your existing campaign (historical evidence stays preserved).
                </p>
                <Button
                  variant={requestType === "retest" ? "primary" : "secondary"}
                  aria-pressed={requestType === "retest"}
                  onClick={() => {
                    setRequestType("retest");
                    rotateIdempotencyKey();
                  }}
                >
                  <RefreshCw size={15} aria-hidden="true" />
                  <span>{requestType === "retest" ? "Selected: Retest review" : "Select Retest review"}</span>
                </Button>
              </div>
            </Card>

            <Card title="Option 2: Request Refund Review">
              <div className="gt-stack-sm">
                <p className="gt-small gt-muted gt-m-0">
                  Request finance review for an eligible refund under our service terms. Approved refunds are executed through Dodo Payments and reconciled against your original order.
                </p>
                <Button
                  variant={requestType === "refund" ? "primary" : "secondary"}
                  aria-pressed={requestType === "refund"}
                  onClick={() => {
                    setRequestType("refund");
                    rotateIdempotencyKey();
                  }}
                >
                  <ShieldCheck size={15} aria-hidden="true" />
                  <span>{requestType === "refund" ? "Selected: Refund review" : "Select Refund review"}</span>
                </Button>
              </div>
            </Card>
          </div>

          {/* REQUEST FORM */}
          <Card title={`Submit ${requestType === "retest" ? "retest" : "refund"} review request`}>
            {hasOpenRequest ? (
              <AlertBanner
                tone="info"
                title="An active review request is already open"
                message="To prevent duplicate grants or duplicate refund attempts, only one open retest/refund request is permitted per campaign at a time. Check request status below."
              />
            ) : (
              <form onSubmit={handleSubmit} noValidate className="gt-stack-md">
                <InlineErrorSummary errors={formErrors} />
                {submitError ? (
                  <AlertBanner tone="error" message={submitError.message} requestId={submitError.requestId} />
                ) : null}
                {submitSuccess ? (
                  <AlertBanner
                    tone="success"
                    title="Review request submitted"
                    message="Your request is queued for operations review. Status updates appear in the history table below."
                  />
                ) : null}

                <FormField
                  id="retest-reason"
                  label="Reason for request"
                  hint="Explain what occurred during closed testing or why you are requesting review."
                  required
                >
                  <textarea
                    id="retest-reason"
                    className="gt-textarea"
                    placeholder="Provide clear context and any relevant details..."
                    value={reason}
                    onChange={(e) => {
                      setReason(e.target.value);
                      rotateIdempotencyKey();
                    }}
                    required
                  />
                </FormField>

                <FormField
                  id="retest-google-feedback"
                  label="Google Play review message (optional)"
                  hint="Paste any non-sensitive feedback text Google Play showed if Production Access was rejected."
                >
                  <textarea
                    id="retest-google-feedback"
                    className="gt-textarea"
                    placeholder="Optional summary of Google Play's response..."
                    value={rejectionReason}
                    onChange={(e) => {
                      setRejectionReason(e.target.value);
                      rotateIdempotencyKey();
                    }}
                  />
                </FormField>

                <label htmlFor="retest-ack" className="gt-checkbox-row">
                  <input
                    id="retest-ack"
                    type="checkbox"
                    className="gt-checkbox-input"
                    checked={policyAck}
                    onChange={(e) => {
                      setPolicyAck(e.target.checked);
                      rotateIdempotencyKey();
                    }}
                  />
                  <span className="gt-small">
                    I understand eligibility depends on verified service terms, requires manual review, and does not guarantee Google Play approval.
                  </span>
                </label>

                <Button type="submit" variant="primary" loading={submitting} disabled={submitting}>
                  Submit {requestType} review request
                </Button>
              </form>
            )}
          </Card>

          {/* REQUEST HISTORY */}
          <Card title="Request history">
            <DataTable<RetestRefundRequest>
              caption="Retest and refund request history"
              rows={requests}
              rowKey={(r) => r.id}
              emptyTitle="No retest or refund requests submitted"
              emptyDescription="Any requests submitted for this campaign and their review decisions will appear here."
              columns={[
                {
                  key: "created_at",
                  header: "Submitted (UTC)",
                  render: (r) => formatTimestampUtc(r.created_at)
                },
                {
                  key: "type",
                  header: "Type",
                  render: (r) => r.request_type.toUpperCase()
                },
                {
                  key: "state",
                  header: "Review state",
                  render: (r) => <StatusChip status={r.state} />
                },
                {
                  key: "provider_refund_status",
                  header: "Provider refund",
                  render: (r) => r.provider_refund_status || "— / Not applicable"
                },
                {
                  key: "decision_reason",
                  header: "Decision / Reason",
                  render: (r) => r.decision_reason || r.reason
                }
              ]}
            />
          </Card>
        </div>
      )}
    </CustomerShell>
  );
};
