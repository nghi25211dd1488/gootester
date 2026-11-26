/**
 * GOOtester V13 — Discriminated-Union Message & Interactive Card Renderer (M01..M24)
 * ----------------------------------------------------------------------------------
 * Covers S01..S29 inline conversation cards with strict truthfulness, zero inline styles,
 * zero raw HTML, zero fake numbers, and explicit server confirmation/revision enforcement.
 */
import React, { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  FileCheck2,
  HelpCircle,
  Image as ImageIcon,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Upload,
  WifiOff
} from "lucide-react";
import type {
  EntitlementSummaryV122,
  PlanQuoteV122,
  PlanTier,
  PurchaseIntentV122
} from "../api/types";
import { androidPackageSchema, playOptInUrlSchema } from "../api/schemas";
import { parseApkFileLocally, type ParsedApkManifest } from "../features/customer/apkParser";
import { parseConfigLocally } from "../features/customer/configParser";
import { WORKSPACE_ASSETS } from "./assets";
import { CopyButton } from "./CopyButton";
import {
  formatExactMinorUsd,
  formatMeasuredMetric,
  formatMinorUsd,
  formatShortTime,
  type WorkspaceStrings
} from "./i18n";
import { GraphemeStreamText, useMotion, WaapiProgressBar } from "./motion";
import { sanitizeClientWorkspaceUrl } from "./security";
import type {
  WorkspaceActionDescriptor,
  WorkspaceLocale,
  WorkspaceMessageEnvelope
} from "./types";

export interface MessageCardHandlers {
  onSelectPlan: (tier: PlanTier, sourceEl?: HTMLElement | null) => void;
  onRefreshQuote: (intentId: string, tier: PlanTier) => void;
  onStartCheckout: (intent: PurchaseIntentV122) => void;
  onPreviewPromo: (intentId: string, code: string) => Promise<{ ok: boolean; error?: string }>;
  onRedeemPromo: (intent: PurchaseIntentV122, code: string) => Promise<void>;
  onRemovePromo: () => void;
  onVerifyPayment: (orderId: string) => void;
  onOpenConnectForEntitlement: (entitlementId: string) => void;
  onBindEntitlement: (
    entitlementId: string,
    revision: number,
    payload: {
      mode: "new" | "existing_app" | "existing_draft";
      app_name?: string;
      app_package?: string;
      existing_app_id?: string;
      existing_campaign_id?: string;
      version_name?: string;
      version_code?: number;
    }
  ) => Promise<{ ok: boolean; error?: string }>;
  onSaveConnectDraft: (fields: Record<string, unknown>) => void;
  onRunPreflight: (campaignId: string, optInUrl: string) => Promise<{ ok: boolean; status?: number | null; note?: string; error?: string }>;
  onSubmitSetup: (
    campaignId: string,
    payload: { play_optin_url: string; group_confirmed: boolean; countries_confirmed: boolean }
  ) => Promise<{ ok: boolean; error?: string }>;
  onOpenAutoSyncModal: (campaignId: string) => void;
  onOpenInspector: (tab: string, params?: Record<string, string | null | undefined>) => void;
  onResolveFeedback: (campaignId: string, feedbackId: string, status: "acknowledged" | "resolved") => void;
  onTriggerActionDescriptor: (action: WorkspaceActionDescriptor) => void;
  onOpenClassicFallback: () => void;
  onRetryBootstrap: () => void;
  onOpenSupportModal: (context?: { orderId?: string | null; campaignId?: string | null }) => void;
  onOpenLightbox: (artifactId: string, caseId?: string | null, sha256?: string | null) => void;
  onRetryUserMessage: (msg: WorkspaceMessageEnvelope) => void;
  onReconnect: () => void;
  onToast?: (message: string) => void;
}

export interface MessageCardRendererProps {
  message: WorkspaceMessageEnvelope;
  isLatest: boolean;
  isOffline: boolean;
  locale: WorkspaceLocale;
  strings: WorkspaceStrings;
  handlers: MessageCardHandlers;
  busyActionKey: string | null;
  livePlans?: PlanQuoteV122[];
  activeIntent?: PurchaseIntentV122 | null;
  promoPreview?: {
    code: string;
    original_amount_cents: number;
    discount_pct: number;
    discount_cents: number;
    final_amount_cents: number;
    currency: string;
    terms_version: string;
  } | null;
  availableEntitlements?: EntitlementSummaryV122[];
  eligibleApps?: Array<{ id: string; package_id: string; display_name: string }>;
  eligibleDrafts?: Array<{ id: string; app_name: string; app_package: string }>;
  connectDraftFields?: Record<string, unknown>;
}

const AssistantOrb: React.FC = () => (
  <div className="ws-orb" aria-hidden="true">
    G<span>.</span>
  </div>
);

/** M06 Authoritative Grant Checkmark + restrained <=500ms burst strictly once per grant ID */
const VerifiedGrantStamp: React.FC<{ grantEventId: string }> = ({ grantEventId }) => {
  const { animateSuccessCelebration } = useMotion();
  const pathRef = useRef<SVGPathElement | null>(null);
  const burstRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    animateSuccessCelebration(pathRef.current, burstRef.current, grantEventId);
  }, [grantEventId, animateSuccessCelebration]);

  return (
    <div className="ws-grant-check-wrap" aria-hidden="true">
      <div ref={burstRef} className="ws-grant-burst">
        <svg viewBox="0 0 60 60" width="60" height="60">
          <circle cx="30" cy="6" r="2.2" fill="currentColor" />
          <circle cx="52" cy="18" r="2" fill="currentColor" />
          <circle cx="52" cy="44" r="2.2" fill="currentColor" />
          <circle cx="30" cy="54" r="2" fill="currentColor" />
          <circle cx="8" cy="44" r="2.2" fill="currentColor" />
          <circle cx="8" cy="18" r="2" fill="currentColor" />
        </svg>
      </div>
      <svg className="ws-grant-check-svg" viewBox="0 0 44 44">
        <circle className="ws-grant-check-circle" cx="22" cy="22" r="19" />
        <path ref={pathRef} className="ws-grant-check-path" d="M13 22.5 L19.5 29 L31.5 16" />
      </svg>
    </div>
  );
};

