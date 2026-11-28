import React, { useMemo, useState } from "react";
import { Check, CheckCircle2, Copy, Download, Printer, RotateCcw, ShieldCheck } from "lucide-react";
import { PlayReadinessCard } from "../../components/PlayReadinessCard";
import { ShareProofCard } from "../../components/ShareProofCard";
import {
  Alert,
  Button,
  Card,
  EmptyState,
  FormField,
  Skeleton
} from "../../components/Primitives";
import { formatDateTime, formatPlanName } from "../../lib/format";
import type {
  CampaignDetailResponse,
  CampaignSummary,
  GoogleOutcomeState,
  ProductionAccessAnswersResponse
} from "../../lib/types";
import type { CampaignTab } from "./campaignHelpers";

export interface CampaignProductionTabProps {
  campaignId: string;
  campaign: CampaignSummary;
  detail: CampaignDetailResponse;
  targetDays: number;
  answersLoading: boolean;
  answersData: ProductionAccessAnswersResponse | null;
  editedAnswers: Record<string, string>;
  onEditAnswer: (key: string, val: string) => void;
  onResetAnswers: () => void;
  copiedKey: string | null;
  onCopyAnswer: (key: string, text: string) => void;
  onExportMarkdown: () => void;
  onExportJson: () => void;
  decisionState: Exclude<GoogleOutcomeState, "verified_outcome">;
  onDecisionStateChange: (next: Exclude<GoogleOutcomeState, "verified_outcome">) => void;
  googleDays: string;
  onGoogleDaysChange: (next: string) => void;
  decisionNotes: string;
  onDecisionNotesChange: (next: string) => void;
  savingDecision: boolean;
  decisionErr: string | null;
  onSaveDecision: (ev: React.FormEvent) => void;
  onOpenRetest: () => void;
  onSelectTab: (tab: CampaignTab) => void;
}

const PRE_SUBMISSION_GATES = [
  {
    id: "gate_12_14",
    label: "12+ opted-in testers verified for 14 consecutive days inside Google Play Console"
  },
  {
    id: "gate_build_update",
    label: "Shipped at least one updated build during closed testing reflecting tester feedback"
  },
  {
    id: "gate_feedback_reviewed",
    label: "Reviewed open bug reports and documented specific UI or stability fixes"
  },
  {
    id: "gate_specific_answers",
    label: "Customized answers in your own words referencing exact tested version codes"
  },
  {
    id: "gate_independent_review",
    label: "Verified Privacy Policy & Data Safety declarations in Play Console (Google Play decides approval)"
  }
] as const;

