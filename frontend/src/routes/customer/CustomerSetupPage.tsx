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
import { apiClient, type CampaignTesterBrief } from "../../api/client";
import { playOptInUrlSchema } from "../../api/schemas";
import { ApiClientError } from "../../api/types";
import { OFFICIAL_GOOGLE_CLOSED_TESTING_URL } from "../../design/tokens";
import { isPaymentVerified, useCampaignDetail } from "../../features/customer/hooks";
import "../../features/customer/customer.css";
import "../../styles/wave2.css";

const ISO2_COUNTRY_RE = /^[A-Z]{2}$/;
const SETUP_COUNTRY_PRESETS = ["US", "VN", "JP", "GB", "DE", "CA", "AU", "IN"] as const;

function makeLaunchIdempotencyKey(campaignId?: string): string {
  return `launch_${campaignId || "c"}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function parseTargetCountries(raw: string): { countries: string[]; invalid: string[] } {
  const tokens = raw
    .split(/[,\s;]+/)
    .map((t) => t.trim().toUpperCase())
    .filter(Boolean);
  const countries: string[] = [];
  const invalid: string[] = [];
  const seen = new Set<string>();
  for (const tok of tokens) {
    if (!ISO2_COUNTRY_RE.test(tok)) {
      invalid.push(tok);
      continue;
    }
    if (!seen.has(tok)) {
      seen.add(tok);
      countries.push(tok);
    }
  }
  return { countries, invalid };
}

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
  const [regionMode, setRegionMode] = useState<"global" | "specific">("global");
  const [specificCountriesInput, setSpecificCountriesInput] = useState("");
  const [urlError, setUrlError] = useState<string | null>(null);
  const [regionError, setRegionError] = useState<string | null>(null);

  // Collapsible Tester Access & Instructions brief state (optional — for Login/Paid Apps)
  const [briefAppPricing, setBriefAppPricing] = useState<NonNullable<CampaignTesterBrief["app_pricing"]>>("free");
  const [briefLoginMethod, setBriefLoginMethod] = useState<NonNullable<CampaignTesterBrief["login_method"]>>("none");
  const [briefDemoInstructions, setBriefDemoInstructions] = useState("");
  const [briefPromoCodes, setBriefPromoCodes] = useState("");
  const [briefReleaseNotes, setBriefReleaseNotes] = useState("");
  const [briefSaving, setBriefSaving] = useState(false);
  const [briefError, setBriefError] = useState<{ message: string; requestId?: string } | null>(null);
  const [briefSuccess, setBriefSuccess] = useState<string | null>(null);
  const briefHydratedRef = useRef(false);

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

  const hydratedRef = useRef<string | null>(null);
  const idempotencyKeyRef = useRef<string>(makeLaunchIdempotencyKey(campaignId));

  const rotateIdempotencyKey = () => {
    idempotencyKeyRef.current = makeLaunchIdempotencyKey(campaignId);
  };

  useEffect(() => {
    if (!setup) return;
    const key = campaign?.id || campaignId || "hydrated";
    if (hydratedRef.current === key) return;
    hydratedRef.current = key;
    if (setup.play_optin_url) setOptInUrl(setup.play_optin_url);
    if (setup.group_saved_attested) setGroupAttested(true);
    const existingCountries = Array.isArray(setup.target_countries) ? setup.target_countries : [];
    if (existingCountries.length > 0) {
      setRegionMode("specific");
      setSpecificCountriesInput(existingCountries.join(", "));
    } else {
      setRegionMode("global");
    }
  }, [setup, campaign?.id, campaignId]);

  const hydrateTesterBriefOnce = async () => {
    if (!campaign?.id || briefHydratedRef.current) return;
    briefHydratedRef.current = true;
    try {
      const res = await apiClient.getCampaignTesterBrief(campaign.id);
      const brief = res.tester_brief ?? res.brief;
      if (!brief) return;
      const pricing =
        brief.app_pricing ??
        (brief.app_pricing_type === "paid" ? "paid_promo_codes" : brief.app_pricing_type);
      if (pricing) setBriefAppPricing(pricing);
      const login =
        brief.login_method ??
        (brief.login_type === "phone_otp"
          ? "phone_sms_otp"
          : brief.login_type && brief.login_type !== "other"
            ? brief.login_type
            : undefined);
      if (login) setBriefLoginMethod(login);
      const demoText =
        typeof brief.demo_instructions === "string"
          ? brief.demo_instructions
          : typeof brief.access_notes === "string"
            ? brief.access_notes
            : "";
      if (demoText) setBriefDemoInstructions(demoText);
      const promoText =
        typeof brief.promo_codes_text === "string"
          ? brief.promo_codes_text
          : Array.isArray(brief.promo_codes)
            ? brief.promo_codes.join("\n")
            : typeof brief.promo_codes === "string"
              ? brief.promo_codes
              : "";
      if (promoText) setBriefPromoCodes(promoText);
      const notesText =
        typeof brief.release_notes === "string"
          ? brief.release_notes
          : typeof brief.release_notes_for_testers === "string"
            ? brief.release_notes_for_testers
            : "";
      if (notesText) setBriefReleaseNotes(notesText);
    } catch {
      // Optional brief may not exist yet; keep clean form defaults
    }
  };

  const handleSaveTesterBrief = async () => {
    if (!campaign || briefSaving) return;
    setBriefError(null);
    setBriefSuccess(null);
    setBriefSaving(true);
    try {
      await apiClient.saveCampaignTesterBrief(campaign.id, {
        app_pricing: briefAppPricing,
        login_method: briefLoginMethod,
        demo_instructions: briefDemoInstructions.trim() || undefined,
        promo_codes: briefPromoCodes.trim() || undefined,
        release_notes: briefReleaseNotes.trim() || undefined
      });
      setBriefSuccess("Saved tester access instructions for your closed-testing cohort.");
    } catch (err) {
      if (err instanceof ApiClientError) {
        setBriefError({ message: err.message, requestId: err.requestId });
      } else {
        setBriefError({ message: "Could not save tester instructions right now. Please retry." });
      }
    } finally {
      setBriefSaving(false);
    }
  };

  const toggleCountryPreset = (code: string) => {
    const { countries } = parseTargetCountries(specificCountriesInput);
    const next = countries.includes(code) ? countries.filter((c) => c !== code) : [...countries, code];
    setSpecificCountriesInput(next.join(", "));
    setRegionError(null);
    rotateIdempotencyKey();
  };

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
      rotateIdempotencyKey();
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
    setRegionError(null);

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

    let targetCountries: string[] = [];
    if (regionMode === "specific") {
      const parsedRegions = parseTargetCountries(specificCountriesInput);
      if (parsedRegions.invalid.length > 0) {
        setRegionError(
          `Invalid ISO-2 country code(s): ${parsedRegions.invalid.join(", ")}. Enter 2-letter codes like US, JP, VN.`
        );
        return;
      }
      if (parsedRegions.countries.length === 0) {
        setRegionError("Enter at least one 2-letter ISO-2 country code (e.g. US, JP, VN) or select All countries & regions (Global).");
        return;
      }
      targetCountries = parsedRegions.countries;
    }

    setLaunching(true);
    try {
      await apiClient.launchCampaign(
        {
          campaign_id: campaign.id,
          play_optin_url: canonicalUrl,
          group_saved_attested: groupAttested,
          countries_saved_attested: true,
          target_countries: targetCountries
        },
        idempotencyKeyRef.current
      );
      rotateIdempotencyKey();
      setLaunchSuccess(
        "Submitted — we'll review access before starting your service window. Submitting setup does not automatically start Day 1 or claim Google Play eligibility."
      );
      await queryClient.invalidateQueries({ queryKey: ["customer"] });
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (err.status >= 400 && err.status < 500) {
          rotateIdempotencyKey();
        }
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
                <label htmlFor="play-sa-file-input" className="gt-cta-link gt-cta-secondary gt-cursor-pointer">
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
                  <KeyRound size={14} aria-hidden="true" className="gt-icon-inline-sm" />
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
                      rotateIdempotencyKey();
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
                    onChange={(e) => {
                      setGroupAttested(e.target.checked);
                      rotateIdempotencyKey();
                    }}
                  />
                  <span className="gt-small">
                    I have added the testing group to my closed testing track and saved changes in Play Console.
                  </span>
                </label>

                <fieldset className="gt-subtle-box gt-stack-xs">
                  <legend className="gt-small gt-label-block">Target Countries &amp; Regions on Your Closed Track (Required)</legend>
                  <p className="gt-small gt-muted gt-m-0">
                    Match the countries saved in Play Console — you do not need to enable &quot;All countries&quot; if your app targets specific regions.
                  </p>
                  <div className="gt-radio-group">
                    <label htmlFor="setup-region-global" className="gt-radio-row">
                      <input
                        id="setup-region-global"
                        type="radio"
                        name="setup-region-mode"
                        className="gt-radio-input"
                        checked={regionMode === "global"}
                        onChange={() => {
                          setRegionMode("global");
                          setRegionError(null);
                          rotateIdempotencyKey();
                        }}
                      />
                      <span className="gt-small">
                        <strong>All countries &amp; regions (Global)</strong> — available across all Play Store regions
                      </span>
                    </label>
                    <label htmlFor="setup-region-specific" className="gt-radio-row">
                      <input
                        id="setup-region-specific"
                        type="radio"
                        name="setup-region-mode"
                        className="gt-radio-input"
                        checked={regionMode === "specific"}
                        onChange={() => {
                          setRegionMode("specific");
                          setRegionError(null);
                          rotateIdempotencyKey();
                        }}
                      />
                      <span className="gt-small">
                        <strong>Specific ISO-2 countries</strong> (e.g. US, JP, VN) — only match testers in selected countries
                      </span>
                    </label>
                  </div>

                  {regionMode === "specific" ? (
                    <FormField
                      id="setup-target-countries"
                      label="Allowed ISO-2 country codes"
                      hint="Comma-separated 2-letter Play Store country codes matching your Closed Testing track."
                      required
                      error={regionError || undefined}
                    >
                      <input
                        id="setup-target-countries"
                        type="text"
                        className={`gt-input gt-mono ${regionError ? "gt-input-error" : ""}`}
                        placeholder="US, JP, VN"
                        value={specificCountriesInput}
                        onChange={(e) => {
                          setSpecificCountriesInput(e.target.value);
                          if (regionError) setRegionError(null);
                          rotateIdempotencyKey();
                        }}
                        required
                      />
                      <div className="gt-region-preset-row" role="group" aria-label="Quick country code presets">
                        {SETUP_COUNTRY_PRESETS.map((code) => {
                          const active = parseTargetCountries(specificCountriesInput).countries.includes(code);
                          return (
                            <button
                              key={code}
                              type="button"
                              className="gt-region-chip"
                              aria-pressed={active}
                              onClick={() => toggleCountryPreset(code)}
                            >
                              {code}
                            </button>
                          );
                        })}
                      </div>
                    </FormField>
                  ) : null}
                </fieldset>

                <div className="gt-subtle-box gt-stack-xs" role="note" aria-label="Play Console submission checklist">
                  <strong className="gt-small">Before you submit, verify in Google Play Console:</strong>
                  <ul className="gt-checklist-list gt-small gt-muted">
                    <li>
                      <strong>Closed Testing (NOT Open Testing or Internal Testing)</strong> — only Closed Testing tracks satisfy Google Play&apos;s 14-day consecutive opt-in requirement.
                    </li>
                    <li>
                      <strong>Opened Publishing Overview → clicked &apos;Send changes for review&apos; (Google initial track review may take 1–7 days)</strong> — testers cannot install until Google approves the track changes.
                    </li>
                  </ul>
                </div>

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

          {/* Collapsible Tester Access & Instructions Card (for Login/Paid Apps) */}
          <Card>
            <details
              className="gt-disclosure"
              onToggle={(e) => {
                if ((e.currentTarget as HTMLDetailsElement).open) {
                  void hydrateTesterBriefOnce();
                }
              }}
            >
              <summary className="gt-disclosure__summary">
                Tester Access &amp; Instructions (Optional — for Login/Paid Apps)
              </summary>
              <div className="gt-disclosure__body gt-stack-md">
                <p className="gt-small gt-muted gt-m-0">
                  Help human testers reach core screens quickly. Never share personal passwords, Play Console credentials, or live payment cards — only demo credentials, Firebase test OTP numbers, or Google Play promo codes.
                </p>

                {briefError ? (
                  <AlertBanner tone="error" message={briefError.message} requestId={briefError.requestId} />
                ) : null}
                {briefSuccess ? (
                  <AlertBanner tone="success" message={briefSuccess} />
                ) : null}

                <div className="gt-grid-2">
                  <FormField id="brief-app-pricing" label="App pricing">
                    <select
                      id="brief-app-pricing"
                      className="gt-select"
                      value={briefAppPricing}
                      onChange={(e) =>
                        setBriefAppPricing(e.target.value as NonNullable<CampaignTesterBrief["app_pricing"]>)
                      }
                    >
                      <option value="free">Free</option>
                      <option value="paid_promo_codes">Paid with Play Promo Codes</option>
                      <option value="freemium_paywall">Freemium Paywall</option>
                    </select>
                  </FormField>

                  <FormField id="brief-login-method" label="Login method">
                    <select
                      id="brief-login-method"
                      className="gt-select"
                      value={briefLoginMethod}
                      onChange={(e) =>
                        setBriefLoginMethod(e.target.value as NonNullable<CampaignTesterBrief["login_method"]>)
                      }
                    >
                      <option value="none">None</option>
                      <option value="email_password">Email+Password</option>
                      <option value="google_signin">Google Sign-In</option>
                      <option value="phone_sms_otp">Phone SMS OTP</option>
                      <option value="magic_link">Magic Link</option>
                      <option value="invite_code">Invite Code</option>
                    </select>
                  </FormField>
                </div>

                <FormField
                  id="brief-demo-instructions"
                  label="Demo instructions / Firebase test OTP"
                  hint="Include demo login steps, invite code, or Firebase whitelisted test phone number & OTP code."
                >
                  <textarea
                    id="brief-demo-instructions"
                    className="gt-textarea"
                    rows={3}
                    placeholder="e.g. Sign in with demo account demo@example.test or Firebase test phone +1 650-555-0100 (OTP 123456)..."
                    value={briefDemoInstructions}
                    onChange={(e) => setBriefDemoInstructions(e.target.value)}
                  />
                </FormField>

                <FormField
                  id="brief-promo-codes"
                  label="Google Play promo codes (if paid or paywalled)"
                  hint="One promo code per line for paid apps or in-app subscription unlock."
                >
                  <textarea
                    id="brief-promo-codes"
                    className="gt-textarea gt-mono"
                    rows={2}
                    placeholder="Optional Play Store promo codes (one per line)..."
                    value={briefPromoCodes}
                    onChange={(e) => setBriefPromoCodes(e.target.value)}
                  />
                </FormField>

                <FormField
                  id="brief-release-notes"
                  label="Release notes for testers"
                  hint="Highlight key user journeys or recent fixes you want human testers to check."
                >
                  <textarea
                    id="brief-release-notes"
                    className="gt-textarea"
                    rows={3}
                    placeholder="e.g. Please test onboarding, creating a new item, and dark mode contrast..."
                    value={briefReleaseNotes}
                    onChange={(e) => setBriefReleaseNotes(e.target.value)}
                  />
                </FormField>

                <div className="gt-row">
                  <Button
                    type="button"
                    variant="secondary"
                    loading={briefSaving}
                    disabled={briefSaving}
                    onClick={() => void handleSaveTesterBrief()}
                  >
                    Save tester instructions
                  </Button>
                </div>
              </div>
            </details>
          </Card>
        </div>
      )}
    </CommerceShell>
  );
};