/** Interactive Checkout Review Card (S06 / S07 / M05 / M19) */
const CheckoutReviewCard: React.FC<{
  intent: PurchaseIntentV122;
  promoPreview: MessageCardRendererProps["promoPreview"];
  isOffline: boolean;
  busyActionKey: string | null;
  handlers: MessageCardHandlers;
}> = ({ intent, promoPreview, isOffline, busyActionKey, handlers }) => {
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [promoInput, setPromoInput] = useState(promoPreview?.code || "");
  const [promoError, setPromoError] = useState<string | null>(null);
  const [promoLoading, setPromoLoading] = useState(false);

  const isExpired = Boolean(intent.stale || (intent.expires_at && Date.parse(intent.expires_at) <= Date.now()));
  const unavailable = !intent.quote.available;

  // Reset checkbox automatically whenever quote expires or terms version changes (S06 invariant)
  useEffect(() => {
    if (isExpired) {
      setTermsAccepted(false);
    }
  }, [isExpired, intent.quote.terms_version, intent.id]);

  const finalCents = promoPreview ? promoPreview.final_amount_cents : intent.quote.amount_cents;
  const isZeroPromo = Boolean(promoPreview && finalCents === 0);

  const handleApplyPromo = async (e: React.FormEvent) => {
    e.preventDefault();
    setPromoError(null);
    const cleaned = promoInput.trim();
    if (!cleaned) {
      setPromoError("Enter a promo code to preview.");
      return;
    }
    setPromoLoading(true);
    try {
      const res = await handlers.onPreviewPromo(intent.id, cleaned);
      if (!res.ok) {
        setPromoError(res.error || "Promo code is invalid or expired.");
      }
    } finally {
      setPromoLoading(false);
    }
  };

  return (
    <div className="ws-card ws-stack" data-screen="S06">
      <div className="ws-row">
        <div>
          <h2 className="ws-card-subhead">{intent.quote.name} plan</h2>
          <p>
            One-time testing service · {intent.quote.target_testers} testers · {intent.quote.service_days} service days
            {intent.quote.buffer_days > 0 ? ` + ${intent.quote.buffer_days} buffer days` : ""}
          </p>
        </div>
        <div className="ws-price">{formatMinorUsd(intent.quote.amount_cents, intent.quote.currency)}</div>
      </div>

      {intent.quote.customer_disclosure ? <small>{intent.quote.customer_disclosure}</small> : null}

      <div className="ws-line" />

      <div className="ws-row">
        <span>Subtotal</span>
        <strong>{formatExactMinorUsd(intent.quote.amount_cents, intent.quote.currency)}</strong>
      </div>

      {promoPreview ? (
        <div className="ws-row" data-screen="S07">
          <span>Promo discount ({promoPreview.discount_pct}%)</span>
          <strong>−{formatExactMinorUsd(promoPreview.discount_cents, promoPreview.currency)}</strong>
        </div>
      ) : null}

      {/* Collapsed by default promo disclosure (V12.2 / S06 / S07) */}
      <details open={Boolean(promoPreview)}>
        <summary>Have a promo code?</summary>
        <form onSubmit={(e) => void handleApplyPromo(e)} className="ws-stack-sm">
          <label className="ws-field" htmlFor={`ws-promo-${intent.id}`}>
            Promo code
            <input
              id={`ws-promo-${intent.id}`}
              type="text"
              autoComplete="off"
              placeholder="Enter promo code"
              value={promoInput}
              disabled={isOffline || isExpired || promoLoading}
              onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
            />
          </label>
          {promoError ? (
            <div className="ws-error-box" role="alert">
              {promoError}
            </div>
          ) : null}
          {promoPreview ? (
            <div className="ws-success-box">
              Promo preview applied ({formatExactMinorUsd(promoPreview.final_amount_cents, promoPreview.currency)} due
              today). Preview has not redeemed your code yet.
            </div>
          ) : null}
          <div className="ws-row-start">
            <button
              type="submit"
              className="ws-btn-secondary ws-btn-sm"
              disabled={isOffline || isExpired || promoLoading || !promoInput.trim()}
            >
              {promoLoading ? "Checking code…" : "Apply code"}
            </button>
            {promoPreview ? (
              <button
                type="button"
                className="ws-btn-secondary ws-btn-sm"
                onClick={() => {
                  setPromoInput("");
                  setPromoError(null);
                  handlers.onRemovePromo();
                }}
              >
                Remove code
              </button>
            ) : null}
          </div>
        </form>
      </details>

      <div className="ws-line" />

      <div className="ws-row">
        <strong>Total due today</strong>
        <div className="ws-price">{formatExactMinorUsd(finalCents, intent.quote.currency)}</div>
      </div>

      {unavailable ? (
        <div className="ws-notice" role="status">
          <strong>Currently unavailable:</strong> {intent.quote.block_reason || "Plan capacity is full."}
        </div>
      ) : isExpired ? (
        <div className="ws-notice" role="status">
          This quote has expired. Refresh your quote to lock current pricing and terms before continuing.
        </div>
      ) : (
        <label className="ws-check" htmlFor={`ws-terms-${intent.id}`}>
          <input
            id={`ws-terms-${intent.id}`}
            type="checkbox"
            checked={termsAccepted}
            disabled={isOffline}
            onChange={(e) => setTermsAccepted(e.target.checked)}
          />
          <span>
            I accept the{" "}
            <a className="ws-inline-link" href="/legal/terms" target="_blank" rel="noopener noreferrer">
              Service Terms
            </a>{" "}
            (<span className="ws-mono">{intent.quote.terms_version}</span>) and{" "}
            <a className="ws-inline-link" href="/legal/refunds" target="_blank" rel="noopener noreferrer">
              Refund Policy
            </a>
            . No app package ID is required until after payment.
          </span>
        </label>
      )}

      <div className="ws-row-start">
        {isExpired ? (
          <button
            type="button"
            className="ws-btn-primary"
            disabled={isOffline || busyActionKey === "A02"}
            onClick={() => handlers.onRefreshQuote(intent.id, intent.quote.tier)}
          >
            <RefreshCw size={16} aria-hidden="true" />
            <span>{busyActionKey === "A02" ? "Refreshing…" : "Refresh quote"}</span>
          </button>
        ) : isZeroPromo && promoPreview ? (
          <button
            type="button"
            className="ws-btn-primary"
            disabled={isOffline || unavailable || !termsAccepted || busyActionKey === "A05"}
            onClick={() => void handlers.onRedeemPromo(intent, promoPreview.code)}
          >
            {busyActionKey === "A05" ? "Confirming redemption…" : "Confirm redemption ($0.00)"}
          </button>
        ) : (
          <button
            type="button"
            className="ws-btn-primary"
            disabled={isOffline || unavailable || !termsAccepted || busyActionKey === "A03"}
            onClick={() => handlers.onStartCheckout(intent)}
          >
            {busyActionKey === "A03" ? "Preparing secure checkout…" : "Pay securely"}
          </button>
        )}
        <button
          type="button"
          className="ws-btn-secondary"
          onClick={() => handlers.onOpenInspector("plan_compare")}
        >
          Compare plans
        </button>
      </div>

      <small>
        Card details are collected strictly on Dodo Payments hosted checkout. You can connect your Android app right
        after payment or later.
      </small>
    </div>
  );
};

