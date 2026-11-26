import React, { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { ExternalLink, KeyRound, SearchCheck, Sparkles, Upload } from "lucide-react";
import {
  AlertBanner,
  Button,
  Card,
  CommerceShell,
  CopyBlock,
  FormField,
  Skeleton,
  StatusChip
} from "../../components";
import { apiClient } from "../../api/client";
import { playOptInUrlSchema } from "../../api/schemas";
import { ApiClientError } from "../../api/types";
import { OFFICIAL_GOOGLE_CLOSED_TESTING_URL } from "../../design/tokens";
import { isPaymentVerified, useCampaignDetail } from "../../features/customer/hooks";
import "../../features/customer/customer.css";

interface PreflightResult {
  play_store_http_status: number | null;
  public_reachability: string;
  readiness_status: string;
  package_matches: boolean;
  note?: string;
}

/**
 * S08 — Play Console Closed-Testing Setup (/app/campaigns/:id/setup)
 * - Clean 2-step guide inside focused CommerceShell (no duplicate shell/content JourneyStepper, UX-014)
 * - Step 1: Add server-configured Google Group (never fabricated)
 * - Step 2: Paste closed testing opt-in URL + attestation + Submit setup
 * - Technical HTTP reachability preflight collapsed under <details>; HTTP 404 is treated honestly as pending review (UX-015)
 */
export const CustomerSetupPage: React.FC = () => {
  const { id: campaignId } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const detailQuery = useCampaignDetail(campaignId);
  const detail = detailQuery.data;
  const campaign = detail?.campaign;
  const setup = detail?.setup;

  const paid = isPaymentVerified(campaign?.payment_state);
  const googleGroup = setup?.google_group || campaign?.google_group || "";

  const [optInUrl, setOptInUrl] = useState("");
  const [groupAttested, setGroupAttested] = useState(false);
  const [countriesAttested, setCountriesAttested] = useState(false);
  const [urlError, setUrlError] = useState<string | null>(null);

  const [checkingPreflight, setCheckingPreflight] = useState(false);
  const [preflightResult, setPreflightResult] = useState<PreflightResult | null>(null);
  const [preflightError, setPreflightError] = useState<{ message: string; requestId?: string } | null>(null);

  const [launching, setLaunching] = useState(false);
  const [launchError, setLaunchError] = useState<{ message: string; requestId?: string } | null>(null);
  const [launchSuccess, setLaunchSuccess] = useState<string | null>(null);

  // V12-F (WP-F3): 1-Click Ephemeral Google Play Developer API v3 Auto-Setup state (zero key retention)
  const [saJsonInput, setSaJsonInput] = useState("");
  const [playTrackInput, setPlayTrackInput] = useState("");
  const [playSyncing, setPlaySyncing] = useState(false);
  const [playSyncError, setPlaySyncError] = useState<{ message: string; requestId?: string } | null>(null);
  const [playSyncResult, setPlaySyncResult] = useState<{
    track: string;
    google_group: string;
    google_groups_count: number;
    latest_version_code: number | null;
    latest_version_name: string | null;
    release_status: string;
    edit_committed: boolean;
    play_optin_url: string;
    launched: boolean;
  } | null>(null);

  const idempotencyKeyRef = useRef<string>(`launch_${campaignId || "c"}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);

  useEffect(() => {
    if (!setup) return;
    if (setup.play_optin_url && !optInUrl) setOptInUrl(setup.play_optin_url);
    if (setup.group_saved_attested) setGroupAttested(true);
    if (setup.countries_saved_attested) setCountriesAttested(true);
  }, [setup, optInUrl]);

  const normalizeAndExtractOptInPackage = (raw: string): { canonicalUrl: string; detectedPkg: string } => {
    try {
      const u = new URL(raw.trim());
      const cleanPath = u.pathname.replace(/\/+$/, "");
      if (cleanPath.startsWith("/apps/testing/")) {
        const pkg = cleanPath.slice("/apps/testing/".length).trim();
        return {
          canonicalUrl: pkg ? `https://play.google.com/apps/testing/${pkg}` : raw.trim(),
          detectedPkg: pkg
        };
      }
      if (cleanPath === "/store/apps/details") {
        const pkg = (u.searchParams.get("id") || "").trim();
        return {
          canonicalUrl: pkg ? `https://play.google.com/apps/testing/${pkg}` : raw.trim(),
          detectedPkg: pkg
        };
      }
    } catch {
      // Handled by schema validation below
    }
    return { canonicalUrl: raw.trim(), detectedPkg: "" };
  };

  const validateOptInForPackage = (raw: string): string | null => {
    const parsed = playOptInUrlSchema.safeParse(raw);
    if (!parsed.success) {
      return parsed.error.issues[0]?.message || "Enter a valid Google Play closed-testing opt-in URL.";
    }
    const { detectedPkg } = normalizeAndExtractOptInPackage(raw);
    if (campaign?.app_package && detectedPkg !== campaign.app_package) {
      if (detectedPkg) {
        return `This URL is for "${detectedPkg}", which does not match this campaign's registered Android package ID (${campaign.app_package}). Switch to or connect a plan for "${detectedPkg}" in My Apps.`;
      }
      return `This URL does not match your registered Android package ID (${campaign.app_package}).`;
    }
    return null;
  };

  const handlePreflight = async () => {
    if (!campaign) return;
    setPreflightError(null);
    const errMsg = validateOptInForPackage(optInUrl.trim());
    setUrlError(errMsg);
    if (errMsg) return;
    const { canonicalUrl } = normalizeAndExtractOptInPackage(optInUrl.trim());
    if (canonicalUrl !== optInUrl.trim()) {
      setOptInUrl(canonicalUrl);
    }

    setCheckingPreflight(true);
    try {
      const res = await apiClient.runPreflight({
        campaign_id: campaign.id,
        play_optin_url: canonicalUrl
      });
      setPreflightResult({
        play_store_http_status: res.play_store_http_status,
        public_reachability: res.public_reachability,
        readiness_status: res.readiness_status,
        package_matches: res.package_matches,
        note: res.note
      });
      await queryClient.invalidateQueries({ queryKey: ["customer"] });
    } catch (err) {
      if (err instanceof ApiClientError) {
        setPreflightError({ message: err.message, requestId: err.requestId });
      } else {
        setPreflightError({ message: "Link check could not complete right now. You can still submit setup for team review." });
      }
    } finally {
      setCheckingPreflight(false);
    }
  };

  const handleSaFileUpload = async (file: File | null | undefined) => {
    if (!file) return;
    setPlaySyncError(null);
    try {
      const text = await file.text();
      setSaJsonInput(text);
    } catch {
      setPlaySyncError({ message: "Could not read the selected Service Account JSON file." });
    }
  };

  const handlePlayAutoSync = async () => {
    if (!campaign || playSyncing) return;
    setPlaySyncError(null);
    setPlaySyncResult(null);
    const trimmed = saJsonInput.trim();
    if (!trimmed) {
      setPlaySyncError({ message: "Drop or paste your Google Play Service Account JSON first." });
      return;
    }
    setPlaySyncing(true);
    try {
      const res = await apiClient.playAutoSyncCampaign(campaign.id, {
        service_account_json: trimmed,
        track: playTrackInput.trim() || undefined,
        auto_launch: paid
      });
      // Immediately clear ephemeral key text from React state (zero retention)
      setSaJsonInput("");
      setPlaySyncResult(res);
      if (res.play_optin_url) setOptInUrl(res.play_optin_url);
      setGroupAttested(true);
      setCountriesAttested(true);
      if (res.launched) {
        setLaunchSuccess(
          `Synced track '${res.track}' via Google Play Developer API v3, merged ${res.google_group}, and submitted your setup for ops review.`
        );
      }
      await queryClient.invalidateQueries({ queryKey: ["customer"] });
    } catch (err) {
      if (err instanceof ApiClientError) {
        setPlaySyncError({ message: err.message, requestId: err.requestId });
      } else {
        setPlaySyncError({ message: "Google Play API sync could not complete right now. Check Service Account permissions and retry." });
      }
    } finally {
      setPlaySyncing(false);
    }
  };

  const handleSubmitSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!campaign || !paid || launching) return;
    setLaunchError(null);
    setLaunchSuccess(null);

    const errMsg = validateOptInForPackage(optInUrl.trim());
    setUrlError(errMsg);
    if (errMsg) return;
    const { canonicalUrl } = normalizeAndExtractOptInPackage(optInUrl.trim());
    if (canonicalUrl !== optInUrl.trim()) {
      setOptInUrl(canonicalUrl);
    }

    if (!groupAttested) {
      setLaunchError({
        message: "Confirm that you added the testing Google Group to your Play Console closed track before submitting."
      });
      return;
    }

    setLaunching(true);
    try {
      await apiClient.launchCampaign(
        {
          campaign_id: campaign.id,
          play_optin_url: canonicalUrl,
          group_saved_attested: groupAttested,
          countries_saved_attested: countriesAttested
        },
        idempotencyKeyRef.current
      );
      setLaunchSuccess(
        "Submitted — we'll review access before starting your service window. Submitting setup does not automatically start Day 1 or claim Google Play eligibility."
      );
      await queryClient.invalidateQueries({ queryKey: ["customer"] });
    } catch (err) {
      if (err instanceof ApiClientError) {
        setLaunchError({ message: err.message, requestId: err.requestId });
      } else {
        setLaunchError({ message: "Unable to confirm setup submission right now. Check status and retry." });
      }
    } finally {
      setLaunching(false);
    }
  };

  return (
    <CommerceShell
      title="Connect your closed testing track"
      subtitle={campaign ? `${campaign.app_name} (${campaign.app_package})` : undefined}
      stepLabel="Step 2 of 2 · Google Play setup"
      stepProgress={100}
      backHref={campaign ? `/app/campaigns/${encodeURIComponent(campaign.id)}` : "/app/apps"}
      backLabel="Back to app"
      width="narrow"
    >
      {detailQuery.isLoading ? (
        <Card><Skeleton lines={6} /></Card>
      ) : detailQuery.isError || !detail || !campaign ? (
        <AlertBanner
          tone="error"
          title="Could not load setup instructions"
          message={
            detailQuery.error instanceof ApiClientError
              ? detailQuery.error.message
              : "Campaign setup could not be loaded."
          }
          requestId={detailQuery.error instanceof ApiClientError ? detailQuery.error.requestId : undefined}
        />
      ) : (
        <div className="gt-stack-md">
          {!paid ? (
            <AlertBanner
              tone="warning"
              title="Verified plan required before submitting setup"
              message="Purchase or connect a plan before submitting Play Console setup for operations review."
              action={
                <Link to="/app/plans" className="gt-cta-link gt-cta-primary">
                  Buy a plan
                </Link>
              }
            />
          ) : null}

          {setup?.admin_review_state === "changes_requested" ? (
            <AlertBanner
              tone="warning"
              title="Setup update requested"
              message={setup.admin_review_note || "Please verify your closed testing group and opt-in link, then resubmit."}
            />
          ) : null}

          {launchError ? (
            <AlertBanner tone="error" message={launchError.message} requestId={launchError.requestId} />
          ) : null}

          {launchSuccess ? (
            <AlertBanner
              tone="success"
              title="We're reviewing your setup"
              message={launchSuccess}
              action={
                <Button variant="secondary" onClick={() => navigate(`/app/campaigns/${encodeURIComponent(campaign.id)}`)}>
                  Open app overview
                </Button>
              }
            />
          ) : null}

          {/* V12-F (WP-F3): 1-Click Zero-Retention Google Play Developer API v3 Auto-Sync */}
          <Card
            title="1-Click Auto-Setup via Google Play Developer API"
            subtitle="Optional automation: discover your closed track, merge the testing Google Group, and submit setup without clicking through Play Console."
          >
            <div className="gt-stack-md">
              <AlertBanner
                tone="info"
                title="Zero-Retention Security Guarantee"
                message="Your Service Account JSON runs once in ephemeral memory against Google Play androidpublisher v3 and is discarded immediately — zero private keys or access tokens are stored in D1, R2, browser storage, or logs."
              />

              <div className="gt-row">
                <label htmlFor="play-sa-file-input" className="gt-cta-link gt-cta-secondary" style={{ cursor: "pointer" }}>
                  <Upload size={15} aria-hidden="true" />
                  <span>Load Service Account .json file</span>
                </label>
                <input
                  id="play-sa-file-input"
                  type="file"
                  accept=".json,application/json"
                  className="gt-sr-only"
                  onChange={(e) => void handleSaFileUpload(e.target.files?.[0])}
                />
                <span className="gt-small gt-muted">
                  <KeyRound size={14} aria-hidden="true" style={{ verticalAlign: "text-bottom", marginRight: 4 }} />
                  Requires Release Manager access for <span className="gt-mono">{campaign.app_package}</span>
                </span>
              </div>

              <FormField
                id="play-sa-json"
                label="Google Play Service Account JSON (ephemeral one-shot)"
                hint="Cleared from memory immediately after API sync completes."
              >
                <textarea
                  id="play-sa-json"
                  className="gt-textarea gt-mono"
                  rows={3}
                  placeholder='{"type":"service_account","client_email":"...","private_key":"..."}'
                  value={saJsonInput}
                  onChange={(e) => {
                    setSaJsonInput(e.target.value);
                    setPlaySyncError(null);
                  }}
                />
              </FormField>

              <FormField
                id="play-track-override"
                label="Closed testing track name (optional)"
                hint="Leave blank to auto-discover 'alpha' or your active custom Closed Testing track."
              >
                <input
                  id="play-track-override"
                  type="text"
                  className="gt-input gt-mono"
                  placeholder="alpha (auto-discover)"
                  value={playTrackInput}
                  onChange={(e) => setPlayTrackInput(e.target.value)}
                />
              </FormField>

              <div className="gt-row">
                <Button
                  type="button"
                  variant="primary"
                  loading={playSyncing}
                  disabled={playSyncing || !saJsonInput.trim()}
                  onClick={() => void handlePlayAutoSync()}
                >
                  <Sparkles size={16} aria-hidden="true" />
                  <span>Auto-discover track &amp; add {googleGroup || "testing group"}</span>
                </Button>
              </div>

              <details className="gt-disclosure">
                <summary className="gt-disclosure__summary">Or run 100% locally via Gradle / CLI (key never leaves your machine)</summary>
                <div className="gt-disclosure__body gt-stack-sm">
                  <CopyBlock
                    label="Gradle Autopilot Task"
                    value={`./gradlew gootesterAutoSetupPlayTrack -PgootesterCampaignId=${campaign.id}`}
                  />
                  <CopyBlock
                    label="Node CLI Delegated Sync"
                    value={`node scripts/gootester-play-sync.mjs --campaign-id ${campaign.id} --package ${campaign.app_package} --sa-key ./play-service-account.json`}
                  />
                  <p className="gt-small gt-muted gt-m-0">
                    Need your Android Studio Gradle snippet or MCP pairing code?{" "}
                    <Link to="/app/integrations">Open API, MCP &amp; Webhooks</Link>.
                  </p>
                </div>
              </details>

              {playSyncError ? (
                <AlertBanner tone="error" message={playSyncError.message} requestId={playSyncError.requestId} />
              ) : null}

              {playSyncResult ? (
                <Card muted padding="sm" title="Google Play Developer API v3 sync complete">
                  <div className="gt-stack-xs">
                    <div className="gt-row">
                      <StatusChip status="verified" label={`Track: ${playSyncResult.track}`} />
                      <StatusChip
                        status="verified"
                        label={playSyncResult.edit_committed ? "Edit committed" : "Dry run"}
                      />
                      {playSyncResult.latest_version_code !== null ? (
                        <StatusChip
                          status="info"
                          label={`Version ${playSyncResult.latest_version_name || ""} (${playSyncResult.latest_version_code})`.trim()}
                        />
                      ) : null}
                    </div>
                    <p className="gt-small gt-muted gt-m-0">
                      Google Group <span className="gt-mono">{playSyncResult.google_group}</span> synced ({playSyncResult.google_groups_count} total group{playSyncResult.google_groups_count === 1 ? "" : "s"} preserved). Opt-in URL: <span className="gt-mono">{playSyncResult.play_optin_url}</span>.
                    </p>
                  </div>
                </Card>
              ) : null}
            </div>
          </Card>

          <form onSubmit={handleSubmitSetup} noValidate>
          <Card>
            <div className="gt-stack-md">
              <div className="gt-stack-sm">
                <h2 className="gt-card-title">1. Add the testing group</h2>
                <p className="gt-small gt-muted gt-m-0">
                  In Google Play Console → Testing → Closed testing → Testers → Google Groups, add this configured testing group and save changes.
                </p>
                {googleGroup ? (
                  <CopyBlock label="Testing Google Group" value={googleGroup} />
                ) : (
                  <AlertBanner
                    tone="warning"
                    title="Testing group not configured"
                    message="Contact support to receive your assigned testing Google Group email."
                    action={
                      <Link to={`/app/support?campaign_id=${encodeURIComponent(campaign.id)}&category=setup`} className="gt-cta-link gt-cta-secondary">
                        Contact support
                      </Link>
                    }
                  />
                )}
              </div>

              <hr className="gt-customer-nav__divider" />

              <div className="gt-stack-sm">
                <h2 className="gt-card-title">2. Share your closed testing link</h2>
                <FormField
                  id="setup-optin-url"
                  label="Closed testing opt-in URL"
                  hint={`Copy the "Join on the web" link from Play Console (https://play.google.com/apps/testing/${campaign.app_package}).`}
                  required
                  error={urlError || undefined}
                >
                  <input
                    id="setup-optin-url"
                    type="url"
                    className={`gt-input gt-mono ${urlError ? "gt-input-error" : ""}`}
                    placeholder={`https://play.google.com/apps/testing/${campaign.app_package}`}
                    value={optInUrl}
                    onChange={(e) => {
                      setOptInUrl(e.target.value);
                      if (urlError) setUrlError(null);
                    }}
                    required
                  />
                </FormField>

                <label htmlFor="setup-group-attested" className="gt-checkbox-row">
                  <input
                    id="setup-group-attested"
                    type="checkbox"
                    className="gt-checkbox-input"
                    checked={groupAttested}
                    onChange={(e) => setGroupAttested(e.target.checked)}
                  />
                  <span className="gt-small">
                    I have added the testing group to my closed testing track and saved changes in Play Console.
                  </span>
                </label>

                <label htmlFor="setup-countries-attested" className="gt-checkbox-row">
                  <input
                    id="setup-countries-attested"
                    type="checkbox"
                    className="gt-checkbox-input"
                    checked={countriesAttested}
                    onChange={(e) => setCountriesAttested(e.target.checked)}
                  />
                  <span className="gt-small">
                    (Optional) Target regions/countries are saved on my closed track — you do not need to enable &quot;All countries&quot;.
                  </span>
                </label>

                <p className="gt-small gt-muted gt-m-0">
                  We review access before starting the service. We never need your Play Console password, 2FA codes, or signing keystores.{" "}
                  <a href={OFFICIAL_GOOGLE_CLOSED_TESTING_URL} target="_blank" rel="noopener noreferrer">
                    Google Play closed testing docs
                    <ExternalLink size={12} className="gt-inline-icon" aria-hidden="true" />
                  </a>
                </p>

                {/* UX-014 / UX-015: Advanced technical preflight collapsed by default; HTTP 404 is honest pending review */}
                <details className="gt-disclosure">
                  <summary className="gt-disclosure__summary">Advanced link reachability check (optional)</summary>
                  <div className="gt-disclosure__body gt-stack-sm">
                    <p className="gt-small gt-muted gt-m-0">
                      Private closed-testing links often return HTTP 404 to unauthenticated checks. A 404 does not mean rejection — our team verifies access after you submit.
                    </p>
                    <div>
                      <Button
                        variant="secondary"
                        size="sm"
                        loading={checkingPreflight}
                        disabled={checkingPreflight || !optInUrl.trim()}
                        onClick={() => void handlePreflight()}
                      >
                        <SearchCheck size={15} aria-hidden="true" />
                        <span>Check public link reachability</span>
                      </Button>
                    </div>
                    {preflightError ? (
                      <AlertBanner tone="warning" message={preflightError.message} requestId={preflightError.requestId} />
                    ) : null}
                    {preflightResult ? (
                      <div className="gt-subtle-box gt-stack-xs">
                        <div className="gt-row-between">
                          <strong className="gt-small">Observed reachability</strong>
                          <StatusChip
                            status={preflightResult.play_store_http_status === 404 ? "pending_review" : preflightResult.readiness_status}
                            label={
                              preflightResult.play_store_http_status === 404
                                ? "Submitted — we'll review access"
                                : preflightResult.readiness_status.replace(/_/g, " ")
                            }
                          />
                        </div>
                        <p className="gt-small gt-muted gt-m-0">
                          HTTP status: {preflightResult.play_store_http_status ?? "Unavailable"} ·{" "}
                          {preflightResult.note || "Public reachability alone never guarantees Google Play track eligibility."}
                        </p>
                      </div>
                    ) : null}
                  </div>
                </details>
              </div>

              <Button
                type="submit"
                variant="primary"
                size="lg"
                fullWidth
                loading={launching}
                disabled={!paid || launching}
              >
                Submit setup
              </Button>
            </div>
          </Card>
          </form>
        </div>
      )}
    </CommerceShell>
  );
};
