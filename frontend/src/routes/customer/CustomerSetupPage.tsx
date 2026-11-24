import React, { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, ExternalLink, Rocket, SearchCheck } from "lucide-react";
import {
  AlertBanner,
  Button,
  Card,
  CopyBlock,
  CustomerShell,
  FormField,
  Skeleton,
  StatusChip,
  StepTracker
} from "../../components";
import { apiClient } from "../../api/client";
import { playOptInUrlSchema } from "../../api/schemas";
import { ApiClientError } from "../../api/types";
import { formatTimestampUtc, OFFICIAL_GOOGLE_CLOSED_TESTING_URL } from "../../design/tokens";
import { CampaignSubNav } from "../../features/customer/CampaignSubNav";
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
      subtitle="Step 4 of 4 — Connect your Google Play Closed testing track without sharing your Play Console password."
      breadcrumbs={[
        { label: "My Apps", href: "/app" },
        { label: campaign?.app_name || "Campaign", href: campaignId ? `/app/campaigns/${encodeURIComponent(campaignId)}` : "/app" },
        { label: "Setup" }
      ]}
    >
      <div className="gt-stack-lg">
        {detail ? <CampaignSubNav detail={detail} activeTab="setup" /> : null}

        <StepTracker
          ariaLabel="Campaign onboarding steps"
          steps={[
            { id: "details", label: "1. App details", status: "complete" },
            { id: "plan", label: "2. Select plan", status: "complete" },
            { id: "checkout", label: "3. Payment", status: paid ? "complete" : "blocked" },
            { id: "setup", label: "4. Play Console setup", status: paid ? "current" : "blocked" }
          ]}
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
