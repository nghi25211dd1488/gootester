import React from "react";
import { FileArchive, RotateCcw, Sparkles, Upload } from "lucide-react";
import { ApkPolicyAuditCard } from "../../components/ApkPolicyAuditCard";
import {
  Alert,
  Button,
  Card,
  CopyBox,
  FormField,
  ProgressBar,
  Skeleton
} from "../../components/Primitives";
import type { ApkPlayPolicyAudit } from "../../lib/apkParser";
import type { CampaignTesterBrief } from "../../lib/types";

export interface CampaignSetupTabProps {
  googleGroupEmail: string;
  optInUrl: string;
  onOptInUrlChange: (val: string) => void;
  setupUrlErr: string | null;
  groupConfirmed: boolean;
  onGroupConfirmedChange: (val: boolean) => void;
  savingSetup: boolean;
  setupErr: { message: string; requestId?: string } | null;
  onSaveSetup: (ev: React.FormEvent) => void;
  onOpenSyncModal: () => void;

  apkInputRef: React.RefObject<HTMLInputElement | null>;
  selectedApk: File | null;
  apkMeta: { versionName: string; versionCode?: number; sha256?: string } | null;
  apkScan: {
    audit: ApkPlayPolicyAudit;
    targetSdk: number | null;
    minSdk: number | null;
    permissionsCount: number;
    nativeAbis: string[];
    fileName: string;
  } | null;
  autoRunQa: boolean;
  onAutoRunQaChange: (val: boolean) => void;
  uploadingApk: boolean;
  uploadPct: number;
  uploadErr: string | null;
  onPickApk: (file: File | null | undefined) => void;
  onUploadApk: () => void;
  onClearApkError: () => void;

  briefLoading: boolean;
  briefPricing: NonNullable<CampaignTesterBrief["app_pricing"]>;
  onBriefPricingChange: (val: NonNullable<CampaignTesterBrief["app_pricing"]>) => void;
  briefLogin: NonNullable<CampaignTesterBrief["login_method"]>;
  onBriefLoginChange: (val: NonNullable<CampaignTesterBrief["login_method"]>) => void;
  briefAccessNotes: string;
  onBriefAccessNotesChange: (val: string) => void;
  briefReleaseNotes: string;
  onBriefReleaseNotesChange: (val: string) => void;
  savingBrief: boolean;
  briefErr: string | null;
  onSaveBrief: (ev: React.FormEvent) => void;
}

export const CampaignSetupTab: React.FC<CampaignSetupTabProps> = ({
  googleGroupEmail,
  optInUrl,
  onOptInUrlChange,
  setupUrlErr,
  groupConfirmed,
  onGroupConfirmedChange,
  savingSetup,
  setupErr,
  onSaveSetup,
  onOpenSyncModal,
  apkInputRef,
  selectedApk,
  apkMeta,
  apkScan,
  autoRunQa,
  onAutoRunQaChange,
  uploadingApk,
  uploadPct,
  uploadErr,
  onPickApk,
  onUploadApk,
  onClearApkError,
  briefLoading,
  briefPricing,
  onBriefPricingChange,
  briefLogin,
  onBriefLoginChange,
  briefAccessNotes,
  onBriefAccessNotesChange,
  briefReleaseNotes,
  onBriefReleaseNotesChange,
  savingBrief,
  briefErr,
  onSaveBrief
}) => (
  <div className="c-stack">
    <div className="c-bento-2">
      {/* Left: Google Play Closed Testing Track */}
      <Card>
        <form className="c-stack-sm" onSubmit={onSaveSetup} noValidate>
          <div className="c-row-between">
            <h2 className="c-section-title">Google Play Closed Testing track</h2>
            <Button size="sm" variant="secondary" onClick={onOpenSyncModal}>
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
                onChange={(e) => onOptInUrlChange(e.target.value)}
              />
            )}
          </FormField>

          <label className="c-checkbox-row">
            <input
              type="checkbox"
              checked={groupConfirmed}
              onChange={(e) => onGroupConfirmedChange(e.target.checked)}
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
              Upload a universal .apk to run automated real-device smoke checks and capture screenshots. Automated
              checks are separate from real human testers.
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
              onChange={(e) => onPickApk(e.target.files?.[0])}
            />
            <div className="c-stack-xs">
              <div className="c-row">
                <FileArchive size={16} aria-hidden="true" />
                <strong>{selectedApk ? selectedApk.name : "Drop or choose a universal .apk file"}</strong>
              </div>
              <span className="c-subtle">
                {selectedApk
                  ? `${(selectedApk.size / (1024 * 1024)).toFixed(1)} MB${apkMeta?.versionName ? ` · v${apkMeta.versionName}` : ""}`
                  : "Up to 250 MB · Inspected locally before upload"}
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
              {apkScan.audit.blocker_count === 1 ? "blocker" : "blockers"} (such as a debuggable build, an unsupported
              targetSdkVersion, or missing 64-bit arm64-v8a libraries) that Google Play Console will reject. Fix the
              highlighted issues before publishing to Play Console.
            </Alert>
          ) : null}

          <label className="c-checkbox-row">
            <input
              type="checkbox"
              checked={autoRunQa}
              disabled={uploadingApk}
              onChange={(e) => onAutoRunQaChange(e.target.checked)}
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
                    <Button size="sm" variant="primary" onClick={onUploadApk}>
                      <RotateCcw size={14} aria-hidden="true" />
                      Retry upload
                    </Button>
                  ) : null}
                  <Button size="sm" variant="secondary" onClick={onClearApkError}>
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
              onClick={onUploadApk}
            >
              <Upload size={15} aria-hidden="true" />
              Upload APK build
            </Button>
            {selectedApk && !uploadingApk ? (
              <Button variant="ghost" onClick={onClearApkError}>
                Clear selection
              </Button>
            ) : null}
          </div>
        </div>
      </Card>
    </div>

    {/* Tester Brief / Release Notes */}
    <Card>
      <form className="c-stack-sm" onSubmit={onSaveBrief}>
        <div>
          <h2 className="c-section-title">Tester instructions &amp; release notes</h2>
          <p className="c-subtle">
            Shared with real human testers so they can log in and focus on your latest changes.
          </p>
        </div>

        {briefLoading ? (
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
                      onBriefPricingChange(e.target.value as NonNullable<CampaignTesterBrief["app_pricing"]>)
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
                      onBriefLoginChange(e.target.value as NonNullable<CampaignTesterBrief["login_method"]>)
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
                    onChange={(e) => onBriefAccessNotesChange(e.target.value)}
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
                    onChange={(e) => onBriefReleaseNotesChange(e.target.value)}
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
);
