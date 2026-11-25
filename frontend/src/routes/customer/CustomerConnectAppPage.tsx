import React, { useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Sparkles } from "lucide-react";
import {
  AlertBanner,
  Button,
  Card,
  CommerceShell,
  FormField,
  InlineErrorSummary,
  Skeleton,
  StatusChip
} from "../../components";
import { apiClient } from "../../api/client";
import { bindEntitlementSchema } from "../../api/schemas";
import { ApiClientError } from "../../api/types";
import {
  detectPossibleSecrets,
  parseConfigLocally,
  scrubPossibleSecrets
} from "../../features/customer/configParser";
import { useCustomerEntitlementDetail } from "../../features/customer/hooks";
import "../../features/customer/customer.css";

/**
 * S07 — Connect Android App after verified purchase (/app/entitlements/:id/connect)
 * - Focused CommerceShell (Step 1 of 2 · App details)
 * - ZERO plan picker (shows purchased plan in muted summary)
 * - ONLY TWO required fields for new app: App name + Android package ID (UX-012)
 * - Optional existing eligible draft/app attachment
 * - Advanced options & secret-scrubbing config importer collapsed by default inside <details> (UX-012, SEC-006)
 */
export const CustomerConnectAppPage: React.FC = () => {
  const { id: entitlementId } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const detailQuery = useCustomerEntitlementDetail(entitlementId);
  const ent = detailQuery.data?.entitlement ?? null;
  const eligibleDrafts = detailQuery.data?.eligible_drafts ?? [];
  const eligibleApps = detailQuery.data?.eligible_apps ?? [];

  const [targetMode, setTargetMode] = useState<"new" | "draft" | "app">("new");
  const [selectedDraftId, setSelectedDraftId] = useState("");
  const [selectedAppId, setSelectedAppId] = useState("");

  const [appName, setAppName] = useState("");
  const [appPackage, setAppPackage] = useState("");
  const [versionName, setVersionName] = useState("");
  const [versionCode, setVersionCode] = useState("");

  // Collapsed local-only config importer
  const [rawConfig, setRawConfig] = useState("");
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const [secretWarning, setSecretWarning] = useState<string | null>(null);

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formErrors, setFormErrors] = useState<string[]>([]);
  const [serverError, setServerError] = useState<{ message: string; requestId?: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const appNameInputRef = useRef<HTMLInputElement | null>(null);
  const appPackageInputRef = useRef<HTMLInputElement | null>(null);
  const idemKeyRef = useRef<string>("");

  const handleLocalImport = () => {
    setImportNotice(null);
    setSecretWarning(null);
    if (!rawConfig.trim()) return;
    if (detectPossibleSecrets(rawConfig)) {
      setSecretWarning("Potential credentials or keys were scrubbed locally and never sent to the server.");
    }
    const scrubbed = scrubPossibleSecrets(rawConfig);
    const parsed = parseConfigLocally(scrubbed);
    if (parsed.app_package) setAppPackage(parsed.app_package);
    if (parsed.app_name && !appName.trim()) setAppName(parsed.app_name);
    if (parsed.version_name) setVersionName(parsed.version_name);
    if (parsed.version_code) setVersionCode(String(parsed.version_code));
    setImportNotice(
      parsed.app_package
        ? `Previewed package ${parsed.app_package} locally. Review fields above before continuing.`
        : "Could not detect an Android package ID in that snippet. Enter your package ID manually."
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ent || !entitlementId) return;
    setFieldErrors({});
    setFormErrors([]);
    setServerError(null);

    const payload: {
      revision: number;
      existing_campaign_id?: string;
      existing_app_id?: string;
      app_name?: string;
      app_package?: string;
      version_name?: string;
      version_code?: number;
      idempotency_key?: string;
    } = { revision: ent.revision };

    if (targetMode === "draft") {
      if (!selectedDraftId) {
        setFormErrors(["Select an eligible draft app or switch to entering a new app."]);
        return;
      }
      payload.existing_campaign_id = selectedDraftId;
    } else if (targetMode === "app") {
      if (!selectedAppId) {
        setFormErrors(["Select an existing app or switch to entering a new app."]);
        return;
      }
      payload.existing_app_id = selectedAppId;
    } else {
      const parsed = bindEntitlementSchema.safeParse({
        app_name: appName,
        app_package: appPackage,
        version_name: versionName || undefined,
        version_code: versionCode ? Number(versionCode) : undefined
      });
      if (!parsed.success) {
        const errs: Record<string, string> = {};
        const summary: string[] = [];
        for (const issue of parsed.error.issues) {
          const key = String(issue.path[0] || "form");
          if (!errs[key]) errs[key] = issue.message;
          summary.push(issue.message);
        }
        setFieldErrors(errs);
        setFormErrors(summary);
        // UX-013: Focus first invalid field cleanly after React commits error summary
        setTimeout(() => {
          if (errs.app_name) appNameInputRef.current?.focus();
          else if (errs.app_package) appPackageInputRef.current?.focus();
        }, 0);
        return;
      }
      payload.app_name = parsed.data.app_name;
      payload.app_package = parsed.data.app_package;
      if (parsed.data.version_name) payload.version_name = parsed.data.version_name;
      if (parsed.data.version_code) payload.version_code = parsed.data.version_code;
    }

    if (!idemKeyRef.current) {
      idemKeyRef.current = `bind_${ent.id}_r${ent.revision}_${Date.now().toString(36)}`;
    }
    payload.idempotency_key = idemKeyRef.current;

    setSubmitting(true);
    try {
      const res = await apiClient.bindEntitlementToApp(ent.id, payload, idemKeyRef.current);
      await queryClient.invalidateQueries({ queryKey: ["customer"] });
      navigate(res.setup_route || `/app/campaigns/${encodeURIComponent(res.campaign_id)}/setup`, { replace: true });
    } catch (err) {
      if (err instanceof ApiClientError) {
        setServerError({ message: err.message, requestId: err.requestId });
        if (err.fieldErrors) setFieldErrors(err.fieldErrors);
      } else {
        setServerError({ message: "Unable to connect this app right now. Please try again." });
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <CommerceShell
      title="Connect your Android app"
      stepLabel="Step 1 of 2 · App details"
      stepProgress={50}
      backHref="/app"
      backLabel="Do this later"
      width="narrow"
    >
      {detailQuery.isLoading ? (
        <Card><Skeleton lines={6} /></Card>
      ) : detailQuery.isError || !ent ? (
        <AlertBanner
          tone="error"
          title="Purchased plan not found"
          message={
            detailQuery.error instanceof ApiClientError
              ? detailQuery.error.message
              : "This plan could not be found or does not belong to your account."
          }
          requestId={detailQuery.error instanceof ApiClientError ? detailQuery.error.requestId : undefined}
          action={
            <Link to="/app/plans/owned" className="gt-cta-link gt-cta-secondary">
              View available plans
            </Link>
          }
        />
      ) : !ent.can_bind ? (
        <Card title={ent.bound_campaign_id ? "Plan already connected" : "Plan unavailable to connect"}>
          <div className="gt-stack-md">
            <AlertBanner
              tone={ent.bound_campaign_id ? "info" : "warning"}
              title={ent.bound_campaign_id ? "Already linked to an app" : "Action temporarily blocked"}
              message={
                ent.bound_campaign_id
                  ? `This ${ent.plan_snapshot.name} plan is already connected to ${ent.bound_app_name || ent.bound_campaign_id}.`
                  : ent.hold_reason || "This plan is currently on hold or no longer available."
              }
            />
            <div className="gt-row">
              {ent.bound_campaign_id ? (
                <Link
                  to={`/app/campaigns/${encodeURIComponent(ent.bound_campaign_id)}/setup`}
                  className="gt-cta-link gt-cta-primary"
                >
                  Open connected app
                </Link>
              ) : null}
              <Link
                to={`/app/support?order_id=${encodeURIComponent(ent.order_id)}&category=billing`}
                className="gt-cta-link gt-cta-secondary"
              >
                Contact support
              </Link>
            </div>
          </div>
        </Card>
      ) : (
        <form onSubmit={handleSubmit} noValidate className="gt-stack-md">
          {/* Muted purchased plan summary — NO plan picker (UX-012) */}
          <div className="gt-subtle-box gt-row-between">
            <div>
              <strong className="gt-small">{ent.plan_snapshot.name} plan</strong>
              <p className="gt-small gt-muted gt-m-0">
                {ent.plan_snapshot.target_testers} target testers · {ent.plan_snapshot.service_days}-day service window
              </p>
            </div>
            <StatusChip status="available" label="Ready to connect" tone="success" />
          </div>

          <InlineErrorSummary errors={formErrors} />
          {serverError ? (
            <AlertBanner tone="error" message={serverError.message} requestId={serverError.requestId} />
          ) : null}

          <Card>
            <div className="gt-stack-md">
              {/* Optional choice to bind an existing eligible draft or app */}
              {eligibleDrafts.length > 0 || eligibleApps.length > 0 ? (
                <div className="gt-filter-bar" role="group" aria-label="Choose app connection mode">
                  <button
                    type="button"
                    className="gt-filter-chip"
                    aria-pressed={targetMode === "new"}
                    onClick={() => setTargetMode("new")}
                  >
                    New Android app
                  </button>
                  {eligibleDrafts.length > 0 ? (
                    <button
                      type="button"
                      className="gt-filter-chip"
                      aria-pressed={targetMode === "draft"}
                      onClick={() => {
                        setTargetMode("draft");
                        if (!selectedDraftId && eligibleDrafts[0]) setSelectedDraftId(eligibleDrafts[0].id);
                      }}
                    >
                      Existing draft ({eligibleDrafts.length})
                    </button>
                  ) : null}
                  {eligibleApps.length > 0 ? (
                    <button
                      type="button"
                      className="gt-filter-chip"
                      aria-pressed={targetMode === "app"}
                      onClick={() => {
                        setTargetMode("app");
                        if (!selectedAppId && eligibleApps[0]) setSelectedAppId(eligibleApps[0].id);
                      }}
                    >
                      Saved app ({eligibleApps.length})
                    </button>
                  ) : null}
                </div>
              ) : null}

              {targetMode === "draft" ? (
                <FormField id="connect-existing-draft" label="Choose an unpaid draft campaign" required>
                  <select
                    id="connect-existing-draft"
                    className="gt-input"
                    value={selectedDraftId}
                    onChange={(e) => setSelectedDraftId(e.target.value)}
                  >
                    {eligibleDrafts.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.app_name} ({d.app_package})
                      </option>
                    ))}
                  </select>
                </FormField>
              ) : targetMode === "app" ? (
                <FormField id="connect-existing-app" label="Choose one of your Android apps" required>
                  <select
                    id="connect-existing-app"
                    className="gt-input"
                    value={selectedAppId}
                    onChange={(e) => setSelectedAppId(e.target.value)}
                  >
                    {eligibleApps.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.display_name} ({a.package_id})
                      </option>
                    ))}
                  </select>
                </FormField>
              ) : (
                <>
                  <FormField
                    id="connect-app-name"
                    label="App name"
                    required
                    error={fieldErrors.app_name}
                  >
                    <input
                      ref={appNameInputRef}
                      id="connect-app-name"
                      type="text"
                      className={`gt-input ${fieldErrors.app_name ? "gt-input-error" : ""}`}
                      placeholder="e.g. My Android App"
                      value={appName}
                      onChange={(e) => setAppName(e.target.value)}
                      required
                    />
                  </FormField>

                  <FormField
                    id="connect-app-package"
                    label="Android package ID"
                    hint="Found in Play Console under your app title or applicationId in build.gradle (e.g. com.example.myapp)."
                    required
                    error={fieldErrors.app_package}
                  >
                    <input
                      ref={appPackageInputRef}
                      id="connect-app-package"
                      type="text"
                      className={`gt-input gt-mono ${fieldErrors.app_package ? "gt-input-error" : ""}`}
                      placeholder="com.example.app"
                      value={appPackage}
                      onChange={(e) => setAppPackage(e.target.value)}
                      required
                    />
                  </FormField>

                  {/* UX-012: Advanced options & config importer collapsed by default */}
                  <details className="gt-disclosure">
                    <summary className="gt-disclosure__summary">
                      <span>Advanced options &amp; config importer</span>
                    </summary>
                    <div className="gt-disclosure__body gt-stack-md">
                      <div className="gt-grid-2">
                        <FormField id="connect-version-name" label="Version name (optional)">
                          <input
                            id="connect-version-name"
                            type="text"
                            className="gt-input"
                            placeholder="1.0.0"
                            value={versionName}
                            onChange={(e) => setVersionName(e.target.value)}
                          />
                        </FormField>
                        <FormField id="connect-version-code" label="Version code (optional)">
                          <input
                            id="connect-version-code"
                            type="number"
                            min={1}
                            className="gt-input"
                            placeholder="1"
                            value={versionCode}
                            onChange={(e) => setVersionCode(e.target.value)}
                          />
                        </FormField>
                      </div>

                      <FormField
                        id="connect-config-importer"
                        label="Paste build.gradle, app.json, or AndroidManifest.xml (local preview only)"
                        hint="Parsed locally in your browser; potential keys or secrets are scrubbed automatically."
                      >
                        <textarea
                          id="connect-config-importer"
                          className="gt-textarea gt-mono"
                          rows={4}
                          placeholder='applicationId = "com.example.myapp"'
                          value={rawConfig}
                          onChange={(e) => setRawConfig(e.target.value)}
                        />
                      </FormField>
                      {secretWarning ? <AlertBanner tone="warning" message={secretWarning} /> : null}
                      {importNotice ? <p className="gt-small gt-muted gt-m-0">{importNotice}</p> : null}
                      <div>
                        <Button variant="secondary" size="sm" onClick={handleLocalImport}>
                          <Sparkles size={14} aria-hidden="true" />
                          <span>Preview package ID locally</span>
                        </Button>
                      </div>
                    </div>
                  </details>
                </>
              )}

              <p className="gt-subtle-box gt-small gt-muted gt-m-0">
                {detailQuery.data?.binding_policy_notice ||
                  "Connecting this plan attaches it permanently to this app campaign. Contact support if you need to correct a mistaken package ID after binding."}
              </p>

              <Button
                type="submit"
                variant="primary"
                size="lg"
                fullWidth
                loading={submitting}
                disabled={submitting}
              >
                <span>Save &amp; continue</span>
                <ArrowRight size={17} aria-hidden="true" />
              </Button>
            </div>
          </Card>
        </form>
      )}
    </CommerceShell>
  );
};
