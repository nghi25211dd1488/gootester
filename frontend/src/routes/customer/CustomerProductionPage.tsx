import React, { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, ClipboardCheck, ExternalLink, ShieldAlert, Sparkles } from "lucide-react";
import {
  AlertBanner,
  Button,
  Card,
  CopyBlock,
  CustomerShell,
  FormField,
  ProvenanceBadge,
  Skeleton,
  StatusChip
} from "../../components";
import { apiClient } from "../../api/client";
import { googleDecisionSchema } from "../../api/schemas";
import {
  ApiClientError,
  type GoogleOutcomeState,
  type ProductionAccessAnswersResponse
} from "../../api/types";
import { formatTimestampUtc, OFFICIAL_GOOGLE_CLOSED_TESTING_URL } from "../../design/tokens";
import { CampaignSubNav } from "../../features/customer/CampaignSubNav";
import { useCampaignDetail } from "../../features/customer/hooks";
import "../../features/customer/customer.css";

export const CustomerProductionPage: React.FC = () => {
  const { id: campaignId } = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  const detailQuery = useCampaignDetail(campaignId);
  const detail = detailQuery.data;

  const productionAnswersQuery = useQuery<ProductionAccessAnswersResponse>({
    queryKey: ["customer", "production-answers", campaignId],
    queryFn: ({ signal }) => apiClient.getCampaignProductionAnswers(campaignId!, signal),
    enabled: Boolean(campaignId),
    retry: false
  });
  const composedPacket = productionAnswersQuery.data;

  const [editedAnswers, setEditedAnswers] = useState<Record<number, string>>({});
  const [developerReviewed, setDeveloperReviewed] = useState(false);
  const [copiedDraft, setCopiedDraft] = useState(false);

  // User-reported Google Play decision form state
  const [decisionState, setDecisionState] = useState<
    "not_reported" | "reported_submitted" | "reported_approved" | "reported_rejected"
  >("not_reported");
  const [googleDays, setGoogleDays] = useState("");
  const [decisionNotes, setDecisionNotes] = useState("");
  const [evidenceRef, setEvidenceRef] = useState("");
  const [savingDecision, setSavingDecision] = useState(false);
  const [decisionError, setDecisionError] = useState<{ message: string; requestId?: string } | null>(null);
  const [decisionSaved, setDecisionSaved] = useState(false);

  useEffect(() => {
    const latest = detail?.latest_google_decision;
    if (!latest) return;
    if (
      latest.decision_state === "not_reported" ||
      latest.decision_state === "reported_submitted" ||
      latest.decision_state === "reported_approved" ||
      latest.decision_state === "reported_rejected"
    ) {
      setDecisionState(latest.decision_state);
    }
    if (latest.google_reported_consecutive_days !== null) {
      setGoogleDays(String(latest.google_reported_consecutive_days));
    }
  }, [detail?.latest_google_decision]);

  const handleCopyDraft = async () => {
    if (!detail || !developerReviewed) return;
    const text = detail.honest_report_draft.draft_answers
      .map((item, idx) => `Q: ${item.question}\nA: ${editedAnswers[idx] ?? item.evidence_backed_draft}`)
      .join("\n\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopiedDraft(true);
      window.setTimeout(() => setCopiedDraft(false), 3000);
    } catch {
      setCopiedDraft(false);
    }
  };

  const handleRecordDecision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!campaignId || savingDecision) return;
    setDecisionError(null);
    setDecisionSaved(false);

    const parsed = googleDecisionSchema.safeParse({
      decision_state: decisionState,
      google_reported_consecutive_days: googleDays.trim() ? Number(googleDays.trim()) : null,
      notes: decisionNotes,
      evidence_ref: evidenceRef
    });
    if (!parsed.success) {
      setDecisionError({ message: parsed.error.issues[0]?.message || "Check your decision fields." });
      return;
    }

    setSavingDecision(true);
    try {
      await apiClient.reportGoogleDecision(campaignId, {
        decision_state: parsed.data.decision_state,
        google_reported_consecutive_days: parsed.data.google_reported_consecutive_days ?? null,
        notes: parsed.data.notes || undefined,
        evidence_ref: parsed.data.evidence_ref || undefined
      });
      setDecisionSaved(true);
      setDecisionNotes("");
      setEvidenceRef("");
      await queryClient.invalidateQueries({ queryKey: ["customer"] });
    } catch (err) {
      if (err instanceof ApiClientError) {
        setDecisionError({ message: err.message, requestId: err.requestId });
      } else {
        setDecisionError({ message: "Could not save your Google Play decision update right now." });
      }
    } finally {
      setSavingDecision(false);
    }
  };

  const latestOutcome: GoogleOutcomeState =
    detail?.latest_google_decision?.decision_state ?? "not_reported";

  return (
    <CustomerShell
      title="Production Access preparation kit"
      subtitle="Review evidence-backed draft notes, inspect missing evidence, and record your Google Play review decision."
      breadcrumbs={[
        { label: "My Apps", href: "/app" },
        {
          label: detail?.campaign.app_name || "Campaign",
          href: campaignId ? `/app/campaigns/${encodeURIComponent(campaignId)}` : "/app"
        },
        { label: "Production Access" }
      ]}
    >
      {detailQuery.isLoading ? (
        <Card><Skeleton lines={6} /></Card>
      ) : detailQuery.isError || !detail ? (
        <AlertBanner
          tone="error"
          title="Could not load Production Access kit"
          message={
            detailQuery.error instanceof ApiClientError
              ? detailQuery.error.message
              : "Production Access guidance could not be loaded."
          }
          requestId={detailQuery.error instanceof ApiClientError ? detailQuery.error.requestId : undefined}
        />
      ) : (
        <div className="gt-stack-lg">
          <CampaignSubNav detail={detail} activeTab="production" />

          <AlertBanner
            tone="info"
            title="You submit directly inside Google Play Console"
            message="GOOtester does NOT submit Production Access forms to Google on your behalf and cannot guarantee Google Play approval. Always compare these notes with your own Google Play Console dashboard before applying."
            action={
              <a
                href={OFFICIAL_GOOGLE_CLOSED_TESTING_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="gt-cta-link gt-cta-secondary"
              >
                <span>Official Play Console guide</span>
                <ExternalLink size={14} aria-hidden="true" />
              </a>
            }
          />

          {/* PREREQUISITES & MISSING EVIDENCE CHECKLIST */}
          <Card
            title="Prerequisites & missing-evidence check"
            subtitle="Truthful check against recorded evidence in your campaign."
          >
            <div className="gt-stack-sm">
              <ul className="gt-feature-list">
                <li>
                  <CheckCircle2 size={16} className="gt-pill-icon" aria-hidden="true" />
                  <span>
                    <strong>Observed human opt-ins:</strong>{" "}
                    {detail.human_testing.confirmed_opt_in_count ?? "Not measured"} / {detail.human_testing.target_testers} target
                  </span>
                </li>
                <li>
                  <CheckCircle2 size={16} className="gt-pill-icon" aria-hidden="true" />
                  <span>
                    <strong>Observed local service days:</strong>{" "}
                    {detail.human_testing.observed_days ?? "Not measured"} / {detail.human_testing.service_target_days} days (verify Google&apos;s own 14-day counter in Play Console)
                  </span>
                </li>
                <li>
                  <CheckCircle2 size={16} className="gt-pill-icon" aria-hidden="true" />
                  <span>
                    <strong>Recorded human tester feedback items:</strong> {detail.feedback.length}
                  </span>
                </li>
              </ul>

              {detail.honest_report_draft.missing_evidence.length > 0 ? (
                <AlertBanner
                  tone="warning"
                  title="Missing evidence before you apply"
                  message={detail.honest_report_draft.missing_evidence.join(" · ")}
                />
              ) : null}
            </div>
          </Card>

          {/* PRODUCTION ACCESS ANSWER CO-PILOT (V12-E D1 EVIDENCE COMPOSER) */}
          {composedPacket && composedPacket.sections.length > 0 ? (
            <Card
              title="Google Play Production Access Answer Co-Pilot"
              subtitle="4 factual, copy-ready English draft answers synthesized directly from your observed Cloudflare D1 campaign, release, feedback, and physical TINNO P780 records."
            >
              <div className="gt-stack-md">
                <div className="gt-row">
                  <Sparkles size={15} className="gt-pill-icon" aria-hidden="true" />
                  <StatusChip
                    status="verified"
                    label={`Source: ${composedPacket.provenance.source}`}
                    tone="info"
                  />
                  <StatusChip
                    status="unknown"
                    label="P780 Hardware QA: counts_toward_human_testers = false"
                    tone="neutral"
                  />
                  <span className="gt-small gt-muted">
                    Human opted-in: {composedPacket.human_testers_summary.opted_in_count} /{" "}
                    {composedPacket.human_testers_summary.target_testers} · Verified P780 runs:{" "}
                    {composedPacket.p780_hardware_summary.verified_runs}
                  </span>
                </div>

                {composedPacket.missing_evidence_warnings.length > 0 ? (
                  <AlertBanner
                    tone="warning"
                    title="Truthful provenance & missing-evidence notice (INV-01)"
                    message={composedPacket.missing_evidence_warnings.join(" · ")}
                  />
                ) : null}

                {composedPacket.sections.map((section) => (
                  <CopyBlock
                    key={section.key}
                    label={section.question_title}
                    value={section.answer_text}
                    hint={`${section.word_count} words · ${section.char_count} characters · Verify against your own Google Play Console before submitting.`}
                  />
                ))}
              </div>
            </Card>
          ) : null}

          {/* EVIDENCE-BACKED DRAFT NOTES */}
          <Card
            title="Evidence-backed questionnaire draft notes"
            subtitle="Edit each note in your own words. Never submit claims unsupported by your actual Play Console records."
          >
            <div className="gt-stack-md">
              {detail.honest_report_draft.draft_answers.length === 0 ? (
                <p className="gt-small gt-muted gt-m-0">
                  Not enough observed evidence yet to pre-populate questionnaire draft notes. Complete setup and gather real tester feedback first.
                </p>
              ) : (
                <>
                  {detail.honest_report_draft.draft_answers.map((item, idx) => (
                    <div key={item.question} className="gt-stack-xs">
                      <div className="gt-row-between">
                        <label htmlFor={`prod-draft-${idx}`} className="gt-small gt-label-block">
                          {item.question}
                        </label>
                        <StatusChip
                          status={item.evidence_sufficient ? "verified" : "evidence_missing"}
                          label={item.evidence_sufficient ? "Evidence linked" : "Missing evidence — verify manually"}
                          tone={item.evidence_sufficient ? "success" : "warning"}
                        />
                      </div>
                      <textarea
                        id={`prod-draft-${idx}`}
                        className="gt-textarea"
                        value={editedAnswers[idx] ?? item.evidence_backed_draft}
                        onChange={(e) =>
                          setEditedAnswers((prev) => ({ ...prev, [idx]: e.target.value }))
                        }
                      />
                    </div>
                  ))}

                  <label htmlFor="prod-dev-reviewed" className="gt-checkbox-row">
                    <input
                      id="prod-dev-reviewed"
                      type="checkbox"
                      className="gt-checkbox-input"
                      checked={developerReviewed}
                      onChange={(e) => setDeveloperReviewed(e.target.checked)}
                    />
                    <span className="gt-small">
                      I have reviewed these draft notes against my own Google Play Console dashboard and confirm every answer accurately describes my app and real testing.
                    </span>
                  </label>

                  <div className="gt-row">
                    <Button
                      variant="primary"
                      disabled={!developerReviewed}
                      onClick={() => void handleCopyDraft()}
                    >
                      <ClipboardCheck size={16} aria-hidden="true" />
                      <span>{copiedDraft ? "Reviewed notes copied!" : "Copy reviewed draft notes"}</span>
                    </Button>
                    {!developerReviewed ? (
                      <span className="gt-small gt-muted">
                        Check the developer review confirmation above to enable copying.
                      </span>
                    ) : null}
                  </div>
                </>
              )}
            </div>
          </Card>

          {/* USER-REPORTED GOOGLE PLAY DECISION TRACKER */}
          <Card
            title="Google Play Production Access decision tracker"
            subtitle="Record your current Google Play Console decision with timestamp and source provenance."
          >
            <div className="gt-stack-md">
              <div className="gt-row">
                <StatusChip status={latestOutcome} />
                {detail.latest_google_decision ? (
                  <>
                    <ProvenanceBadge provenance={detail.latest_google_decision.source} />
                    <span className="gt-small gt-muted">
                      Recorded {formatTimestampUtc(detail.latest_google_decision.recorded_at)}
                    </span>
                  </>
                ) : (
                  <span className="gt-small gt-muted">Google decision: not reported</span>
                )}
              </div>

              {latestOutcome === "reported_rejected" ? (
                <AlertBanner
                  tone="warning"
                  title="Google Play requested additional testing or rejected Production Access"
                  message="Keep your previous testing history intact and review retest or refund eligibility under our service terms."
                  action={
                    <Link
                      to={`/app/campaigns/${encodeURIComponent(detail.campaign.id)}/retest`}
                      className="gt-cta-link gt-cta-primary"
                    >
                      Review retest / refund options
                    </Link>
                  }
                />
              ) : null}

              {decisionError ? (
                <AlertBanner tone="error" message={decisionError.message} requestId={decisionError.requestId} />
              ) : null}

              {decisionSaved ? (
                <AlertBanner
                  tone="success"
                  title="Decision recorded"
                  message="Your self-reported Google Play decision was appended with timestamp and 'customer_reported' provenance."
                />
              ) : null}

              <form onSubmit={handleRecordDecision} noValidate className="gt-stack-md">
                <div className="gt-grid-2">
                  <FormField id="google-decision-state" label="Google Play status (customer-reported)" required>
                    <select
                      id="google-decision-state"
                      className="gt-select"
                      value={decisionState}
                      onChange={(e) =>
                        setDecisionState(
                          e.target.value as
                            | "not_reported"
                            | "reported_submitted"
                            | "reported_approved"
                            | "reported_rejected"
                        )
                      }
                    >
                      <option value="not_reported">Not reported yet</option>
                      <option value="reported_submitted">Submitted application in Play Console</option>
                      <option value="reported_approved">Google approved Production Access</option>
                      <option value="reported_rejected">Google requested more testing / rejected</option>
                    </select>
                  </FormField>

                  <FormField
                    id="google-reported-days"
                    label="Google Play consecutive days shown in your Console (optional)"
                    hint="Leave blank if unknown — never guess."
                  >
                    <input
                      id="google-reported-days"
                      type="number"
                      min={0}
                      max={365}
                      className="gt-input gt-mono"
                      placeholder="e.g. 14"
                      value={googleDays}
                      onChange={(e) => setGoogleDays(e.target.value)}
                    />
                  </FormField>
                </div>

                <FormField
                  id="google-decision-notes"
                  label="Notes or Google Play feedback message (optional)"
                  hint="Do not paste Google account credentials."
                >
                  <textarea
                    id="google-decision-notes"
                    className="gt-textarea"
                    placeholder="Optional notes from Google Play Console review feedback..."
                    value={decisionNotes}
                    onChange={(e) => setDecisionNotes(e.target.value)}
                  />
                </FormField>

                <FormField id="google-decision-ref" label="Optional reference ID or note">
                  <input
                    id="google-decision-ref"
                    type="text"
                    className="gt-input"
                    placeholder="e.g. Play Console review notice date"
                    value={evidenceRef}
                    onChange={(e) => setEvidenceRef(e.target.value)}
                  />
                </FormField>

                <div className="gt-row">
                  <Button type="submit" variant="primary" loading={savingDecision} disabled={savingDecision}>
                    Save customer-reported decision
                  </Button>
                </div>
              </form>

              {detail.google_decisions.length > 0 ? (
                <div className="gt-stack-xs gt-mt-sm">
                  <strong className="gt-small">Decision history (append-only)</strong>
                  <div className="gt-table-region" role="region" aria-label="Google decision history" tabIndex={0}>
                    <table className="gt-table">
                      <caption className="gt-sr-only">Google Play decision records</caption>
                      <thead>
                        <tr>
                          <th scope="col">Recorded (UTC)</th>
                          <th scope="col">Decision</th>
                          <th scope="col">Google days</th>
                          <th scope="col">Source</th>
                          <th scope="col">Notes</th>
                        </tr>
                      </thead>
                      <tbody>
                        {detail.google_decisions.map((rec) => (
                          <tr key={rec.id}>
                            <td>{formatTimestampUtc(rec.recorded_at)}</td>
                            <td><StatusChip status={rec.decision_state} /></td>
                            <td>{rec.google_reported_consecutive_days ?? "— / Not reported"}</td>
                            <td><ProvenanceBadge provenance={rec.source} /></td>
                            <td>{rec.notes || "—"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : null}

              <div className="gt-row">
                <ShieldAlert size={15} className="gt-muted" aria-hidden="true" />
                <span className="gt-small gt-muted">
                  Customer-reported decisions are explicitly labeled &quot;customer_reported&quot; and remain distinct from admin-reviewed records.
                </span>
              </div>
            </div>
          </Card>
        </div>
      )}
    </CustomerShell>
  );
};
