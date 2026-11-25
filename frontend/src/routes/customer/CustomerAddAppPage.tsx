import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowRight, CheckCircle2, FileCode2, ShieldAlert, Sparkles, Upload } from "lucide-react";
import {
  AlertBanner,
  Button,
  Card,
  CustomerShell,
  FormField,
  InlineErrorSummary,
  Modal,
  StatusChip
} from "../../components";
import { apiClient } from "../../api/client";
import { campaignDraftSchema, playOptInUrlSchema } from "../../api/schemas";
import { ApiClientError, type PlanTier } from "../../api/types";
import { VIBE_CODER_FRAMEWORK_GUIDES } from "../../content/copy";
import { parseApkFileLocally, type ParsedApkManifest } from "../../features/customer/apkParser";
import {
  parseConfigLocally,
  scrubPossibleSecrets,
  type LocalParsedConfig
} from "../../features/customer/configParser";
import { JourneyStepper } from "../../features/customer/JourneyStepper";
import { useCustomerDashboard } from "../../features/customer/hooks";
import { getHumanStatus } from "../../lib/statusLabels";
import "../../features/customer/customer.css";

const VALID_PLANS = new Set<PlanTier>(["basic", "standard", "premium"]);

export const CustomerAddAppPage: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const dashboardQuery = useCustomerDashboard({ limit: 50, offset: 0 });

  const initialPlanRaw = (searchParams.get("plan") || "standard").trim().toLowerCase() as PlanTier;
  const initialPlan: PlanTier = VALID_PLANS.has(initialPlanRaw) ? initialPlanRaw : "standard";

  const [appName, setAppName] = useState("");
  const [appPackage, setAppPackage] = useState("");
  const [versionName, setVersionName] = useState("");
  const [versionCode, setVersionCode] = useState("");
  const [playOptInUrl, setPlayOptInUrl] = useState("");
  const [planTier, setPlanTier] = useState<PlanTier>(initialPlan);

  // Zero-Typing binary APK parser state (runs 100% locally in browser, then streams directly to R2 on save)
  const [apkParsing, setApkParsing] = useState(false);
  const [apkDragActive, setApkDragActive] = useState(false);
  const [apkParsed, setApkParsed] = useState<ParsedApkManifest | null>(null);
  const [apkFile, setApkFile] = useState<File | null>(null);
  const [apkFileName, setApkFileName] = useState<string>("");
  const [apkError, setApkError] = useState<string | null>(null);

  // Smart config importer state
  const [rawConfig, setRawConfig] = useState("");
  const [preview, setPreview] = useState<LocalParsedConfig | null>(null);
  const [serverParsing, setServerParsing] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);

  // Form submission & guard state
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formErrors, setFormErrors] = useState<string[]>([]);
  const [serverError, setServerError] = useState<{ message: string; requestId?: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [showLeaveModal, setShowLeaveModal] = useState(false);
  const idempotencyKeyRef = useRef<string>(`draft_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`);

  const isDirty = Boolean(
    appName.trim() || appPackage.trim() || versionName.trim() || versionCode.trim() || playOptInUrl.trim() || rawConfig.trim()
  );

  // Warn browser tab unload when form has unsaved edits
  useEffect(() => {
    if (!isDirty || submitting) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [isDirty, submitting]);

  const existingDuplicate = useMemo(() => {
    const pkg = appPackage.trim().toLowerCase();
    if (!pkg) return null;
    return (dashboardQuery.data?.campaigns ?? []).find((c) => c.app_package.toLowerCase() === pkg) ?? null;
  }, [appPackage, dashboardQuery.data?.campaigns]);

  const handleApkFile = async (file: File | null | undefined) => {
    if (!file) return;
    setApkError(null);
    setApkParsing(true);
    setApkFileName(file.name);
    try {
      const parsed = await parseApkFileLocally(file);
      setApkParsed(parsed);
      if (!parsed.is_valid) {
        setApkFile(null);
        setApkError(parsed.error || "Could not decode AndroidManifest.xml from this .apk file.");
        return;
      }
      setApkFile(file);
      if (parsed.app_name) setAppName(parsed.app_name);
      if (parsed.app_package) setAppPackage(parsed.app_package);
      if (parsed.version_name) setVersionName(parsed.version_name);
      if (parsed.version_code !== null) setVersionCode(String(parsed.version_code));
    } catch {
      setApkParsed(null);
      setApkFile(null);
      setApkError("Unable to read this .apk file locally. You can still paste config text or fill the form below.");
    } finally {
      setApkParsing(false);
    }
  };

  const handleLocalPreview = () => {
    setParseError(null);
    if (!rawConfig.trim()) {
      setParseError("Paste a build.gradle, AndroidManifest.xml, app.json, capacitor.config, or Play opt-in URL first.");
      setPreview(null);
      return;
    }
    const local = parseConfigLocally(rawConfig);
    setPreview(local);
    if (!local.is_valid) {
      setParseError("Could not detect a valid Android package ID (e.g. com.company.myapp). You can enter it manually below.");
    }
  };

  const handleScrubSecrets = () => {
    const scrubbed = scrubPossibleSecrets(rawConfig);
    setRawConfig(scrubbed);
    setPreview(parseConfigLocally(scrubbed));
    setParseError(null);
  };

  const handleServerParse = async () => {
    setParseError(null);
    const local = parseConfigLocally(rawConfig);
    setPreview(local);
    if (local.detected_secrets.length > 0) {
      setParseError(
        "Possible credentials or secrets were detected. Click 'Scrub detected secrets' before sending config text to the server."
      );
      return;
    }
    if (!rawConfig.trim()) {
      setParseError("Paste config text before running server parse.");
      return;
    }
    setServerParsing(true);
    try {
      const res = await apiClient.parseConfig({ raw_input: rawConfig.slice(0, 32_768), app_name: appName.trim() || undefined });
      setPreview({
        is_valid: res.parsed.is_valid,
        app_package: res.parsed.app_package,
        app_name: res.parsed.app_name,
        version_name: res.parsed.version_name || local.version_name,
        version_code: res.parsed.version_code ?? local.version_code,
        play_optin_url: local.play_optin_url,
        source_hint: res.parsed.source_hint || "Server config parser",
        detected_secrets: []
      });
    } catch (err) {
      setParseError(
        err instanceof ApiClientError
          ? err.message
          : "Server config parser could not process this input. Local preview remains available."
      );
    } finally {
      setServerParsing(false);
    }
  };

  const applyPreviewValues = () => {
    if (!preview) return;
    if (preview.app_package) setAppPackage(preview.app_package);
    if (preview.app_name && !appName.trim()) setAppName(preview.app_name);
    if (preview.version_name) setVersionName(preview.version_name);
    if (preview.version_code !== null) setVersionCode(String(preview.version_code));
    if (preview.play_optin_url) setPlayOptInUrl(preview.play_optin_url);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFieldErrors({});
    setFormErrors([]);
    setServerError(null);

    const parsed = campaignDraftSchema.safeParse({
      app_name: appName,
      app_package: appPackage,
      version_name: versionName || undefined,
      version_code: versionCode.trim() ? Number(versionCode.trim()) : undefined,
      plan_tier: planTier
    });

    const nextFields: Record<string, string> = {};
    const summary: string[] = [];

    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] || "form");
        if (!nextFields[key]) nextFields[key] = issue.message;
        summary.push(issue.message);
      }
    }

    const trimmedUrl = playOptInUrl.trim();
    if (trimmedUrl) {
      const urlCheck = playOptInUrlSchema.safeParse(trimmedUrl);
      if (!urlCheck.success) {
        nextFields.play_optin_url = urlCheck.error.issues[0]?.message || "Enter a valid Google Play opt-in URL.";
        summary.push(nextFields.play_optin_url);
      }
    }

    if (summary.length > 0 || !parsed.success) {
      setFieldErrors(nextFields);
      setFormErrors(summary);
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiClient.createOrUpdateCampaign(
        {
          app_name: parsed.data.app_name,
          app_package: parsed.data.app_package,
          version_name: parsed.data.version_name || undefined,
          version_code: parsed.data.version_code,
          plan_tier: parsed.data.plan_tier,
          play_optin_url: trimmedUrl || undefined
        },
        idempotencyKeyRef.current
      );
      const createdId =
        res.campaign_id || res.id || (typeof res.campaign?.id === "string" ? res.campaign.id : "");

      // V12-F (F-05): Automatically stream dropped .apk binary directly to Cloudflare R2 on draft save
      let apkUploadWarning = false;
      if (createdId && apkFile) {
        try {
          await apiClient.uploadCampaignReleaseBinary(createdId, apkFile, {
            version_code: parsed.data.version_code,
            version_name: parsed.data.version_name || undefined,
            apk_sha256: apkParsed?.apk_sha256 || undefined
          });
        } catch {
          // Non-blocking: draft was saved successfully; user can still proceed to plan/checkout
          apkUploadWarning = true;
        }
      }

      await queryClient.invalidateQueries({ queryKey: ["customer"] });
      if (createdId) {
        const dest = `/app/campaigns/${encodeURIComponent(createdId)}/plan${apkUploadWarning ? "?apk_upload=deferred" : ""}`;
        navigate(dest, { replace: true });
      } else {
        navigate("/app", { replace: true });
      }
    } catch (err) {
      if (err instanceof ApiClientError) {
        setServerError({ message: err.message, requestId: err.requestId });
        if (err.fieldErrors) setFieldErrors(err.fieldErrors);
      } else {
        setServerError({ message: "We couldn't confirm the draft save. Check My Apps before retrying." });
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <CustomerShell
      title="Add your Android app"
      subtitle="Step 1 of 4 — Save your app draft. No charge is made until you confirm checkout."
      breadcrumbs={[
        { label: "My Apps", href: "/app" },
        { label: "Add App" }
      ]}
    >
      <div className="gt-stack-lg">
        <JourneyStepper currentStep={1} />

        <div className="gt-split-layout">
          <div className="gt-stack-lg">
            {/* ZERO-TYPING LOCAL APK DROPZONE */}
            <Card
              title="Drop .apk file to auto-fill (Zero Typing)"
              subtitle="Parses binary AndroidManifest.xml and computes SHA-256 locally in your browser (< 150 ms) without uploading your binary during draft setup."
            >
              <div className="gt-stack-md">
                <div
                  className="gt-card gt-card-muted"
                  data-drag-active={apkDragActive ? "true" : "false"}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setApkDragActive(true);
                  }}
                  onDragLeave={() => setApkDragActive(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setApkDragActive(false);
                    const file = e.dataTransfer?.files?.[0];
                    void handleApkFile(file);
                  }}
                >
                  <div className="gt-stack-sm">
                    <FormField
                      id="apk-dropzone-input"
                      label="Drop .apk file to auto-fill (Zero Typing)"
                      hint="Extracts Package ID, App Name, versionName, versionCode, min/target SDK, SHA-256, and gootester_qa_identity hook status."
                    >
                      <input
                        id="apk-dropzone-input"
                        type="file"
                        accept=".apk,application/vnd.android.package-archive"
                        className="gt-input"
                        disabled={apkParsing}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          void handleApkFile(file);
                        }}
                      />
                    </FormField>
                    <div className="gt-row">
                      <Upload size={15} className="gt-muted" aria-hidden="true" />
                      <span className="gt-small gt-muted">
                        {apkParsing
                          ? `Reading ${apkFileName || "APK"} locally...`
                          : "Drag and drop a built debug/staging/release .apk here or choose a file above."}
                      </span>
                    </div>
                  </div>
                </div>

                {apkError ? <AlertBanner tone="warning" message={apkError} /> : null}

                {apkParsed && apkParsed.is_valid ? (
                  <Card muted padding="sm" title={`APK parsed locally (${apkFileName || apkParsed.app_package})`}>
                    <div className="gt-stack-sm">
                      <div className="gt-row">
                        <StatusChip
                          status="verified"
                          label={`versionCode ${apkParsed.version_code ?? "—"}`}
                          tone="success"
                        />
                        <StatusChip
                          status={apkParsed.has_gootester_qa_hook ? "verified" : "unknown"}
                          label={
                            apkParsed.has_gootester_qa_hook
                              ? "QA Identity Hook Detected (gootester_qa_identity)"
                              : "QA Identity Hook Not Detected"
                          }
                          tone={apkParsed.has_gootester_qa_hook ? "success" : "neutral"}
                        />
                      </div>
                      <dl className="gt-meta-list">
                        <div>
                          <dt>Package ID</dt>
                          <dd className="gt-mono">{apkParsed.app_package}</dd>
                        </div>
                        <div>
                          <dt>Version</dt>
                          <dd className="gt-mono">
                            {apkParsed.version_name || "—"} ({apkParsed.version_code ?? "—"})
                          </dd>
                        </div>
                        <div>
                          <dt>SDK levels</dt>
                          <dd className="gt-mono">
                            minSdk {apkParsed.min_sdk ?? "—"} / targetSdk {apkParsed.target_sdk ?? "—"}
                          </dd>
                        </div>
                        <div>
                          <dt>SHA-256</dt>
                          <dd className="gt-mono" title={apkParsed.apk_sha256}>
                            {apkParsed.apk_sha256.slice(0, 16)}…{apkParsed.apk_sha256.slice(-8)}
                          </dd>
                        </div>
                      </dl>
                      <div className="gt-row">
                        <CheckCircle2 size={14} className="gt-pill-icon" aria-hidden="true" />
                        <span className="gt-small gt-muted">
                          Form fields below have been auto-filled. Review and click Save draft &amp; choose plan.
                        </span>
                      </div>
                    </div>
                  </Card>
                ) : null}
              </div>
            </Card>

            {/* SMART CONFIG IMPORTER */}
            <Card
              title="Optional: Smart Config Importer"
              subtitle="Paste build.gradle(.kts), AndroidManifest.xml, Expo app.json, Capacitor config, Flutter pubspec.yaml, or a Google Play opt-in URL. We never fetch external URLs or execute code."
            >
              <div className="gt-stack-md">
                <FormField
                  id="config-importer-input"
                  label="Paste config snippet (remove passwords or API keys first)"
                  hint="Parsed locally first. Previewing never modifies your campaign until you click Apply."
                >
                  <textarea
                    id="config-importer-input"
                    className="gt-textarea gt-mono"
                    placeholder='applicationId = "com.yourstudio.myapp"\nversionName = "1.0.0"\nversionCode = 1'
                    value={rawConfig}
                    onChange={(e) => setRawConfig(e.target.value)}
                  />
                </FormField>

                {preview && preview.detected_secrets.length > 0 ? (
                  <AlertBanner
                    tone="error"
                    title="Possible credentials detected in pasted text"
                    message={`Detected: ${preview.detected_secrets.join(", ")}. Never paste signing passwords, private keys, or API keys. Scrub them before proceeding.`}
                    action={
                      <Button variant="secondary" onClick={handleScrubSecrets}>
                        <ShieldAlert size={15} aria-hidden="true" />
                        <span>Scrub detected secrets</span>
                      </Button>
                    }
                  />
                ) : null}

                {parseError ? <AlertBanner tone="warning" message={parseError} /> : null}

                <div className="gt-row">
                  <Button variant="secondary" onClick={handleLocalPreview}>
                    <FileCode2 size={15} aria-hidden="true" />
                    <span>Preview locally</span>
                  </Button>
                  <Button
                    variant="secondary"
                    loading={serverParsing}
                    disabled={serverParsing || Boolean(preview && preview.detected_secrets.length > 0)}
                    onClick={() => void handleServerParse()}
                  >
                    <Sparkles size={15} aria-hidden="true" />
                    <span>Validate with server parser</span>
                  </Button>
                </div>

                {preview && preview.is_valid ? (
                  <Card muted padding="sm" title={`Preview extracted (${preview.source_hint})`}>
                    <div className="gt-stack-sm">
                      <dl className="gt-meta-list">
                        <div>
                          <dt>Package ID</dt>
                          <dd className="gt-mono">{preview.app_package}</dd>
                        </div>
                        <div>
                          <dt>Suggested app name</dt>
                          <dd>{preview.app_name || "—"}</dd>
                        </div>
                        <div>
                          <dt>Version name</dt>
                          <dd>{preview.version_name || "Not detected"}</dd>
                        </div>
                        <div>
                          <dt>Version code</dt>
                          <dd>{preview.version_code ?? "Not detected"}</dd>
                        </div>
                      </dl>
                      <div>
                        <Button variant="primary" size="sm" onClick={applyPreviewValues}>
                          Apply extracted values to form
                        </Button>
                      </div>
                    </div>
                  </Card>
                ) : null}
              </div>
            </Card>

            {/* MAIN APP FORM */}
            <Card title="Application details">
              <form onSubmit={handleSubmit} noValidate className="gt-stack-md">
                <InlineErrorSummary errors={formErrors} />
                {serverError ? (
                  <AlertBanner tone="error" message={serverError.message} requestId={serverError.requestId} />
                ) : null}

                {existingDuplicate ? (
                  <AlertBanner
                    tone="warning"
                    title="You already have a campaign for this package ID"
                    message={`Existing campaign "${existingDuplicate.app_name}" (${existingDuplicate.app_package}) is currently "${getHumanStatus(existingDuplicate.service_state).label}". You can resume it instead of creating a duplicate draft.`}
                    action={
                      <Link
                        to={`/app/campaigns/${encodeURIComponent(existingDuplicate.id)}`}
                        className="gt-cta-link gt-cta-secondary"
                      >
                        Open existing campaign
                      </Link>
                    }
                  />
                ) : null}

                <FormField
                  id="add-app-name"
                  label="App display name"
                  hint="How your app appears in your GOOtester console."
                  required
                  error={fieldErrors.app_name}
                >
                  <input
                    id="add-app-name"
                    type="text"
                    className={`gt-input ${fieldErrors.app_name ? "gt-input-error" : ""}`}
                    placeholder="My Indie Habit App"
                    value={appName}
                    onChange={(e) => setAppName(e.target.value)}
                    required
                  />
                </FormField>

                <FormField
                  id="add-app-package"
                  label="Android Package ID (applicationId)"
                  hint="Example: com.yourstudio.myapp (must match Google Play Console)."
                  required
                  error={fieldErrors.app_package}
                >
                  <input
                    id="add-app-package"
                    type="text"
                    className={`gt-input gt-mono ${fieldErrors.app_package ? "gt-input-error" : ""}`}
                    placeholder="com.yourstudio.myapp"
                    value={appPackage}
                    onChange={(e) => setAppPackage(e.target.value)}
                    required
                  />
                </FormField>

                <div className="gt-grid-2">
                  <FormField
                    id="add-app-version-name"
                    label="Version name (optional)"
                    hint="e.g. 1.0.0"
                    error={fieldErrors.version_name}
                  >
                    <input
                      id="add-app-version-name"
                      type="text"
                      className="gt-input gt-mono"
                      placeholder="1.0.0"
                      value={versionName}
                      onChange={(e) => setVersionName(e.target.value)}
                    />
                  </FormField>

                  <FormField
                    id="add-app-version-code"
                    label="Version code (optional)"
                    hint="Positive integer, e.g. 1"
                    error={fieldErrors.version_code}
                  >
                    <input
                      id="add-app-version-code"
                      type="number"
                      min={1}
                      step={1}
                      className="gt-input gt-mono"
                      placeholder="1"
                      value={versionCode}
                      onChange={(e) => setVersionCode(e.target.value)}
                    />
                  </FormField>
                </div>

                <FormField
                  id="add-app-optin-url"
                  label="Closed testing opt-in URL (optional — can be added later)"
                  hint="Must start with https://play.google.com/apps/testing/"
                  error={fieldErrors.play_optin_url}
                >
                  <input
                    id="add-app-optin-url"
                    type="url"
                    className={`gt-input gt-mono ${fieldErrors.play_optin_url ? "gt-input-error" : ""}`}
                    placeholder="https://play.google.com/apps/testing/com.yourstudio.myapp"
                    value={playOptInUrl}
                    onChange={(e) => setPlayOptInUrl(e.target.value)}
                  />
                </FormField>

                <FormField
                  id="add-app-plan-hint"
                  label="Initial plan preference (confirmed on next step)"
                >
                  <select
                    id="add-app-plan-hint"
                    className="gt-select"
                    value={planTier}
                    onChange={(e) => setPlanTier(e.target.value as PlanTier)}
                  >
                    <option value="basic">Basic (12 testers · 14 days)</option>
                    <option value="standard">Standard (15 testers · 14 + 2 buffer days)</option>
                    <option value="premium">Premium (25 testers · 21 + 3 buffer days)</option>
                  </select>
                </FormField>

                <div className="gt-row-between gt-card-actions-bar">
                  <Button
                    variant="secondary"
                    onClick={() => {
                      if (isDirty) {
                        setShowLeaveModal(true);
                      } else {
                        navigate("/app");
                      }
                    }}
                  >
                    Cancel
                  </Button>
                  <Button type="submit" variant="primary" loading={submitting} disabled={submitting}>
                    <span>Save draft &amp; choose plan</span>
                    <ArrowRight size={16} aria-hidden="true" />
                  </Button>
                </div>
              </form>
            </Card>
          </div>

          {/* RIGHT CONTEXTUAL HELP */}
          <aside className="gt-sticky-panel gt-stack-md" aria-label="Package ID help">
            <Card
              title="Where to find your Package ID"
              subtitle="Using AI Studio, Capacitor, Expo, Flutter, or Android Studio?"
            >
              <div className="gt-stack-sm">
                {VIBE_CODER_FRAMEWORK_GUIDES.map((g) => (
                  <div key={g.id} className="gt-stack-xs">
                    <strong>{g.stack}</strong>
                    <p className="gt-small gt-muted gt-m-0">{g.packageHint}</p>
                  </div>
                ))}
                <Link to="/how-it-works#vibe-coder-guide" className="gt-small">
                  Open full bundle &amp; setup guide
                </Link>
              </div>
            </Card>

            <Card muted title="We never need your Play Console password">
              <p className="gt-small gt-muted gt-m-0">
                Saving a draft stores only your app metadata. No payment is charged until you review verified server pricing and complete Dodo Payments checkout.
              </p>
            </Card>
          </aside>
        </div>

        <Modal
          open={showLeaveModal}
          title="Discard unsaved app details?"
          description="You have unsaved changes on this form. Leaving now will discard the fields you entered."
          onClose={() => setShowLeaveModal(false)}
          footer={
            <div className="gt-row">
              <Button variant="secondary" onClick={() => setShowLeaveModal(false)}>
                Keep editing
              </Button>
              <Button variant="destructive" onClick={() => navigate("/app")}>
                Discard &amp; leave
              </Button>
            </div>
          }
        >
          <p className="gt-small gt-muted">
            Your draft has not been saved yet. Choose Keep editing if you want to save it first.
          </p>
        </Modal>
      </div>
    </CustomerShell>
  );
};
