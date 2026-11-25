import React, { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import {
  AdminShell,
  AlertBanner,
  Button,
  Card,
  DataTable,
  EmptyState,
  StatCard,
  StatusChip,
  Tabs
} from "../../components";
import { apiClient } from "../../api/client";
import type { RetestRefundRequest } from "../../api/types";
import { formatMoneyMinor, formatTimestampUtc } from "../../design/tokens";
import { useAuth } from "../../hooks/useAuth";
import {
  OpsErrorState,
  OpsLoadingState,
  OpsStepUpBar,
  StepUpActionModal,
  formatStatusLabel,
  getOpsStatusTone
} from "../../features/ops";

type QueueTab = "retest" | "refund" | "history" | "entitlements";

export const AdminRetestsRefundsPage: React.FC = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState<QueueTab>("retest");
  const [decisionTarget, setDecisionTarget] = useState<{
    req: RetestRefundRequest;
    decision: "accepted" | "denied" | "scheduled" | "processing" | "resolved";
  } | null>(null);
  const [banner, setBanner] = useState<{ tone: "success" | "warning" | "error"; message: string } | null>(null);

  const queueQuery = useQuery({
    queryKey: ["admin", user?.id, "retest-refund"],
    queryFn: ({ signal }) => apiClient.getAdminRetestRefundQueue(signal),
    enabled: Boolean(user?.id),
    retry: 1
  });

  const ordersQuery = useQuery({
    queryKey: ["admin", user?.id, "orders", "entitlement-review"],
    queryFn: ({ signal }) => apiClient.getAdminOrders({ limit: 50, offset: 0 }, signal),
    enabled: Boolean(user?.id),
    retry: 1
  });

  const items = queueQuery.data?.items ?? [];
  const openRetests = useMemo(
    () => items.filter((i) => i.request_type === "retest" && !["resolved", "denied"].includes(i.state)),
    [items]
  );
  const openRefunds = useMemo(
    () => items.filter((i) => i.request_type === "refund" && !["resolved", "denied"].includes(i.state)),
    [items]
  );
  const historyItems = useMemo(
    () => items.filter((i) => ["resolved", "denied", "scheduled", "processing"].includes(i.state)),
    [items]
  );
  const flaggedOrders = useMemo(
    () =>
      (ordersQuery.data?.page.items ?? []).filter((o) =>
        ["review_required", "refunded", "partially_refunded", "disputed", "mismatch"].includes(o.reconciliation_state) ||
        ["refunded", "partially_refunded", "disputed", "review_required"].includes(o.entitlement_state)
      ),
    [ordersQuery.data?.page.items]
  );

  if (!user?.id || queueQuery.isLoading) {
    return (
      <AdminShell title="Retest & Refund Review Queue" subtitle="Loading policy review queue...">
        <OpsLoadingState cards={4} lines={5} />
      </AdminShell>
    );
  }

  if (queueQuery.isError || !queueQuery.data) {
    return (
      <AdminShell title="Retest & Refund Review Queue">
        <OpsErrorState error={queueQuery.error} onRetry={() => void queueQuery.refetch()} />
      </AdminShell>
    );
  }

  const renderRequestCards = (list: RetestRefundRequest[], emptyTitle: string, emptyDescription: string) => {
    if (list.length === 0) {
      return <EmptyState title={emptyTitle} description={emptyDescription} illustration="orders" />;
    }
    return (
      <div className="gt-stack-sm">
        {list.map((req) => (
          <Card
            key={req.id}
            title={`${req.app_name || req.campaign_id} · ${formatStatusLabel(req.request_type)}`}
            subtitle={`Request #${req.id} · Policy ${req.policy_version} · Created ${formatTimestampUtc(req.created_at)}`}
            actions={
              <div className="ops-toolbar-group">
                <StatusChip status={req.state} label={formatStatusLabel(req.state)} tone={getOpsStatusTone(req.state)} />
                {req.provider_refund_status ? (
                  <StatusChip
                    status={req.provider_refund_status}
                    label={`Provider: ${formatStatusLabel(req.provider_refund_status)}`}
                    tone={getOpsStatusTone(req.provider_refund_status)}
                  />
                ) : null}
              </div>
            }
          >
            <div className="gt-stack-sm">
              <dl className="ops-kv-list">
                <dt>Campaign</dt>
                <dd>
                  <Link to={`/admin/campaigns/${encodeURIComponent(req.campaign_id)}`}>
                    {req.app_package || req.campaign_id}
                  </Link>
                </dd>
                <dt>Linked Order</dt>
                <dd className="gt-mono">{req.order_id || "—"}</dd>
                <dt>Customer Reason</dt>
                <dd className="ops-message-body">{req.reason}</dd>
                <dt>Google Rejection Note</dt>
                <dd className="ops-message-body">{req.google_rejection_reason || "Not provided"}</dd>
                <dt>Eligibility Assessment</dt>
                <dd>{req.eligibility_note || "Requires operator verification against service terms."}</dd>
                {req.decision_reason ? (
                  <>
                    <dt>Decision Reason</dt>
                    <dd>{req.decision_reason}</dd>
                  </>
                ) : null}
              </dl>

              <div className="gt-row">
                {req.request_type === "retest" && !["scheduled", "resolved", "denied"].includes(req.state) ? (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => setDecisionTarget({ req, decision: "scheduled" })}
                  >
                    Approve & Schedule Retest
                  </Button>
                ) : null}
                {req.request_type === "refund" && !["processing", "resolved", "denied"].includes(req.state) ? (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => setDecisionTarget({ req, decision: "processing" })}
                  >
                    Approve Refund (Provider Pending)
                  </Button>
                ) : null}
                {["scheduled", "processing", "accepted"].includes(req.state) ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setDecisionTarget({ req, decision: "resolved" })}
                  >
                    Mark Resolved
                  </Button>
                ) : null}
                {!["resolved", "denied"].includes(req.state) ? (
                  <Button
                    variant="destructive"
                    size="sm"
                    onClick={() => setDecisionTarget({ req, decision: "denied" })}
                  >
                    Deny with Reason
                  </Button>
                ) : null}
              </div>
            </div>
          </Card>
        ))}
      </div>
    );
  };

  return (
    <AdminShell
      title="Retest & Refund Review Queue"
      subtitle={`Policy ${queueQuery.data.policy_version} · Updated ${formatTimestampUtc(queueQuery.data.as_of)}`}
      actions={
        <Button
          variant="secondary"
          size="sm"
          onClick={() => {
            void queueQuery.refetch();
            void ordersQuery.refetch();
          }}
        >
          <RefreshCw size={15} aria-hidden="true" />
          Refresh
        </Button>
      }
    >
      <div className="ops-page">
        <OpsStepUpBar />

        <AlertBanner
          tone="warning"
          title="Approval-gated finance & evidence preservation policy"
          message="Approving a retest or refund requires step-up authentication, an explicit policy reason, and owner-approved terms. Historical QA runs and human check-in evidence are NEVER deleted when an entitlement is refunded, disputed, or retested. Provider refund execution remains separated from local review state."
        />

        {banner ? (
          <AlertBanner tone={banner.tone} message={banner.message} onDismiss={() => setBanner(null)} />
        ) : null}

        <div className="gt-grid-4">
          <StatCard label="Open Retest Requests" value={openRetests.length} tone={openRetests.length > 0 ? "info" : "neutral"} />
          <StatCard label="Open Refund Requests" value={openRefunds.length} tone={openRefunds.length > 0 ? "warning" : "neutral"} />
          <StatCard
            label="Flagged Entitlements"
            value={flaggedOrders.length}
            hint="review_required / refunded / disputed"
          />
          <StatCard label="Processed History" value={historyItems.length} />
        </div>

        <Tabs
          ariaLabel="Retest and refund queues"
          activeId={activeTab}
          onSelect={(t) => setActiveTab(t as QueueTab)}
          tabs={[
            { id: "retest", label: "Retest Requests", badge: openRetests.length },
            { id: "refund", label: "Refund Requests", badge: openRefunds.length },
            { id: "entitlements", label: "Flagged Entitlements", badge: flaggedOrders.length },
            { id: "history", label: "Review History", badge: historyItems.length }
          ]}
        />

        {activeTab === "retest"
          ? renderRequestCards(
              openRetests,
              "No open retest requests",
              "Customer-submitted retest requests linked to reported Google Play rejections appear here."
            )
          : null}

        {activeTab === "refund"
          ? renderRequestCards(
              openRefunds,
              "No open refund requests",
              "Refund cases appear here for policy review before authorized provider reconciliation."
            )
          : null}

        {activeTab === "entitlements" ? (
          <Card
            title="Review-Required, Refunded & Disputed Entitlements"
            subtitle="Order reconciliation anomalies and refunded entitlements with preserved historical evidence"
          >
            <DataTable
              caption="Flagged entitlements and refunded orders"
              rows={flaggedOrders}
              rowKey={(o) => o.id}
              emptyTitle="No flagged entitlements"
              emptyDescription="No orders are currently in review_required, refunded, partially_refunded, or disputed state."
              columns={[
                { key: "id", header: "Order ID", render: (o) => <span className="gt-mono">{o.id}</span> },
                {
                  key: "camp",
                  header: "Campaign",
                  render: (o) =>
                    o.campaign_id ? (
                      <Link to={`/admin/campaigns/${encodeURIComponent(o.campaign_id)}`}>
                        {o.app_name || o.campaign_id}
                      </Link>
                    ) : (
                      <span className="gt-small gt-muted">Unbound plan</span>
                    )
                },
                {
                  key: "amount",
                  header: "Amount",
                  render: (o) => <span className="gt-mono">{formatMoneyMinor(o.amount_minor, o.currency)}</span>
                },
                {
                  key: "ent",
                  header: "Entitlement",
                  render: (o) => (
                    <StatusChip
                      status={o.entitlement_state}
                      label={formatStatusLabel(o.entitlement_state)}
                      tone={getOpsStatusTone(o.entitlement_state)}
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
                { key: "reason", header: "Review Reason", render: (o) => <span>{o.review_reason || "—"}</span> }
              ]}
            />
          </Card>
        ) : null}

        {activeTab === "history"
          ? renderRequestCards(
              historyItems,
              "No completed review decisions yet",
              "Previously scheduled, processing, resolved, and denied retest/refund decisions appear here."
            )
          : null}

        <StepUpActionModal
          open={Boolean(decisionTarget)}
          title={
            decisionTarget
              ? `${formatStatusLabel(decisionTarget.decision)} — ${decisionTarget.req.app_name || decisionTarget.req.id}`
              : "Confirm Decision"
          }
          description="Records an idempotent, audited policy decision. Historical QA runs remain preserved and no duplicate paid order is created."
          confirmLabel="Confirm Audited Decision"
          destructive={decisionTarget?.decision === "denied"}
          reasonLabel="Policy justification"
          reasonPlaceholder="Cite verified eligibility criteria, evidence reviewed, or provider refund status..."
          onClose={() => setDecisionTarget(null)}
          onConfirm={async ({ reason }) => {
            if (!decisionTarget) return;
            await apiClient.adminRetestRefundAction({
              request_id: decisionTarget.req.id,
              decision: decisionTarget.decision,
              reason
            });
            setBanner({
              tone: "success",
              message: `Request ${decisionTarget.req.id} updated to '${decisionTarget.decision}'.`
            });
            void queryClient.invalidateQueries({ queryKey: ["admin", user?.id, "retest-refund"] });
            void queryClient.invalidateQueries({ queryKey: ["admin", user?.id, "orders"] });
          }}
        />
      </div>
    </AdminShell>
  );
};
