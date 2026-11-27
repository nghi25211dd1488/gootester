import React, { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, Copy, Download, GitBranch } from "lucide-react";
import { consoleApi } from "../lib/api";
import { getConsoleOrigin, triggerTextDownload } from "../lib/format";
import { ConsoleApiError, type IdeBundleResponse, type OverviewAppSummary } from "../lib/types";
import { Alert, Button, ButtonLink, Card, FormField, Skeleton, useToast } from "./Primitives";

export interface CiCdAutoPushCardProps {
  apps: OverviewAppSummary[];
}

type CiCdFileTab = "github_actions" | "gradle";

function buildFallbackGithubActionsYaml(bundle: IdeBundleResponse, fallbackCampaignId: string): string {
  const origin = getConsoleOrigin() || "https://console.gootester.com";
  const cid = bundle.campaign_id || fallbackCampaignId;
  return [
    "name: GOOtester Android QA Auto-Push",
    "",
    "on:",
    "  push:",
    "    branches: [main]",
    "  workflow_dispatch:",
    "",
    "jobs:",
    "  upload-and-qa:",
    "    runs-on: ubuntu-latest",
    "    steps:",
    "      - uses: actions/checkout@v4",
    "      - uses: actions/setup-java@v4",
    "        with:",
    "          distribution: temurin",
    "          java-version: '17'",
    "      - name: Build release APK",
    "        run: ./gradlew assembleRelease",
    "      - name: Upload APK & queue real-device QA on GOOtester",
    "        env:",
    "          GOOTESTER_API_KEY: ${{ secrets.GOOTESTER_API_KEY }}",
    "        run: |",
    `          APK_PATH=$(find app/build/outputs/apk/release -name "*.apk" | head -n 1)`,
    `          curl -fsSL -X PUT "${origin}/api/app/campaigns/${cid}/releases/upload-binary?auto_run=1" \\`,
    `            -H "Authorization: Bearer $GOOTESTER_API_KEY" \\`,
    `            -H "Content-Type: application/vnd.android.package-archive" \\`,
    `            --data-binary "@$APK_PATH"`
  ].join("\n");
}

