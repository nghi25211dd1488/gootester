import React, { useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, FileArchive, GitBranch, KeyRound, ShieldCheck, Terminal } from "lucide-react";
import { ApkPolicyAuditCard } from "../components/ApkPolicyAuditCard";
import { CiCdAutoPushCard } from "../components/CiCdAutoPushCard";
import { ConsoleShell } from "../components/ConsoleShell";
import { Alert, Button, ButtonLink, Card, CopyBox } from "../components/Primitives";
import { consoleApi } from "../lib/api";
import type { ApkPlayPolicyAudit } from "../lib/apkParser";
import { getConsoleOrigin } from "../lib/format";

type ToolsTab = "scanner" | "cicd";

export const ToolsPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab: ToolsTab = (searchParams.get("tab") || "").toLowerCase() === "cicd" ? "cicd" : "scanner";
  const [activeTab, setActiveTab] = useState<ToolsTab>(initialTab);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scanErr, setScanErr] = useState<string | null>(null);
  const [scanResult, setScanResult] = useState<{
    fileName: string;
    appName: string;
    appPackage: string;
    versionName: string;
    targetSdk: number | null;
    minSdk: number | null;
    permissionsCount: number;
    nativeAbis: string[];
    audit: ApkPlayPolicyAudit;
  } | null>(null);

  const overviewQuery = useQuery({
    queryKey: ["console", "overview"],
    queryFn: ({ signal }) => consoleApi.getOverview(signal),
    staleTime: 60_000,
    enabled: activeTab === "cicd"
  });

  const apps = overviewQuery.data?.recent_apps ?? [];
  const origin = getConsoleOrigin() || "https://dashboard.gootester.com";

  const selectTab = (tab: ToolsTab) => {
    setActiveTab(tab);
    const next = new URLSearchParams(searchParams);
    next.set("tab", tab);
    setSearchParams(next, { replace: true });
  };

  const handleInspectFile = async (file: File | null | undefined) => {
    if (!file) return;
    setScanErr(null);
    setScanning(true);
    try {
      const { parseApkFileLocally } = await import("../lib/apkParser");
      const parsed = await parseApkFileLocally(file);
      if (parsed.is_aab) {
        setScanResult(null);
        setScanErr(
          parsed.error ||
            "Detected an Android App Bundle (.aab). Build a universal .apk with bundletool to run the local manifest & ABI inspection."
        );
        return;
      }
      if (!parsed.is_valid) {
        setScanResult(null);
        setScanErr(parsed.error || "Could not read AndroidManifest.xml from this archive.");
        return;
      }
      setScanResult({
        fileName: file.name,
        appName: parsed.app_name || "",
        appPackage: parsed.app_package || "",
        versionName: parsed.version_name || "",
        targetSdk: parsed.target_sdk,
        minSdk: parsed.min_sdk,
        permissionsCount: parsed.permissions.length,
        nativeAbis: parsed.native_abis,
        audit: parsed.policy_audit
      });
    } catch {
      setScanErr("Unable to inspect this APK locally. Make sure the file is a valid ZIP-based .apk archive.");
    } finally {
      setScanning(false);
    }
  };

  return (
    <ConsoleShell
      title="Dev Tools"
      breadcrumbs={[{ label: "My Apps", to: "/app" }, { label: "Dev Tools" }]}
    >
      <div className="c-stack">
        <div className="c-page-head">
          <div>
            <h1 className="c-page-title">Developer Tools</h1>
            <p className="c-page-subtitle">
              Zero-upload local APK policy pre-flight scanner and CI/CD / MCP automation utilities.
            </p>
          </div>
          <ButtonLink to="/app/start" variant="primary" size="sm">
            Start Closed Testing
            <ArrowRight size={14} aria-hidden="true" />
          </ButtonLink>
        </div>

        <div className="c-tabs" role="tablist" aria-label="Developer tool sections">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "scanner"}
            className="c-tab"
            onClick={() => selectTab("scanner")}
          >
            APK 2026 Policy Scanner
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "cicd"}
            className="c-tab"
            onClick={() => selectTab("cicd")}
          >
            CI/CD &amp; MCP
          </button>
        </div>

        {activeTab === "scanner" ? (
          <div className="c-stack">
            <Card>
              <div className="c-stack">
                <div className="c-row-between">
                  <div className="c-stack-xs">
                    <div className="c-row">
                      <ShieldCheck size={17} aria-hidden="true" />
                      <h2 className="c-section-title">Zero-Upload Google Play 2026 Pre-Flight Scanner</h2>
                    </div>
                    <p className="c-subtle">
                      Inspect Target API 36 compliance, 64-bit arm64-v8a support, debuggable flags, cleartext traffic,
                      and restricted permissions completely inside your browser — nothing leaves your machine.
                    </p>
                  </div>
                </div>

                <div
                  className="c-dropzone"
                  data-dragging={dragging}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragging(true);
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragging(false);
                    void handleInspectFile(e.dataTransfer.files?.[0]);
                  }}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".apk,.aab"
                    className="c-file-input"
                    aria-label="Drop or select an APK file for local 2026 policy scan"
                    onChange={(e) => void handleInspectFile(e.target.files?.[0])}
                  />
                  <div className="c-stack-xs">
                    <div className="c-row">
                      <FileArchive size={17} aria-hidden="true" />
                      <strong>
                        {scanning
                          ? "Inspecting binary locally..."
                          : scanResult
                            ? `${scanResult.fileName} scanned cleanly`
                            : "Drop your release .apk file here or click to browse"}
                      </strong>
                    </div>
                    <span className="c-subtle">100% client-side inspection · Zero binary upload</span>
                  </div>
                </div>

                {scanErr ? <Alert tone="warning">{scanErr}</Alert> : null}

                {scanResult ? (
                  <div className="c-stack">
                    <div className="c-card c-card-subtle c-card-tight c-row-between">
                      <div className="c-stack-xs">
                        <strong>{scanResult.appName || "Detected Android Package"}</strong>
                        <span className="c-mono c-subtle">
                          {scanResult.appPackage || "package unavailable"}
                          {scanResult.versionName ? ` · v${scanResult.versionName}` : ""}
                        </span>
                      </div>
                      <div className="c-row">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setScanResult(null);
                            setScanErr(null);
                            if (fileInputRef.current) fileInputRef.current.value = "";
                          }}
                        >
                          Clear
                        </Button>
                        <ButtonLink to="/app/start" size="sm" variant="primary">
                          Test This App
                          <ArrowRight size={14} aria-hidden="true" />
                        </ButtonLink>
                      </div>
                    </div>

                    <ApkPolicyAuditCard
                      audit={scanResult.audit}
                      targetSdk={scanResult.targetSdk}
                      minSdk={scanResult.minSdk}
                      permissionsCount={scanResult.permissionsCount}
                      nativeAbis={scanResult.nativeAbis}
                      fileName={scanResult.fileName}
                    />
                  </div>
                ) : null}
              </div>
            </Card>
          </div>
        ) : (
          <div className="c-bento-2">
            <CiCdAutoPushCard apps={apps} />

            <Card>
              <div className="c-stack">
                <div className="c-stack-xs">
                  <div className="c-row">
                    <Terminal size={17} aria-hidden="true" />
                    <h2 className="c-section-title">MCP Server &amp; API Key Setup</h2>
                  </div>
                  <p className="c-subtle">
                    Connect Android Studio or AI coding agents to upload release APKs, inspect device QA vitals, and
                    read readiness status.
                  </p>
                </div>

                <CopyBox value={`${origin}/api/mcp`} label="MCP endpoint URL" />

                <div className="c-row">
                  <ButtonLink to="/app/settings?tab=api" variant="primary" size="sm">
                    <KeyRound size={14} aria-hidden="true" />
                    Manage API Keys &amp; Webhooks
                  </ButtonLink>
                  <ButtonLink to="/app/billing" variant="secondary" size="sm">
                    <GitBranch size={14} aria-hidden="true" />
                    View Multi-App Bundles
                  </ButtonLink>
                </div>
              </div>
            </Card>
          </div>
        )}
      </div>
    </ConsoleShell>
  );
};
