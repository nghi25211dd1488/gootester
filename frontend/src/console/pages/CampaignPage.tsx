import React, { Suspense, lazy, useEffect, useRef, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, RefreshCw } from "lucide-react";
import "./campaign/campaign.css";
import { ConsoleShell } from "../components/ConsoleShell";
import {
  Alert,
  Button,
  ButtonLink,
  Drawer,
  FormField,
  Modal,
  Skeleton,
  StatusBadge,
  useToast
} from "../components/Primitives";
import { consoleApi } from "../lib/api";
import type { ApkPlayPolicyAudit } from "../lib/apkParser";
import { useConsoleAuth } from "../lib/auth";
import {
  buildMarkdownReport,
  createIdempotencyKey,
  formatPlanName,
  getAppMonogram,
  getPlainAppStatus,
  triggerTextDownload,
  validatePlayOptInUrl
} from "../lib/format";
import { ConsoleApiError, type CampaignTesterBrief, type GoogleOutcomeState } from "../lib/types";
import { CampaignOverviewTab } from "./campaign/CampaignOverviewTab";
import { parseCampaignTab, type CampaignTab } from "./campaign/campaignHelpers";

const CampaignSetupTab = lazy(() =>
  import("./campaign/CampaignSetupTab").then((m) => ({ default: m.CampaignSetupTab }))
);
const CampaignQaTab = lazy(() =>
  import("./campaign/CampaignQaTab").then((m) => ({ default: m.CampaignQaTab }))
);
const CampaignProductionTab = lazy(() =>
  import("./campaign/CampaignProductionTab").then((m) => ({ default: m.CampaignProductionTab }))
);

const TabSkeleton: React.FC = () => (
  <div className="c-stack" role="status" aria-live="polite" aria-label="Loading workspace tab">
    <Skeleton variant="title" />
    <Skeleton variant="card" />
    <Skeleton variant="card" />
  </div>
);