export const CampaignProductionTab: React.FC<CampaignProductionTabProps> = ({
  campaignId,
  campaign,
  detail,
  targetDays,
  answersLoading,
  answersData,
  editedAnswers,
  onEditAnswer,
  onResetAnswers,
  copiedKey,
  onCopyAnswer,
  onExportMarkdown,
  onExportJson,
  decisionState,
  onDecisionStateChange,
  googleDays,
  onGoogleDaysChange,
  decisionNotes,
  onDecisionNotesChange,
  savingDecision,
  decisionErr,
  onSaveDecision,
  onOpenRetest,
  onSelectTab
}) => {
  const [checkedGates, setCheckedGates] = useState<Record<string, boolean>>({});
  const checkedCount = useMemo(
    () => PRE_SUBMISSION_GATES.filter((g) => checkedGates[g.id]).length,
    [checkedGates]
  );

  const hasCustomEdits = Object.keys(editedAnswers).length > 0;

  const formattedAllAnswers = useMemo(() => {
    if (answersData && answersData.sections.length > 0) {
      return answersData.sections
        .map((sec) => `## ${sec.question_title}\n${editedAnswers[sec.key] ?? sec.answer_text}`)
        .join("\n\n");
    }
    if (detail.honest_report_draft?.draft_answers?.length) {
      return detail.honest_report_draft.draft_answers
        .map((item, idx) => `## ${item.question}\n${editedAnswers[`draft_${idx}`] ?? item.evidence_backed_draft}`)
        .join("\n\n");
    }
    return "";
  }, [answersData, detail.honest_report_draft?.draft_answers, editedAnswers]);

  return (
    <div className="c-stack">
      {/* Print-Only Executive Report Header */}
      <div className="c-print-only c-print-header">
        <div className="c-print-brand">GOOtester · Closed Testing Executive Report</div>
        <div className="c-print-title">{campaign.app_name}</div>
        <div className="c-print-meta">
          <span className="c-mono">{campaign.app_package}</span> · {formatPlanName(campaign.tier)} Plan ({targetDays}{" "}
          days) · Generated {formatDateTime(detail.as_of)}
        </div>
        <div className="c-print-meta">
          Real Human Testers: {detail.human_testing.confirmed_opt_in_count ?? 0} / {detail.human_testing.target_testers}{" "}
          ({detail.human_testing.observed_days ?? 0} of {targetDays} observed days) · Automated Device QA Checks
          (separate): {detail.qa_summary.run_count ?? 0} runs ({detail.qa_summary.passed_count} passed)
        </div>
      </div>

      <div className="c-print-hide">
        <Alert tone="info" title="Prepare your Google Play Production Access application">
          Use these evidence-backed drafts to answer Google Play&apos;s Production Access questionnaire in your own
          words. Google Play makes final approval decisions independently.
        </Alert>
      </div>

      {/* Compact Executive Readiness Summary (visible on screen + print/PDF) */}
      <PlayReadinessCard campaignId={campaignId} onOpenTab={onSelectTab} compact />

      {/* Export Toolbar + Shareable Proof Link side-by-side */}
      <div className="c-bento-2 c-print-hide">
        <Card tight>
          <div className="c-stack-sm">
            <div>
              <h2 className="c-section-title">Export closed testing report</h2>
              <p className="c-subtle">Keep a record of your testing timeline, feedback, and answers.</p>
            </div>
            <div className="c-row">
              <Button size="sm" variant="secondary" onClick={onExportMarkdown}>
                <Download size={14} aria-hidden="true" />
                Markdown
              </Button>
              <Button size="sm" variant="secondary" onClick={onExportJson}>
                <Download size={14} aria-hidden="true" />
                JSON
              </Button>
              <Button size="sm" variant="secondary" onClick={() => window.print()}>
                <Printer size={14} aria-hidden="true" />
                Print
              </Button>
            </div>
          </div>
        </Card>

        <ShareProofCard campaignId={campaignId} />
      </div>

      {/* ONE unified editable Google Play Answer Co-Pilot */}
      <Card>
        <div className="c-stack-sm">
          <div className="c-row-between">
            <div>
              <h2 className="c-section-title">Google Play Answer Co-Pilot</h2>
              <p className="c-subtle c-print-hide">
                Edit any draft below to match your app&apos;s exact updates, then copy straight into Play Console.
              </p>
            </div>

            {formattedAllAnswers ? (
              <div className="c-row c-print-hide">
                {hasCustomEdits ? (
                  <Button size="sm" variant="ghost" onClick={onResetAnswers}>
                    <RotateCcw size={13} aria-hidden="true" />
                    Reset edits
                  </Button>
                ) : null}
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => onCopyAnswer("__all_answers__", formattedAllAnswers)}
                >
                  {copiedKey === "__all_answers__" ? (
                    <Check size={14} aria-hidden="true" />
                  ) : (
                    <Copy size={14} aria-hidden="true" />
                  )}
                  {copiedKey === "__all_answers__" ? "All copied" : "Copy all answers"}
                </Button>
              </div>
            ) : null}
          </div>

          {answersLoading ? (
            <div className="c-bento-2">
              <Skeleton variant="card" />
              <Skeleton variant="card" />
            </div>
          ) : answersData && answersData.sections.length > 0 ? (
            <div className="c-bento-2">
              {answersData.sections.map((sec) => {
                const value = editedAnswers[sec.key] ?? sec.answer_text;
                const words = value.trim() ? value.trim().split(/\s+/).length : 0;
                return (
                  <div key={sec.key} className="c-card c-card-subtle c-card-tight c-stack-xs">
                    <div className="c-row-between">
                      <label htmlFor={`ans-${sec.key}`} className="c-section-title">
                        {sec.question_title}
                      </label>
                      <Button
                        size="sm"
                        variant="secondary"
                        className="c-print-hide"
                        onClick={() => onCopyAnswer(sec.key, value)}
                      >
                        {copiedKey === sec.key ? (
                          <Check size={14} aria-hidden="true" />
                        ) : (
                          <Copy size={14} aria-hidden="true" />
                        )}
                        {copiedKey === sec.key ? "Copied" : "Copy"}
                      </Button>
                    </div>
                    <textarea
                      id={`ans-${sec.key}`}
                      className="c-textarea c-textarea-tall c-print-hide"
                      value={value}
                      onChange={(e) => onEditAnswer(sec.key, e.target.value)}
                    />
                    <div className="c-print-only c-print-answer">{value}</div>
                    <div className="c-subtle c-print-hide">
                      {words} words · {value.length} characters
                    </div>
                  </div>
                );
              })}
            </div>
          ) : detail.honest_report_draft?.draft_answers?.length ? (
            <div className="c-bento-2">
              {detail.honest_report_draft.draft_answers.map((item, idx) => {
                const key = `draft_${idx}`;
                const value = editedAnswers[key] ?? item.evidence_backed_draft;
                return (
                  <div key={key} className="c-card c-card-subtle c-card-tight c-stack-xs">
                    <div className="c-row-between">
                      <label htmlFor={`ans-${key}`} className="c-section-title">
                        {item.question}
                      </label>
                      <Button
                        size="sm"
                        variant="secondary"
                        className="c-print-hide"
                        onClick={() => onCopyAnswer(key, value)}
                      >
                        {copiedKey === key ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
                        {copiedKey === key ? "Copied" : "Copy"}
                      </Button>
                    </div>
                    <textarea
                      id={`ans-${key}`}
                      className="c-textarea c-print-hide"
                      value={value}
                      onChange={(e) => onEditAnswer(key, e.target.value)}
                    />
                    <div className="c-print-only c-print-answer">{value}</div>
                  </div>
                );
              })}
            </div>
          ) : (
            <EmptyState
              icon={<ShieldCheck size={20} aria-hidden="true" />}
              title="Drafts will populate as testing runs"
              description="Once human tester check-ins and feedback are recorded, your custom answers will appear here."
            />
          )}
        </div>
      </Card>

      {/* Google Play Pre-Submission Gate Checklist + Outcome Tracker */}
      <div className="c-bento-2 c-print-hide">
        <Card>
          <div className="c-stack-sm">
            <div className="c-row-between">
              <div>
                <h2 className="c-section-title">Play Console Pre-Submission Gate</h2>
                <p className="c-subtle">
                  Final verification checklist before clicking Apply for Production in Google Play Console.
                </p>
              </div>
              <span className="c-plan-pill">
                {checkedCount} / {PRE_SUBMISSION_GATES.length} checked
              </span>
            </div>

            <ul className="c-gate-list" aria-label="Google Play pre-submission checklist">
              {PRE_SUBMISSION_GATES.map((gate) => {
                const checked = Boolean(checkedGates[gate.id]);
                return (
                  <li key={gate.id} className="c-gate-item" data-checked={checked}>
                    <label className="c-checkbox-row">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) =>
                          setCheckedGates((prev) => ({ ...prev, [gate.id]: e.target.checked }))
                        }
                      />
                      <span>{gate.label}</span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </div>
        </Card>

        <Card>
          <form className="c-stack" onSubmit={onSaveDecision}>
            <div className="c-row-between">
              <div>
                <h2 className="c-section-title">Google Play Submission Outcome</h2>
                <p className="c-subtle">
                  Let us know when you submit for Production Access or receive a decision from Google Play.
                </p>
              </div>
              <Button size="sm" variant="secondary" onClick={onOpenRetest}>
                Request retest or refund
              </Button>
            </div>

            <div className="c-grid-2">
              <FormField label="Submission status">
                {(fp) => (
                  <select
                    {...fp}
                    className="c-select"
                    value={decisionState}
                    onChange={(e) =>
                      onDecisionStateChange(e.target.value as Exclude<GoogleOutcomeState, "verified_outcome">)
                    }
                  >
                    <option value="not_reported">Not submitted yet</option>
                    <option value="reported_submitted">Submitted — awaiting Google Play review</option>
                    <option value="reported_approved">Approved for Production Access</option>
                    <option value="reported_rejected">Rejected — Google requested more testing</option>
                  </select>
                )}
              </FormField>

              <FormField label="Play Console consecutive days (optional)">
                {(fp) => (
                  <input
                    {...fp}
                    type="number"
                    min={0}
                    max={365}
                    className="c-input"
                    placeholder="e.g. 14"
                    value={googleDays}
                    onChange={(e) => onGoogleDaysChange(e.target.value)}
                  />
                )}
              </FormField>
            </div>

            <FormField label="Notes (optional)">
              {(fp) => (
                <textarea
                  {...fp}
                  className="c-textarea"
                  placeholder="Any notes from Google Play Console..."
                  value={decisionNotes}
                  onChange={(e) => onDecisionNotesChange(e.target.value)}
                />
              )}
            </FormField>

            {decisionErr ? <Alert tone="danger">{decisionErr}</Alert> : null}

            <div>
              <Button type="submit" variant="primary" loading={savingDecision}>
                <CheckCircle2 size={15} aria-hidden="true" />
                Save Play Console outcome
              </Button>
            </div>
          </form>
        </Card>
      </div>

      {/* Print-Only Honest Disclosure Footer */}
      <div className="c-print-only c-print-footer">
        Prepared by GOOtester. Automated real-device QA checks are tracked separately from real human closed testers.
        Google Play makes all final Production Access approval decisions independently.
      </div>
    </div>
  );
};
