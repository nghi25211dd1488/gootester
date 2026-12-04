import React, { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, CheckCircle2, ChevronDown, FileArchive, Sparkles, Upload } from "lucide-react";
import { ApkPolicyAuditCard } from "../components/ApkPolicyAuditCard";
import { ConsoleShell } from "../components/ConsoleShell";
import {
  Alert,
  Button,
  ButtonLink,
  Card,
  CopyBox,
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
  createIdempotencyKey,
  formatPlanName,
  validatePackageId,
  validatePlayOptInUrl
} from "../lib/format";
import { ConsoleApiError, type CampaignTesterBrief } from "../lib/types";

export interface SetupPageProps {
  mode?: "plan" | "campaign";
}

export const SetupPage: React.FC<SetupPageProps> = ({ mode = "plan" }) => {
  const params = useParams<{ id?: string; campaignId?: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { defaultGoogleGroup } = useConsoleAuth();
  const { pushToast } = useToast();

  const rawId = (params.campaignId || params.id || "").trim();
  const inferredMode: "plan" | "campaign" =
    mode === "campaign" || rawId.startsWith("camp_") ? "campaign" : "plan";

  const [resolvedMode, setResolvedMode] = useState<"plan" | "campaign">(inferredMode);
  const [boundCampaignId, setBoundCampaignId] = useState<string | null>(
    inferredMode === "campaign" ? rawId : null
  );

  // Sync if URL changes
  useEffect(() => {
    const nextMode: "plan" | "campaign" =
      mode === "campaign" || rawId.startsWith("camp_") ? "campaign" : "plan";
    setResolvedMode(nextMode);
    setBoundCampaignId(nextMode === "campaign" ? rawId : null);
  }, [mode, rawId]);

  const planQuery = useQuery({
    queryKey: ["console", "ready-plan", rawId],
    queryFn: ({ signal }) => consoleApi.getReadyPlanDetail(rawId, signal),
    enabled: resolvedMode === "plan" && Boolean(rawId),
    retry: false
  });

  // Fallback gracefully to campaign mode if /app/setup/:id was passed a campaign id
  useEffect(() => {
    if (
      resolvedMode === "plan" &&
      planQuery.isError &&
      planQuery.error instanceof ConsoleApiError &&
      planQuery.error.status === 404 &&
      rawId
    ) {
      setResolvedMode("campaign");
      setBoundCampaignId(rawId);
    }
  }, [resolvedMode, planQuery.isError, planQuery.error, rawId]);

  // If the ready plan is already bound to a campaign, switch seamlessly to campaign mode
  useEffect(() => {
    const bound = planQuery.data?.entitlement?.bound_campaign_id;
    if (bound) {
      setBoundCampaignId(bound);
    }
  }, [planQuery.data?.entitlement?.bound_campaign_id]);

  const activeCampaignId = boundCampaignId || (resolvedMode === "campaign" ? rawId : null);

  const campaignQuery = useQuery({
    queryKey: ["console", "campaign", activeCampaignId],
    queryFn: ({ signal }) => consoleApi.getCampaignDetail(activeCampaignId!, signal),
    enabled: Boolean(activeCampaignId)
  });

  const briefQuery = useQuery({
    queryKey: ["console", "tester-brief", activeCampaignId],
    queryFn: ({ signal }) => consoleApi.getTesterBrief(activeCampaignId!, signal),
    enabled: Boolean(activeCampaignId)
  });

  // Form state — Section 1 (App Info)
  const [appName, setAppName] = useState("");
  const [appPackage, setAppPackage] = useState("");
  const [versionName, setVersionName] = useState("");
  const [versionCode, setVersionCode] = useState<number | undefined>(undefined);
  const [apkMessage, setApkMessage] = useState<{ tone: "success" | "warning"; text: string } | null>(null);
  const [apkScan, setApkScan] = useState<{
    audit: ApkPlayPolicyAudit;
    targetSdk: number | null;
    minSdk: number | null;
    permissionsCount: number;
    nativeAbis: string[];
    fileName: string;
  } | null>(null);
  const [draggingApk, setDraggingApk] = useState(false);
  const [selectedApkFile, setSelectedApkFile] = useState<File | null>(null);
  const [uploadApkOnLaunch, setUploadApkOnLaunch] = useState(true);
  const [apkUploadPct, setApkUploadPct] = useState<number | null>(null);

  // Form state — Section 2 (Play Console Setup)
  const [optInUrl, setOptInUrl] = useState("");
  const [groupConfirmed, setGroupConfirmed] = useState(false);

  // Field validation errors
  const [nameError, setNameError] = useState<string | null>(null);
  const [pkgError, setPkgError] = useState<string | null>(null);
  const [urlError, setUrlError] = useState<string | null>(null);
  const [checkError, setCheckError] = useState<string | null>(null);

  // Optional Section A — Tester Brief
  const [briefPricing, setBriefPricing] = useState<NonNullable<CampaignTesterBrief["app_pricing"]>>("free");
  const [briefLogin, setBriefLogin] = useState<NonNullable<CampaignTesterBrief["login_method"]>>("none");
  const [briefAccessNotes, setBriefAccessNotes] = useState("");
  const [briefReleaseNotes, setBriefReleaseNotes] = useState("");
  const [briefDirty, setBriefDirty] = useState(false);
  const briefHydratedRef = useRef<string | null>(null);

  // Optional Section B — Automatic Play Console Sync Modal
  const [syncModalOpen, setSyncModalOpen] = useState(false);
  const [serviceAccountJson, setServiceAccountJson] = useState("");
  const [syncTrack, setSyncTrack] = useState("alpha");
  const [syncingPlay, setSyncingPlay] = useState(false);
  const [syncError, setSyncError] = useState<{ message: string; requestId?: string } | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<{ message: string; requestId?: string } | null>(null);

  // Hydrate existing campaign fields
  const campHydratedRef = useRef<string | null>(null);
  useEffect(() => {
    const detail = campaignQuery.data;
    if (!detail || campHydratedRef.current === detail.campaign.id) return;
    campHydratedRef.current = detail.campaign.id;
    setAppName(detail.campaign.app_name || "");
    setAppPackage(detail.campaign.app_package || "");
    if (detail.campaign.version_name) setVersionName(detail.campaign.version_name);
    if (detail.campaign.version_code) setVersionCode(detail.campaign.version_code);
    if (detail.setup?.play_optin_url) setOptInUrl(detail.setup.play_optin_url);
    if (detail.setup?.group_saved_attested) setGroupConfirmed(true);
  }, [campaignQuery.data]);

  // Hydrate tester brief from server
  useEffect(() => {
    const brief = briefQuery.data?.tester_brief ?? briefQuery.data?.brief;
    if (!brief || !activeCampaignId || briefHydratedRef.current === activeCampaignId) return;
    briefHydratedRef.current = activeCampaignId;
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
    if (brief.demo_instructions || brief.access_notes) {
      setBriefAccessNotes(brief.demo_instructions || brief.access_notes || "");
    }
    if (brief.release_notes_for_testers || brief.release_notes) {
      setBriefReleaseNotes(brief.release_notes_for_testers || brief.release_notes || "");
    }
  }, [briefQuery.data, activeCampaignId]);

  // Lazy-import apkParser ONLY when user drops or picks an .apk/.aab file,
  // and keep .apk files staged for direct streaming upload to R2 on setup launch (BP-03)!
  const handleApkFile = async (file: File | null | undefined) => {
    if (!file) return;
    setApkMessage(null);
    setApkScan(null);
    const isUniversalApk = file.name.toLowerCase().endsWith(".apk");
    setSelectedApkFile(isUniversalApk ? file : null);
    setUploadApkOnLaunch(isUniversalApk);
    try {
      const { parseApkFileLocally } = await import("../lib/apkParser");
      const parsed = await parseApkFileLocally(file);
      if (!parsed.is_valid) {
        setApkMessage({
          tone: "warning",
          text: parsed.error || "Could not inspect this file automatically. Enter your app details manually below."
        });
        return;
      }
      if (parsed.app_name) setAppName(parsed.app_name);
      if (parsed.app_package) {
        setAppPackage(parsed.app_package);
        setPkgError(null);
        if (!optInUrl.trim()) {
          setOptInUrl(`https://play.google.com/apps/testing/${parsed.app_package}`);
        }
      }
      if (parsed.version_name) setVersionName(parsed.version_name);
      if (parsed.version_code) setVersionCode(parsed.version_code);
      setNameError(null);
      setApkScan({
        audit: parsed.policy_audit,
        targetSdk: parsed.target_sdk,
        minSdk: parsed.min_sdk,
        permissionsCount: parsed.permissions.length,
        nativeAbis: parsed.native_abis,
        fileName: file.name
      });
      const sizeMb = (file.size / (1024 * 1024)).toFixed(1);
      setApkMessage({
        tone: "success",
        text: isUniversalApk
          ? `Auto-filled ${parsed.app_name || parsed.app_package} (${parsed.app_package}${parsed.version_name ? ` v${parsed.version_name}` : ""}). Ready to upload (${sizeMb} MB) to the real-device QA lab on submit.`
          : `Auto-filled ${parsed.app_name || parsed.app_package} from .aab locally. Upload a universal .apk here or on your campaign page to enable immediate real-device automated QA.`
      });
    } catch {
      setApkMessage({
        tone: "warning",
        text: isUniversalApk
          ? "Could not parse metadata locally, but your .apk file is staged for upload to the real-device QA lab. Enter your app name and package ID below."
          : "Could not read this file locally. You can enter your app name and package ID below."
      });
    }
  };

  const googleGroupEmail =
    campaignQuery.data?.setup?.google_group ||
    campaignQuery.data?.campaign?.google_group ||
    defaultGoogleGroup ||
    "";

  const isEditingExisting = Boolean(activeCampaignId);
  const readyPlan = planQuery.data?.entitlement;

  const ensureBoundCampaignId = async (): Promise<string> => {
    if (activeCampaignId) return activeCampaignId;
    if (!readyPlan) {
      throw new Error("Plan details are still loading.");
    }
    const cleanName = appName.trim();
    const cleanPkg = appPackage.trim();
    const bindKey = createIdempotencyKey("bind");
    const bound = await consoleApi.bindPlanToApp(
      readyPlan.id,
      {
        revision: readyPlan.revision,
        app_name: cleanName,
        app_package: cleanPkg,
        version_name: versionName.trim() || undefined,
        version_code: versionCode,
        idempotency_key: bindKey
      },
      bindKey
    );
    setBoundCampaignId(bound.campaign_id);
    return bound.campaign_id;
  };

  const handleSubmitSetup = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setSubmitError(null);

    let hasErr = false;
    if (!isEditingExisting) {
      if (appName.trim().length < 2) {
        setNameError("Enter your app name (at least 2 characters).");
        hasErr = true;
      } else {
        setNameError(null);
      }
      const pErr = validatePackageId(appPackage);
      setPkgError(pErr);
      if (pErr) hasErr = true;
    }

    const uErr = validatePlayOptInUrl(optInUrl);
    setUrlError(uErr);
    if (uErr) hasErr = true;

    if (!groupConfirmed) {
      setCheckError("Confirm that you added the testing Google Group and saved changes in Google Play Console.");
      hasErr = true;
    } else {
      setCheckError(null);
    }

    if (hasErr) return;

    setSubmitting(true);
    setApkUploadPct(null);
    try {
      const targetCampaignId = await ensureBoundCampaignId();

      // BP-03: Stream-upload staged universal .apk to R2 BEFORE launching so Day-1 P780 QA never fails APK_SOURCE_MISSING!
      if (selectedApkFile && uploadApkOnLaunch) {
        setApkUploadPct(5);
        await consoleApi.uploadReleaseBinary(targetCampaignId, selectedApkFile, {
          version_code: versionCode,
          version_name: versionName.trim() || undefined,
          onProgress: (pct) => setApkUploadPct(pct)
        });
        setApkUploadPct(100);
      }

      // Best-effort preflight check (non-blocking if Google Play returns 404 before track propagation)
      await consoleApi
        .runPreflight({
          campaign_id: targetCampaignId,
          play_optin_url: optInUrl.trim()
        })
        .catch(() => null);

      const launchKey = createIdempotencyKey("launch");
      await consoleApi.launchCampaign(
        {
          campaign_id: targetCampaignId,
          play_optin_url: optInUrl.trim(),
          group_saved_attested: true,
          group_confirmed: true,
          version_name: versionName.trim() || undefined,
          version_code: versionCode
        },
        launchKey
      );

      // Save optional tester brief if filled out
      if (briefDirty || briefAccessNotes.trim() || briefReleaseNotes.trim() || briefPricing !== "free" || briefLogin !== "none") {
        await consoleApi
          .saveTesterBrief(targetCampaignId, {
            app_pricing: briefPricing,
            login_method: briefLogin,
            demo_instructions: briefAccessNotes.trim() || undefined,
            release_notes_for_testers: briefReleaseNotes.trim() || undefined
          })
          .catch(() => null);
      }

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["console", "overview"] }),
        queryClient.invalidateQueries({ queryKey: ["console", "campaign", targetCampaignId] })
      ]);

      pushToast({
        title: "Setup submitted!",
        description: "Your 14-day closed testing onboarding has started.",
        tone: "success"
      });
      navigate(`/app/campaigns/${encodeURIComponent(targetCampaignId)}`, { replace: true });
    } catch (err) {
      if (err instanceof ConsoleApiError) {
        setSubmitError({ message: err.message, requestId: err.requestId });
      } else if (err instanceof Error) {
        setSubmitError({ message: err.message });
      } else {
        setSubmitError({ message: "Could not submit your setup right now. Please try again." });
      }
      setSubmitting(false);
    }
  };

  const handlePlayAutoSync = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setSyncError(null);

    if (!isEditingExisting) {
      const pErr = validatePackageId(appPackage);
      if (appName.trim().length < 2 || pErr) {
        setSyncError({ message: "Enter a valid App Name and Package ID in Section 1 first." });
        return;
      }
    }
    if (!serviceAccountJson.trim()) {
      setSyncError({ message: "Paste your Google Play Service Account JSON key first." });
      return;
    }

    setSyncingPlay(true);
    try {
      const targetCampaignId = await ensureBoundCampaignId();
      const res = await consoleApi.playAutoSync(targetCampaignId, {
        service_account_json: serviceAccountJson.trim(),
        track: syncTrack.trim() || undefined,
        auto_launch: true
      });
      if (res.play_optin_url) setOptInUrl(res.play_optin_url);
      setGroupConfirmed(true);
      setServiceAccountJson("");
      setSyncModalOpen(false);
      await queryClient.invalidateQueries({ queryKey: ["console"] });
      pushToast({
        title: "Google Play synced!",
        description: `Testing group added to track "${res.track}".`,
        tone: "success"
      });
      if (res.launched) {
        navigate(`/app/campaigns/${encodeURIComponent(targetCampaignId)}`, { replace: true });
      }
    } catch (err) {
      // NEVER clear pasted JSON on error so the user can inspect or fix it!
      if (err instanceof ConsoleApiError) {
        setSyncError({ message: err.message, requestId: err.requestId });
      } else {
        setSyncError({ message: "Could not sync with Google Play Console. Check permissions and try again." });
      }
    } finally {
      setSyncingPlay(false);
    }
  };

  const loadingInitial =
    (resolvedMode === "plan" && planQuery.isLoading) ||
    (resolvedMode === "campaign" && campaignQuery.isLoading);

  return (
    <ConsoleShell mode="focus" activeStep={2} title="App & Play Setup">
      <div className="c-stack">
        <div className="c-row-between">
          <div>
            <h1 className="c-page-title">Connect your app &amp; Play Console track</h1>
            <p className="c-page-subtitle">
              Two quick steps to link your Android app and launch your 14-day closed testing window.
            </p>
          </div>
          {readyPlan ? (
            <StatusBadge
              label={`${formatPlanName(readyPlan.plan_snapshot.tier)} · ${readyPlan.plan_snapshot.service_days}d`}
              tone="success"
            />
          ) : campaignQuery.data ? (
            <StatusBadge label={formatPlanName(campaignQuery.data.campaign.tier)} tone="info" />
          ) : null}
        </div>

        {loadingInitial ? (
          <div className="c-stack-sm">
            <Skeleton variant="card" />
            <Skeleton variant="card" />
          </div>
        ) : null}

        {!loadingInitial && resolvedMode === "campaign" && campaignQuery.isError ? (
          <Alert tone="danger" title="Could not load app setup">
            <div className="c-stack-xs">
              <span>
                {campaignQuery.error instanceof ConsoleApiError
                  ? campaignQuery.error.message
                  : "This app setup could not be found."}
              </span>
              <div>
                <ButtonLink to="/app" variant="secondary" size="sm">
                  Back to My Apps
                </ButtonLink>
              </div>
            </div>
          </Alert>
        ) : null}

        {!loadingInitial && (readyPlan || campaignQuery.data) ? (
          <form className="c-stack" onSubmit={(ev) => void handleSubmitSetup(ev)} noValidate>
            {/* Section 1: Your Android App */}
            <Card>
              <div className="c-stack">
                <div className="c-row-between">
                  <h2 className="c-section-title">1. Your Android App</h2>
                  {isEditingExisting ? <StatusBadge label="Connected" tone="success" /> : null}
                </div>

                {isEditingExisting ? (
                  <div className="c-stack-sm">
                    <div className="c-card c-card-subtle c-card-tight c-row-between">
                      <div>
                        <div className="c-section-title">{appName || campaignQuery.data?.campaign.app_name}</div>
                        <div className="c-mono c-muted">{appPackage || campaignQuery.data?.campaign.app_package}</div>
                      </div>
                      {versionName ? <span className="c-subtle">v{versionName}</span> : null}
                    </div>
                    <div
                      className="c-dropzone"
                      data-dragging={draggingApk}
                      onDragOver={(e) => {
                        e.preventDefault();
                        setDraggingApk(true);
                      }}
                      onDragLeave={() => setDraggingApk(false)}
                      onDrop={(e) => {
                        e.preventDefault();
                        setDraggingApk(false);
                        void handleApkFile(e.dataTransfer.files?.[0]);
                      }}
                    >
                      <input
                        type="file"
                        accept=".apk,.aab"
                        className="c-file-input"
                        aria-label="Upload universal APK for Day-1 real-device QA"
                        onChange={(e) => void handleApkFile(e.target.files?.[0])}
                      />
                      <div className="c-stack-xs">
                        <div className="c-row">
                          <FileArchive size={16} aria-hidden="true" />
                          <strong>Optional: Attach your universal .apk for immediate Day-1 real-device QA</strong>
                        </div>
                        <span className="c-subtle">
                          Uploads directly to isolated R2 storage on submit so real-device tests start without delay.
                        </span>
                      </div>
                    </div>
                    {apkMessage ? <Alert tone={apkMessage.tone}>{apkMessage.text}</Alert> : null}
                    {selectedApkFile ? (
                      <label className="c-checkbox-row">
                        <input
                          type="checkbox"
                          checked={uploadApkOnLaunch}
                          onChange={(e) => setUploadApkOnLaunch(e.target.checked)}
                        />
                        <span>
                          Upload <strong>{selectedApkFile.name}</strong> ({(selectedApkFile.size / (1024 * 1024)).toFixed(1)} MB) to real-device QA lab on submit
                          {apkUploadPct !== null ? ` — Uploading ${apkUploadPct}%...` : ""}
                        </span>
                      </label>
                    ) : null}
                  </div>
                ) : (
                  <>
                    {/* Optional local APK dropzone (lazy-loads apkParser.ts) */}
                    <div
                      className="c-dropzone"
                      data-dragging={draggingApk}
                      onDragOver={(e) => {
                        e.preventDefault();
                        setDraggingApk(true);
                      }}
                      onDragLeave={() => setDraggingApk(false)}
                      onDrop={(e) => {
                        e.preventDefault();
                        setDraggingApk(false);
                        void handleApkFile(e.dataTransfer.files?.[0]);
                      }}
                    >
                      <input
                        type="file"
                        accept=".apk,.aab"
                        className="c-file-input"
                        aria-label="Drop an APK or AAB file to auto-fill app details"
                        onChange={(e) => void handleApkFile(e.target.files?.[0])}
                      />
                      <div className="c-stack-xs">
                        <div className="c-row">
                          <FileArchive size={16} aria-hidden="true" />
                          <strong>Recommended: Drop your universal .apk (auto-fills &amp; powers Day-1 real-device QA)</strong>
                        </div>
                        <span className="c-subtle">
                          Metadata is parsed locally; universal .apk files upload securely to our isolated R2 vault on submit.
                        </span>
                      </div>
                    </div>

                    {selectedApkFile ? (
                      <label className="c-checkbox-row">
                        <input
                          type="checkbox"
                          checked={uploadApkOnLaunch}
                          onChange={(e) => setUploadApkOnLaunch(e.target.checked)}
                        />
                        <span>
                          Upload <strong>{selectedApkFile.name}</strong> ({(selectedApkFile.size / (1024 * 1024)).toFixed(1)} MB) to the real-device QA lab on launch
                          {apkUploadPct !== null ? ` — Uploading ${apkUploadPct}%...` : ""}
                        </span>
                      </label>
                    ) : null}

                    {apkMessage ? <Alert tone={apkMessage.tone}>{apkMessage.text}</Alert> : null}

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

                    <div className="c-grid-2">
                      <FormField label="App name" error={nameError} hint="Shown to testers and in your console.">
                        {(fp) => (
                          <input
                            {...fp}
                            type="text"
                            className="c-input"
                            placeholder="e.g. Focus Timer"
                            value={appName}
                            onChange={(e) => {
                              setAppName(e.target.value);
                              if (nameError) setNameError(null);
                            }}
                          />
                        )}
                      </FormField>

                      <FormField
                        label="Android package ID"
                        error={pkgError}
                        hint="Matches applicationId in build.gradle."
                      >
                        {(fp) => (
                          <input
                            {...fp}
                            type="text"
                            className="c-input c-mono"
                            placeholder="com.yourstudio.myapp"
                            value={appPackage}
                            onChange={(e) => {
                              setAppPackage(e.target.value);
                              if (pkgError) setPkgError(null);
                            }}
                          />
                        )}
                      </FormField>
                    </div>
                  </>
                )}
              </div>
            </Card>

            {/* Section 2: Google Play Closed Testing Setup */}
            <Card>
              <div className="c-stack">
                <h2 className="c-section-title">2. Google Play Closed Testing Setup</h2>

                <div className="c-stack-xs">
                  <span className="c-label">Step A — Add our tester Google Group to your Closed Testing track</span>
                  <p className="c-muted">
                    In Google Play Console, go to <strong>Testing → Closed testing → Manage track → Testers</strong>,
                    choose <strong>Google Groups</strong>, paste the address below, and click <strong>Save</strong>.
                  </p>
                  {googleGroupEmail ? (
                    <CopyBox value={googleGroupEmail} label="Google Group address" />
                  ) : (
                    <Alert tone="warning">
                      Testing Google Group address is currently unavailable from the server. Refresh the page or contact
                      Support.
                    </Alert>
                  )}
                </div>

                <FormField
                  label="Step B — Paste your Closed Testing opt-in URL"
                  error={urlError}
                  hint="Find this under Testers → How testers join your test → Copy web link (starts with https://play.google.com/apps/testing/...)."
                >
                  {(fp) => (
                    <input
                      {...fp}
                      type="url"
                      className="c-input c-mono"
                      placeholder={`https://play.google.com/apps/testing/${appPackage.trim() || "com.yourstudio.myapp"}`}
                      value={optInUrl}
                      onChange={(e) => {
                        setOptInUrl(e.target.value);
                        if (urlError) setUrlError(null);
                      }}
                    />
                  )}
                </FormField>

                <div className="c-stack-xs">
                  <label className="c-checkbox-row">
                    <input
                      type="checkbox"
                      checked={groupConfirmed}
                      onChange={(e) => {
                        setGroupConfirmed(e.target.checked);
                        if (checkError) setCheckError(null);
                      }}
                    />
                    <span>
                      I have added the Google Group above to my Closed Testing track and saved my changes in Google Play
                      Console.
                    </span>
                  </label>
                  {checkError ? (
                    <span className="c-error-text" role="alert">
                      {checkError}
                    </span>
                  ) : null}
                </div>

                {submitError ? (
                  <Alert tone="danger" title="Could not submit setup" requestId={submitError.requestId}>
                    {submitError.message}
                  </Alert>
                ) : null}

                <Button type="submit" variant="primary" size="lg" block loading={submitting}>
                  <CheckCircle2 size={16} aria-hidden="true" />
                  Submit &amp; Start 14-Day Testing
                  <ArrowRight size={15} aria-hidden="true" />
                </Button>
              </div>
            </Card>

            {/* Collapsed Optional Add-ons (BELOW the primary submit button) */}
            <details className="c-details">
              <summary className="c-details-summary">
                <span>Optional: Release notes &amp; login instructions for testers</span>
                <ChevronDown size={15} aria-hidden="true" />
              </summary>
              <div className="c-details-body c-stack">
                <p className="c-muted">
                  If your app requires sign-in or has a paywall, share a demo account or focus notes so human testers
                  can evaluate core screens smoothly.
                </p>
                <div className="c-grid-2">
                  <FormField label="App pricing">
                    {(fp) => (
                      <select
                        {...fp}
                        className="c-select"
                        value={briefPricing}
                        onChange={(e) => {
                          setBriefPricing(e.target.value as NonNullable<CampaignTesterBrief["app_pricing"]>);
                          setBriefDirty(true);
                        }}
                      >
                        <option value="free">Free app</option>
                        <option value="freemium_paywall">Free with in-app purchases / paywall</option>
                        <option value="paid_promo_codes">Paid app (Google Play promo codes)</option>
                      </select>
                    )}
                  </FormField>

                  <FormField label="Sign-in method">
                    {(fp) => (
                      <select
                        {...fp}
                        className="c-select"
                        value={briefLogin}
                        onChange={(e) => {
                          setBriefLogin(e.target.value as NonNullable<CampaignTesterBrief["login_method"]>);
                          setBriefDirty(true);
                        }}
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

                <FormField label="Demo credentials or access instructions">
                  {(fp) => (
                    <textarea
                      {...fp}
                      className="c-textarea"
                      placeholder="Use a dedicated sandbox test account (never an admin account)..."
                      value={briefAccessNotes}
                      onChange={(e) => {
                        setBriefAccessNotes(e.target.value);
                        setBriefDirty(true);
                      }}
                    />
                  )}
                </FormField>

                <FormField label="Release notes & testing focus">
                  {(fp) => (
                    <textarea
                      {...fp}
                      className="c-textarea"
                      placeholder="Tell testers what to explore (onboarding, key flows, recent fixes)..."
                      value={briefReleaseNotes}
                      onChange={(e) => {
                        setBriefReleaseNotes(e.target.value);
                        setBriefDirty(true);
                      }}
                    />
                  )}
                </FormField>
              </div>
            </details>

            <details className="c-details">
              <summary className="c-details-summary">
                <span>Optional: Automatic Play Console Sync (Service Account JSON)</span>
                <ChevronDown size={15} aria-hidden="true" />
              </summary>
              <div className="c-details-body c-stack-sm">
                <p className="c-muted">
                  Prefer one-click setup? Use a temporary Google Play Service Account JSON key to automatically add the
                  testing Google Group to your closed track. Your key is used once in memory and never stored.
                </p>
                <div>
                  <Button variant="secondary" onClick={() => setSyncModalOpen(true)}>
                    <Sparkles size={15} aria-hidden="true" />
                    Open Automatic Play Sync
                  </Button>
                </div>
              </div>
            </details>
          </form>
        ) : null}
      </div>

      {/* Automatic Play Console Sync Modal */}
      <Modal open={syncModalOpen} onClose={() => setSyncModalOpen(false)} title="Automatic Play Console Sync">
        <form className="c-stack" onSubmit={(ev) => void handlePlayAutoSync(ev)}>
          <Alert tone="info">
            Your Service Account JSON key is used once to update your Closed Testing track and is immediately discarded
            (zero key retention).
          </Alert>

          <FormField label="Closed testing track name" hint="Usually alpha or your custom closed track name.">
            {(fp) => (
              <input
                {...fp}
                type="text"
                className="c-input"
                placeholder="alpha"
                value={syncTrack}
                onChange={(e) => setSyncTrack(e.target.value)}
              />
            )}
          </FormField>

          <FormField label="Google Play Service Account JSON">
            {(fp) => (
              <textarea
                {...fp}
                className="c-textarea c-textarea-tall c-mono"
                placeholder='{"type": "service_account", ...}'
                value={serviceAccountJson}
                onChange={(e) => setServiceAccountJson(e.target.value)}
              />
            )}
          </FormField>

          {syncError ? (
            <Alert tone="danger" title="Sync failed" requestId={syncError.requestId}>
              {syncError.message}
            </Alert>
          ) : null}

          <div className="c-row-between">
            <Button variant="ghost" onClick={() => setSyncModalOpen(false)} disabled={syncingPlay}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={syncingPlay}>
              <Upload size={15} aria-hidden="true" />
              Sync &amp; Start Testing
            </Button>
          </div>
        </form>
      </Modal>
    </ConsoleShell>
  );
};
