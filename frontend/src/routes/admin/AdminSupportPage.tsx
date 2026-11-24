import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Lock, MessageSquare, RefreshCw } from "lucide-react";
import {
  AdminShell,
  AlertBanner,
  Button,
  Card,
  EmptyState,
  FormField,
  StatusChip
} from "../../components";
import { apiClient } from "../../api/client";
import type { SupportTicket, SupportTicketState } from "../../api/types";
import { formatTimestampUtc } from "../../design/tokens";
import { useAuth } from "../../hooks/useAuth";
import {
  OpsErrorState,
  OpsLoadingState,
  extractErrorDetails,
  formatStatusLabel,
  getOpsStatusTone
} from "../../features/ops";

export const AdminSupportPage: React.FC = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const [stateFilter, setStateFilter] = useState("open");
  const [searchText, setSearchText] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [replyMode, setReplyMode] = useState<"reply_customer" | "internal_note">("reply_customer");
  const [replyBody, setReplyBody] = useState("");
  const [banner, setBanner] = useState<{ tone: "success" | "error"; message: string; requestId?: string | null } | null>(
    null
  );

  const ticketsQuery = useQuery({
    queryKey: ["admin", user?.id, "support", stateFilter],
    queryFn: ({ signal }) =>
      apiClient.getAdminSupportTickets({ state: stateFilter === "all" ? undefined : stateFilter }, signal),
    enabled: Boolean(user?.id),
    retry: 1
  });

  const filteredTickets = useMemo(() => {
    const items = ticketsQuery.data?.items ?? [];
    const q = searchText.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (t) =>
        t.subject.toLowerCase().includes(q) ||
        t.id.toLowerCase().includes(q) ||
        (t.app_name || "").toLowerCase().includes(q)
    );
  }, [ticketsQuery.data?.items, searchText]);

  useEffect(() => {
    if (filteredTickets.length === 0) {
      setSelectedId(null);
      return;
    }
    if (!selectedId || !filteredTickets.some((t) => t.id === selectedId)) {
      setSelectedId(filteredTickets[0]?.id ?? null);
    }
  }, [filteredTickets, selectedId]);

  const selectedTicket: SupportTicket | null =
    filteredTickets.find((t) => t.id === selectedId) ?? filteredTickets[0] ?? null;

  const supportMutation = useMutation({
    mutationFn: (payload: {
      ticket_id: string;
      action: "reply_customer" | "internal_note" | "set_state";
      message?: string;
      state?: string;
    }) => apiClient.adminSupportAction(payload),
    onSuccess: (_res, vars) => {
      if (vars.action !== "set_state") {
        setReplyBody("");
      }
      setBanner({
        tone: "success",
        message:
          vars.action === "internal_note"
            ? "Internal ops note saved (strictly hidden from customer)."
            : vars.action === "reply_customer"
              ? "Customer-visible reply sent and recorded."
              : `Ticket status updated to '${vars.state ?? ""}'.`
      });
      void queryClient.invalidateQueries({ queryKey: ["admin", user?.id, "support"] });
    },
    onError: (err) => {
      const info = extractErrorDetails(err);
      setBanner({ tone: "error", message: info.message, requestId: info.requestId });
    }
  });

  if (!user?.id || ticketsQuery.isLoading) {
    return (
      <AdminShell title="Admin Support Desk" subtitle="Loading support inbox...">
        <OpsLoadingState cards={2} lines={6} />
      </AdminShell>
    );
  }

  if (ticketsQuery.isError || !ticketsQuery.data) {
    return (
      <AdminShell title="Admin Support Desk">
        <OpsErrorState error={ticketsQuery.error} onRetry={() => void ticketsQuery.refetch()} />
      </AdminShell>
    );
  }

  const handleReplySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicket || supportMutation.isPending) return;
    const trimmed = replyBody.trim();
    if (trimmed.length < 2) {
      setBanner({ tone: "error", message: "Enter a message before submitting." });
      return;
    }
    supportMutation.mutate({
      ticket_id: selectedTicket.id,
      action: replyMode,
      message: trimmed
    });
  };

  return (
    <AdminShell
      title={`Support Inbox (${filteredTickets.length})`}
      subtitle={`Customer ticket triage with strict separation between customer replies and internal ops notes · Updated ${formatTimestampUtc(ticketsQuery.data.as_of)}`}
      actions={
        <Button variant="secondary" size="sm" onClick={() => void ticketsQuery.refetch()}>
          <RefreshCw size={15} aria-hidden="true" />
          Refresh
        </Button>
      }
    >
      <div className="ops-page">
        {banner ? (
          <AlertBanner
            tone={banner.tone}
            message={banner.message}
            requestId={banner.requestId}
            onDismiss={() => setBanner(null)}
          />
        ) : null}

        <div className="ops-toolbar">
          <div className="ops-toolbar-group">
            <label htmlFor="support-state-filter" className="gt-small">
              Ticket State
            </label>
            <select
              id="support-state-filter"
              className="ops-select ops-select-compact"
              value={stateFilter}
              onChange={(e) => setStateFilter(e.target.value)}
            >
              <option value="open">Open</option>
              <option value="waiting_ops">Waiting on Ops</option>
              <option value="waiting_customer">Waiting on Customer</option>
              <option value="resolved">Resolved</option>
              <option value="closed">Closed</option>
              <option value="all">All tickets</option>
            </select>
          </div>

          <div className="ops-search-wrap">
            <label htmlFor="support-search" className="gt-sr-only">
              Search support tickets
            </label>
            <input
              id="support-search"
              type="search"
              className="ops-input"
              placeholder="Search subject, ticket ID, or app..."
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
            />
          </div>
        </div>

        {filteredTickets.length === 0 ? (
          <EmptyState
            title="No support tickets in this queue"
            description="Customer help requests appear here for triage and reply."
            illustration="support"
          />
        ) : (
          <div className="ops-support-split">
            {/* Ticket List Column */}
            <Card title="Tickets" padding="sm">
              <ul className="ops-ticket-list" aria-label="Support ticket list">
                {filteredTickets.map((ticket) => {
                  const isSelected = selectedTicket?.id === ticket.id;
                  return (
                    <li key={ticket.id}>
                      <button
                        type="button"
                        className={`ops-ticket-item-btn${isSelected ? " ops-ticket-item-selected" : ""}`}
                        aria-current={isSelected ? "true" : undefined}
                        onClick={() => setSelectedId(ticket.id)}
                      >
                        <div className="gt-row-between">
                          <span className="gt-mono gt-small gt-muted">#{ticket.id}</span>
                          <StatusChip
                            status={ticket.state}
                            label={formatStatusLabel(ticket.state)}
                            tone={getOpsStatusTone(ticket.state)}
                          />
                        </div>
                        <strong>{ticket.subject}</strong>
                        <div className="gt-row-between gt-small gt-muted">
                          <span>
                            {formatStatusLabel(ticket.category)}
                            {ticket.app_name ? ` · ${ticket.app_name}` : ""}
                          </span>
                          <StatusChip
                            status={ticket.priority}
                            label={formatStatusLabel(ticket.priority)}
                            tone={getOpsStatusTone(ticket.priority)}
                          />
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </Card>

            {/* Thread Detail Column */}
            {selectedTicket ? (
              <Card
                title={selectedTicket.subject}
                subtitle={`Ticket #${selectedTicket.id} · Category: ${formatStatusLabel(selectedTicket.category)} · Updated ${formatTimestampUtc(selectedTicket.updated_at)}`}
                actions={
                  <div className="ops-toolbar-group">
                    {selectedTicket.campaign_id ? (
                      <Link
                        to={`/admin/campaigns/${encodeURIComponent(selectedTicket.campaign_id)}`}
                        className="ops-inline-link"
                      >
                        View Campaign
                      </Link>
                    ) : null}
                    <label htmlFor="ticket-state-select" className="gt-sr-only">
                      Change ticket status
                    </label>
                    <select
                      id="ticket-state-select"
                      className="ops-select ops-select-compact"
                      value={selectedTicket.state}
                      disabled={supportMutation.isPending}
                      onChange={(e) =>
                        supportMutation.mutate({
                          ticket_id: selectedTicket.id,
                          action: "set_state",
                          state: e.target.value as SupportTicketState
                        })
                      }
                    >
                      <option value="open">Open</option>
                      <option value="waiting_ops">Waiting Ops</option>
                      <option value="waiting_customer">Waiting Customer</option>
                      <option value="resolved">Resolved</option>
                      <option value="closed">Closed</option>
                    </select>
                  </div>
                }
              >
                <div className="gt-stack-md">
                  <ul className="ops-thread-list" aria-label="Ticket conversation messages">
                    {selectedTicket.messages.map((msg) => {
                      const isInternal = msg.visibility === "internal_only";
                      return (
                        <li
                          key={msg.id}
                          className={`ops-message-bubble ${isInternal ? "ops-message-internal" : "ops-message-customer"}`}
                        >
                          <div className="gt-row-between">
                            <div className="gt-row">
                              {isInternal ? (
                                <Lock size={14} aria-hidden="true" />
                              ) : (
                                <MessageSquare size={14} aria-hidden="true" />
                              )}
                              <strong>{msg.author_alias}</strong>
                              <StatusChip
                                status={msg.visibility}
                                label={isInternal ? "Internal Note (Hidden from Customer)" : "Customer Visible"}
                                tone={isInternal ? "warning" : "info"}
                              />
                            </div>
                            <span className="gt-small gt-muted">{formatTimestampUtc(msg.created_at)}</span>
                          </div>
                          <p className="ops-message-body">{msg.body}</p>
                        </li>
                      );
                    })}
                  </ul>

                  <form onSubmit={handleReplySubmit} className="gt-stack-sm">
                    <div className="ops-filter-pills" role="group" aria-label="Reply visibility mode">
                      <button
                        type="button"
                        className={`ops-pill-btn${replyMode === "reply_customer" ? " ops-pill-active" : ""}`}
                        aria-pressed={replyMode === "reply_customer"}
                        onClick={() => setReplyMode("reply_customer")}
                      >
                        <MessageSquare size={14} aria-hidden="true" />
                        Customer-Visible Reply
                      </button>
                      <button
                        type="button"
                        className={`ops-pill-btn${replyMode === "internal_note" ? " ops-pill-active" : ""}`}
                        aria-pressed={replyMode === "internal_note"}
                        onClick={() => setReplyMode("internal_note")}
                      >
                        <Lock size={14} aria-hidden="true" />
                        Internal Ops Note Only
                      </button>
                    </div>

                    <FormField
                      id="admin-support-composer"
                      label={
                        replyMode === "internal_note"
                          ? "Internal ops note (never visible to customer)"
                          : "Reply to customer (visible in customer support inbox)"
                      }
                      hint="Never request Play Console passwords or secret keys from developers."
                      required
                    >
                      <textarea
                        id="admin-support-composer"
                        className="ops-textarea"
                        value={replyBody}
                        onChange={(e) => setReplyBody(e.target.value)}
                        placeholder={
                          replyMode === "internal_note"
                            ? "Add an internal triage note for the ops team..."
                            : "Write a clear, helpful reply for the developer..."
                        }
                        disabled={supportMutation.isPending}
                        required
                      />
                    </FormField>

                    <div className="gt-row">
                      <Button
                        variant={replyMode === "internal_note" ? "secondary" : "primary"}
                        type="submit"
                        loading={supportMutation.isPending}
                      >
                        {replyMode === "internal_note" ? "Save Internal Note" : "Send Customer Reply"}
                      </Button>
                    </div>
                  </form>
                </div>
              </Card>
            ) : null}
          </div>
        )}
      </div>
    </AdminShell>
  );
};