/** Interactive Connect App Card (S09 / M08) with local config & APK metadata preview (M24) */
const ConnectAppCard: React.FC<{
  entitlementId: string;
  entitlementRevision: number;
  planLabel: string;
  isOffline: boolean;
  busyActionKey: string | null;
  eligibleApps?: Array<{ id: string; package_id: string; display_name: string }>;
  eligibleDrafts?: Array<{ id: string; app_name: string; app_package: string }>;
  initialFields?: Record<string, unknown>;
  handlers: MessageCardHandlers;
}> = ({
  entitlementId,
  entitlementRevision,
  planLabel,
  isOffline,
  busyActionKey,
  eligibleApps = [],
  eligibleDrafts = [],
  initialFields = {},
  handlers
}) => {
  const [mode, setMode] = useState<"new" | "existing_app" | "existing_draft">(
    (initialFields.mode as "new" | "existing_app" | "existing_draft") || "new"
  );
  const [appName, setAppName] = useState(String(initialFields.app_name || ""));
  const [appPackage, setAppPackage] = useState(String(initialFields.app_package || ""));
  const [versionName, setVersionName] = useState(String(initialFields.version_name || ""));
  const [versionCode, setVersionCode] = useState(String(initialFields.version_code || ""));
  const [existingAppId, setExistingAppId] = useState(String(initialFields.existing_app_id || ""));
  const [existingDraftId, setExistingDraftId] = useState(String(initialFields.existing_campaign_id || ""));
  const [configSnippet, setConfigSnippet] = useState("");
  const [apkPreview, setApkPreview] = useState<ParsedApkManifest | null>(null);
  const [reviewStep, setReviewStep] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const nameRef = useRef<HTMLInputElement | null>(null);
  const pkgRef = useRef<HTMLInputElement | null>(null);

  const persistDraft = (next: Record<string, unknown>) => {
    handlers.onSaveConnectDraft({
      mode,
      entitlement_id: entitlementId,
      app_name: appName,
      app_package: appPackage,
      version_name: versionName,
      version_code: versionCode ? Number(versionCode) : undefined,
      ...next
    });
  };

  const handleLocalApkInspect = async (file: File | null | undefined) => {
    if (!file) return;
    setErrorMsg(null);
    const parsed = await parseApkFileLocally(file);
    setApkPreview(parsed);
    if (parsed.is_valid) {
      if (parsed.app_package) setAppPackage(parsed.app_package);
      if (parsed.app_name && !appName) setAppName(parsed.app_name);
      if (parsed.version_name) setVersionName(parsed.version_name);
      if (parsed.version_code) setVersionCode(String(parsed.version_code));
      persistDraft({
        app_package: parsed.app_package,
        app_name: parsed.app_name || appName,
        version_name: parsed.version_name,
        version_code: parsed.version_code ?? undefined
      });
    } else if (parsed.error) {
      setErrorMsg(parsed.error);
    }
  };

  const handleParseConfig = () => {
    setErrorMsg(null);
    const parsed = parseConfigLocally(configSnippet);
    if (parsed.detected_secrets.length > 0) {
      setErrorMsg("Credentials detected in pasted snippet. Remove secrets before importing.");
      return;
    }
    if (!parsed.is_valid) {
      setErrorMsg("Could not find a valid Android package ID in that snippet.");
      return;
    }
    setAppPackage(parsed.app_package);
    if (parsed.app_name) setAppName(parsed.app_name);
    if (parsed.version_name) setVersionName(parsed.version_name);
    if (parsed.version_code) setVersionCode(String(parsed.version_code));
    persistDraft({
      app_package: parsed.app_package,
      app_name: parsed.app_name || appName,
      version_name: parsed.version_name,
      version_code: parsed.version_code ?? undefined
    });
  };

  const handleValidateForReview = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (mode === "new") {
      if (appName.trim().length < 2) {
        setErrorMsg("Enter an app name (at least 2 characters).");
        nameRef.current?.focus();
        return;
      }
      const pkgCheck = androidPackageSchema.safeParse(appPackage.trim());
      if (!pkgCheck.success) {
        setErrorMsg(pkgCheck.error.issues[0]?.message || "Enter a valid Android package ID (e.g. com.example.app).");
        pkgRef.current?.focus();
        return;
      }
    } else if (mode === "existing_app" && !existingAppId) {
      setErrorMsg("Select one of your existing Android apps.");
      return;
    } else if (mode === "existing_draft" && !existingDraftId) {
      setErrorMsg("Select an existing unpaid draft.");
      return;
    }
    setReviewStep(true);
  };

  const handleConfirmBind = async () => {
    setErrorMsg(null);
    const res = await handlers.onBindEntitlement(entitlementId, entitlementRevision, {
      mode,
      app_name: mode === "new" ? appName.trim() : undefined,
      app_package: mode === "new" ? appPackage.trim() : undefined,
      existing_app_id: mode === "existing_app" ? existingAppId : undefined,
      existing_campaign_id: mode === "existing_draft" ? existingDraftId : undefined,
      version_name: versionName.trim() || undefined,
      version_code: versionCode ? Number(versionCode) : undefined
    });
    if (!res.ok) {
      setReviewStep(false);
      setErrorMsg(res.error || "Could not connect this app right now.");
    }
  };

  return (
    <div className="ws-card ws-stack" data-screen="S09">
      <div className="ws-row">
        <div>
          <h2>Connect your Android app</h2>
          <p>Plan ready: {planLabel} · Package ID locks permanently once connected.</p>
        </div>
        <span className="ws-badge">Ready to connect</span>
      </div>

      {reviewStep ? (
        <div className="ws-stack">
          <div className="ws-notice">
            <strong>Confirm permanent connection:</strong> Once bound, the Android package ID cannot be changed for this
            plan.
          </div>
          <div className="ws-stack-sm">
            <div className="ws-row">
              <span>Method</span>
              <strong>
                {mode === "new" ? "New Android app" : mode === "existing_app" ? "Existing app" : "Existing unpaid draft"}
              </strong>
            </div>
            {mode === "new" ? (
              <>
                <div className="ws-row">
                  <span>App name</span>
                  <strong>{appName.trim()}</strong>
                </div>
                <div className="ws-row">
                  <span>Android package ID</span>
                  <span className="ws-mono">{appPackage.trim()}</span>
                </div>
              </>
            ) : null}
          </div>
          <div className="ws-row-start">
            <button
              type="button"
              className="ws-btn-primary"
              disabled={isOffline || busyActionKey === "A08"}
              onClick={() => void handleConfirmBind()}
            >
              {busyActionKey === "A08" ? "Connecting app…" : "Confirm & connect app"}
            </button>
            <button type="button" className="ws-btn-secondary" onClick={() => setReviewStep(false)}>
              Edit details
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleValidateForReview} noValidate className="ws-stack">
          <label className="ws-field" htmlFor={`ws-connect-mode-${entitlementId}`}>
            Connection method
            <select
              id={`ws-connect-mode-${entitlementId}`}
              value={mode}
              onChange={(e) => {
                const nextMode = e.target.value as "new" | "existing_app" | "existing_draft";
                setMode(nextMode);
                persistDraft({ mode: nextMode });
              }}
            >
              <option value="new">New Android app</option>
              {eligibleApps.length > 0 ? <option value="existing_app">Existing app ({eligibleApps.length})</option> : null}
              {eligibleDrafts.length > 0 ? (
                <option value="existing_draft">Unpaid draft ({eligibleDrafts.length})</option>
              ) : null}
            </select>
          </label>

          {mode === "new" ? (
            <>
              <label className="ws-field" htmlFor={`ws-app-name-${entitlementId}`}>
                App name
                <input
                  ref={nameRef}
                  id={`ws-app-name-${entitlementId}`}
                  type="text"
                  placeholder="My Android App"
                  value={appName}
                  onChange={(e) => {
                    setAppName(e.target.value);
                    persistDraft({ app_name: e.target.value });
                  }}
                />
              </label>

              <label className="ws-field" htmlFor={`ws-app-pkg-${entitlementId}`}>
                Android package ID
                <input
                  ref={pkgRef}
                  id={`ws-app-pkg-${entitlementId}`}
                  type="text"
                  placeholder="com.example.myapp"
                  value={appPackage}
                  onChange={(e) => {
                    setAppPackage(e.target.value);
                    persistDraft({ app_package: e.target.value });
                  }}
                />
              </label>
            </>
          ) : mode === "existing_app" ? (
            <label className="ws-field" htmlFor={`ws-existing-app-${entitlementId}`}>
              Select existing app
              <select
                id={`ws-existing-app-${entitlementId}`}
                value={existingAppId}
                onChange={(e) => setExistingAppId(e.target.value)}
              >
                <option value="">Choose an app…</option>
                {eligibleApps.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.display_name} ({a.package_id})
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <label className="ws-field" htmlFor={`ws-existing-draft-${entitlementId}`}>
              Select unpaid draft
              <select
                id={`ws-existing-draft-${entitlementId}`}
                value={existingDraftId}
                onChange={(e) => setExistingDraftId(e.target.value)}
              >
                <option value="">Choose a draft…</option>
                {eligibleDrafts.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.app_name} ({d.app_package})
                  </option>
                ))}
              </select>
            </label>
          )}

          {/* Collapsed Advanced & Local APK/Config Metadata Import (M24, zero upload before bind) */}
          <details>
            <summary>Advanced options &amp; local APK/config metadata preview</summary>
            <div className="ws-stack-sm">
              <div className="ws-row">
                <label className="ws-field" htmlFor={`ws-ver-name-${entitlementId}`}>
                  Version name (optional)
                  <input
                    id={`ws-ver-name-${entitlementId}`}
                    type="text"
                    placeholder="1.0.0"
                    value={versionName}
                    onChange={(e) => setVersionName(e.target.value)}
                  />
                </label>
                <label className="ws-field" htmlFor={`ws-ver-code-${entitlementId}`}>
                  Version code (optional)
                  <input
                    id={`ws-ver-code-${entitlementId}`}
                    type="number"
                    min={1}
                    placeholder="1"
                    value={versionCode}
                    onChange={(e) => setVersionCode(e.target.value)}
                  />
                </label>
              </div>

              <label className="ws-field" htmlFor={`ws-apk-local-${entitlementId}`}>
                Inspect local .apk metadata (browser-only, zero upload before bind)
                <input
                  id={`ws-apk-local-${entitlementId}`}
                  type="file"
                  accept=".apk"
                  onChange={(e) => {
                    void handleLocalApkInspect(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
              </label>

              {apkPreview && apkPreview.is_valid ? (
                <div className="ws-success-box" data-kind="file_preview">
                  <div className="ws-row-start">
                    <FileCheck2 size={16} aria-hidden="true" />
                    <strong>Local APK preview (not uploaded)</strong>
                  </div>
                  <div className="ws-mono">
                    {apkPreview.app_package} · v{apkPreview.version_name || "?"} ({apkPreview.version_code ?? "?"}) ·
                    SHA-256 {apkPreview.apk_sha256.slice(0, 12)}…
                  </div>
                </div>
              ) : null}

              <label className="ws-field" htmlFor={`ws-config-snippet-${entitlementId}`}>
                Or paste Gradle / Expo / Play URL snippet
                <textarea
                  id={`ws-config-snippet-${entitlementId}`}
                  rows={2}
                  placeholder='applicationId = "com.example.app"'
                  value={configSnippet}
                  onChange={(e) => setConfigSnippet(e.target.value)}
                />
              </label>
              <button type="button" className="ws-btn-secondary ws-btn-sm" onClick={handleParseConfig}>
                Extract metadata locally
              </button>
            </div>
          </details>

          {errorMsg ? (
            <div className="ws-error-box" role="alert">
              {errorMsg}
            </div>
          ) : null}

          <div className="ws-row-start">
            <button type="submit" className="ws-btn-primary" disabled={isOffline}>
              Review connection
            </button>
            <button
              type="button"
              className="ws-btn-secondary"
              onClick={() => handlers.onOpenInspector("owned_plans")}
            >
              Do this later
            </button>
          </div>
        </form>
      )}
    </div>
  );
};

