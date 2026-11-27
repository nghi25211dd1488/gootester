import React, { useEffect, useMemo, useRef, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  FileArchive,
  Image as ImageIcon,
  Printer,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Upload
} from "lucide-react";
import { ApkPolicyAuditCard } from "../components/ApkPolicyAuditCard";
import { ConsoleShell } from "../components/ConsoleShell";
import { LiveTestingTracker } from "../components/LiveTestingTracker";
import { PlayReadinessCard } from "../components/PlayReadinessCard";
import { ShareProofCard } from "../components/ShareProofCard";
import {
  Alert,
  Button,
  ButtonLink,
  Card,
  CopyBox,
  DayCalendar,
  Drawer,
  EmptyState,
  FormField,
  Modal,
  ProgressBar,
  Skeleton,
  StatusBadge,
  useToast
} from "../components/Primitives";
import { consoleApi, createTrackedObjectUrl, revokeTrackedObjectUrl } from "../lib/api";
import type { ApkPlayPolicyAudit } from "../lib/apkParser";
import { useConsoleAuth } from "../lib/auth";
import {
  buildMarkdownReport,
  createIdempotencyKey,
  formatDate,
  formatDateTime,
  formatPlanName,
  getAppMonogram,
  getPlainAppStatus,
  triggerTextDownload,
  validatePlayOptInUrl
} from "../lib/format";
import {
  ConsoleApiError,
  type CampaignArtifactItem,
  type CampaignTesterBrief,
  type GoogleOutcomeState
} from "../lib/types";

type CampaignTab = "overview" | "setup" | "qa" | "production";

function parseTab(raw: string | null): CampaignTab {
  const v = (raw || "").toLowerCase();
  if (v === "setup" || v === "qa" || v === "production") return v;
  return "overview";
}

function plainActivityLabel(type: string): string {
  switch (type) {
    case "human_enrollment":
      return "Human tester enrolled";
    case "human_checkin":
      return "Human tester daily check-in";
    case "qa_run":
      return "Automated device QA check";
    case "setup_preflight":
      return "Play Console link check";
    case "google_decision":
      return "Google Play status updated";
    default:
      return "Testing activity recorded";
  }
}

function plainEnrollmentStatus(status: string): { label: string; tone: "success" | "info" | "warning" | "neutral" } {
  if (status === "opted_in_verified") return { label: "Verified Opt-in", tone: "success" };
  if (status === "opted_in_reported") return { label: "Opted In", tone: "info" };
  if (status === "assigned") return { label: "Invited", tone: "neutral" };
  if (status === "dropped") return { label: "Left Test", tone: "warning" };
  return { label: "Pending", tone: "neutral" };
}

