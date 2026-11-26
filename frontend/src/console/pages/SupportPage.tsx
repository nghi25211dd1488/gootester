import React, { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { MessageSquare, Plus, Send } from "lucide-react";
import { ConsoleShell } from "../components/ConsoleShell";
import {
  Alert,
  Button,
  Card,
  EmptyState,
  FormField,
  Skeleton,
  StatusBadge,
  useToast
} from "../components/Primitives";
import { consoleApi } from "../lib/api";
import { formatDateTime } from "../lib/format";
import { ConsoleApiError, type SupportTicket } from "../lib/types";

function ticketTone(state: SupportTicket["state"]): "success" | "warning" | "info" | "neutral" {
  if (state === "resolved" || state === "closed") return "success";
  if (state === "waiting_customer") return "warning";
  if (state === "open" || state === "waiting_ops") return "info";
  return "neutral";
}

function ticketLabel(state: SupportTicket["state"]): string {
  if (state === "waiting_customer") return "Reply Needed";
  if (state === "waiting_ops") return "In Review";
  if (state === "resolved") return "Resolved";
  if (state === "closed") return "Closed";
  return "Open";
}

export const SupportPage: React.FC = () => {
  const queryClient = useQueryClient();
  const { pushToast } = useToast();

  const ticketsQuery = useQuery({
    queryKey: ["console", "support"],
    queryFn: ({ signal }) => consoleApi.getSupportTickets(signal)
  });

  const overviewQuery = useQuery({
    queryKey: ["console", "overview"],
    queryFn: ({ signal }) => consoleApi.getOverview(signal),
    staleTime: 60_000
  });

  const tickets = ticketsQuery.data?.items ?? [];
  const apps = overviewQuery.data?.recent_apps ?? [];

  const [selectedId, setSelectedId] = useState<string | "new">("new");
  const [category, setCategory] = useState<SupportTicket["category"]>("setup");
  const [campaignId, setCampaignId] = useState("");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [creating, setCreating] = useState(false);
  const [createErr, setCreateErr] = useState<string | null>(null);

  const [replyText, setReplyText] = useState("");
  const [replying, setReplying] = useState(false);
  const [replyErr, setReplyErr] = useState<string | null>(null);

  // Auto-select first ticket if one exists and user hasn't started drafting
  useEffect(() => {
    if (tickets.length > 0 && selectedId === "new" && !subject && !message) {
      setSelectedId(tickets[0]!.id);
    }
  }, [tickets, selectedId, subject, message]);

  const activeTicket = selectedId === "new" ? null : (tickets.find((t) => t.id === selectedId) ?? null);

  const handleCreateTicket = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setCreateErr(null);
    if (subject.trim().length < 4) {
      setCreateErr("Enter a clear subject (at least 4 characters).");
      return;
    }
    if (message.trim().length < 10) {
      setCreateErr("Describe your question or issue in at least 10 characters.");
      return;
    }
    setCreating(true);
    try {
      const res = await consoleApi.createSupportTicket({
        category,
        campaign_id: campaignId || null,
        subject: subject.trim(),
        message: message.trim()
      });
      setSubject("");
      setMessage("");
      setCampaignId("");
      await queryClient.invalidateQueries({ queryKey: ["console", "support"] });
      setSelectedId(res.ticket.id);
      pushToast({ title: "Support message sent", tone: "success" });
    } catch (err) {
      setCreateErr(err instanceof ConsoleApiError ? err.message : "Could not create support ticket.");
    } finally {
      setCreating(false);
    }
  };

  const handleReply = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!activeTicket) return;
    setReplyErr(null);
    if (replyText.trim().length < 2) {
      setReplyErr("Write a reply message first.");
      return;
    }
    setReplying(true);
    try {
      await consoleApi.replySupportTicket({
        ticket_id: activeTicket.id,
        message: replyText.trim()
      });
      setReplyText("");
      await queryClient.invalidateQueries({ queryKey: ["console", "support"] });
      pushToast({ title: "Reply sent", tone: "success" });
    } catch (err) {
      setReplyErr(err instanceof ConsoleApiError ? err.message : "Could not send your reply.");
    } finally {
      setReplying(false);
    }
  };

  return (
    <ConsoleShell title="Support" breadcrumbs={[{ label: "My Apps", to: "/app" }, { label: "Support" }]}>
      <div className="c-stack">
        <div className="c-page-head">
          <div>
            <h1 className="c-page-title">Support</h1>
            <p className="c-page-subtitle">
              Get help with Play Console setup, closed testing progress, or billing.
              {ticketsQuery.data?.support_email ? ` Direct email: ${ticketsQuery.data.support_email}` : ""}
            </p>
          </div>
          <div className="c-page-actions">
            <Button variant="primary" onClick={() => setSelectedId("new")}>
              <Plus size={15} aria-hidden="true" />
              New Message
            </Button>
          </div>
        </div>

        {ticketsQuery.isError ? (
          <Alert tone="danger" title="Could not load support tickets">
            {ticketsQuery.error instanceof ConsoleApiError
              ? ticketsQuery.error.message
              : "Please try refreshing."}
          </Alert>
        ) : null}

        <div className="c-support-grid">
          {/* Left column: Ticket list */}
          <Card tight>
            <div className="c-stack-sm">
              <div className="c-row-between">
                <h2 className="c-section-title">Your conversations</h2>
                <span className="c-subtle">{tickets.length}</span>
              </div>

              {ticketsQuery.isLoading ? (
                <div className="c-stack-xs">
                  <Skeleton variant="card" />
                  <Skeleton variant="card" />
                </div>
              ) : tickets.length === 0 ? (
                <p className="c-muted">No conversations yet. Send us a message on the right anytime.</p>
              ) : (
                <div className="c-stack-xs">
                  {tickets.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      className="c-ticket-item"
                      data-active={selectedId === t.id}
                      onClick={() => {
                        setSelectedId(t.id);
                        setReplyErr(null);
                      }}
                    >
                      <div className="c-row-between">
                        <StatusBadge label={ticketLabel(t.state)} tone={ticketTone(t.state)} />
                        <span className="c-subtle">{formatDateTime(t.updated_at)}</span>
                      </div>
                      <span className="c-ticket-subject">{t.subject}</span>
                      <span className="c-subtle">{t.app_name || t.category}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </Card>

          {/* Right column: Active conversation OR New ticket form */}
          <Card>
            {activeTicket ? (
              <div className="c-stack">
                <div className="c-row-between">
                  <div>
                    <h2 className="c-section-title">{activeTicket.subject}</h2>
                    <span className="c-subtle">
                      Category: {activeTicket.category} · Opened {formatDateTime(activeTicket.created_at)}
                    </span>
                  </div>
                  <StatusBadge label={ticketLabel(activeTicket.state)} tone={ticketTone(activeTicket.state)} />
                </div>

                <div className="c-msg-list">
                  {activeTicket.messages.length === 0 ? (
                    <EmptyState
                      icon={<MessageSquare size={18} aria-hidden="true" />}
                      title="No messages yet"
                      description="Send a message below to continue."
                    />
                  ) : (
                    activeTicket.messages.map((m) => (
                      <div key={m.id} className="c-msg" data-role={m.author_role}>
                        <div className="c-row-between">
                          <strong>{m.author_role === "customer" ? "You" : m.author_alias || "GOOtester Support"}</strong>
                          <span className="c-subtle">{formatDateTime(m.created_at)}</span>
                        </div>
                        <p className="c-msg-body">{m.body}</p>
                      </div>
                    ))
                  )}
                </div>

                {activeTicket.state !== "closed" ? (
                  <form className="c-stack-sm" onSubmit={(ev) => void handleReply(ev)}>
                    <FormField label="Reply">
                      {(fp) => (
                        <textarea
                          {...fp}
                          className="c-textarea"
                          placeholder="Write your reply..."
                          value={replyText}
                          onChange={(e) => setReplyText(e.target.value)}
                        />
                      )}
                    </FormField>
                    {replyErr ? <Alert tone="danger">{replyErr}</Alert> : null}
                    <div>
                      <Button type="submit" variant="primary" loading={replying}>
                        <Send size={14} aria-hidden="true" />
                        Send reply
                      </Button>
                    </div>
                  </form>
                ) : (
                  <Alert tone="info">This conversation is closed. Start a new message if you need more help.</Alert>
                )}
              </div>
            ) : (
              <form className="c-stack" onSubmit={(ev) => void handleCreateTicket(ev)}>
                <div>
                  <h2 className="c-section-title">Start a new support conversation</h2>
                  <p className="c-subtle">
                    Never include passwords, API keys, or private service account keys in support messages.
                  </p>
                </div>

                <div className="c-grid-2">
                  <FormField label="Topic">
                    {(fp) => (
                      <select
                        {...fp}
                        className="c-select"
                        value={category}
                        onChange={(e) => setCategory(e.target.value as SupportTicket["category"])}
                      >
                        <option value="setup">Play Console Setup</option>
                        <option value="testing">Closed Testing Progress</option>
                        <option value="billing">Billing &amp; Receipts</option>
                        <option value="retest">Retest or Refund</option>
                        <option value="technical">Technical Issue</option>
                        <option value="other">Other</option>
                      </select>
                    )}
                  </FormField>

                  <FormField label="Related app (optional)">
                    {(fp) => (
                      <select
                        {...fp}
                        className="c-select"
                        value={campaignId}
                        onChange={(e) => setCampaignId(e.target.value)}
                      >
                        <option value="">General account question</option>
                        {apps.map((a) => (
                          <option key={a.campaign_id} value={a.campaign_id}>
                            {a.name} ({a.package_id})
                          </option>
                        ))}
                      </select>
                    )}
                  </FormField>
                </div>

                <FormField label="Subject">
                  {(fp) => (
                    <input
                      {...fp}
                      type="text"
                      className="c-input"
                      placeholder="Short summary of your question"
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                    />
                  )}
                </FormField>

                <FormField label="Message" rightMeta={`${message.trim().length} / 10+ chars`}>
                  {(fp) => (
                    <textarea
                      {...fp}
                      className="c-textarea c-textarea-tall"
                      placeholder="Describe what you need help with..."
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                    />
                  )}
                </FormField>

                {createErr ? <Alert tone="danger">{createErr}</Alert> : null}

                <div>
                  <Button type="submit" variant="primary" loading={creating}>
                    <Send size={14} aria-hidden="true" />
                    Send support message
                  </Button>
                </div>
              </form>
            )}
          </Card>
        </div>
      </div>
    </ConsoleShell>
  );
};
