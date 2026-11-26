import React, { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Code2, RefreshCw, Upload } from "lucide-react";
import {
  AlertBanner,
  Button,
  Card,
  CustomerShell,
  FormField,
  Skeleton,
  StatusChip
} from "../../components";
import { apiClient } from "../../api/client";
import { ApiClientError } from "../../api/types";
import { formatTimestampUtc } from "../../design/tokens";
import { parseApkFileLocally } from "../../features/customer/apkParser";
import { CampaignSubNav } from "../../features/customer/CampaignSubNav";
import { useCampaignDetail } from "../../features/customer/hooks";
import { getHumanStatus } from "../../lib/statusLabels";
import "../../features/customer/customer.css";
import "../../styles/wave2.css";

const MAX_APK_BYTES = 150 * 1024 * 1024;

/**
 * S11 — App Settings (/app/campaigns/:id/settings)
 * Consolidates app metadata (immutable package ID once bound), Play Console setup & 1-Click Play Auto-Sync link,
 * binary .apk streaming upload (<= 150 MiB), releases & API/MCP/Webhooks integration links,
 * Production guidance, and Retest/Refund support links.
 */
export const CustomerCampaignSettingsPage: React.FC = () => {
  const { id: campaignId } = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  const detailQuery = useCampaignDetail(campaignId);
  const detail = detailQuery.data;
  const campaign = detail?.campaign;

  const [apkUploading, setApkUploading] = useState(false);
  const [autoRunSmoke, setAutoRunSmoke] = useState(true);
  const [apkMinSdkWarning, setApkMinSdkWarning] = useState<string | null>(null);
  const [apkError, setApkError] = useState<{ message: string; requestId?: string } | null>(null);
  const [apkSuccess, setApkSuccess] = useState<string | null>(null);

  // Release Notes & Testing Focus for Human Testers (saved via saveCampaignTesterBrief)
  const [releaseNotes, setReleaseNotes] = useState("");
  const [briefSaving, setBriefSaving] = useState(false);
  const [briefError, setBriefError] = useState<{ message: string; requestId?: string } | null>(null);
  const [briefSuccess, setBriefSuccess] = useState<string | null>(null);

  const handleSaveReleaseNotes = async () => {
    if (!campaign || briefSaving) return;
    setBriefError(null);
    setBriefSuccess(null);
    setBriefSaving(true);
    try {
      await apiClient.saveCampaignTesterBrief(campaign.id, {
        release_notes: releaseNotes.trim(),
        release_notes_for_testers: releaseNotes.trim()
      });
      setBriefSuccess("Saved release notes & testing focus for human testers.");
    } catch (err) {
      if (err instanceof ApiClientError) {
        setBriefError({ message: err.message, requestId: err.requestId });
      } else {
        setBriefError({ message: "Could not save release notes right now. Please retry." });
      }
    } finally {
      setBriefSaving(false);
    }
  };

  const handleBinaryApkUpload = async (file: File | null | undefined) => {
    if (!file || !campaign || apkUploading) return;
    setApkError(null);
    setApkSuccess(null);
    setApkMinSdkWarning(null);

    if (file.size === 0) {
      setApkError({ message: "Selected APK file is empty." });
      return;
    }
    if (file.size > MAX_APK_BYTES) {
      setApkError({ message: "APK exceeds the 150 MiB streaming upload ceiling." });
      return;
    }

    setApkUploading(true);
    try {
      let parsed;
      try {
        parsed = await parseApkFileLocally(file);
      } catch {
        setApkError({
          message:
            "Could not parse the selected file as a valid Android .apk archive. Upload a valid universal .apk file."
        });
        return;
      }

      if (!parsed.is_valid) {
        setApkError({
          message:
            parsed.error ||
            "Invalid APK binary. Upload a valid installable universal .apk file (not an .aab bundle or corrupted archive)."
        });
        return;
      }

      if (parsed.app_package && parsed.app_package !== campaign.app_package) {
        setApkError({
          message: `APK package '${parsed.app_package}' does not match bound campaign package '${campaign.app_package}'.`
        });
        return;
      }

      if (parsed.min_sdk && parsed.min_sdk > 30) {
        setApkMinSdkWarning(
          `Compatibility notice: This APK declares minSdkVersion ${parsed.min_sdk}, while our physical TINNO P780 hardware device runs Android 11 (API 30). Automated P780 smoke checks cannot install on API 30, though human testers on newer Android devices can still test your closed track.`
        );
      }

      const versionCode =
        parsed.version_code && Number.isInteger(parsed.version_code) ? parsed.version_code : undefined;
      const versionName = parsed.version_name || undefined;
      const apkSha256 = parsed.apk_sha256 || undefined;

      const res = await apiClient.uploadCampaignReleaseBinary(campaign.id, file, {
        version_code: versionCode,
        version_name: versionName,
        apk_sha256: apkSha256,
        autoRun: autoRunSmoke
      });
      setApkSuccess(
        `Uploaded binary APK v${res.release.version_name} (code ${res.release.version_code}) cleanly to R2 (${Math.max(
          1,
          Math.round((res.release.apk_size_bytes ?? file.size) / 1024)
        )} KB)${autoRunSmoke ? " and requested automated P780 smoke verification." : "."}`
      );
      await queryClient.invalidateQueries({ queryKey: ["customer"] });
    } catch (err) {
      if (err instanceof ApiClientError) {
        setApkError({ message: err.message, requestId: err.requestId });
      } else {
        setApkError({ message: "Could not upload binary APK right now. Please retry." });
      }
    } finally {
      setApkUploading(false);
    }
  };

  return (
    <CustomerShell
      title="App settings"
      subtitle={campaign ? `${campaign.app_name} · App details, setup, releases & integrations` : "Loading app settings..."}
      breadcrumbs={[
        { label: "Overview", href: "/app" },
        { label: "My apps", href: "/app/apps" },
        { label: campaign?.app_name || "App", href: campaignId ? `/app/campaigns/${encodeURIComponent(campaignId)}` : "/app/apps" },
        { label: "App settings" }
      ]}
    >
      {detailQuery.isLoading ? (
        <Card><Skeleton lines={5} /></Card>
      ) : detailQuery.isError || !detail || !campaign ? (
        <AlertBanner
          tone="error"
          title="Could not load app settings"
          message={
            detailQuery.error instanceof ApiClientError
              ? detailQuery.error.message
              : "Unable to load app settings right now."
          }
          requestId={detailQuery.error instanceof ApiClientError ? detailQuery.error.requestId : undefined}
          action={
            <Button variant="secondary" onClick={() => void detailQuery.refetch()}>
              <RefreshCw size={15} aria-hidden="true" />
              <span>Retry</span>
            </Button>
          }
        />
      ) : (
        <div className="gt-stack-lg">
          <CampaignSubNav detail={detail} activeTab="settings" />

          <Card title="App metadata" subtitle="Android package ID is locked after plan binding to preserve testing integrity.">
            <div className="gt-subtle-box gt-stack-xs">
              <div className="gt-row-between">
                <span className="gt-muted">App name</span>
                <strong>{campaign.app_name}</strong>
              </div>
              <div className="gt-row-between">
                <span className="gt-muted">Android package ID</span>
                <span className="gt-mono">{campaign.app_package}</span>
              </div>
              <div className="gt-row-between">
                <span className="gt-muted">Plan tier</span>
                <span>
                  {campaign.tier.charAt(0).toUpperCase() + campaign.tier.slice(1)} ·{" "}
                  {detail.human_testing.service_target_days}-day window
                </span>
              </div>
              <div className="gt-row-between">
                <span className="gt-muted">Latest version</span>
                <span className="gt-mono gt-small">
                  {campaign.version_name || "1.0.0"} (code {campaign.version_code ?? 1})
                </span>
              </div>
            </div>
            <p className="gt-small gt-muted gt-mt-sm gt-m-0">
              Need to correct a mistaken package ID after binding?{" "}
              <Link to={`/app/support?campaign_id=${encodeURIComponent(campaign.id)}&category=setup`}>
                Contact support
              </Link>
              .
            </p>
          </Card>

          <Card title="Google Play setup &amp; 1-Click Auto-Sync">
            <div className="gt-row-between">
              <div className="gt-stack-xs">
                <div className="gt-row">
                  <strong>Closed testing track</strong>
                  <StatusChip status={campaign.setup_state} label={getHumanStatus(campaign.setup_state).label} />
                </div>
                <p className="gt-small gt-muted gt-m-0">
                  {detail.setup.play_optin_url || "Opt-in URL not submitted yet — configure manually or via 1-Click Google Play API sync."}
                </p>
              </div>
              <Link
                to={`/app/campaigns/${encodeURIComponent(campaign.id)}/setup`}
                className="gt-cta-link gt-cta-secondary"
              >
                <span>Open Play setup</span>
                <ArrowRight size={15} aria-hidden="true" />
              </Link>
            </div>
          </Card>

          <Card
            title="Releases, Binary APK Upload &amp; AI / CI Integrations"
            subtitle="Stream binary .apk builds (up to 150 MiB) directly to R2 for supplemental P780 hardware checks, or automate via MCP, Android Studio Gradle, and webhooks."
          >
            <div className="gt-stack-md">
              {detail.releases.length === 0 ? (
                <p className="gt-small gt-muted gt-m-0">No additional CI or binary APK releases synced yet.</p>
              ) : (
                <div className="gt-stack-xs">
                  {detail.releases.slice(0, 5).map((r) => (
                    <div key={r.id} className="gt-row-between gt-small">
                      <span className="gt-mono">
                        v{r.version_name} ({r.version_code})
                      </span>
                      <span className="gt-muted">{formatTimestampUtc(r.created_at)}</span>
                    </div>
                  ))}
                </div>
              )}

              <div className="gt-subtle-box gt-stack-sm">
                <div className="gt-row-between">
                  <div className="gt-stack-xs">
                    <strong className="gt-small">Upload binary .apk for supplemental hardware QA</strong>
                    <p className="gt-small gt-muted gt-m-0">
                      Parsed locally in your browser (package, versionCode, SHA-256) and streamed directly to R2 (max 150 MiB). Automated QA runs never count as human testers.
                    </p>
                  </div>
                  <label
                    htmlFor="settings-binary-apk-upload"
                    className={`gt-cta-link gt-cta-secondary ${
                      apkUploading ? "gt-disabled gt-cursor-wait" : "gt-cursor-pointer"
                    }`}
                  >
                    <Upload size={15} aria-hidden="true" />
                    <span>{apkUploading ? "Uploading APK…" : "Upload .apk"}</span>
                  </label>
                  <input
                    id="settings-binary-apk-upload"
                    type="file"
                    accept=".apk,application/vnd.android.package-archive"
                    className="gt-sr-only"
                    disabled={apkUploading}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      void handleBinaryApkUpload(f);
                      e.target.value = "";
                    }}
                  />
                </div>
                <label htmlFor="settings-auto-run-smoke" className="gt-checkbox-row">
                  <input
                    id="settings-auto-run-smoke"
                    type="checkbox"
                    className="gt-checkbox-input"
                    checked={autoRunSmoke}
                    onChange={(e) => setAutoRunSmoke(e.target.checked)}
                  />
                  <span className="gt-small">Run automated P780 smoke check immediately after upload</span>
                </label>
                {apkMinSdkWarning ? (
                  <AlertBanner
                    tone="warning"
                    title="TINNO P780 Android 11 (API 30) compatibility notice"
                    message={apkMinSdkWarning}
                  />
                ) : null}
                {apkError ? <AlertBanner tone="error" message={apkError.message} requestId={apkError.requestId} /> : null}
                {apkSuccess ? <AlertBanner tone="success" message={apkSuccess} /> : null}
              </div>

              <div className="gt-row">
                <Link to="/app/integrations" className="gt-cta-link gt-cta-secondary">
                  <Code2 size={15} aria-hidden="true" />
                  <span>API, MCP &amp; Webhooks</span>
                </Link>
              </div>
            </div>
          </Card>

          <Card
            title="Release Notes & Testing Focus for Human Testers"
            subtitle="Share what changed in your latest build and which flows human testers should inspect next."
          >
            <div className="gt-stack-md">
              <AlertBanner
                tone="info"
                title="Play Console hotfix safety note"
                message="Rolling out v1.0.2 to the SAME Closed Testing track preserves your 14-day clock; pausing or replacing the track resets it."
              />

              <FormField
                id="settings-release-notes"
                label="Release notes & testing focus"
                hint="Visible to human testers assigned to this campaign. Never include passwords or private signing keys."
              >
                <textarea
                  id="settings-release-notes"
                  className="gt-textarea"
                  rows={4}
                  placeholder="e.g. v1.0.2 fixes checkout keyboard overlap and adds dark-mode toggle. Please test onboarding and settings screens..."
                  value={releaseNotes}
                  onChange={(e) => setReleaseNotes(e.target.value)}
                />
              </FormField>

              {briefError ? (
                <AlertBanner tone="error" message={briefError.message} requestId={briefError.requestId} />
              ) : null}
              {briefSuccess ? <AlertBanner tone="success" message={briefSuccess} /> : null}

              <div className="gt-row">
                <Button
                  type="button"
                  variant="secondary"
                  loading={briefSaving}
                  disabled={briefSaving}
                  onClick={() => void handleSaveReleaseNotes()}
                >
                  Save release notes
                </Button>
              </div>
            </div>
          </Card>

          <Card title="Production guidance, retest &amp; billing">
            <div className="gt-row">
              <Link
                to={`/app/campaigns/${encodeURIComponent(campaign.id)}/production`}
                className="gt-cta-link gt-cta-secondary"
              >
                Production Access guidance
              </Link>
              <Link
                to={`/app/campaigns/${encodeURIComponent(campaign.id)}/retest`}
                className="gt-cta-link gt-cta-secondary"
              >
                Retest &amp; refund options
              </Link>
              {detail.entitlement?.order_id ? (
                <Link
                  to={`/app/billing/orders/${encodeURIComponent(detail.entitlement.order_id)}`}
                  className="gt-cta-link gt-cta-secondary"
                >
                  View order
                </Link>
              ) : null}
            </div>
          </Card>
        </div>
      )}
    </CustomerShell>
  );
};
