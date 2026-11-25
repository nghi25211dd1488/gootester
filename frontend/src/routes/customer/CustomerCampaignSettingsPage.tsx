import React, { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Code2, RefreshCw, Upload } from "lucide-react";
import {
  AlertBanner,
  Button,
  Card,
  CustomerShell,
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
  const [apkError, setApkError] = useState<{ message: string; requestId?: string } | null>(null);
  const [apkSuccess, setApkSuccess] = useState<string | null>(null);

  const handleBinaryApkUpload = async (file: File | null | undefined) => {
    if (!file || !campaign || apkUploading) return;
    setApkError(null);
    setApkSuccess(null);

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
      let versionCode: number | undefined;
      let versionName: string | undefined;
      let apkSha256: string | undefined;

      try {
        const parsed = await parseApkFileLocally(file);
        if (parsed.apk_sha256) apkSha256 = parsed.apk_sha256;
        if (parsed.version_code && Number.isInteger(parsed.version_code)) {
          versionCode = parsed.version_code;
        }
        if (parsed.version_name) {
          versionName = parsed.version_name;
        }
        if (parsed.app_package && parsed.app_package !== campaign.app_package) {
          setApkError({
            message: `APK package '${parsed.app_package}' does not match bound campaign package '${campaign.app_package}'.`
          });
          setApkUploading(false);
          return;
        }
      } catch {
        // Fallback to server-side streaming validation if local manifest parse cannot decode custom packing
      }

      const res = await apiClient.uploadCampaignReleaseBinary(campaign.id, file, {
        version_code: versionCode,
        version_name: versionName,
        apk_sha256: apkSha256
      });
      setApkSuccess(
        `Uploaded binary APK v${res.release.version_name} (code ${res.release.version_code}) cleanly to R2 (${Math.max(
          1,
          Math.round((res.release.apk_size_bytes ?? file.size) / 1024)
        )} KB).`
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
                    className={`gt-cta-link gt-cta-secondary ${apkUploading ? "gt-disabled" : ""}`}
                    style={{ cursor: apkUploading ? "wait" : "pointer" }}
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