/** Manual Google Play Setup Speed-Run Stepper Card (S10 / M09 — V13.2) */
const SetupChecklistCard: React.FC<{
  campaignId: string;
  googleGroup: string;
  initialOptInUrl: string;
  isOffline: boolean;
  busyActionKey: string | null;
  strings: WorkspaceStrings;
  handlers: MessageCardHandlers;
}> = ({ campaignId, googleGroup, initialOptInUrl, isOffline, busyActionKey, strings, handlers }) => {
  const [optInUrl, setOptInUrl] = useState(initialOptInUrl);
  const [groupConfirmed, setGroupConfirmed] = useState(false);
  const [countriesConfirmed, setCountriesConfirmed] = useState(true);
  const [preflightResult, setPreflightResult] = useState<{ status?: number | null; note?: string } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const normalizePlayOptInUrl = (raw: string): string => {
    const trimmed = raw.trim();
    try {
      const u = new URL(trimmed);
      const cleanPath = u.pathname.replace(/\/+$/, "");
      if (cleanPath.startsWith("/apps/testing/")) {
        const pkg = cleanPath.slice("/apps/testing/".length).trim();
        return pkg ? `https://play.google.com/apps/testing/${pkg}` : trimmed;
      }
      if (cleanPath === "/store/apps/details") {
        const pkg = (u.searchParams.get("id") || "").trim();
        return pkg ? `https://play.google.com/apps/testing/${pkg}` : trimmed;
      }
    } catch {
      // Handled by schema validation below
    }
    return trimmed;
  };

  const handlePreflight = async () => {
    setErrorMsg(null);
    const trimmed = optInUrl.trim();
    const check = playOptInUrlSchema.safeParse(trimmed);
    if (!check.success) {
      setErrorMsg(check.error.issues[0]?.message || "Enter a valid Google Play closed-testing opt-in URL.");
      return;
    }
    const canonicalUrl = normalizePlayOptInUrl(trimmed);
    if (canonicalUrl !== trimmed) {
      setOptInUrl(canonicalUrl);
    }
    const res = await handlers.onRunPreflight(campaignId, canonicalUrl);
    if (!res.ok) {
      setErrorMsg(res.error || "Reachability check could not complete.");
      return;
    }
    setPreflightResult({ status: res.status, note: res.note });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const trimmed = optInUrl.trim();
    const check = playOptInUrlSchema.safeParse(trimmed);
    if (!check.success) {
      setErrorMsg(check.error.issues[0]?.message || "Enter a valid Google Play closed-testing opt-in URL.");
      return;
    }
    const canonicalUrl = normalizePlayOptInUrl(trimmed);
    if (canonicalUrl !== trimmed) {
      setOptInUrl(canonicalUrl);
    }
    if (!groupConfirmed) {
      setErrorMsg(`Confirm that ${googleGroup} has been saved in your Google Play Closed Testing track.`);
      return;
    }
    const res = await handlers.onSubmitSetup(campaignId, {
      play_optin_url: canonicalUrl,
      group_confirmed: groupConfirmed,
      countries_confirmed: countriesConfirmed
    });
    if (!res.ok) {
      setErrorMsg(res.error || "Could not submit setup right now.");
    }
  };

  return (
    <form onSubmit={(e) => void handleSubmit(e)} noValidate className="ws-card ws-stack" data-screen="S10">
      <div className="ws-row">
        <div>
          <h2>Google Play closed testing setup</h2>
          <small>3-step speed-run · Service clock begins once testers opt in</small>
        </div>
        <span className="ws-badge warn">Setup required</span>
      </div>

      {/* Prominent 1-Click Play Auto-Sync Shortcut Callout */}
      <div className="ws-autosync-callout">
        <div className="ws-item-meta">
          <div className="ws-row-start">
            <Sparkles size={15} aria-hidden="true" />
            <strong>{strings.setupAutoSyncCalloutTitle}</strong>
          </div>
          <small>{strings.setupAutoSyncCalloutBody}</small>
        </div>
        <button
          type="button"
          className="ws-btn-secondary ws-btn-sm"
          disabled={isOffline}
          onClick={() => handlers.onOpenAutoSyncModal(campaignId)}
        >
          <ShieldCheck size={14} aria-hidden="true" />
          <span>Auto-Sync securely (Play API)</span>
        </button>
      </div>

      <ol className="ws-speedrun-list">
        {/* Step 1: Copy Google Group */}
        <li className="ws-speedrun-step">
          <span className="ws-speedrun-num" aria-hidden="true">1</span>
          <div className="ws-speedrun-body">
            <h3>Copy {googleGroup}</h3>
            <div className="ws-copy-bar">
              <code className="ws-mono">{googleGroup}</code>
              <CopyButton
                value={googleGroup}
                label="Copy group"
                copiedLabel={strings.copiedLabel}
                toastText={`${strings.copiedToastPrefix} ${googleGroup}`}
                className="ws-btn-secondary ws-btn-sm"
                onCopied={handlers.onToast}
              />
            </div>
          </div>
        </li>

        {/* Step 2: Add to Play Console Closed Testing & Countries */}
        <li className="ws-speedrun-step">
          <span className="ws-speedrun-num" aria-hidden="true">2</span>
          <div className="ws-speedrun-body">
            <h3>Add to Play Console Closed Testing &amp; Countries</h3>
            <label className="ws-check" htmlFor={`ws-group-ok-${campaignId}`}>
              <input
                id={`ws-group-ok-${campaignId}`}
                type="checkbox"
                checked={groupConfirmed}
                onChange={(e) => setGroupConfirmed(e.target.checked)}
              />
              <span>I saved {googleGroup} on my Google Play Closed Testing track.</span>
            </label>
            <label className="ws-check" htmlFor={`ws-countries-ok-${campaignId}`}>
              <input
                id={`ws-countries-ok-${campaignId}`}
                type="checkbox"
                checked={countriesConfirmed}
                onChange={(e) => setCountriesConfirmed(e.target.checked)}
              />
              <span>Countries &amp; regions are enabled for Closed Testing (not Open/Internal Testing) in Play Console.</span>
            </label>
            <small>
              Reminder: Open Play Console → <strong>Publishing overview</strong> and click{" "}
              <strong>Send changes for review</strong> so Google activates your Closed Testing track (initial review can
              take 1–7 days).
            </small>
          </div>
        </li>

        {/* Step 3: Paste Opt-in URL & Launch */}
        <li className="ws-speedrun-step">
          <span className="ws-speedrun-num" aria-hidden="true">3</span>
          <div className="ws-speedrun-body">
            <h3>Paste Opt-in URL &amp; Launch</h3>
            <label className="ws-field" htmlFor={`ws-optin-${campaignId}`}>
              Google Play opt-in URL
              <input
                id={`ws-optin-${campaignId}`}
                type="url"
                placeholder="https://play.google.com/apps/testing/com.example.app"
                value={optInUrl}
                onChange={(e) => {
                  const val = e.target.value;
                  setOptInUrl(val);
                  if (val.toLowerCase().includes("/apps/internaltest/")) {
                    setErrorMsg(
                      "That is an Internal Testing link (/apps/internaltest/...). Internal Testing does NOT count toward Google Play's 14-day Closed Testing requirement. Create a Closed Testing track instead."
                    );
                  } else if (errorMsg && errorMsg.includes("/apps/internaltest/")) {
                    setErrorMsg(null);
                  }
                }}
              />
            </label>
            <div className="ws-row-start">
              <button
                type="button"
                className="ws-btn-secondary ws-btn-sm"
                disabled={isOffline || busyActionKey === "A09" || !optInUrl.trim()}
                onClick={() => void handlePreflight()}
              >
                {busyActionKey === "A09" ? "Checking reachability…" : "Check URL reachability"}
              </button>
            </div>
            {preflightResult ? (
              <div className="ws-notice">
                Observed HTTP {preflightResult.status ?? "unknown"} —{" "}
                {preflightResult.note || "Unauthenticated HTTP reachability is an observation only, not Google Play eligibility proof."}
              </div>
            ) : (
              <small>
                HTTP reachability is an observation only, not Google Play eligibility proof. Private closed tracks often
                return HTTP 404 to unauthenticated checks.
              </small>
            )}
          </div>
        </li>
      </ol>

      {errorMsg ? (
        <div className="ws-error-box" role="alert">
          {errorMsg}
        </div>
      ) : null}

      <div className="ws-row-start">
        <button type="submit" className="ws-btn-primary" disabled={isOffline || busyActionKey === "A10"}>
          {busyActionKey === "A10" ? "Submitting setup…" : "Submit setup"}
        </button>
      </div>
    </form>
  );
};