export const CampaignPage: React.FC<{ defaultTab?: CampaignTab }> = ({ defaultTab }) => {
  const { id: campaignId = "" } = useParams<{ id: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { defaultGoogleGroup } = useConsoleAuth();
  const { pushToast } = useToast();

  const activeTab: CampaignTab = searchParams.get("tab")
    ? parseCampaignTab(searchParams.get("tab"))
    : defaultTab || "overview";

  const setTab = (next: CampaignTab) => {
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set("tab", next);
    setSearchParams(nextParams, { replace: true });
  };

  const detailQuery = useQuery({
    queryKey: ["console", "campaign", campaignId],
    queryFn: ({ signal }) => consoleApi.getCampaignDetail(campaignId, signal),
    enabled: Boolean(campaignId)
  });

  const briefQuery = useQuery({
    queryKey: ["console", "tester-brief", campaignId],
    queryFn: ({ signal }) => consoleApi.getTesterBrief(campaignId, signal),
    enabled: Boolean(campaignId) && activeTab === "setup"
  });

  const feedbackQuery = useQuery({
    queryKey: ["console", "feedback", campaignId],
    queryFn: ({ signal }) => consoleApi.getFeedback(campaignId, signal),
    enabled: Boolean(campaignId) && activeTab === "qa"
  });

  const answersQuery = useQuery({
    queryKey: ["console", "production-answers", campaignId],
    queryFn: ({ signal }) => consoleApi.getProductionAnswers(campaignId, signal),
    enabled: Boolean(campaignId) && activeTab === "production"
  });

  const retestQuery = useQuery({
    queryKey: ["console", "retest-refund", campaignId],
    queryFn: ({ signal }) => consoleApi.getRetestRefunds(campaignId, signal),
    enabled: Boolean(campaignId) && activeTab === "production"
  });

  const detail = detailQuery.data;
  const campaign = detail?.campaign;

  // --- Copy Package ID pill feedback ---
  const [pkgCopied, setPkgCopied] = useState(false);

  // --- Play Setup tab state ---
  const [optInUrl, setOptInUrl] = useState("");
  const [groupConfirmed, setGroupConfirmed] = useState(false);
  const [setupUrlErr, setSetupUrlErr] = useState<string | null>(null);
  const [savingSetup, setSavingSetup] = useState(false);
  const [setupErr, setSetupErr] = useState<{ message: string; requestId?: string } | null>(null);
  const setupHydratedRef = useRef<string | null>(null);

  useEffect(() => {
    if (!detail || setupHydratedRef.current === detail.campaign.id) return;
    setupHydratedRef.current = detail.campaign.id;
    setOptInUrl(detail.setup?.play_optin_url || "");
    setGroupConfirmed(Boolean(detail.setup?.group_saved_attested));
  }, [detail]);

  // --- Tester Brief state ---
  const [briefPricing, setBriefPricing] = useState<NonNullable<CampaignTesterBrief["app_pricing"]>>("free");
  const [briefLogin, setBriefLogin] = useState<NonNullable<CampaignTesterBrief["login_method"]>>("none");
  const [briefAccessNotes, setBriefAccessNotes] = useState("");
  const [briefReleaseNotes, setBriefReleaseNotes] = useState("");
  const [savingBrief, setSavingBrief] = useState(false);
  const [briefErr, setBriefErr] = useState<string | null>(null);
  const briefHydratedRef = useRef<string | null>(null);

  useEffect(() => {
    const brief = briefQuery.data?.tester_brief ?? briefQuery.data?.brief;
    if (!brief || briefHydratedRef.current === campaignId) return;
    briefHydratedRef.current = campaignId;
    const pricing =
      brief.app_pricing ?? (brief.app_pricing_type === "paid" ? "paid_promo_codes" : brief.app_pricing_type);
    if (pricing) setBriefPricing(pricing);
    const login =
      brief.login_method ??
      (brief.login_type === "phone_otp"
        ? "phone_sms_otp"
        : brief.login_type && brief.login_type !== "other"
          ? brief.login_type
          : "none");
    if (login) setBriefLogin(login);
    setBriefAccessNotes(brief.demo_instructions || brief.access_notes || "");
    setBriefReleaseNotes(brief.release_notes_for_testers || brief.release_notes || "");
  }, [briefQuery.data, campaignId]);

  // --- APK Upload & Scan state ---
  const [selectedApk, setSelectedApk] = useState<File | null>(null);
  const [apkMeta, setApkMeta] = useState<{ versionName: string; versionCode?: number; sha256?: string } | null>(null);
  const [apkScan, setApkScan] = useState<{
    audit: ApkPlayPolicyAudit;
    targetSdk: number | null;
    minSdk: number | null;
    permissionsCount: number;
    nativeAbis: string[];
    fileName: string;
  } | null>(null);
  const [autoRunQa, setAutoRunQa] = useState(true);
  const [uploadingApk, setUploadingApk] = useState(false);
  const [uploadPct, setUploadPct] = useState(0);
  const [uploadErr, setUploadErr] = useState<string | null>(null);
  const apkInputRef = useRef<HTMLInputElement | null>(null);

  // --- Play Auto Sync Modal state ---
  const [syncModalOpen, setSyncModalOpen] = useState(false);
  const [saJson, setSaJson] = useState("");
  const [syncTrack, setSyncTrack] = useState("alpha");
  const [syncingPlay, setSyncingPlay] = useState(false);
  const [syncErr, setSyncErr] = useState<{ message: string; requestId?: string } | null>(null);

  // --- Feedback state ---
  const [fbFilter, setFbFilter] = useState<"all" | "open" | "resolved">("all");
  const [fbNotes, setFbNotes] = useState<Record<string, string>>({});
  const [fbBusyId, setFbBusyId] = useState<string | null>(null);
  const [fbErr, setFbErr] = useState<string | null>(null);

  // --- Production Kit state ---
  const [editedAnswers, setEditedAnswers] = useState<Record<string, string>>({});
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [decisionState, setDecisionState] = useState<Exclude<GoogleOutcomeState, "verified_outcome">>("not_reported");
  const [googleDays, setGoogleDays] = useState("");
  const [decisionNotes, setDecisionNotes] = useState("");
  const [savingDecision, setSavingDecision] = useState(false);
  const [decisionErr, setDecisionErr] = useState<string | null>(null);
  const decisionHydratedRef = useRef<string | null>(null);

  useEffect(() => {
    const latest = detail?.latest_google_decision;
    if (!detail || decisionHydratedRef.current === detail.campaign.id) return;
    decisionHydratedRef.current = detail.campaign.id;
    if (latest) {
      const ds = latest.decision_state === "verified_outcome" ? "reported_approved" : latest.decision_state;
      setDecisionState(ds);
      if (latest.google_reported_consecutive_days !== null) {
        setGoogleDays(String(latest.google_reported_consecutive_days));
      }
      setDecisionNotes(latest.notes || "");
    }
  }, [detail]);

  // --- Retest / Refund Drawer ---
  const [retestOpen, setRetestOpen] = useState(false);
  const [retestType, setRetestType] = useState<"retest" | "refund">("retest");
  const [retestReason, setRetestReason] = useState("");
  const [googleRejectionReason, setGoogleRejectionReason] = useState("");
  const [submittingRetest, setSubmittingRetest] = useState(false);
  const [retestErr, setRetestErr] = useState<string | null>(null);

  // Handlers
  const handleSaveSetup = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setSetupErr(null);
    const uErr = validatePlayOptInUrl(optInUrl);
    setSetupUrlErr(uErr);
    if (uErr) return;
    if (!groupConfirmed) {
      setSetupErr({ message: "Confirm that you added the testing Google Group and saved changes in Play Console." });
      return;
    }
    setSavingSetup(true);
    try {
      await consoleApi.runPreflight({ campaign_id: campaignId, play_optin_url: optInUrl.trim() }).catch(() => null);
      await consoleApi.launchCampaign(
        {
          campaign_id: campaignId,
          play_optin_url: optInUrl.trim(),
          group_saved_attested: true,
          group_confirmed: true
        },
        createIdempotencyKey("setup_update")
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["console", "campaign", campaignId] }),
        queryClient.invalidateQueries({ queryKey: ["console", "live-status", campaignId] }),
        queryClient.invalidateQueries({ queryKey: ["console", "readiness", campaignId] })
      ]);
      pushToast({ title: "Play Console setup saved", tone: "success" });
    } catch (err) {
      setSetupErr({
        message: err instanceof ConsoleApiError ? err.message : "Could not save Play Console setup.",
        requestId: err instanceof ConsoleApiError ? err.requestId : undefined
      });
    } finally {
      setSavingSetup(false);
    }
  };

  const handleSaveBrief = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setBriefErr(null);
    setSavingBrief(true);
    try {
      await consoleApi.saveTesterBrief(campaignId, {
        app_pricing: briefPricing,
        login_method: briefLogin,
        demo_instructions: briefAccessNotes.trim(),
        release_notes_for_testers: briefReleaseNotes.trim()
      });
      await queryClient.invalidateQueries({ queryKey: ["console", "tester-brief", campaignId] });
      pushToast({ title: "Tester instructions saved", tone: "success" });
    } catch (err) {
      setBriefErr(err instanceof ConsoleApiError ? err.message : "Could not save tester instructions.");
    } finally {
      setSavingBrief(false);
    }
  };

  const handlePickApk = async (file: File | null | undefined) => {
    setUploadErr(null);
    setApkScan(null);
    if (!file) {
      setSelectedApk(null);
      setApkMeta(null);
      return;
    }
    setSelectedApk(file);
    try {
      const { parseApkFileLocally } = await import("../lib/apkParser");
      const parsed = await parseApkFileLocally(file);
      if (parsed.is_aab) {
        setUploadErr(parsed.error || "Please select a universal .apk file rather than an .aab bundle.");
        setApkMeta(null);
        return;
      }
      setApkMeta({
        versionName: parsed.version_name || "",
        versionCode: parsed.version_code ?? undefined,
        sha256: parsed.apk_sha256
      });
      if (parsed.is_valid) {
        setApkScan({
          audit: parsed.policy_audit,
          targetSdk: parsed.target_sdk,
          minSdk: parsed.min_sdk,
          permissionsCount: parsed.permissions.length,
          nativeAbis: parsed.native_abis,
          fileName: file.name
        });
      }
    } catch {
      setApkMeta({ versionName: "" });
    }
  };

  const handleUploadApk = async () => {
    if (!selectedApk) return;
    setUploadErr(null);
    setUploadingApk(true);
    setUploadPct(5);
    try {
      await consoleApi.uploadReleaseBinary(campaignId, selectedApk, {
        version_name: apkMeta?.versionName || undefined,
        version_code: apkMeta?.versionCode,
        apk_sha256: apkMeta?.sha256,
        autoRun: autoRunQa,
        onProgress: (pct) => setUploadPct(pct)
      });
      setSelectedApk(null);
      setApkMeta(null);
      setApkScan(null);
      setUploadPct(0);
      if (apkInputRef.current) apkInputRef.current.value = "";
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["console", "campaign", campaignId] }),
        queryClient.invalidateQueries({ queryKey: ["console", "artifacts", campaignId] }),
        queryClient.invalidateQueries({ queryKey: ["console", "live-status", campaignId] }),
        queryClient.invalidateQueries({ queryKey: ["console", "readiness", campaignId] })
      ]);
      pushToast({
        title: "Build uploaded",
        description: autoRunQa ? "Automated device QA check queued." : "Release version recorded.",
        tone: "success"
      });
    } catch (err) {
      setUploadErr(err instanceof ConsoleApiError ? err.message : "APK upload failed. You can retry or pick another file.");
    } finally {
      setUploadingApk(false);
    }
  };

  const handleClearApkError = () => {
    setUploadErr(null);
    setSelectedApk(null);
    setApkMeta(null);
    setApkScan(null);
    setUploadPct(0);
    if (apkInputRef.current) apkInputRef.current.value = "";
  };

  const handlePlayAutoSync = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setSyncErr(null);
    if (!saJson.trim()) {
      setSyncErr({ message: "Paste your Google Play Service Account JSON key first." });
      return;
    }
    setSyncingPlay(true);
    try {
      const res = await consoleApi.playAutoSync(campaignId, {
        service_account_json: saJson.trim(),
        track: syncTrack.trim() || undefined,
        auto_launch: true
      });
      if (res.play_optin_url) setOptInUrl(res.play_optin_url);
      setGroupConfirmed(true);
      setSaJson("");
      setSyncModalOpen(false);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["console", "campaign", campaignId] }),
        queryClient.invalidateQueries({ queryKey: ["console", "live-status", campaignId] }),
        queryClient.invalidateQueries({ queryKey: ["console", "readiness", campaignId] })
      ]);
      pushToast({ title: "Google Play track synced", tone: "success" });
    } catch (err) {
      setSyncErr({
        message: err instanceof ConsoleApiError ? err.message : "Could not sync with Google Play Console.",
        requestId: err instanceof ConsoleApiError ? err.requestId : undefined
      });
    } finally {
      setSyncingPlay(false);
    }
  };

  const handleFeedbackUpdate = async (feedbackId: string, status: "acknowledged" | "resolved") => {
    setFbErr(null);
    setFbBusyId(feedbackId);
    try {
      await consoleApi.updateFeedback(campaignId, {
        feedback_id: feedbackId,
        status,
        customer_note: (fbNotes[feedbackId] || "").trim() || undefined
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["console", "feedback", campaignId] }),
        queryClient.invalidateQueries({ queryKey: ["console", "campaign", campaignId] }),
        queryClient.invalidateQueries({ queryKey: ["console", "readiness", campaignId] })
      ]);
      pushToast({
        title: status === "resolved" ? "Marked as resolved" : "Feedback acknowledged",
        tone: "success"
      });
    } catch (err) {
      setFbErr(err instanceof ConsoleApiError ? err.message : "Could not update feedback status.");
    } finally {
      setFbBusyId(null);
    }
  };

  const handleSaveDecision = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setDecisionErr(null);
    setSavingDecision(true);
    try {
      const parsedDays = googleDays.trim() ? Number.parseInt(googleDays.trim(), 10) : null;
      await consoleApi.reportProductionStatus(campaignId, {
        decision_state: decisionState,
        google_reported_consecutive_days: parsedDays !== null && Number.isFinite(parsedDays) ? parsedDays : null,
        notes: decisionNotes.trim() || undefined
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["console", "campaign", campaignId] }),
        queryClient.invalidateQueries({ queryKey: ["console", "readiness", campaignId] })
      ]);
      pushToast({ title: "Google Play outcome saved", tone: "success" });
    } catch (err) {
      setDecisionErr(err instanceof ConsoleApiError ? err.message : "Could not save Google Play status.");
    } finally {
      setSavingDecision(false);
    }
  };

  const handleSubmitRetest = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setRetestErr(null);
    if (retestReason.trim().length < 10) {
      setRetestErr("Please provide at least 10 characters explaining your request.");
      return;
    }
    setSubmittingRetest(true);
    try {
      await consoleApi.submitRetestRefund(
        campaignId,
        {
          request_type: retestType,
          reason: retestReason.trim(),
          google_rejection_reason: googleRejectionReason.trim() || undefined
        },
        createIdempotencyKey("rr")
      );
      setRetestReason("");
      setGoogleRejectionReason("");
      await queryClient.invalidateQueries({ queryKey: ["console", "retest-refund", campaignId] });
      pushToast({ title: "Request submitted", description: "Our team will review and follow up.", tone: "success" });
    } catch (err) {
      setRetestErr(err instanceof ConsoleApiError ? err.message : "Could not submit your request.");
    } finally {
      setSubmittingRetest(false);
    }
  };

  const handleCopyAnswer = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      pushToast({ title: key === "__all_answers__" ? "All answers copied" : "Answer copied", tone: "success" });
      window.setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      pushToast({ title: "Copy failed", description: "Select and copy the text manually.", tone: "danger" });
    }
  };

  const handleExportMarkdown = () => {
    if (!detail) return;
    const md = buildMarkdownReport(detail, answersQuery.data ?? null, editedAnswers);
    triggerTextDownload(`${detail.campaign.app_package}-closed-testing-report.md`, md, "text/markdown;charset=utf-8");
  };

  const handleExportJson = () => {
    if (!detail) return;
    const payload = {
      app_name: detail.campaign.app_name,
      app_package: detail.campaign.app_package,
      plan: detail.campaign.tier,
      generated_at: detail.as_of,
      human_testing: detail.human_testing,
      automated_device_qa: detail.qa_summary,
      production_answers:
        answersQuery.data?.sections.map((s) => ({
          question: s.question_title,
          answer: editedAnswers[s.key] ?? s.answer_text
        })) ?? []
    };
    triggerTextDownload(
      `${detail.campaign.app_package}-closed-testing-report.json`,
      JSON.stringify(payload, null, 2),
      "application/json;charset=utf-8"
    );
  };

  const feedbackItems = feedbackQuery.data?.items ?? detail?.feedback ?? [];
  const googleGroupEmail = detail?.setup?.google_group || campaign?.google_group || defaultGoogleGroup || "";

  const targetDays = detail?.human_testing.service_target_days || campaign?.service_days || 14;
  const elapsedDays = detail?.human_testing.service_clock?.elapsed_days ?? detail?.human_testing.observed_days ?? 0;
  const clampedDays = Math.min(targetDays, Math.max(0, elapsedDays));

  const progressHeadline =
    campaign?.service_state === "setup_incomplete" || campaign?.setup_state === "missing"
      ? "Waiting for setup"
      : campaign?.service_state === "recruiting"
        ? "Waiting for testers to join"
        : `Day ${clampedDays} of ${targetDays}`;

  const statusBadge = campaign ? getPlainAppStatus(campaign.service_state, campaign.setup_state) : null;

  return (
    <ConsoleShell
      title={campaign?.app_name || "App Workspace"}
      breadcrumbs={[
        { label: "My Apps", to: "/app" },
        { label: campaign?.app_name || "App Workspace" }
      ]}
    >
      <div className="c-stack">
        {detailQuery.isLoading ? (
          <div className="c-stack">
            <Skeleton variant="title" />
            <Skeleton variant="card" />
            <Skeleton variant="card" />
          </div>
        ) : null}

        {detailQuery.isError ? (
          <Alert
            tone="danger"
            title="Could not load app details"
            requestId={detailQuery.error instanceof ConsoleApiError ? detailQuery.error.requestId : undefined}
          >
            <div className="c-stack-xs">
              <span>
                {detailQuery.error instanceof ConsoleApiError
                  ? detailQuery.error.message
                  : "This app could not be loaded."}
              </span>
              <div className="c-row">
                <Button size="sm" variant="secondary" onClick={() => void detailQuery.refetch()}>
                  Retry
                </Button>
                <ButtonLink to="/app" size="sm" variant="ghost">
                  Back to My Apps
                </ButtonLink>
              </div>
            </div>
          </Alert>
        ) : null}

        {detail && campaign ? (
          <>
            {/* Crisp Command Header */}
            <div className={activeTab === "production" ? "c-page-head c-print-hide" : "c-page-head"}>
              <div className="c-app-identity">
                <span className="c-monogram" aria-hidden="true">
                  {getAppMonogram(campaign.app_name, campaign.app_package)}
                </span>
                <div>
                  <div className="c-row">
                    <h1 className="c-page-title">{campaign.app_name}</h1>
                    {statusBadge ? <StatusBadge label={statusBadge.label} tone={statusBadge.tone} /> : null}
                    <StatusBadge label={formatPlanName(campaign.tier)} tone="neutral" />
                    {campaign.version_name ? (
                      <span className="c-plan-pill">v{campaign.version_name}</span>
                    ) : null}
                  </div>
                  <div className="c-row">
                    <button
                      type="button"
                      className="c-pkg-copy-btn"
                      aria-label="Copy package ID"
                      onClick={() => {
                        void navigator.clipboard
                          ?.writeText(campaign.app_package)
                          .then(() => {
                            setPkgCopied(true);
                            pushToast({ title: "Package ID copied", description: campaign.app_package, tone: "success" });
                            window.setTimeout(() => setPkgCopied(false), 1500);
                          })
                          .catch(() => null);
                      }}
                    >
                      <span>{campaign.app_package}</span>
                      {pkgCopied ? <Check size={12} aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}
                    </button>
                  </div>
                </div>
              </div>

              <div className="c-page-actions">
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    void detailQuery.refetch();
                    void queryClient.invalidateQueries({ queryKey: ["console", "live-status", campaignId] });
                    void queryClient.invalidateQueries({ queryKey: ["console", "readiness", campaignId] });
                  }}
                  aria-label="Refresh app status"
                >
                  <RefreshCw size={14} aria-hidden="true" />
                  Refresh
                </Button>
              </div>
            </div>

            {/* 4 Clean Tabs */}
            <div className="c-tabs" role="tablist" aria-label="App workspace sections">
              {(
                [
                  { id: "overview", label: "Overview" },
                  { id: "setup", label: "Play Setup" },
                  { id: "qa", label: "Testers & QA" },
                  { id: "production", label: "Production Kit" }
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === t.id}
                  className="c-tab"
                  onClick={() => setTab(t.id)}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <Suspense fallback={<TabSkeleton />}>
              {activeTab === "overview" ? (
                <CampaignOverviewTab
                  campaignId={campaignId}
                  detail={detail}
                  targetDays={targetDays}
                  progressHeadline={progressHeadline}
                  onSelectTab={setTab}
                />
              ) : null}

              {activeTab === "setup" ? (
                <CampaignSetupTab
                  googleGroupEmail={googleGroupEmail}
                  optInUrl={optInUrl}
                  onOptInUrlChange={(val) => {
                    setOptInUrl(val);
                    if (setupUrlErr) setSetupUrlErr(null);
                  }}
                  setupUrlErr={setupUrlErr}
                  groupConfirmed={groupConfirmed}
                  onGroupConfirmedChange={setGroupConfirmed}
                  savingSetup={savingSetup}
                  setupErr={setupErr}
                  onSaveSetup={(ev) => void handleSaveSetup(ev)}
                  onOpenSyncModal={() => setSyncModalOpen(true)}
                  apkInputRef={apkInputRef}
                  selectedApk={selectedApk}
                  apkMeta={apkMeta}
                  apkScan={apkScan}
                  autoRunQa={autoRunQa}
                  onAutoRunQaChange={setAutoRunQa}
                  uploadingApk={uploadingApk}
                  uploadPct={uploadPct}
                  uploadErr={uploadErr}
                  onPickApk={(file) => void handlePickApk(file)}
                  onUploadApk={() => void handleUploadApk()}
                  onClearApkError={handleClearApkError}
                  briefLoading={briefQuery.isLoading}
                  briefPricing={briefPricing}
                  onBriefPricingChange={setBriefPricing}
                  briefLogin={briefLogin}
                  onBriefLoginChange={setBriefLogin}
                  briefAccessNotes={briefAccessNotes}
                  onBriefAccessNotesChange={setBriefAccessNotes}
                  briefReleaseNotes={briefReleaseNotes}
                  onBriefReleaseNotesChange={setBriefReleaseNotes}
                  savingBrief={savingBrief}
                  briefErr={briefErr}
                  onSaveBrief={(ev) => void handleSaveBrief(ev)}
                />
              ) : null}

              {activeTab === "qa" ? (
                <CampaignQaTab
                  campaignId={campaignId}
                  detail={detail}
                  feedbackItems={feedbackItems}
                  fbFilter={fbFilter}
                  onFbFilterChange={setFbFilter}
                  fbNotes={fbNotes}
                  onFbNoteChange={(id, note) => setFbNotes((prev) => ({ ...prev, [id]: note }))}
                  fbBusyId={fbBusyId}
                  fbErr={fbErr}
                  onDismissFbErr={() => setFbErr(null)}
                  onFeedbackUpdate={(id, st) => void handleFeedbackUpdate(id, st)}
                />
              ) : null}

              {activeTab === "production" ? (
                <CampaignProductionTab
                  campaignId={campaignId}
                  campaign={campaign}
                  detail={detail}
                  targetDays={targetDays}
                  answersLoading={answersQuery.isLoading}
                  answersData={answersQuery.data ?? null}
                  editedAnswers={editedAnswers}
                  onEditAnswer={(key, val) => setEditedAnswers((prev) => ({ ...prev, [key]: val }))}
                  onResetAnswers={() => setEditedAnswers({})}
                  copiedKey={copiedKey}
                  onCopyAnswer={(key, text) => void handleCopyAnswer(key, text)}
                  onExportMarkdown={handleExportMarkdown}
                  onExportJson={handleExportJson}
                  decisionState={decisionState}
                  onDecisionStateChange={setDecisionState}
                  googleDays={googleDays}
                  onGoogleDaysChange={setGoogleDays}
                  decisionNotes={decisionNotes}
                  onDecisionNotesChange={setDecisionNotes}
                  savingDecision={savingDecision}
                  decisionErr={decisionErr}
                  onSaveDecision={(ev) => void handleSaveDecision(ev)}
                  onOpenRetest={() => setRetestOpen(true)}
                  onSelectTab={setTab}
                />
              ) : null}
            </Suspense>
          </>
        ) : null}
      </div>

      {/* Automatic Play Console Sync Modal */}
      <Modal open={syncModalOpen} onClose={() => setSyncModalOpen(false)} title="Automatic Play Console Sync">
        <form className="c-stack" onSubmit={(ev) => void handlePlayAutoSync(ev)}>
          <Alert tone="info">
            Your Service Account JSON key is used once in memory to add the testing Google Group to your Closed Testing
            track and is never stored.
          </Alert>
          <FormField label="Closed testing track name">
            {(fp) => (
              <input
                {...fp}
                type="text"
                className="c-input"
                value={syncTrack}
                onChange={(e) => setSyncTrack(e.target.value)}
              />
            )}
          </FormField>
          <FormField label="Service Account JSON key">
            {(fp) => (
              <textarea
                {...fp}
                className="c-textarea c-textarea-tall c-mono"
                placeholder='{"type": "service_account", ...}'
                value={saJson}
                onChange={(e) => setSaJson(e.target.value)}
              />
            )}
          </FormField>
          {syncErr ? (
            <Alert tone="danger" requestId={syncErr.requestId}>
              {syncErr.message}
            </Alert>
          ) : null}
          <div className="c-row-between">
            <Button variant="ghost" onClick={() => setSyncModalOpen(false)} disabled={syncingPlay}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={syncingPlay}>
              Sync with Play Console
            </Button>
          </div>
        </form>
      </Modal>

      {/* Retest / Refund Request Drawer */}
      <Drawer open={retestOpen} onClose={() => setRetestOpen(false)} title="Retest or Refund Request">
        <div className="c-stack">
          {retestQuery.data?.eligibility_summary ? (
            <Alert tone="info">{retestQuery.data.eligibility_summary}</Alert>
          ) : null}

          <form className="c-stack" onSubmit={(ev) => void handleSubmitRetest(ev)}>
            <FormField label="Request type">
              {(fp) => (
                <select
                  {...fp}
                  className="c-select"
                  value={retestType}
                  onChange={(e) => setRetestType(e.target.value as "retest" | "refund")}
                >
                  <option value="retest">Request a follow-up retest cycle</option>
                  <option value="refund">Request a refund review</option>
                </select>
              )}
            </FormField>

            <FormField label="Google Play feedback or rejection note (optional)">
              {(fp) => (
                <input
                  {...fp}
                  type="text"
                  className="c-input"
                  placeholder="Paste any summary from Play Console"
                  value={googleRejectionReason}
                  onChange={(e) => setGoogleRejectionReason(e.target.value)}
                />
              )}
            </FormField>

            <FormField
              label="Reason"
              rightMeta={`${retestReason.trim().length} / 10+ chars`}
              hint="Explain what happened so our team can help quickly."
            >
              {(fp) => (
                <textarea
                  {...fp}
                  className="c-textarea"
                  value={retestReason}
                  onChange={(e) => setRetestReason(e.target.value)}
                />
              )}
            </FormField>

            {retestErr ? <Alert tone="danger">{retestErr}</Alert> : null}

            <Button type="submit" variant="primary" block loading={submittingRetest}>
              Submit request
            </Button>
          </form>

          {(retestQuery.data?.items?.length ?? 0) > 0 ? (
            <div className="c-stack-xs">
              <div className="c-divider" />
              <h3 className="c-section-title">Previous requests</h3>
              {retestQuery.data!.items.map((req) => (
                <div key={req.id} className="c-card c-card-subtle c-card-tight c-stack-xs">
                  <div className="c-row-between">
                    <strong>{req.request_type === "retest" ? "Retest request" : "Refund request"}</strong>
                    <StatusBadge
                      label={req.state}
                      tone={req.state === "accepted" || req.state === "resolved" ? "success" : "warning"}
                    />
                  </div>
                  <p className="c-muted">{req.reason}</p>
                  {req.decision_reason ? <p className="c-subtle">Decision: {req.decision_reason}</p> : null}
                </div>
              ))}
            </div>
          ) : null}
        </div>
      </Drawer>
    </ConsoleShell>
  );
};
