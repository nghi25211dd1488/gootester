import React, { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Mail, MessageSquarePlus, Send } from "lucide-react";
import {
  AlertBanner,
  Button,
  Card,
  CopyBlock,
  CustomerShell,
  EmptyState,
  FormField,
  InlineErrorSummary,
  Skeleton,
  StatusChip
} from "../../components";
import { apiClient } from "../../api/client";
import { supportTicketCreateSchema } from "../../api/schemas";
import { ApiClientError, type SupportTicket } from "../../api/types";
import { formatMoneyMinor, formatTimestampUtc } from "../../design/tokens";
import { useCustomerDashboard, useCustomerPurchases } from "../../features/customer/hooks";
import { useAuth } from "../../hooks/useAuth";
import "../../features/customer/customer.css";

const QUICK_CATEGORIES: Array<{
  id: SupportTicket["category"];
  label: string;
}> = [
  { id: "billing", label: "Payment, order, or refund help" },
  { id: "setup", label: "Play Console setup help" },
  { id: "testing", label: "Question about my app testing" },
  { id: "retest", label: "Retest or production access question" },
  { id: "technical", label: "Technical / CI issue" },
  { id: "other", label: "Other question" }
];

export const CustomerSupportPage: React.FC = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const dashboardQuery = useCustomerDashboard({ limit: 50, offset: 0 });
  const purchasesQuery = useCustomerPurchases();

  const ticketsQuery = useQuery({
    queryKey: ["customer", user?.id ?? "anon", "support"],
    queryFn: ({ signal }) => apiClient.getCustomerSupportTickets(signal),
    enabled: Boolean(user?.id),
    staleTime: 15_000,
    retry: 1
  });

  const initialCategory = (searchParams.get("category") || (searchParams.get("order_id") ? "billing" : "testing")) as SupportTicket["category"];
  const initialCampaign = searchParams.get("campaign_id") || "";
  const initialOrder = searchParams.get("order_id") || "";
  const autoOpenNew = Boolean(searchParams.get("category") || searchParams.get("order_id") || searchParams.get("campaign_id"));

  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
  const [showNewForm, setShowNewForm] = useState<boolean>(autoOpenNew);

  const [campaignId, setCampaignId] = useState(initialCampaign);
  const [orderId, setOrderId] = useState(initialOrder);
  const [category, setCategory] = useState<SupportTicket["category"]>(
    QUICK_CATEGORIES.some((c) => c.id === initialCategory) ? initialCategory : "billing"
  );
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [formErrors, setFormErrors] = useState<string[]>([]);
  const [submitError, setSubmitError] = useState<{ message: string; requestId?: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [replyText, setReplyText] = useState("");
  const [replying, setReplying] = useState(false);
  const [replyError, setReplyError] = useState<{ message: string; requestId?: string } | null>(null);

  const tickets = ticketsQuery.data?.items ?? [];
  const supportEmail = ticketsQuery.data?.support_email || "";
  const orders = purchasesQuery.data?.items ?? [];

  const activeTicket = useMemo(() => {
    if (showNewForm) return null;
    if (selectedTicketId) {
      return tickets.find((t) => t.id === selectedTicketId) ?? tickets[0] ?? null;
    }
    return tickets[0] ?? null;
  }, [showNewForm, selectedTicketId, tickets]);

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormErrors([]);
    setSubmitError(null);

    const parsed = supportTicketCreateSchema.safeParse({
      campaign_id: campaignId || null,
      order_id: orderId || null,
      category,
      subject,
      message
    });
    if (!parsed.success) {
      setFormErrors(parsed.error.issues.map((i) => i.message));
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiClient.createSupportTicket({
        campaign_id: parsed.data.campaign_id || null,
        order_id: parsed.data.order_id || null,
        category: parsed.data.category,
        subject: parsed.data.subject,
        message: parsed.data.message
      });
      setSubject("");
      setMessage("");
      setShowNewForm(false);
      setSelectedTicketId(res.ticket.id);
      await queryClient.invalidateQueries({ queryKey: ["customer", user?.id ?? "anon", "support"] });
    } catch (err) {
      if (err instanceof ApiClientError) {
        setSubmitError({ message: err.message, requestId: err.requestId });
      } else {
        setSubmitError({ message: "Could not submit your support request right now. Please try again." });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTicket || !replyText.trim() || replying) return;
    setReplyError(null);
    setReplying(true);
    try {
      await apiClient.replySupportTicket({
        ticket_id: activeTicket.id,
        message: replyText.trim()
      });
      setReplyText("");
      await queryClient.invalidateQueries({ queryKey: ["customer", user?.id ?? "anon", "support"] });
    } catch (err) {
      if (err instanceof ApiClientError) {
        setReplyError({ message: err.message, requestId: err.requestId });
      } else {
        setReplyError({ message: "Could not send reply right now." });
      }
    } finally {
      setReplying(false);
    }
  };

  return (
    <CustomerShell
      title="Support"
      subtitle="Get help with an order, an unconnected plan, Play Console setup, or active testing."
      breadcrumbs={[
        { label: "Overview", href: "/app" },
        { label: "Support" }
      ]}
      actions={
        <Button
          variant="primary"
          onClick={() => {
            setShowNewForm(true);
            setSelectedTicketId(null);
          }}
        >
          <MessageSquarePlus size={16} aria-hidden="true" />
          <span>New support request</span>
        </Button>
      }
    >
      <div className="gt-stack-lg">
        <AlertBanner
          tone="info"
          title="Keep your credentials private"
          message="Never include Google Play Console passwords, 2FA backup codes, signing keystores, or raw API keys in support messages."
        />

        {ticketsQuery.isError ? (
          <AlertBanner
            tone="warning"
            title="Support ticket portal temporarily unavailable"
            message={
              ticketsQuery.error instanceof ApiClientError
                ? ticketsQuery.error.message
                : "Could not load your support tickets."
            }
            requestId={ticketsQuery.error instanceof ApiClientError ? ticketsQuery.error.requestId : undefined}
          />
        ) : null}

        <div className="gt-split-layout">
          <div className="gt-stack-md">
            <Card title="Start by topic" subtitle="Pick a category to open a pre-filled request.">
              <div className="gt-stack-xs">
                {QUICK_CATEGORIES.map((cat) => (
                  <Button
                    key={cat.id}
                    variant={showNewForm && category === cat.id ? "primary" : "secondary"}
                    fullWidth
                    onClick={() => {
                      setCategory(cat.id);
                      setShowNewForm(true);
                    }}
                  >
                    {cat.label}
                  </Button>
                ))}
              </div>
            </Card>

            {ticketsQuery.isLoading ? (
              <Card title="Your tickets">
                <Skeleton lines={4} />
              </Card>
            ) : tickets.length > 0 ? (
              <Card title={`Your support tickets (${tickets.length})`}>
                <div className="gt-stack-xs">
                  {tickets.map((t) => {
                    const isSelected = !showNewForm && activeTicket?.id === t.id;
                    return (
                      <Button
                        key={t.id}
                        variant={isSelected ? "primary" : "secondary"}
                        fullWidth
                        onClick={() => {
                          setSelectedTicketId(t.id);
                          setShowNewForm(false);
                        }}
                      >
                        <span className="gt-row-between gt-cta-full">
                          <span>{t.subject}</span>
                          <StatusChip status={t.state} />
                        </span>
                      </Button>
                    );
                  })}
                </div>
              </Card>
            ) : null}

            {supportEmail ? (
              <Card muted title="Direct support email">
                <div className="gt-stack-sm">
                  <CopyBlock label="Verified support channel" value={supportEmail} />
                  <a href={`mailto:${supportEmail}`} className="gt-cta-link gt-cta-secondary">
                    <Mail size={15} aria-hidden="true" />
                    <span>Email {supportEmail}</span>
                  </a>
                </div>
              </Card>
            ) : null}
          </div>

          <div>
            {showNewForm ? (
              <Card
                title="Open a new support request"
                subtitle="You can link either a paid order (even before connecting an app) or an existing Android app."
              >
                <form onSubmit={handleCreateTicket} noValidate className="gt-stack-md">
                  <InlineErrorSummary errors={formErrors} />
                  {submitError ? (
                    <AlertBanner tone="error" message={submitError.message} requestId={submitError.requestId} />
                  ) : null}

                  <FormField
                    id="support-order"
                    label="Related order (optional)"
                    hint="Use this for payment, receipt, promo, or refund questions — even before connecting an app."
                  >
                    <select
                      id="support-order"
                      className="gt-select"
                      value={orderId}
                      onChange={(e) => setOrderId(e.target.value)}
                    >
                      <option value="">No specific order</option>
                      {orders.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.plan_snapshot.name} · {formatMoneyMinor(o.amount_cents, o.currency)} · {o.id}
                          {o.app?.name ? ` (${o.app.name})` : " (Not connected yet)"}
                        </option>
                      ))}
                    </select>
                  </FormField>

                  <FormField id="support-campaign" label="Related Android app (optional)">
                    <select
                      id="support-campaign"
                      className="gt-select"
                      value={campaignId}
                      onChange={(e) => setCampaignId(e.target.value)}
                    >
                      <option value="">No specific app</option>
                      {(dashboardQuery.data?.campaigns ?? []).map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.app_name} ({c.app_package})
                        </option>
                      ))}
                    </select>
                  </FormField>

                  <FormField id="support-category" label="Topic" required>
                    <select
                      id="support-category"
                      className="gt-select"
                      value={category}
                      onChange={(e) => setCategory(e.target.value as SupportTicket["category"])}
                    >
                      {QUICK_CATEGORIES.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </FormField>

                  <FormField id="support-subject" label="Subject" required>
                    <input
                      id="support-subject"
                      type="text"
                      className="gt-input"
                      placeholder="Short summary of your issue"
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                      required
                    />
                  </FormField>

                  <FormField
                    id="support-message"
                    label="Details"
                    hint="Include any error reference ID if relevant. Never paste passwords or secrets."
                    required
                  >
                    <textarea
                      id="support-message"
                      className="gt-textarea"
                      placeholder="Describe what happened and what you need help with..."
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      required
                    />
                  </FormField>

                  <div className="gt-row">
                    <Button type="submit" variant="primary" loading={submitting} disabled={submitting}>
                      <Send size={15} aria-hidden="true" />
                      <span>Submit support ticket</span>
                    </Button>
                    {tickets.length > 0 ? (
                      <Button type="button" variant="secondary" onClick={() => setShowNewForm(false)}>
                        Cancel
                      </Button>
                    ) : null}
                  </div>
                </form>
              </Card>
            ) : activeTicket ? (
              <Card
                title={activeTicket.subject}
                subtitle={`Ticket ${activeTicket.id}${activeTicket.order_id ? ` · Order ${activeTicket.order_id}` : ""} · Category: ${activeTicket.category} · Updated ${formatTimestampUtc(activeTicket.updated_at)}`}
                actions={<StatusChip status={activeTicket.state} />}
              >
                <div className="gt-stack-md">
                  <div className="gt-message-list" role="log" aria-label="Support conversation messages">
                    {activeTicket.messages
                      .filter((m) => m.visibility === "customer_visible")
                      .map((m) => (
                        <article
                          key={m.id}
                          className={`gt-message-bubble ${
                            m.author_role === "customer" ? "gt-message-customer" : "gt-message-ops"
                          }`}
                        >
                          <div className="gt-row-between">
                            <strong>{m.author_alias}</strong>
                            <span className="gt-small gt-muted">{formatTimestampUtc(m.created_at)}</span>
                          </div>
                          <p className="gt-mt-xs gt-mb-0">{m.body}</p>
                        </article>
                      ))}
                  </div>

                  {activeTicket.state !== "closed" ? (
                    <form onSubmit={handleReply} noValidate className="gt-stack-sm gt-card-actions-bar">
                      {replyError ? (
                        <AlertBanner tone="error" message={replyError.message} requestId={replyError.requestId} />
                      ) : null}
                      <FormField id="support-reply" label="Add a reply">
                        <textarea
                          id="support-reply"
                          className="gt-textarea"
                          placeholder="Write your reply (no passwords or secrets)..."
                          value={replyText}
                          onChange={(e) => setReplyText(e.target.value)}
                        />
                      </FormField>
                      <div>
                        <Button
                          type="submit"
                          variant="primary"
                          loading={replying}
                          disabled={replying || !replyText.trim()}
                        >
                          <Send size={15} aria-hidden="true" />
                          <span>Send reply</span>
                        </Button>
                      </div>
                    </form>
                  ) : (
                    <AlertBanner
                      tone="info"
                      message="This ticket is closed. Open a new support request if you need additional assistance."
                    />
                  )}
                </div>
              </Card>
            ) : (
              <Card>
                <EmptyState
                  title="No support requests yet"
                  description="Pick a topic on the left or start a new request. You can link an order even before connecting an Android app."
                  illustration="support"
                  action={
                    <Button variant="primary" onClick={() => setShowNewForm(true)}>
                      <MessageSquarePlus size={16} aria-hidden="true" />
                      <span>New support request</span>
                    </Button>
                  }
                />
              </Card>
            )}
          </div>
        </div>
      </div>
    </CustomerShell>
  );
};
