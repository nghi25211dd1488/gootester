import React, { useState } from "react";
import { ArrowRight, Check, Copy, Terminal } from "lucide-react";
import { Card, PublicLayout, SafeLink } from "../../components";
import { LANDING_STUDIO_ASSETS } from "../../assets";
import { useAuth } from "../../hooks/useAuth";
import "../../styles/site.css";

const GHA_YAML_SNIPPET = `name: Android Closed Testing Release & GOOtester Sync

on:
  push:
    tags:
      - "v*"

jobs:
  release-closed-track:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-java@v4
        with:
          distribution: temurin
          java-version: "21"

      - name: Build Signed Release Android App Bundle (.aab)
        run: ./gradlew :app:bundleRelease --no-daemon

      - name: Sync Release Lineage & SHA-256 Provenance with GOOtester
        uses: nghi25211dd1488/gootester-ci-release-action@v1
        with:
          api-token: \${{ secrets.GOOTESTER_CI_TOKEN }}
          app-package: com.example.myapp
          version-code: "2"
          version-name: "1.0.1"
          aab-path: app/build/outputs/bundle/release/app-release.aab
          release-notes: "Resolved closed tester UI inset & stability feedback."`;

const BADGE_MARKDOWN_SNIPPET = `[![Google Play Closed Testing](https://gootester.com/badge/closed-testing.svg)](https://gootester.com)`;