export const MessageCardRenderer: React.FC<MessageCardRendererProps> = ({
  message,
  isOffline,
  locale,
  strings,
  handlers,
  busyActionKey,
  livePlans,
  activeIntent,
  promoPreview,
  availableEntitlements = [],
  eligibleApps = [],
  eligibleDrafts = [],
  connectDraftFields
}) => {
  const { animateMessageEnter } = useMotion();
  const groupRef = useRef<HTMLDivElement | null>(null);
  const [selectedEntitlementId, setSelectedEntitlementId] = useState<string>("");

  useEffect(() => {
    animateMessageEnter(groupRef.current, message.id);
  }, [message.id, animateMessageEnter]);

  const payload = message.payload || {};
  const isUser = message.author_kind === "customer" || message.kind === "user_text";
  const isSupportAgent = message.author_kind === "support_agent" || message.kind === "support_reply";
  const isSupportStatus = message.kind === "support_status";

  const renderAuthorHeader = () => {
    const time = formatShortTime(message.created_at);
    if (isSupportAgent) {
      return (
        <div className="ws-author-row">
          <span className="ws-author-badge support">Support team</span>
          {typeof payload.author_alias === "string" ? <span>{payload.author_alias}</span> : null}
          {time ? <span>{time}</span> : null}
        </div>
      );
    }
    if (isSupportStatus) {
      return (
        <div className="ws-author-row">
          <span className="ws-author-badge system">System update</span>
          {time ? <span>{time}</span> : null}
        </div>
      );
    }
    if (isUser) {
      return (
        <div className="ws-author-row">
          <span>You</span>
          {message.client_pending ? <span className="ws-author-badge">Sending…</span> : null}
          {message.client_failed ? <span className="ws-author-badge">Not sent</span> : null}
          {time ? <span>{time}</span> : null}
        </div>
      );
    }
    return null;
  };

  // M03 User text
  if (message.kind === "user_text") {
    return (
      <div ref={groupRef} className="ws-msg-group">
        <div className="ws-msg user">
          <div className="ws-bubble-col">
            {renderAuthorHeader()}
            <div className="ws-bubble">{message.safe_text}</div>
            {message.client_failed ? (
              <button
                type="button"
                className="ws-btn-secondary ws-btn-sm"
                onClick={() => handlers.onRetryUserMessage(message)}
              >
                Retry send
              </button>
            ) : null}
          </div>
        </div>
      </div>
    );
  }

  // M20 Unknown message kind / future schema_version safe fallback (V13-146: ZERO action execution!)
  if (message.kind === "unknown") {
    return (
      <div ref={groupRef} className="ws-msg-group" data-screen="S29" data-kind="unknown">
        <div className="ws-msg">
          <AssistantOrb />
          <div className="ws-bubble-col">
            <div className="ws-bubble">{message.safe_text || strings.unknownMessageNotice}</div>
          </div>
        </div>
        <div className="ws-rich">
          <div className="ws-card ws-stack-sm">
            <div className="ws-row-start">
              <AlertTriangle size={16} aria-hidden="true" />
              <strong>{strings.unknownMessageNotice}</strong>
            </div>
            <small>
              Format: <span className="ws-mono">{message.original_kind || "unknown"}</span> (schema v
              {message.original_schema_version || message.schema_version})
            </small>
            <div className="ws-row-start">
              <a className="ws-btn-secondary ws-btn-sm" href="/app?view=classic">
                {strings.openClassicView}
              </a>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Render rich card body for M01..M24
  const renderRichCard = (): React.ReactNode => {
    switch (message.kind) {
      case "welcome": {
        return (
          <div className="ws-rich ws-welcome-rich" data-screen="S01">
            <img
              className="ws-welcome-art"
              src={WORKSPACE_ASSETS.welcomeIllustration.src}
              width={WORKSPACE_ASSETS.welcomeIllustration.width}
              height={WORKSPACE_ASSETS.welcomeIllustration.height}
              alt={WORKSPACE_ASSETS.welcomeIllustration.alt}
            />
          </div>
        );
      }

      case "plan_picker": {
        const rawPlans = Array.isArray(payload.plans) ? (payload.plans as Array<Record<string, unknown>>) : [];
        const plansToRender: Array<{
          tier: PlanTier;
          name: string;
          amount_cents: number;
          currency: string;
          target_testers: number;
          service_days: number;
          buffer_days: number;
          purchasable: boolean;
          block_reason: string | null;
        }> =
          livePlans && livePlans.length > 0
            ? livePlans.map((p) => ({
                tier: p.tier,
                name: p.name,
                amount_cents: p.amount_cents,
                currency: p.currency,
                target_testers: p.target_testers,
                service_days: p.service_days,
                buffer_days: p.buffer_days,
                purchasable: p.available,
                block_reason: p.block_reason
              }))
            : rawPlans.map((p) => ({
                tier: (String(p.tier || "standard") as PlanTier),
                name: String(p.name || p.tier || "Plan"),
                amount_cents: Number(p.amount_cents || 0),
                currency: String(p.currency || "USD"),
                target_testers: Number(p.target_testers || 12),
                service_days: Number(p.service_days || 14),
                buffer_days: Number(p.buffer_days || 0),
                purchasable: p.purchasable !== false && p.available !== false,
                block_reason: typeof p.block_reason === "string" ? p.block_reason : null
              }));

        if (plansToRender.length === 0) {
          return (
            <div className="ws-rich" data-screen="S05">
              <div className="ws-card ws-stack-sm">
                <strong>Live plan pricing couldn&apos;t be loaded</strong>
                <p>No prices are invented when live quotes are unavailable.</p>
                <div className="ws-row-start">
                  <button type="button" className="ws-btn-primary ws-btn-sm" onClick={handlers.onRetryBootstrap}>
                    {strings.retry}
                  </button>
                </div>
              </div>
            </div>
          );
        }

        return (
          <div className="ws-rich" data-screen="S05">
            <div className="ws-plans">
              {plansToRender.map((plan) => {
                const isPopular = plan.tier === "standard";
                const disabled = isOffline || !plan.purchasable || busyActionKey === `A01:${plan.tier}`;
                return (
                  <article
                    key={plan.tier}
                    className={`ws-card ws-plan-card${isPopular ? " selected" : ""}`}
                  >
                    <div className="ws-row">
                      <h2 className="ws-card-subhead">{plan.name}</h2>
                      {isPopular ? <span className="ws-badge">Popular</span> : null}
                    </div>
                    <div className="ws-price">
                      {formatMinorUsd(plan.amount_cents, plan.currency)}
                      <small> / app</small>
                    </div>
                    <ul className="ws-plan-list">
                      <li>{plan.target_testers} consented human testers target</li>
                      <li>
                        {plan.service_days} service days{plan.buffer_days > 0 ? ` + ${plan.buffer_days} buffer` : ""}
                      </li>
                      <li>One-time payment · Connect app later</li>
                    </ul>
                    {!plan.purchasable ? (
                      <small className="ws-notice">
                        Currently unavailable{plan.block_reason ? ` — ${plan.block_reason}` : ""}
                      </small>
                    ) : null}
                    <button
                      type="button"
                      className={isPopular ? "ws-btn-primary" : "ws-btn-secondary"}
                      disabled={disabled}
                      onClick={(e) => handlers.onSelectPlan(plan.tier, e.currentTarget.closest("article"))}
                    >
                      {!plan.purchasable
                        ? "Currently unavailable"
                        : busyActionKey === `A01:${plan.tier}`
                          ? "Loading review…"
                          : `Choose ${plan.name}`}
                    </button>
                  </article>
                );
              })}
            </div>
            <div className="ws-row-start">
              <button
                type="button"
                className="ws-btn-secondary ws-btn-sm"
                onClick={() => handlers.onOpenInspector("plan_compare")}
              >
                Compare plan details
              </button>
            </div>
          </div>
        );
      }

      case "checkout_review":
      case "confirmation": {
        if (!activeIntent) return null;
        return (
          <div className="ws-rich">
            <CheckoutReviewCard
              intent={activeIntent}
              promoPreview={promoPreview}
              isOffline={isOffline}
              busyActionKey={busyActionKey}
              handlers={handlers}
            />
          </div>
        );
      }

      case "payment_status": {
        const orderId = typeof payload.order_id === "string" ? payload.order_id : "";
        const isReview =
          Boolean(payload.review_state) ||
          ["review_required", "disputed", "paid_ungranted"].includes(String(payload.lifecycle_state || "")) ||
          (typeof payload.refund_hold_state === "string" && payload.refund_hold_state !== "none");
        const statusLabel =
          typeof payload.status_label === "string"
            ? payload.status_label
            : isReview
              ? "Under payment review"
              : "Checking payment";
        const amountCents = typeof payload.amount_cents === "number" ? payload.amount_cents : null;
        const currency = typeof payload.currency === "string" ? payload.currency : "USD";
        const planTier = typeof payload.plan_tier === "string" ? payload.plan_tier : "Testing plan";

        return (
          <div className="ws-rich" data-screen={isReview ? "S03" : "S02"}>
            <div className="ws-card ws-stack">
              <div className="ws-row">
                <div>
                  <h2 className="ws-card-subhead">{isReview ? "Payment under review" : "Checking payment"}</h2>
                  <p>
                    Order <span className="ws-mono">{orderId || "pending"}</span> · {planTier}
                    {amountCents !== null ? ` · ${formatExactMinorUsd(amountCents, currency)}` : ""}
                  </p>
                </div>
                <span className="ws-badge warn">{statusLabel}</span>
              </div>
              <p>
                {isReview
                  ? "Your order is under manual review so we can verify settlement before issuing access. No duplicate payment is needed."
                  : "We're checking your payment with the server. You can leave this page and return later — do not pay again."}
              </p>
              <div className="ws-row-start">
                {!isReview && orderId ? (
                  <button
                    type="button"
                    className="ws-btn-primary"
                    disabled={isOffline || busyActionKey === `A06:${orderId}`}
                    onClick={() => handlers.onVerifyPayment(orderId)}
                  >
                    {busyActionKey === `A06:${orderId}` ? "Checking…" : "Check payment status"}
                  </button>
                ) : null}
                {orderId ? (
                  <button
                    type="button"
                    className={isReview ? "ws-btn-primary" : "ws-btn-secondary"}
                    onClick={() => handlers.onOpenInspector("order_detail", { orderId })}
                  >
                    View order
                  </button>
                ) : null}
                <button
                  type="button"
                  className="ws-btn-secondary"
                  onClick={() => handlers.onOpenSupportModal({ orderId: orderId || null })}
                >
                  Contact support
                </button>
              </div>
            </div>
          </div>
        );
      }

      case "order_receipt": {
        const orderId = typeof payload.order_id === "string" ? payload.order_id : "";
        const amountCents = typeof payload.amount_cents === "number" ? payload.amount_cents : 0;
        const currency = typeof payload.currency === "string" ? payload.currency : "USD";
        const planTier = typeof payload.plan_tier === "string" ? payload.plan_tier : "plan";
        return (
          <div className="ws-rich" data-screen="S08">
            <div className="ws-card ws-stack-sm">
              <div className="ws-row">
                <div className="ws-row-start">
                  <CheckCircle2 size={18} aria-hidden="true" />
                  <div>
                    <h2 className="ws-card-subhead">Order receipt · {planTier}</h2>
                    <small className="ws-mono">{orderId}</small>
                  </div>
                </div>
                <strong>{formatExactMinorUsd(amountCents, currency)}</strong>
              </div>
              <div className="ws-row-start">
                {orderId ? (
                  <>
                    <button
                      type="button"
                      className="ws-btn-secondary ws-btn-sm"
                      onClick={() => handlers.onOpenInspector("order_detail", { orderId })}
                    >
                      View order
                    </button>
                    <CopyButton
                      value={orderId}
                      label="Copy ID"
                      copiedLabel={strings.copiedLabel}
                      toastText={`${strings.copiedToastPrefix} ${orderId}`}
                      className="ws-btn-secondary ws-btn-sm"
                      onCopied={handlers.onToast}
                    />
                  </>
                ) : null}
              </div>
            </div>
          </div>
        );
      }

      case "entitlement_ready": {
        const entId = typeof payload.entitlement_id === "string" ? payload.entitlement_id : "";
        const orderId = typeof payload.order_id === "string" ? payload.order_id : "";
        const tier = typeof payload.plan_tier === "string" ? payload.plan_tier : "Standard";
        const targetTesters = typeof payload.target_testers === "number" ? payload.target_testers : 12;
        const serviceDays = typeof payload.service_days === "number" ? payload.service_days : 14;
        const multipleAvailable = availableEntitlements.length > 1;

        return (
          <div className="ws-rich" data-screen="S04">
            <div className="ws-card ws-stack">
              <div className="ws-row">
                <div className="ws-row-start">
                  <VerifiedGrantStamp grantEventId={message.source_event_id || message.id} />
                  <div>
                    <h2 className="ws-card-subhead">{tier.charAt(0).toUpperCase() + tier.slice(1)} plan ready</h2>
                    <p>
                      {targetTesters} testers target · {serviceDays} service days · Service clock not started
                    </p>
                  </div>
                </div>
                <span className="ws-badge">Available</span>
              </div>

              {multipleAvailable ? (
                <div className="ws-stack-sm">
                  <label className="ws-field" htmlFor={`ws-ent-pick-${message.id}`}>
                    Choose which available plan to connect ({availableEntitlements.length} owned)
                    <select
                      id={`ws-ent-pick-${message.id}`}
                      value={selectedEntitlementId}
                      onChange={(e) => setSelectedEntitlementId(e.target.value)}
                    >
                      <option value="">Select a specific plan…</option>
                      {availableEntitlements.map((ent) => (
                        <option key={ent.id} value={ent.id}>
                          {ent.plan_snapshot.name} ({formatMinorUsd(ent.plan_snapshot.amount_cents, ent.plan_snapshot.currency)}) — {ent.id}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="ws-row-start">
                    <button
                      type="button"
                      className="ws-btn-primary"
                      disabled={!selectedEntitlementId}
                      onClick={() => handlers.onOpenConnectForEntitlement(selectedEntitlementId)}
                    >
                      Connect selected plan
                    </button>
                    <button
                      type="button"
                      className="ws-btn-secondary"
                      onClick={() => handlers.onOpenInspector("owned_plans")}
                    >
                      View all owned plans
                    </button>
                  </div>
                </div>
              ) : (
                <div className="ws-row-start">
                  {entId ? (
                    <button
                      type="button"
                      className="ws-btn-primary"
                      onClick={() => handlers.onOpenConnectForEntitlement(entId)}
                    >
                      Connect app
                    </button>
                  ) : null}
                  {orderId ? (
                    <button
                      type="button"
                      className="ws-btn-secondary"
                      onClick={() => handlers.onOpenInspector("order_detail", { orderId })}
                    >
                      View order
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="ws-btn-secondary"
                    onClick={() => handlers.onOpenInspector("owned_plans")}
                  >
                    Connect later
                  </button>
                </div>
              )}
            </div>
          </div>
        );
      }

      case "connect_form": {
        const entId = typeof payload.entitlement_id === "string" ? payload.entitlement_id : "";
        const rev = typeof payload.entitlement_revision === "number" ? payload.entitlement_revision : 1;
        const planLabel = typeof payload.plan_label === "string" ? payload.plan_label : "Available plan";
        if (!entId) return null;
        return (
          <div className="ws-rich">
            <ConnectAppCard
              entitlementId={entId}
              entitlementRevision={rev}
              planLabel={planLabel}
              isOffline={isOffline}
              busyActionKey={busyActionKey}
              eligibleApps={eligibleApps}
              eligibleDrafts={eligibleDrafts}
              initialFields={connectDraftFields}
              handlers={handlers}
            />
          </div>
        );
      }

      case "setup_checklist": {
        const campaignId = typeof payload.campaign_id === "string" ? payload.campaign_id : "";
        const group = typeof payload.google_group === "string" ? payload.google_group : "gootester-community@googlegroups.com";
        const optIn = typeof payload.play_optin_url === "string" ? payload.play_optin_url : "";
        if (!campaignId) return null;
        return (
          <div className="ws-rich">
            <SetupChecklistCard
              campaignId={campaignId}
              googleGroup={group}
              initialOptInUrl={optIn}
              isOffline={isOffline}
              busyActionKey={busyActionKey}
              strings={strings}
              handlers={handlers}
            />
          </div>
        );
      }

      case "testing_progress": {
        const campaignId = typeof payload.campaign_id === "string" ? payload.campaign_id : "";
        const currentDay =
          typeof payload.service_day_current === "number" ? payload.service_day_current : null;
        const targetDays = typeof payload.service_days_target === "number" ? payload.service_days_target : 14;
        const observedHumans =
          typeof payload.observed_human_opt_ins === "number" ? payload.observed_human_opt_ins : null;
        const assignedSlots =
          typeof payload.assigned_human_slots === "number" ? payload.assigned_human_slots : null;
        const preStart = currentDay === null || currentDay <= 0;

        return (
          <div className="ws-rich" data-screen={preStart ? "S12" : "S13"}>
            <div className="ws-card ws-stack">
              <div className="ws-row">
                <div>
                  <h2 className="ws-card-subhead">{preStart ? "Setup submitted — waiting to start" : "Service delivery window"}</h2>
                  <p>
                    {preStart
                      ? "Service clock: Not started. No start date or ETA is fabricated while review & assignment are in progress."
                      : `Day ${currentDay} of ${targetDays} service window`}
                  </p>
                </div>
                <span className={`ws-badge${preStart ? " warn" : ""}`}>
                  {preStart ? "Waiting for testers" : "In progress"}
                </span>
              </div>

              {!preStart ? (
                <div
                  className="ws-progress-segments"
                  role="img"
                  aria-label={`Service window progress: Day ${currentDay} of ${targetDays}`}
                >
                  {Array.from({ length: Math.min(28, Math.max(1, targetDays)) }, (_, idx) => (
                    <span
                      key={idx}
                      className={`ws-progress-seg${idx < (currentDay ?? 0) ? " on" : ""}`}
                    />
                  ))}
                </div>
              ) : null}

              <div className="ws-metrics">
                <div className="ws-metric">
                  <small>Observed human opt-ins</small>
                  <strong>{observedHumans === null ? strings.notMeasured : observedHumans}</strong>
                </div>
                <div className="ws-metric">
                  <small>Assigned human slots</small>
                  <strong>{assignedSlots === null ? strings.notMeasured : assignedSlots}</strong>
                </div>
                <div className="ws-metric">
                  <small>Google Play eligibility</small>
                  <strong>Independent</strong>
                </div>
              </div>

              <small>{strings.googleIndependenceDisclaimer}</small>

              {campaignId ? (
                <div className="ws-row-start">
                  <button
                    type="button"
                    className="ws-btn-primary"
                    onClick={() => handlers.onOpenInspector("campaign_results", { campaignId })}
                  >
                    View results
                  </button>
                  <button
                    type="button"
                    className="ws-btn-secondary"
                    onClick={() => handlers.onOpenInspector("campaign_upload", { campaignId })}
                  >
                    <Upload size={15} aria-hidden="true" />
                    <span>Upload APK</span>
                  </button>
                  <button
                    type="button"
                    className="ws-btn-secondary"
                    onClick={() => handlers.onOpenInspector("campaign_settings", { campaignId })}
                  >
                    App settings
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        );
      }

      case "qa_run": {
        const campaignId = typeof payload.campaign_id === "string" ? payload.campaign_id : "";
        const runId = typeof payload.run_id === "string" ? payload.run_id : "";
        const outcome = typeof payload.outcome === "string" ? payload.outcome : "recorded";
        const evidenceStatus = typeof payload.evidence_status === "string" ? payload.evidence_status : "recorded";
        const obsPkg = typeof payload.observed_package === "string" ? payload.observed_package : null;
        const obsVer = typeof payload.observed_version_name === "string" ? payload.observed_version_name : null;
        const obsCode = typeof payload.observed_version_code === "number" ? payload.observed_version_code : null;
        const ram = typeof payload.ram_pss_mb === "number" ? payload.ram_pss_mb : null;
        const crashes = typeof payload.crash_count === "number" ? payload.crash_count : null;
        const anrs = typeof payload.anr_count === "number" ? payload.anr_count : null;

        return (
          <div className="ws-rich" data-screen="S14">
            <div className="ws-card ws-stack">
              <div className="ws-row">
                <div>
                  <h2 className="ws-card-subhead">Automated physical-device QA</h2>
                  <p>
                    Run <span className="ws-mono">{runId}</span>
                    {obsPkg ? ` · ${obsPkg}` : ""}
                    {obsVer ? ` v${obsVer}${obsCode !== null ? ` (${obsCode})` : ""}` : ""}
                  </p>
                </div>
                <span className={`ws-badge${outcome === "failed" ? " danger" : outcome === "passed" ? "" : " warn"}`}>
                  {outcome} · {evidenceStatus}
                </span>
              </div>

              <div className="ws-metrics">
                <div className="ws-metric">
                  <small>Crashes</small>
                  <strong>{formatMeasuredMetric(crashes)}</strong>
                </div>
                <div className="ws-metric">
                  <small>RAM PSS</small>
                  <strong>{formatMeasuredMetric(ram, " MB")}</strong>
                </div>
                <div className="ws-metric">
                  <small>ANRs</small>
                  <strong>{formatMeasuredMetric(anrs)}</strong>
                </div>
              </div>

              <small>{strings.humanVsQaDisclaimer}</small>

              {campaignId ? (
                <div className="ws-row-start">
                  <button
                    type="button"
                    className="ws-btn-secondary ws-btn-sm"
                    onClick={() => handlers.onOpenInspector("campaign_results", { campaignId })}
                  >
                    Open full report
                  </button>
                  <button
                    type="button"
                    className="ws-btn-secondary ws-btn-sm"
                    onClick={() => handlers.onOpenInspector("campaign_gallery", { campaignId })}
                  >
                    <ImageIcon size={14} aria-hidden="true" />
                    <span>View screenshots</span>
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        );
      }

      case "gallery": {
        const campaignId = typeof payload.campaign_id === "string" ? payload.campaign_id : "";
        const artifacts = Array.isArray(payload.artifacts)
          ? (payload.artifacts as Array<{
              artifact_id: string;
              case_id?: string | null;
              sha256?: string | null;
              download_url?: string | null;
            }>)
          : [];
        return (
          <div className="ws-rich" data-screen="S15">
            <div className="ws-card ws-stack">
              <div className="ws-row">
                <h2 className="ws-card-subhead">Authorized visual evidence</h2>
                <span className="ws-badge">{artifacts.length} redacted PNG</span>
              </div>
              <div className="ws-gallery">
                {artifacts.slice(0, 3).map((art, i) => {
                  const safeUrl = sanitizeClientWorkspaceUrl(art.download_url);
                  return (
                    <button
                      key={art.artifact_id}
                      type="button"
                      className="ws-shot-btn"
                      onClick={() => handlers.onOpenLightbox(art.artifact_id, art.case_id, art.sha256)}
                    >
                      {safeUrl ? (
                        <img
                          className="ws-shot-img"
                          src={safeUrl}
                          alt={`Redacted QA screenshot ${art.case_id || i + 1}`}
                          loading="lazy"
                        />
                      ) : (
                        <>
                          <ImageIcon size={20} aria-hidden="true" />
                          <span>{art.case_id || `Screenshot ${i + 1}`}</span>
                        </>
                      )}
                    </button>
                  );
                })}
              </div>
              {campaignId ? (
                <div className="ws-row-start">
                  <button
                    type="button"
                    className="ws-btn-secondary ws-btn-sm"
                    onClick={() => handlers.onOpenInspector("campaign_gallery", { campaignId })}
                  >
                    Open full gallery
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        );
      }

      case "feedback": {
        const campaignId = typeof payload.campaign_id === "string" ? payload.campaign_id : "";
        const feedbackId = typeof payload.feedback_id === "string" ? payload.feedback_id : "";
        const severity = typeof payload.severity === "string" ? payload.severity : "info";
        const status = typeof payload.status === "string" ? payload.status : "open";
        const provenance = typeof payload.provenance === "string" ? payload.provenance : "human_attested";
        const sourceLabel = provenance === "human_attested" ? "Human tester" : "Observed QA";

        return (
          <div className="ws-rich" data-screen="S16">
            <div className="ws-card ws-stack-sm">
              <div className="ws-row">
                <div className="ws-row-start">
                  <span className={`ws-badge${severity === "blocker" || severity === "major" ? " danger" : " neutral"}`}>
                    {severity}
                  </span>
                  <span className="ws-badge neutral">{sourceLabel}</span>
                </div>
                <span className="ws-badge">{status}</span>
              </div>
              <div className="ws-row-start">
                {campaignId && feedbackId && status !== "resolved" ? (
                  <>
                    {status === "open" ? (
                      <button
                        type="button"
                        className="ws-btn-secondary ws-btn-sm"
                        disabled={isOffline}
                        onClick={() => handlers.onResolveFeedback(campaignId, feedbackId, "acknowledged")}
                      >
                        Acknowledge
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="ws-btn-secondary ws-btn-sm"
                      disabled={isOffline}
                      onClick={() => handlers.onResolveFeedback(campaignId, feedbackId, "resolved")}
                    >
                      Mark resolved
                    </button>
                  </>
                ) : null}
                {campaignId ? (
                  <button
                    type="button"
                    className="ws-btn-secondary ws-btn-sm"
                    onClick={() => handlers.onOpenInspector("campaign_feedback", { campaignId })}
                  >
                    Review all feedback
                  </button>
                ) : null}
              </div>
            </div>
          </div>
        );
      }

      case "report_ready": {
        const campaignId = typeof payload.campaign_id === "string" ? payload.campaign_id : "";
        const version = typeof payload.version === "number" ? payload.version : 1;
        const appName = typeof payload.app_name === "string" ? payload.app_name : "";
        const daysDone = typeof payload.service_days_completed === "number" ? payload.service_days_completed : null;
        const daysTarget = typeof payload.service_days_target === "number" ? payload.service_days_target : null;
        return (
          <div className="ws-rich" data-screen="S17">
            <div className="ws-card ws-stack">
              <div className="ws-row">
                <div className="ws-row-start">
                  <img
                    className="ws-stamp-art"
                    src={WORKSPACE_ASSETS.verifiedStamp.src}
                    width={56}
                    height={56}
                    alt={WORKSPACE_ASSETS.verifiedStamp.alt}
                  />
                  <div className="ws-item-meta">
                    <h2 className="ws-card-subhead">
                      {appName ? `${appName} · ` : ""}Final service report v{version}
                    </h2>
                    {daysDone !== null && daysTarget !== null ? (
                      <small>
                        Service delivery window completed ({daysDone} of {daysTarget} service days)
                      </small>
                    ) : null}
                    <p>{strings.googleIndependenceDisclaimer}</p>
                  </div>
                </div>
                <span className="ws-badge">Report ready</span>
              </div>
              {campaignId ? (
                <div className="ws-row-start">
                  <button
                    type="button"
                    className="ws-btn-primary"
                    onClick={() => handlers.onOpenInspector("campaign_report", { campaignId })}
                  >
                    View final report
                  </button>
                  <button
                    type="button"
                    className="ws-btn-secondary"
                    onClick={() => handlers.onOpenInspector("campaign_production", { campaignId })}
                  >
                    Production guidance
                  </button>
                  <button
                    type="button"
                    className="ws-btn-secondary"
                    onClick={() => handlers.onOpenInspector("campaign_retest", { campaignId })}
                  >
                    Retest &amp; refund
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        );
      }

      case "upload_status": {
        const ratio = typeof payload.progress_ratio === "number" ? payload.progress_ratio : 1;
        const indeterminate = Boolean(payload.indeterminate);
        const versionName = typeof payload.version_name === "string" ? payload.version_name : "";
        const sha256 = typeof payload.apk_sha256 === "string" ? payload.apk_sha256 : "";
        return (
          <div className="ws-rich" data-screen="S18">
            <div className="ws-card ws-stack-sm">
              <div className="ws-row">
                <h2 className="ws-card-subhead">Release APK upload</h2>
                <span className="ws-badge">{ratio >= 1 && !indeterminate ? "Uploaded" : "Uploading"}</span>
              </div>
              <WaapiProgressBar ratio={ratio} indeterminate={indeterminate} label="APK upload progress" />
              {versionName || sha256 ? (
                <small className="ws-mono">
                  {versionName ? `v${versionName}` : ""} {sha256 ? `· SHA-256 ${sha256.slice(0, 16)}…` : ""}
                </small>
              ) : null}
            </div>
          </div>
        );
      }

      case "file_preview": {
        const pkg = typeof payload.app_package === "string" ? payload.app_package : "";
        const fileName = typeof payload.file_name === "string" ? payload.file_name : "release.apk";
        return (
          <div className="ws-rich" data-kind="file_preview">
            <div className="ws-card ws-stack-sm">
              <div className="ws-row-start">
                <FileCheck2 size={16} aria-hidden="true" />
                <strong>Local file metadata preview (not stored in chat)</strong>
              </div>
              <p className="ws-mono">
                {fileName} {pkg ? `· ${pkg}` : ""}
              </p>
            </div>
          </div>
        );
      }

      case "error_recovery": {
        const reqId = typeof payload.request_id === "string" ? payload.request_id : null;
        return (
          <div className="ws-rich" data-screen="S29">
            <div className="ws-card ws-stack-sm" role="alert">
              <div className="ws-row-start">
                <ShieldAlert size={18} aria-hidden="true" />
                <strong>Action could not be completed</strong>
              </div>
              <p>{message.safe_text}</p>
              {reqId ? (
                <details>
                  <summary>Technical details</summary>
                  <small className="ws-mono">Request ID: {reqId}</small>
                </details>
              ) : null}
              <div className="ws-row-start">
                <button type="button" className="ws-btn-primary ws-btn-sm" onClick={handlers.onRetryBootstrap}>
                  {strings.retry}
                </button>
                <button type="button" className="ws-btn-secondary ws-btn-sm" onClick={handlers.onOpenClassicFallback}>
                  {strings.openClassicView}
                </button>
              </div>
            </div>
          </div>
        );
      }

      case "offline_notice": {
        return (
          <div className="ws-rich" data-screen="S27">
            <div className="ws-card ws-stack-sm">
              <div className="ws-row-start">
                <WifiOff size={16} aria-hidden="true" />
                <strong>You&apos;re offline</strong>
              </div>
              <p>{message.safe_text || strings.offlineBanner}</p>
              <div className="ws-row-start">
                <button type="button" className="ws-btn-primary ws-btn-sm" onClick={handlers.onReconnect}>
                  {strings.reconnectBtn}
                </button>
              </div>
            </div>
          </div>
        );
      }

      case "action_result":
      case "guidance":
      default: {
        if (!message.actions || message.actions.length === 0) return null;
        return (
          <div className="ws-rich">
            <div className="ws-row-start">
              {message.actions.map((act, idx) => (
                <button
                  key={`${act.id}_${act.entity_id || idx}`}
                  type="button"
                  className={idx === 0 ? "ws-btn-primary ws-btn-sm" : "ws-btn-secondary ws-btn-sm"}
                  disabled={!act.enabled_hint || (isOffline && act.confirmation !== "none")}
                  onClick={() => handlers.onTriggerActionDescriptor(act)}
                >
                  {act.label}
                </button>
              ))}
            </div>
          </div>
        );
      }
    }
  };

  return (
    <div ref={groupRef} className="ws-msg-group" data-kind={message.kind}>
      {message.safe_text ? (
        <div className="ws-msg">
          {isSupportAgent ? (
            <div className="ws-msg-support-avatar" aria-hidden="true">
              <HelpCircle size={18} />
            </div>
          ) : (
            <AssistantOrb />
          )}
          <div className="ws-bubble-col">
            {renderAuthorHeader()}
            <div className="ws-bubble">
              {message.kind === "welcome" ? (
                <GraphemeStreamText
                  messageId={message.id}
                  text={message.safe_text}
                  streamOnFirstVisit={Boolean(payload.first_visit)}
                  locale={locale}
                  skipLabel={strings.skipReveal}
                />
              ) : (
                message.safe_text
              )}
            </div>
          </div>
        </div>
      ) : null}
      {renderRichCard()}
    </div>
  );
};
