import React, { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, ExternalLink, KeyRound, Rocket, SearchCheck, Sparkles, Upload } from "lucide-react";
import {
  AlertBanner,
  Button,
  Card,
  CopyBlock,
  CustomerShell,
  FormField,
  Skeleton,
  StatusChip
} from "../../components";
import { apiClient } from "../../api/client";
import { playOptInUrlSchema } from "../../api/schemas";
import { ApiClientError } from "../../api/types";
import { formatTimestampUtc, OFFICIAL_GOOGLE_CLOSED_TESTING_URL } from "../../design/tokens";
import { CampaignSubNav } from "../../features/customer/CampaignSubNav";
import { JourneyStepper } from "../../features/customer/JourneyStepper";
import { isPaymentVerified, useCampaignDetail } from "../../features/customer/hooks";
import "../../features/customer/customer.css";

interface PreflightResult {
  play_store_http_status: number | null;
  public_reachability: string;
  readiness_status: string;
  package_matches: boolean;
  note?: string;
}

export const CustomerSetupPage: React.FC = () => {
  const { id: campaignId } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const detailQuery = useCampaignDetail(campaignId);
  const detail = detailQuery.data;
  const campaign = detail?.campaign;
  const setup = detail?.setup;

  const paid = isPaymentVerified(campaign?.payment_state);
  const googleGroup = setup?.google_group || campaign?.google_group || "testers@gootester.com";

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

  const validateOptInForPackage = (raw: string): string | null => {
    const parsed = playOptInUrlSchema.safeParse(raw);
    if (!parsed.success) {
      return parsed.error.issues[0]?.message || "Enter a valid Google Play closed-testing opt-in URL.";
    }
    if (campaign?.app_package && !raw.includes(campaign.app_package)) {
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

    setCheckingPreflight(true);
    try {
      const res = await apiClient.runPreflight({
        campaign_id: campaign.id,
        play_optin_url: optInUrl.trim()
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
        setPreflightError({ message: "Preflight check could not complete right now. Please retry." });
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
          `Synced track '${res.track}' via Google Play Developer API v3, merged ${res.google_group}, and queued your campaign for ops review & recruitment.`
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

  const handleLaunch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!campaign || !paid || launching) return;
    setLaunchError(null);
    setLaunchSuccess(null);

    const errMsg = validateOptInForPackage(optInUrl.trim());
    setUrlError(errMsg);
    if (errMsg) return;

    if (!groupAttested) {
      setLaunchError({
        message: `Confirm that you added ${googleGroup} to your Play Console Closed testing track before submitting setup.`
      });
      return;
    }

    setLaunching(true);
    try {
      await apiClient.launchCampaign(
        {
          campaign_id: campaign.id,
          play_optin_url: optInUrl.trim(),
          group_saved_attested: groupAttested,
          countries_saved_attested: countriesAttested
        },
        idempotencyKeyRef.current
      );
      setLaunchSuccess(
        "Setup submitted. Your campaign is now queued for ops setup review and human tester recruitment (Day 1 starts only after verified enrollment and service start — never immediately on launch)."
      );
      await queryClient.invalidateQueries({ queryKey: ["customer"] });
    } catch (err) {
      if (err instanceof ApiClientError) {
        setLaunchError({ message: err.message, requestId: err.requestId });
      } else {
        setLaunchError({
          message: "We couldn't confirm the launch request. Refresh campaign status before trying again."
        });
      }
    } finally {
      setLaunching(false);
    }
  };

  return (
    <CustomerShell
      title="Play Console closed testing setup"
      subtitle="Step 3 of 4 — Connect your Google Play Closed testing track without sharing your Play Console password."
      breadcrumbs={[
        { label: "My Apps", href: "/app" },
        { label: campaign?.app_name || "Campaign", href: campaignId ? `/app/campaigns/${encodeURIComponent(campaignId)}` : "/app" },
        { label: "Setup" }
      ]}
    >
      <div className="gt-stack-lg">
        {detail ? <CampaignSubNav detail={detail} activeTab="setup" /> : null}

        <JourneyStepper
          currentStep={3}
          completedUpTo={paid ? 2 : 1}
          campaignId={campaign?.id}
        />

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
          <div className="gt-split-layout">
            <div className="gt-stack-lg">
              {!paid ? (
                <AlertBanner
                  tone="warning"
                  title="Verified payment required before launching"
                  message="You can review the Play Console steps below now, but submitting setup and queuing tester recruitment unlocks only after server-verified payment."
                  action={
                    <Link
                      to={`/app/campaigns/${encodeURIComponent(campaign.id)}/checkout`}
                      className="gt-cta-link gt-cta-primary"
                    >
                      Complete checkout
                    </Link>
                  }
                />
              ) : null}

              {/* STEP 0 (V12-F WP-F3): 1-CLICK ZERO-RETENTION GOOGLE PLAY DEVELOPER API V3 AUTO-SETUP */}
              <Card
                title="1-Click Auto-Setup via Google Play Developer API"
                subtitle="Automatically discover your Closed Testing track, merge testers@gootester.com into googleGroups[], commit the edit, and launch — zero manual Play Console clicking."
              >
                <div className="gt-stack-md">
                  <AlertBanner
                    tone="info"
                    title="Zero-Retention Security Guarantee"
                    message="Your Service Account JSON is executed once in ephemeral memory to call androidpublisher v3 and immediately discarded — zero private keys or access tokens are ever stored in D1, R2, browser storage, or logs. For 100% local execution, run ./gradlew gootesterAutoSetupPlayTrack instead."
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
                      rows={4}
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
                      variant="primary"
                      loading={playSyncing}
                      disabled={playSyncing || !saJsonInput.trim()}
                      onClick={() => void handlePlayAutoSync()}
                    >
                      <Sparkles size={16} aria-hidden="true" />
                      <span>Auto-discover track &amp; add {googleGroup}</span>
                    </Button>
                  </div>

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

              {/* STEP A: GOOGLE GROUP */}
              <Card
                title="1. Add GOOtester Google Group in Play Console"
                subtitle="Play Console -> Testing -> Closed testing -> Manage track -> Testers -> Google Groups."
              >
                <div className="gt-stack-md">
                  <CopyBlock
                    label="Approved testing Google Group email"
                    value={googleGroup}
                    hint="Paste this exact group email into your Closed testing track tester list and click Save changes."
                  />
                  <ul className="gt-feature-list">
                    <li>
                      <CheckCircle2 size={16} className="gt-pill-icon" aria-hidden="true" />
                      <span>
                        Expected Android package ID: <span className="gt-mono">{campaign.app_package}</span>
                      </span>
                    </li>
                    <li>
                      <CheckCircle2 size={16} className="gt-pill-icon" aria-hidden="true" />
                      <span>
                        <strong>Target countries/regions:</strong> Select the countries/regions intended for your app — you do NOT need to enable &quot;All countries&quot;. Tester assignment matches compatible regions.
                      </span>
                    </li>
                    <li>
                      <CheckCircle2 size={16} className="gt-pill-icon" aria-hidden="true" />
                      <span>Publish your closed testing release changes in Play Console so Google makes the track active.</span>
                    </li>
                  </ul>
                </div>
              </Card>

              {/* STEP B: OPT-IN URL + PREFLIGHT */}
              <Card
                title="2. Enter Closed Testing Opt-in URL & check reachability"
                subtitle="Play Console -> Closed testing -> Testers -> How testers join your test -> Copy web link."
              >
                <form onSubmit={handleLaunch} noValidate className="gt-stack-md">
                  <FormField
                    id="setup-optin-url"
                    label="Google Play closed testing opt-in URL"
                    hint={`Expected format: https://play.google.com/apps/testing/${campaign.app_package}`}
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
                        setUrlError(null);
                      }}
                      required
                    />
                  </FormField>

                  <div className="gt-row">
                    <Button
                      variant="secondary"
                      loading={checkingPreflight}
                      disabled={checkingPreflight}
                      onClick={() => void handlePreflight()}
                    >
                      <SearchCheck size={16} aria-hidden="true" />
                      <span>Run preflight reachability check</span>
                    </Button>
                    {detail.setup.preflight_checked_at ? (
                      <span className="gt-small gt-muted">
                        Last checked {formatTimestampUtc(detail.setup.preflight_checked_at)}
                      </span>
                    ) : null}
                  </div>

                  {preflightError ? (
                    <AlertBanner tone="error" message={preflightError.message} requestId={preflightError.requestId} />
                  ) : null}

                  {preflightResult || detail.setup.preflight_http_status !== null ? (
                    <Card muted padding="sm" title="Preflight reachability observation (not Google eligibility verification)">
                      <div className="gt-stack-sm">
                        <div className="gt-row">
                          <StatusChip
                            status={preflightResult?.readiness_status || detail.setup.admin_review_state}
                            label={`HTTP ${preflightResult?.play_store_http_status ?? detail.setup.preflight_http_status ?? "Unknown"}`}
                            tone={
                              (preflightResult?.play_store_http_status ?? detail.setup.preflight_http_status) === 200
                                ? "info"
                                : "warning"
                            }
                          />
                          <StatusChip
                            status="reachability_unknown"
                            label="Eligibility: Unverified until ops/tester check"
                            tone="neutral"
                          />
                        </div>
                        <p className="gt-small gt-muted gt-m-0">
                          {(preflightResult?.play_store_http_status ?? detail.setup.preflight_http_status) === 404
                            ? "HTTP 404 is an unauthenticated public reachability observation — Google Play closed testing links commonly return HTTP 404 to signed-out requests. HTTP 404 does NOT confirm your Google Group or track is configured."
                            : preflightResult?.note ||
                              detail.setup.preflight_note ||
                              "Reachability observation recorded. Package alignment checked; human tester opt-in eligibility is confirmed separately."}
                        </p>
                      </div>
                    </Card>
                  ) : null}

                  {/* STEP C: CUSTOMER ATTESTATION */}
                  <Card muted padding="sm" title="3. Customer setup attestation">
                    <div className="gt-stack-xs">
                      <p className="gt-small gt-muted gt-m-0">
                        These checkboxes record your self-attestation only — they are never displayed as Google-verified confirmation.
                      </p>
                      <label htmlFor="attest-group" className="gt-checkbox-row">
                        <input
                          id="attest-group"
                          type="checkbox"
                          className="gt-checkbox-input"
                          checked={groupAttested}
                          onChange={(e) => setGroupAttested(e.target.checked)}
                        />
                        <span className="gt-small">
                          I added <strong className="gt-mono">{googleGroup}</strong> to my Google Play Closed testing track and clicked Save.
                        </span>
                      </label>
                      <label htmlFor="attest-countries" className="gt-checkbox-row">
                        <input
                          id="attest-countries"
                          type="checkbox"
                          className="gt-checkbox-input"
                          checked={countriesAttested}
                          onChange={(e) => setCountriesAttested(e.target.checked)}
                        />
                        <span className="gt-small">
                          I confirmed my selected target countries/regions and published my closed testing release for review in Play Console.
                        </span>
                      </label>
                    </div>
                  </Card>

                  {launchError ? (
                    <AlertBanner tone="error" message={launchError.message} requestId={launchError.requestId} />
                  ) : null}

                  {launchSuccess ? (
                    <AlertBanner
                      tone="success"
                      title="Queued for recruitment & setup review"
                      message={launchSuccess}
                      action={
                        <Button
                          variant="secondary"
                          onClick={() => navigate(`/app/campaigns/${encodeURIComponent(campaign.id)}`)}
                        >
                          View Campaign Overview
                        </Button>
                      }
                    />
                  ) : null}

                  <div className="gt-row-between gt-card-actions-bar">
                    <Link
                      to={`/app/campaigns/${encodeURIComponent(campaign.id)}`}
                      className="gt-cta-link gt-cta-secondary"
                    >
                      Back to campaign
                    </Link>
                    <Button
                      type="submit"
                      variant="primary"
                      loading={launching}
                      disabled={launching || !paid || !campaign.permissions.can_launch}
                    >
                      <Rocket size={16} aria-hidden="true" />
                      <span>Submit setup &amp; queue recruitment</span>
                    </Button>
                  </div>
                </form>
              </Card>
            </div>

            {/* RIGHT HELP SIDEBAR */}
            <aside className="gt-sticky-panel gt-stack-md" aria-label="Setup status and guidance">
              <Card title="Operations setup review">
                <div className="gt-stack-sm">
                  <div className="gt-row">
                    <StatusChip status={detail.setup.admin_review_state} />
                  </div>
                  <p className="gt-small gt-muted gt-m-0">
                    {detail.setup.admin_review_note ||
                      "After you submit your opt-in URL and attestation, our team verifies track access before starting the service testing clock."}
                  </p>
                </div>
              </Card>

              <Card title="Official guidance & safety">
                <div className="gt-stack-sm">
                  <p className="gt-small gt-muted gt-m-0">
                    Never share your Google Play Console password, 2FA backup codes, or signing keystore with anyone.
                  </p>
                  <a
                    href={OFFICIAL_GOOGLE_CLOSED_TESTING_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="gt-cta-link gt-cta-secondary gt-cta-full"
                  >
                    <span>Google Play closed testing docs</span>
                    <ExternalLink size={15} aria-hidden="true" />
                  </a>
                  <Link
                    to={`/app/support?campaign_id=${encodeURIComponent(campaign.id)}&category=setup`}
                    className="gt-cta-link gt-cta-secondary gt-cta-full"
                  >
                    Need setup help? Contact support
                  </Link>
                </div>
              </Card>
            </aside>
          </div>
        )}
      </div>
    </CustomerShell>
  );
};