export const IntegrationsHubPage: React.FC = () => {
  const { isAuthenticated, isVerified } = useAuth();
  const startHref = isAuthenticated && isVerified ? "/app/integrations" : "/register?plan=standard";
  const [copied, setCopied] = useState(false);
  const [copiedBadge, setCopiedBadge] = useState(false);

  const handleCopy = async () => {
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(GHA_YAML_SNIPPET);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }
    } catch {
      // Clipboard unavailable
    }
  };

  const handleCopyBadge = async () => {
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(BADGE_MARKDOWN_SNIPPET);
        setCopiedBadge(true);
        setTimeout(() => setCopiedBadge(false), 2000);
      }
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <PublicLayout currentPath="/integrations">
      <section className="gt-public-hero" aria-labelledby="integrations-hub-heading">
        <div className="gt-container-public gt-stack-lg">
          <div className="gt-vibe-showcase">
            <div className="gt-stack-md">
              <span className="gt-hero-eyebrow gt-m-0">
                <Terminal size={15} aria-hidden="true" />
                <span>Open-Source Node 20 GitHub Action · Scoped CI Bridge (/api/v1/ci/release)</span>
              </span>
              <h1 id="integrations-hub-heading" className="gt-hero-h1 gt-m-0">
                Android Closed Testing{" "}
                <span className="gt-hero-highlight">CI/CD &amp; GitHub Action</span>
              </h1>
              <p className="gt-hero-sub gt-m-0">
                Automate multi-release <span className="gt-mono">versionCode</span> lineage, deterministic <span className="gt-mono">.aab</span> SHA-256 provenance, and 14-day closed testing status summaries directly from GitHub Actions, Fastlane, or EAS Build — without ever sharing Google Play Console credentials.
              </p>
              <div className="gt-row">
                <a
                  href="https://github.com/nghi25211dd1488/gootester-ci-release-action"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="gt-cta-link gt-cta-primary"
                >
                  <span>View Open-Source Action on GitHub (@v1)</span>
                  <ArrowRight size={16} aria-hidden="true" />
                </a>
                <SafeLink to={startHref} className="gt-cta-link gt-cta-secondary">
                  <span>Generate Scoped CI Key</span>
                </SafeLink>
              </div>
            </div>
            <div>
              <img
                src={LANDING_STUDIO_ASSETS.hubCicdIntegrations3d.src}
                alt={LANDING_STUDIO_ASSETS.hubCicdIntegrations3d.alt}
                width={LANDING_STUDIO_ASSETS.hubCicdIntegrations3d.width}
                height={LANDING_STUDIO_ASSETS.hubCicdIntegrations3d.height}
                loading="eager"
                fetchPriority="high"
                decoding="async"
                className="gt-vibe-img"
              />
            </div>
          </div>

          <div className="gt-grid-3">
            <Card title="1. Multi-Release Evidence Lineage">
              <p className="gt-small gt-muted gt-m-0">
                Shipping 2–3 incremental <span className="gt-mono">.aab</span> builds during your 14-day closed test proves active bug resolution when answering Google Play&apos;s 3 Production Access questions — without resetting existing tester opt-ins.
              </p>
            </Card>
            <Card title="2. Deterministic SHA-256 Provenance">
              <p className="gt-small gt-muted gt-m-0">
                Computes the exact 64-character hex <span className="gt-mono">SHA-256</span> digest of your signed <span className="gt-mono">app-release.aab</span> locally on your GitHub runner and binds it to your campaign release record.
              </p>
            </Card>
            <Card title="3. Scoped Zero-Secret Tokens">
              <p className="gt-small gt-muted gt-m-0">
                Uses revocable <span className="gt-mono">ci:release</span> and <span className="gt-mono">ci:read</span> tokens issued in <span className="gt-mono">dashboard.gootester.com</span>. Your Google Play service account JSON and upload keystore stay strictly inside your own repo secrets.
              </p>
            </Card>
          </div>

          <div className="gt-blog-code-card">
            <div className="gt-row-between gt-blog-code-header">
              <span className="gt-small gt-mono">.github/workflows/closed-testing-sync.yml</span>
              <button type="button" className="gt-btn gt-btn--ghost gt-btn--sm" onClick={handleCopy}>
                {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
                <span>{copied ? "Copied YAML" : "Copy workflow"}</span>
              </button>
            </div>
            <pre className="gt-code-pre">
              <code>{GHA_YAML_SNIPPET}</code>
            </pre>
          </div>

          <Card
            title="REST API Endpoints for Fastlane, GitLab CI, Bitrise & Codemagic"
            subtitle="Zero-dependency HTTP JSON endpoints available on every GOOtester campaign:"
          >
            <div className="gt-grid-2">
              <div className="gt-stack-xs">
                <strong className="gt-mono gt-small">POST https://gootester.com/api/v1/ci/release</strong>
                <p className="gt-small gt-muted gt-m-0">
                  Requires <span className="gt-mono">Authorization: Bearer gt_live_...</span> (<span className="gt-mono">ci:release</span> scope) and <span className="gt-mono">Idempotency-Key</span>. Records <span className="gt-mono">app_package</span>, <span className="gt-mono">version_code</span>, <span className="gt-mono">version_name</span>, <span className="gt-mono">aab_sha256</span>, and <span className="gt-mono">release_notes</span>.
                </p>
              </div>
              <div className="gt-stack-xs">
                <strong className="gt-mono gt-small">GET https://gootester.com/api/v1/ci/status?app_package=...</strong>
                <p className="gt-small gt-muted gt-m-0">
                  Requires <span className="gt-mono">ci:read</span> scope. Returns current observed human tester opt-ins, GOOtester service clock days (distinct from Google Play Console&apos;s counter), and separate physical-device ARM64 ADB QA status.
                </p>
              </div>
            </div>
          </Card>

          <Card
            title="Embeddable GitHub README Badge & OpenAPI 3.1.0 Spec"
            subtitle="Add a zero-tracking SVG closed testing badge to your Android repository README or import our OpenAPI 3.1.0 schema into AI agents & MCP tools:"
          >
            <div className="gt-stack-md">
              <div className="gt-row">
                <img
                  src="/badge/closed-testing.svg"
                  alt="Google Play Closed Testing — 12+ Testers · 14 Days"
                  width={268}
                  height={20}
                  loading="lazy"
                />
                <a href="/openapi.json" className="gt-cta-link gt-cta-secondary">
                  <span>OpenAPI 3.1.0 (/openapi.json)</span>
                </a>
              </div>
              <div className="gt-blog-code-card">
                <div className="gt-row-between gt-blog-code-header">
                  <span className="gt-small gt-mono">README.md</span>
                  <button type="button" className="gt-btn gt-btn--ghost gt-btn--sm" onClick={handleCopyBadge}>
                    {copiedBadge ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
                    <span>{copiedBadge ? "Copied Badge" : "Copy Markdown"}</span>
                  </button>
                </div>
                <pre className="gt-code-pre">
                  <code>{BADGE_MARKDOWN_SNIPPET}</code>
                </pre>
              </div>
            </div>
          </Card>
        </div>
      </section>
    </PublicLayout>
  );
};