/* ---------- Screenshot Gallery with Safe Blob Fetching & Keyboard Lightbox ---------- */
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
  const blobUrlsRef = useRef<Record<string, string>>({});

  useEffect(() => {
    if (screenshots.length === 0) return;
    let cancelled = false;
    const controller = new AbortController();

    const loadAll = async () => {
      for (const item of screenshots.slice(0, 16)) {
        if (blobUrlsRef.current[item.id]) continue;
        try {
          const blob = await consoleApi.fetchArtifactBlob(item.id, controller.signal);
          if (cancelled) return;
          const url = createTrackedObjectUrl(blob);
          blobUrlsRef.current[item.id] = url;
          setBlobUrls((prev) => ({ ...prev, [item.id]: url }));
        } catch {
          // skip individual failed screenshot without breaking gallery
        }
      }
    };
    void loadAll();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [screenshots]);

  // Revoke all blob URLs created by this gallery on unmount
  useEffect(() => {
    return () => {
      for (const url of Object.values(blobUrlsRef.current)) {
        revokeTrackedObjectUrl(url);
      }
      blobUrlsRef.current = {};
    };
  }, []);

  // Keyboard navigation in lightbox
  useEffect(() => {
    if (lightboxIdx === null) return;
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
              onClick={() => setLightboxIdx(idx)}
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
                <div>{item.observed_version_name ? `v${item.observed_version_name}` : "Device Check"}</div>
                <div className="c-subtle">{formatDateTime(item.created_at)}</div>
              </div>
            </button>
          );
        })}
      </div>

      <Modal
        open={lightboxIdx !== null && Boolean(activeItem)}
        onClose={() => setLightboxIdx(null)}
        title={
          activeItem
            ? `Screenshot ${(lightboxIdx ?? 0) + 1} of ${screenshots.length}${activeItem.observed_version_name ? ` · v${activeItem.observed_version_name}` : ""}`
            : "Screenshot"
        }
        wide
      >
        {activeItem ? (
          <div className="c-stack">
            {blobUrls[activeItem.id] ? (
              <img
                src={blobUrls[activeItem.id]}
                alt="Full size automated device screenshot"
                className="c-lightbox-img"
              />
            ) : (
              <Skeleton variant="card" />
            )}
            <div className="c-row-between">
              <span className="c-subtle">Captured {formatDateTime(activeItem.created_at)}</span>
              {screenshots.length > 1 ? (
                <div className="c-row">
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

/* ---------- Main Campaign Page ---------- */
export const CampaignPage: React.FC<{ defaultTab?: CampaignTab }> = ({ defaultTab }) => {
  const { id: campaignId = "" } = useParams<{ id: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { defaultGoogleGroup } = useConsoleAuth();
  const { pushToast } = useToast();

  const activeTab: CampaignTab = searchParams.get("tab")
    ? parseTab(searchParams.get("tab"))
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

  // --- Tester Brief state (properly hydrated from GET /tester-brief!) ---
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

  // --- APK Upload state (with explicit Retry + Clear Error — zero deadlock!) ---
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
      // Never clear saJson on error!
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
      pushToast({ title: "Answer copied", tone: "success" });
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
  const filteredFeedback = useMemo(() => {
    if (fbFilter === "open") return feedbackItems.filter((f) => f.status !== "resolved");
    if (fbFilter === "resolved") return feedbackItems.filter((f) => f.status === "resolved");
    return feedbackItems;
  }, [feedbackItems, fbFilter]);

  const googleGroupEmail = detail?.setup?.google_group || campaign?.google_group || defaultGoogleGroup || "";

  // Compute progress cleanly
  const targetDays = detail?.human_testing.service_target_days || campaign?.service_days || 14;
  const elapsedDays = detail?.human_testing.service_clock?.elapsed_days ?? detail?.human_testing.observed_days ?? 0;
  const clampedDays = Math.min(targetDays, Math.max(0, elapsedDays));
  const progressPct =
    campaign?.service_state === "setup_incomplete"
      ? 10
      : campaign?.service_state === "recruiting"
        ? 20
        : Math.round((clampedDays / Math.max(1, targetDays)) * 100);

  const progressHeadline =
    campaign?.service_state === "setup_incomplete" || campaign?.setup_state === "missing"
      ? "Waiting for setup"
      : campaign?.service_state === "recruiting"
        ? "Waiting for testers to join"
        : `Day ${clampedDays} of ${targetDays}`;

  // Determine single contextual Next Step
  const nextStep = useMemo(() => {
    if (!campaign) return null;
    if (campaign.service_state === "setup_incomplete" || campaign.setup_state === "missing" || campaign.setup_state === "draft") {
      return {
        title: "Finish your Google Play Closed Testing setup",
        description: "Add the testing Google Group and paste your Closed Testing opt-in URL to begin recruiting testers.",
        cta: "Go to Play Setup",
        onClick: () => setTab("setup")
      };
    }
    const openFeedbackCount = (detail?.feedback ?? []).filter((f) => f.status === "open").length;
    if (openFeedbackCount > 0) {
      return {
        title: `Review ${openFeedbackCount} open tester feedback ${openFeedbackCount === 1 ? "item" : "items"}`,
        description: "Acknowledging and addressing tester feedback strengthens your Production Access application.",
        cta: "Review feedback",
        onClick: () => setTab("qa")
      };
    }
    if (campaign.service_state === "ready_for_play_apply" || campaign.service_state === "completed") {
      return {
        title: "Your Production Access Kit is ready",
        description: "Review and copy your evidence-backed Google Play questionnaire drafts and export your summary.",
        cta: "Open Production Kit",
        onClick: () => setTab("production")
      };
    }
    return null;
  }, [campaign, detail?.feedback]);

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
            {/* Crisp App Header */}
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
                  </div>
                  <p className="c-app-pkg">{campaign.app_package}</p>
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

            {/* ==================== TAB 1: OVERVIEW ==================== */}
            {activeTab === "overview" ? (
              <div className="c-stack">
                {/* Real-Time Live Testing Mission Control */}
                <LiveTestingTracker campaignId={campaignId} onOpenTab={(tab) => setTab(tab)} />

                {/* 2-Column Bento Workspace: Readiness (Left) + Progress/Calendar/Status/Activity (Right) */}
                <div className="c-bento-2">
                  {/* Left Column: Google Play Readiness Score & 14-Day Streak Shield */}
                  <PlayReadinessCard campaignId={campaignId} onOpenTab={(tab) => setTab(tab)} />

                  {/* Right Column: Progress + Calendar + Next Step/Play Status + Recent Activity */}
                  <div className="c-stack">
                    {/* Progress & 14-day calendar */}
                    <Card>
                      <div className="c-stack-sm">
                        <div className="c-row-between">
                          <div>
                            <h2 className="c-section-title">{progressHeadline}</h2>
                            <p className="c-subtle">
                              Target: {detail.human_testing.target_testers}+ real human testers for {targetDays} consecutive
                              days.
                            </p>
                          </div>
                          {detail.human_testing.estimated_end_date ? (
                            <span className="c-subtle">Est. finish {formatDate(detail.human_testing.estimated_end_date)}</span>
                          ) : null}
                        </div>

                        <ProgressBar value={progressPct} label={`Closed testing progress: ${progressHeadline}`} />

                        <div className="c-stats-grid">
                          <div className="c-stat-box">
                            <div className="c-stat-label">Real Human Testers</div>
                            <div className="c-stat-value">
                              {detail.human_testing.confirmed_opt_in_count ?? 0} / {detail.human_testing.target_testers}
                            </div>
                          </div>
                          <div className="c-stat-box">
                            <div className="c-stat-label">Observed Active Days</div>
                            <div className="c-stat-value">
                              {detail.human_testing.observed_days ?? 0} / {targetDays}
                            </div>
                          </div>
                          <div className="c-stat-box">
                            <div className="c-stat-label">Tester Feedback</div>
                            <div className="c-stat-value">{detail.feedback.length}</div>
                          </div>
                          <div className="c-stat-box">
                            <div className="c-stat-label">Automated QA Runs</div>
                            <div className="c-stat-value">{detail.qa_summary.run_count ?? 0}</div>
                          </div>
                        </div>

                        <DayCalendar days={detail.day_calendar} targetDays={targetDays} />
                      </div>
                    </Card>

                    {/* Compact Two-column: Next Step + Separate Honest Google Play Status */}
                    <div className="c-grid-2">
                      <Card tight>
                        <div className="c-stack-xs">
                          <h2 className="c-section-title">Next step</h2>
                          {nextStep ? (
                            <>
                              <p className="c-alert-title">{nextStep.title}</p>
                              <p className="c-muted">{nextStep.description}</p>
                              <div>
                                <Button variant="primary" size="sm" onClick={nextStep.onClick}>
                                  {nextStep.cta}
                                </Button>
                              </div>
                            </>
                          ) : (
                            <>
                              <p className="c-alert-title">No action needed right now</p>
                              <p className="c-muted">
                                Your closed testing setup is active and we are tracking human tester check-ins daily.
                              </p>
                            </>
                          )}
                        </div>
                      </Card>

                      <Card subtle tight>
                        <div className="c-stack-xs">
                          <div className="c-row-between">
                            <h2 className="c-section-title">Google Play Status</h2>
                            <StatusBadge
                              label={
                                detail.latest_google_decision?.decision_state === "reported_approved"
                                  ? "Approved"
                                  : detail.latest_google_decision?.decision_state === "reported_submitted"
                                    ? "Submitted"
                                    : detail.latest_google_decision?.decision_state === "reported_rejected"
                                      ? "More Testing Needed"
                                      : "Not Submitted Yet"
                              }
                              tone={
                                detail.latest_google_decision?.decision_state === "reported_approved"
                                  ? "success"
                                  : detail.latest_google_decision?.decision_state === "reported_rejected"
                                    ? "warning"
                                    : "neutral"
                              }
                            />
                          </div>
                          <p className="c-muted">
                            Google Play tracks your official 14-day closed testing timer and makes all Production Access
                            decisions independently in your Play Console.
                          </p>
                          {detail.latest_google_decision?.google_reported_consecutive_days != null ? (
                            <p className="c-subtle">
                              Play Console consecutive days reported:{" "}
                              <strong>{detail.latest_google_decision.google_reported_consecutive_days}</strong>
                            </p>
                          ) : null}
                          <div>
                            <Button variant="secondary" size="sm" onClick={() => setTab("production")}>
                              Update Google Play status
                            </Button>
                          </div>
                        </div>
                      </Card>
                    </div>

                    {/* Recent Verified Activity Feed (Latest 5 items) */}
                    <Card tight>
                      <div className="c-stack-xs">
                        <h2 className="c-section-title">Recent activity</h2>
                        {detail.evidence_rows.length === 0 ? (
                          <p className="c-muted">Activity will appear here as testers opt in and daily checks run.</p>
                        ) : (
                          <div className="c-stack-xs">
                            {detail.evidence_rows.slice(0, 5).map((ev) => (
                              <div key={ev.id} className="c-row-between c-card c-card-subtle c-card-tight">
                                <div>
                                  <div className="c-alert-title">{plainActivityLabel(ev.type)}</div>
                                  <div className="c-subtle">
                                    {ev.summary || (ev.subject_alias ? `Participant ${ev.subject_alias}` : "Recorded")}
                                  </div>
                                </div>
                                <span className="c-subtle">{formatDateTime(ev.observed_at)}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </Card>
                  </div>
                </div>
              </div>
            ) : null}

            {/* ==================== TAB 2: PLAY SETUP ==================== */}
            {activeTab === "setup" ? (
              <div className="c-stack">
                <div className="c-bento-2">
                  {/* Left: Google Play Closed Testing Track */}
                  <Card>
                    <form className="c-stack-sm" onSubmit={(ev) => void handleSaveSetup(ev)} noValidate>
                      <div className="c-row-between">
                        <h2 className="c-section-title">Google Play Closed Testing track</h2>
                        <Button size="sm" variant="secondary" onClick={() => setSyncModalOpen(true)}>
                          <Sparkles size={14} aria-hidden="true" />
                          Auto-Sync with Play
                        </Button>
                      </div>

                      <div className="c-stack-xs">
                        <span className="c-label">Official testing Google Group</span>
                        {googleGroupEmail ? (
                          <CopyBox value={googleGroupEmail} label="Google Group address" />
                        ) : (
                          <Alert tone="warning">Testing Google Group address is not configured yet.</Alert>
                        )}
                      </div>

                      <FormField
                        label="Closed Testing opt-in URL"
                        error={setupUrlErr}
                        hint="Use the web opt-in link from Play Console → Closed testing → Testers."
                      >
                        {(fp) => (
                          <input
                            {...fp}
                            type="url"
                            className="c-input c-mono"
                            value={optInUrl}
                            onChange={(e) => {
                              setOptInUrl(e.target.value);
                              if (setupUrlErr) setSetupUrlErr(null);
                            }}
                          />
                        )}
                      </FormField>

                      <label className="c-checkbox-row">
                        <input
                          type="checkbox"
                          checked={groupConfirmed}
                          onChange={(e) => setGroupConfirmed(e.target.checked)}
                        />
                        <span>I have added the Google Group above and saved changes in Google Play Console.</span>
                      </label>

                      {setupErr ? (
                        <Alert tone="danger" requestId={setupErr.requestId}>
                          {setupErr.message}
                        </Alert>
                      ) : null}

                      <div>
                        <Button type="submit" variant="primary" loading={savingSetup}>
                          Save Play Console setup
                        </Button>
                      </div>
                    </form>
                  </Card>

                  {/* Right: Upload New APK Build + Pre-Flight Policy Scan */}
                  <Card>
                    <div className="c-stack-sm">
                      <div>
                        <h2 className="c-section-title">Upload new APK build (optional)</h2>
                        <p className="c-subtle">
                          Upload a universal .apk to run automated real-device smoke checks and capture screenshots.
                          Automated checks are separate from real human testers.
                        </p>
                      </div>

                      <div className="c-dropzone">
                        <input
                          ref={apkInputRef}
                          type="file"
                          accept=".apk"
                          className="c-file-input"
                          disabled={uploadingApk}
                          aria-label="Choose an APK file to upload"
                          onChange={(e) => void handlePickApk(e.target.files?.[0])}
                        />
                        <div className="c-stack-xs">
                          <div className="c-row">
                            <FileArchive size={16} aria-hidden="true" />
                            <strong>{selectedApk ? selectedApk.name : "Drop or choose a universal .apk file"}</strong>
                          </div>
                          <span className="c-subtle">
                            {selectedApk
                              ? `${(selectedApk.size / (1024 * 1024)).toFixed(1)} MB${apkMeta?.versionName ? ` · v${apkMeta.versionName}` : ""}`
                              : "Up to 150 MB · Inspected locally before upload"}
                          </span>
                        </div>
                      </div>

                      {apkScan ? (
                        <ApkPolicyAuditCard
                          audit={apkScan.audit}
                          targetSdk={apkScan.targetSdk}
                          minSdk={apkScan.minSdk}
                          permissionsCount={apkScan.permissionsCount}
                          nativeAbis={apkScan.nativeAbis}
                          fileName={apkScan.fileName}
                        />
                      ) : null}

                      {apkScan?.audit.overall_status === "blocker" ? (
                        <Alert tone="danger" title="Google Play policy blocker detected">
                          This APK has {apkScan.audit.blocker_count}{" "}
                          {apkScan.audit.blocker_count === 1 ? "blocker" : "blockers"} (such as a debuggable build, an
                          unsupported targetSdkVersion, or missing 64-bit arm64-v8a libraries) that Google Play Console
                          will reject. Fix the highlighted issues before publishing to Play Console.
                        </Alert>
                      ) : null}

                      <label className="c-checkbox-row">
                        <input
                          type="checkbox"
                          checked={autoRunQa}
                          disabled={uploadingApk}
                          onChange={(e) => setAutoRunQa(e.target.checked)}
                        />
                        <span>Automatically run real-device smoke &amp; screenshot checks after upload</span>
                      </label>

                      {uploadingApk ? (
                        <div className="c-stack-xs">
                          <div className="c-row-between">
                            <span className="c-subtle">Uploading build...</span>
                            <span className="c-subtle">{uploadPct}%</span>
                          </div>
                          <ProgressBar value={uploadPct} label="APK upload progress" />
                        </div>
                      ) : null}

                      {uploadErr ? (
                        <Alert tone="danger" title="Upload failed">
                          <div className="c-stack-xs">
                            <span>{uploadErr}</span>
                            <div className="c-row">
                              {selectedApk ? (
                                <Button size="sm" variant="primary" onClick={() => void handleUploadApk()}>
                                  <RotateCcw size={14} aria-hidden="true" />
                                  Retry upload
                                </Button>
                              ) : null}
                              <Button size="sm" variant="secondary" onClick={handleClearApkError}>
                                Clear error
                              </Button>
                            </div>
                          </div>
                        </Alert>
                      ) : null}

                      <div className="c-row">
                        <Button
                          variant="primary"
                          disabled={!selectedApk || uploadingApk}
                          loading={uploadingApk}
                          onClick={() => void handleUploadApk()}
                        >
                          <Upload size={15} aria-hidden="true" />
                          Upload APK build
                        </Button>
                        {selectedApk && !uploadingApk ? (
                          <Button variant="ghost" onClick={handleClearApkError}>
                            Clear selection
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  </Card>
                </div>

                {/* Tester Brief / Release Notes (Hydrated from GET /tester-brief!) */}
                <Card>
                  <form className="c-stack-sm" onSubmit={(ev) => void handleSaveBrief(ev)}>
                    <div>
                      <h2 className="c-section-title">Tester instructions &amp; release notes</h2>
                      <p className="c-subtle">
                        Shared with real human testers so they can log in and focus on your latest changes.
                      </p>
                    </div>

                    {briefQuery.isLoading ? (
                      <Skeleton variant="card" />
                    ) : (
                      <>
                        <div className="c-grid-2">
                          <FormField label="App pricing">
                            {(fp) => (
                              <select
                                {...fp}
                                className="c-select"
                                value={briefPricing}
                                onChange={(e) =>
                                  setBriefPricing(e.target.value as NonNullable<CampaignTesterBrief["app_pricing"]>)
                                }
                              >
                                <option value="free">Free app</option>
                                <option value="freemium_paywall">Free with in-app purchases</option>
                                <option value="paid_promo_codes">Paid app (promo codes)</option>
                              </select>
                            )}
                          </FormField>

                          <FormField label="Sign-in method">
                            {(fp) => (
                              <select
                                {...fp}
                                className="c-select"
                                value={briefLogin}
                                onChange={(e) =>
                                  setBriefLogin(e.target.value as NonNullable<CampaignTesterBrief["login_method"]>)
                                }
                              >
                                <option value="none">No sign-in required</option>
                                <option value="email_password">Email &amp; password</option>
                                <option value="google_signin">Sign in with Google</option>
                                <option value="magic_link">Email magic link</option>
                                <option value="invite_code">Invite code</option>
                                <option value="phone_sms_otp">Phone SMS code</option>
                              </select>
                            )}
                          </FormField>
                        </div>

                        <div className="c-grid-2">
                          <FormField label="Demo account & access notes">
                            {(fp) => (
                              <textarea
                                {...fp}
                                className="c-textarea"
                                placeholder="Provide a sandbox test account if login is required..."
                                value={briefAccessNotes}
                                onChange={(e) => setBriefAccessNotes(e.target.value)}
                              />
                            )}
                          </FormField>

                          <FormField label="Release notes & testing focus">
                            {(fp) => (
                              <textarea
                                {...fp}
                                className="c-textarea"
                                placeholder="What changed in your newest build?"
                                value={briefReleaseNotes}
                                onChange={(e) => setBriefReleaseNotes(e.target.value)}
                              />
                            )}
                          </FormField>
                        </div>

                        {briefErr ? <Alert tone="danger">{briefErr}</Alert> : null}

                        <div>
                          <Button type="submit" variant="secondary" loading={savingBrief}>
                            Save tester instructions
                          </Button>
                        </div>
                      </>
                    )}
                  </form>
                </Card>
              </div>
            ) : null}

            {/* ==================== TAB 3: TESTERS & QA ==================== */}
            {activeTab === "qa" ? (
              <div className="c-bento-2">
                {/* Left Column: Real Human Testers + Tester Feedback */}
                <div className="c-stack">
                  <Card>
                    <div className="c-stack-sm">
                      <div className="c-row-between">
                        <div>
                          <h2 className="c-section-title">Real Human Testers</h2>
                          <p className="c-subtle">
                            {detail.human_testing.confirmed_opt_in_count ?? 0} of {detail.human_testing.target_testers}{" "}
                            target human testers observed in your closed testing track.
                          </p>
                        </div>
                        <StatusBadge
                          label={`${detail.human_enrollments.length} enrolled`}
                          tone={detail.human_enrollments.length > 0 ? "success" : "neutral"}
                        />
                      </div>

                      {detail.human_enrollments.length === 0 ? (
                        <p className="c-muted">
                          Human testers will appear here once onboarding begins after your Play Console track is verified.
                        </p>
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
                              {detail.human_enrollments.map((h) => {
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
                              onClick={() => setFbFilter(f)}
                            >
                              {f === "all" ? "All" : f === "open" ? "Open" : "Resolved"}
                            </Button>
                          ))}
                        </div>
                      </div>

                      {fbErr ? (
                        <Alert tone="danger" onDismiss={() => setFbErr(null)}>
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
                                    onChange={(e) =>
                                      setFbNotes((prev) => ({ ...prev, [item.id]: e.target.value }))
                                    }
                                  />
                                  {!isResolved ? (
                                    <Button
                                      size="sm"
                                      variant="primary"
                                      loading={isBusy}
                                      onClick={() => void handleFeedbackUpdate(item.id, "resolved")}
                                    >
                                      Mark resolved
                                    </Button>
                                  ) : (
                                    <Button
                                      size="sm"
                                      variant="secondary"
                                      loading={isBusy}
                                      onClick={() => void handleFeedbackUpdate(item.id, "acknowledged")}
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

                {/* Right Column: Automated Real-Device QA Checks + Visual Screenshots Gallery */}
                <Card>
                  <div className="c-stack-sm">
                    <div>
                      <h2 className="c-section-title">Automated Real-Device QA Checks</h2>
                      <p className="c-subtle">
                        Automated device checks complement — and are counted separately from — your real human testers.
                      </p>
                    </div>

                    <div className="c-stats-grid">
                      <div className="c-stat-box">
                        <div className="c-stat-label">Checks Completed</div>
                        <div className="c-stat-value">{detail.qa_summary.run_count ?? 0}</div>
                      </div>
                      <div className="c-stat-box">
                        <div className="c-stat-label">Passed</div>
                        <div className="c-stat-value">{detail.qa_summary.passed_count}</div>
                      </div>
                      <div className="c-stat-box">
                        <div className="c-stat-label">Observed Crashes</div>
                        <div className="c-stat-value">
                          {detail.qa_summary.observed_crashes ?? "—"}
                        </div>
                      </div>
                      <div className="c-stat-box">
                        <div className="c-stat-label">Observed ANRs</div>
                        <div className="c-stat-value">{detail.qa_summary.observed_anrs ?? "—"}</div>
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
            ) : null}

            {/* ==================== TAB 4: PRODUCTION KIT ==================== */}
            {activeTab === "production" ? (
              <div className="c-stack">
                {/* Print-Only Executive Report Header */}
                <div className="c-print-only c-print-header">
                  <div className="c-print-brand">GOOtester · Closed Testing Executive Report</div>
                  <div className="c-print-title">{campaign.app_name}</div>
                  <div className="c-print-meta">
                    <span className="c-mono">{campaign.app_package}</span> · {formatPlanName(campaign.tier)} Plan (
                    {targetDays} days) · Generated {formatDateTime(detail.as_of)}
                  </div>
                  <div className="c-print-meta">
                    Real Human Testers: {detail.human_testing.confirmed_opt_in_count ?? 0} /{" "}
                    {detail.human_testing.target_testers} ({detail.human_testing.observed_days ?? 0} of {targetDays}{" "}
                    observed days) · Automated Device QA Checks (separate): {detail.qa_summary.run_count ?? 0} runs (
                    {detail.qa_summary.passed_count} passed)
                  </div>
                </div>

                <div className="c-print-hide">
                  <Alert tone="info" title="Prepare your Google Play Production Access application">
                    Use these evidence-backed drafts to answer Google Play&apos;s Production Access questionnaire in
                    your own words. Google Play makes final approval decisions independently.
                  </Alert>
                </div>

                {/* Compact Executive Readiness Summary (visible on screen + print/PDF) */}
                <PlayReadinessCard campaignId={campaignId} onOpenTab={(tab) => setTab(tab)} compact />

                {/* Export Toolbar + Shareable Proof Link side-by-side */}
                <div className="c-bento-2 c-print-hide">
                  <Card tight>
                    <div className="c-stack-sm">
                      <div>
                        <h2 className="c-section-title">Export closed testing report</h2>
                        <p className="c-subtle">Keep a record of your testing timeline, feedback, and answers.</p>
                      </div>
                      <div className="c-row">
                        <Button size="sm" variant="secondary" onClick={handleExportMarkdown}>
                          <Download size={14} aria-hidden="true" />
                          Markdown
                        </Button>
                        <Button size="sm" variant="secondary" onClick={handleExportJson}>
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

                  {/* Shareable Read-Only Proof Link Controls */}
                  <ShareProofCard campaignId={campaignId} />
                </div>

                {/* ONE unified editable Google Play Answer Co-Pilot (2x2 Bento Grid on Desktop, 1-col on Print) */}
                <Card>
                  <div className="c-stack-sm">
                    <div>
                      <h2 className="c-section-title">Google Play Answer Co-Pilot</h2>
                      <p className="c-subtle c-print-hide">
                        Edit any draft below to match your app&apos;s exact updates, then copy straight into Play Console.
                      </p>
                    </div>

                    {answersQuery.isLoading ? (
                      <div className="c-bento-2">
                        <Skeleton variant="card" />
                        <Skeleton variant="card" />
                      </div>
                    ) : answersQuery.data && answersQuery.data.sections.length > 0 ? (
                      <div className="c-bento-2">
                        {answersQuery.data.sections.map((sec) => {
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
                                  onClick={() => void handleCopyAnswer(sec.key, value)}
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
                                onChange={(e) =>
                                  setEditedAnswers((prev) => ({ ...prev, [sec.key]: e.target.value }))
                                }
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
                                  onClick={() => void handleCopyAnswer(key, value)}
                                >
                                  {copiedKey === key ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
                                  {copiedKey === key ? "Copied" : "Copy"}
                                </Button>
                              </div>
                              <textarea
                                id={`ans-${key}`}
                                className="c-textarea c-print-hide"
                                value={value}
                                onChange={(e) =>
                                  setEditedAnswers((prev) => ({ ...prev, [key]: e.target.value }))
                                }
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

                {/* Google Play Submission Outcome Tracker + Retest/Refund */}
                <Card className="c-print-hide">
                  <form className="c-stack" onSubmit={(ev) => void handleSaveDecision(ev)}>
                    <div className="c-row-between">
                      <div>
                        <h2 className="c-section-title">Google Play Submission Outcome</h2>
                        <p className="c-subtle">
                          Let us know when you submit for Production Access or receive a decision from Google Play.
                        </p>
                      </div>
                      <Button size="sm" variant="secondary" onClick={() => setRetestOpen(true)}>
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
                              setDecisionState(e.target.value as Exclude<GoogleOutcomeState, "verified_outcome">)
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
                            onChange={(e) => setGoogleDays(e.target.value)}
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
                          onChange={(e) => setDecisionNotes(e.target.value)}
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

                {/* Print-Only Honest Disclosure Footer */}
                <div className="c-print-only c-print-footer">
                  Prepared by GOOtester. Automated real-device QA checks are tracked separately from real human closed
                  testers. Google Play makes all final Production Access approval decisions independently.
                </div>
              </div>
            ) : null}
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
                    <StatusBadge label={req.state} tone={req.state === "accepted" || req.state === "resolved" ? "success" : "warning"} />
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