export const CiCdAutoPushCard: React.FC<CiCdAutoPushCardProps> = ({ apps }) => {
  const { pushToast } = useToast();
  const [selectedCampaignId, setSelectedCampaignId] = useState<string>(apps[0]?.campaign_id || "");
  const [activeFileTab, setActiveFileTab] = useState<CiCdFileTab>("github_actions");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!selectedCampaignId && apps.length > 0 && apps[0]?.campaign_id) {
      setSelectedCampaignId(apps[0].campaign_id);
    } else if (selectedCampaignId && apps.length > 0 && !apps.some((a) => a.campaign_id === selectedCampaignId)) {
      setSelectedCampaignId(apps[0]?.campaign_id || "");
    }
  }, [apps, selectedCampaignId]);

  useEffect(() => {
    setCopied(false);
  }, [activeFileTab, selectedCampaignId]);

  const bundleQuery = useQuery({
    queryKey: ["console", "ide-bundle", selectedCampaignId],
    queryFn: ({ signal }) => consoleApi.getIdeBundle(selectedCampaignId, "kotlin_compose", signal),
    enabled: Boolean(selectedCampaignId),
    retry: false
  });

  const bundle = bundleQuery.data ?? null;

  const githubActionsYml = useMemo(() => {
    if (!bundle) return "";
    const direct = bundle.github_actions_yml?.trim();
    if (direct) return direct;
    const fromFiles = bundle.files?.[".github/workflows/gootester-qa.yml"]?.trim();
    if (fromFiles) return fromFiles;
    return buildFallbackGithubActionsYaml(bundle, selectedCampaignId);
  }, [bundle, selectedCampaignId]);

  const gradleKts = useMemo(() => {
    if (!bundle) return "";
    return bundle.gradle_kts?.trim() || bundle.files?.["gradle/gootester.gradle.kts"]?.trim() || "";
  }, [bundle]);

  const isGithubTab = activeFileTab === "github_actions";
  const activeCode = isGithubTab ? githubActionsYml : gradleKts;
  const displayPath = isGithubTab ? ".github/workflows/gootester-qa.yml" : "gradle/gootester.gradle.kts";
  const downloadFilename = isGithubTab ? "gootester-qa.yml" : "gootester.gradle.kts";
  const downloadMime = isGithubTab ? "text/yaml;charset=utf-8" : "text/plain;charset=utf-8";

  const handleCopy = async () => {
    if (!activeCode) return;
    try {
      await navigator.clipboard.writeText(activeCode);
      setCopied(true);
      pushToast({ title: `${displayPath} copied`, tone: "success" });
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      pushToast({ title: "Copy failed", description: "Select and copy the snippet manually.", tone: "danger" });
    }
  };

  const handleDownload = () => {
    if (!activeCode) return;
    triggerTextDownload(downloadFilename, activeCode, downloadMime);
    pushToast({ title: `Downloaded ${displayPath}`, tone: "success" });
  };

  return (
    <Card className="c-cicd-card">
      <div className="c-stack">
        <div className="c-stack-xs">
          <div className="c-row">
            <GitBranch size={17} aria-hidden="true" />
            <h2 className="c-section-title">1-Click CI/CD Auto-Push (GitHub Actions &amp; Gradle)</h2>
          </div>
          <p className="c-subtle">
            Push new Android builds straight from CI to automatically upload your release APK and queue real-device QA.
          </p>
        </div>

        {/* Concise 2-step setup hint */}
        <ol className="c-cicd-steps" aria-label="CI/CD setup steps">
          <li className="c-cicd-step">
            <span className="c-cicd-step-num" aria-hidden="true">
              1
            </span>
            <span>
              Add <code className="c-mono">GOOTESTER_API_KEY</code> in GitHub Secrets
            </span>
          </li>
          <li className="c-cicd-step">
            <span className="c-cicd-step-num" aria-hidden="true">
              2
            </span>
            <span>Push commit → auto-uploads APK &amp; queues real-device QA</span>
          </li>
        </ol>

        {apps.length === 0 ? (
          <div className="c-card c-card-subtle c-card-tight c-row-between">
            <p className="c-muted">Connect an Android app first to generate a ready-to-commit workflow file.</p>
            <ButtonLink to="/app/start" size="sm" variant="secondary">
              Connect an app
            </ButtonLink>
          </div>
        ) : (
          <div className="c-stack-sm">
            <FormField label="Select app for CI/CD workflow">
              {(fp) => (
                <select
                  {...fp}
                  className="c-select"
                  value={selectedCampaignId}
                  onChange={(e) => setSelectedCampaignId(e.target.value)}
                >
                  {apps.map((a) => (
                    <option key={a.campaign_id} value={a.campaign_id}>
                      {a.name} ({a.package_id})
                    </option>
                  ))}
                </select>
              )}
            </FormField>

            <div className="c-tabs" role="tablist" aria-label="CI/CD configuration files">
              <button
                type="button"
                role="tab"
                aria-selected={isGithubTab}
                className="c-tab"
                onClick={() => setActiveFileTab("github_actions")}
              >
                GitHub Actions YAML
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={!isGithubTab}
                className="c-tab"
                onClick={() => setActiveFileTab("gradle")}
              >
                Gradle Task
              </button>
            </div>

            {bundleQuery.isLoading ? (
              <Skeleton variant="card" />
            ) : bundleQuery.isError ? (
              <Alert tone="warning" title="CI/CD template unavailable">
                <div className="c-stack-xs">
                  <span>
                    {bundleQuery.error instanceof ConsoleApiError
                      ? bundleQuery.error.message
                      : "Could not load the CI/CD configuration for this app."}
                  </span>
                  <div>
                    <Button size="sm" variant="secondary" onClick={() => void bundleQuery.refetch()}>
                      Retry
                    </Button>
                  </div>
                </div>
              </Alert>
            ) : activeCode ? (
              <div className="c-stack-xs">
                <div className="c-cicd-toolbar">
                  <code className="c-cicd-filename">{displayPath}</code>
                  <div className="c-row">
                    <Button size="sm" variant="secondary" onClick={() => void handleCopy()}>
                      {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
                      {copied ? "Copied" : "Copy"}
                    </Button>
                    <Button size="sm" variant="secondary" onClick={handleDownload}>
                      <Download size={14} aria-hidden="true" />
                      Download {displayPath}
                    </Button>
                  </div>
                </div>
                <pre className="c-code-block">{activeCode}</pre>
              </div>
            ) : (
              <p className="c-muted">No configuration template returned for this app yet.</p>
            )}
          </div>
        )}
      </div>
    </Card>
  );
};
