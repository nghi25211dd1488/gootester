import React, { useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Calculator,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Code2,
  ExternalLink,
  Globe,
  Layers,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Wrench
} from "lucide-react";
import {
  AlertBanner,
  Card,
  PublicLayout,
  SafeInlineText,
  Skeleton,
  StatusChip
} from "../../components";
import { SEO_COUNTS } from "virtual:seo-counts";
import { CANONICAL_GOOGLE_GROUP } from "../../../../src/lib/seo_titles.js";
import { BLOG_CLUSTER_PNG_COVERS, LANDING_STUDIO_ASSETS } from "../../assets";
import {
  BRAND_COPY,
  FAQ_ITEMS,
  HOW_IT_WORKS_STEPS,
  TIER_DESCRIPTIONS
} from "../../content/copy";
import {
  formatMoneyMinor,
  formatTimestampUtc,
  OFFICIAL_GOOGLE_CLOSED_TESTING_URL
} from "../../design/tokens";
import { extractPricingTiers, usePublicSummary } from "../../hooks/usePublicSummary";
import { useAuth } from "../../hooks/useAuth";
import "../../styles/site.css";

type AccountTypeChoice = "personal_post_2023" | "organization_duns" | "personal_legacy";
type LaunchGoalChoice = "first_launch" | "rejection_recovery" | "vibe_multi_release";

const FRAMEWORK_STACK_LINKS = [
  { slug: "flutter", label: "Flutter & Impeller" },
  { slug: "expo-react-native", label: "Expo & EAS Build" },
  { slug: "react-native-cli", label: "React Native CLI" },
  { slug: "kotlin-jetpack-compose", label: "Kotlin & Jetpack Compose" },
  { slug: "kotlin-multiplatform", label: "Kotlin Multiplatform (KMP)" },
  { slug: "capacitor-ionic", label: "Capacitor & Ionic" },
  { slug: "google-ai-studio", label: "Google AI Studio" },
  { slug: "cursor-lovable-bolt", label: "Cursor · Lovable · Bolt" },
  { slug: "unity", label: "Unity (IL2CPP)" },
  { slug: "godot", label: "Godot 4" },
  { slug: "dotnet-maui", label: ".NET MAUI" },
  { slug: "tauri-pwa-twa", label: "Tauri 2 & TWA" }
] as const;

const FREE_TOOL_CARDS = [
  {
    slug: "closed-testing-timeline-calculator",
    badge: "Calculator",
    title: "14-Day Closed Testing Timeline & Dropout Buffer Calculator",
    summary: "Model exact completion dates, binomial tester dropout risk, and Day-5 / Day-10 AAB release milestones."
  },
  {
    slug: "do-i-need-12-testers-checker",
    badge: "Policy Check",
    title: "Do I Need 12 Testers? Account Eligibility Checker",
    summary: "Verify whether your Personal vs. D-U-N-S Organization Google Play account requires the 14-day closed test."
  },
  {
    slug: "play-testing-link-validator",
    badge: "Diagnostic",
    title: "Play Console Opt-In URL & Package ID Validator",
    summary: "Validate testing URL syntax, reserved namespaces, and why incognito browsers return HTTP 404."
  },
  {
    slug: "production-access-questionnaire-builder",
    badge: "Draft Builder",
    title: "Production Access 3-Question Evidence Builder",
    summary: "Structure verifiable engineering answers for Google Play's mandatory Production Access readiness form."
  },
  {
    slug: "release-notes-changelog-generator",
    badge: "Formatter",
    title: "Play Console Release Notes (<en-US> 500-Char) Generator",
    summary: "Format multi-locale Play Console release tags under the strict 500-character per-language limit."
  },
  {
    slug: "android-15-16kb-bundle-auditor",
    badge: "API 35/36 Audit",
    title: "Android 15/16 16 KB Memory Page Size Bundle Auditor",
    summary: "Inspect llvm-readelf LOAD alignments locally to catch 4 KB native .so blockers before uploading."
  }
] as const;

const TOP_ERROR_DIAGNOSTICS = [
  {
    slug: "item-not-found-testing-url",
    code: "HTTP 404 / Item not found",
    title: "Fix Closed Testing Opt-In URL 'Item Not Found' Error",
    surface: "Play Store Opt-In"
  },
  {
    slug: "google-sign-in-api-exception-10",
    code: "ApiException: 10 (DEVELOPER_ERROR)",
    title: "Fix Google Sign-In & Firebase Auth SHA-1 Mismatch",
    surface: "Play App Signing"
  },
  {
    slug: "production-access-more-testing-required",
    code: "More testing required",
    title: "Recover From Google Play Production Access Rejection",
    surface: "Production Review"
  },
  {
    slug: "16kb-memory-page-size-not-supported",
    code: "16 KB memory page sizes",
    title: "Fix NDK r28 & AGP 8.5.1+ Native .so Alignment Blocker",
    surface: "App Bundle Explorer"
  },
  {
    slug: "app-not-available-for-this-account",
    code: "App not available",
    title: "Fix Google Group Sync & Device Account Mismatch",
    surface: "Closed Track Access"
  },
  {
    slug: "data-safety-policy-non-compliant",
    code: "Data safety violation",
    title: "Resolve Undisclosed SDK Telemetry & AD_ID Rejections",
    surface: "App Content Policy"
  }
] as const;

const TOPIC_SILO_LINKS = [
  { id: "policy-compliance", label: "Play Policy & 12-Tester Rule" },
  { id: "play-console-troubleshooting", label: "Opt-In 404 & SHA-1 Debugging" },
  { id: "rejection-recovery", label: "Rejection Recovery Playbooks" },
  { id: "frameworks-vibe-coding", label: "Flutter, Expo & Vibe Coding" },
  { id: "android-vitals-qa", label: "Android Vitals & 16 KB QA" },
  { id: "strategy-comparisons", label: "Testing Models & CI/CD Strategy" }
] as const;

export const LandingPage: React.FC = () => {
  const { isAuthenticated, isVerified } = useAuth();
  const summaryQuery = usePublicSummary();
  const tiers = extractPricingTiers(summaryQuery.data);
  const [openFaqId, setOpenFaqId] = useState<string | null>(FAQ_ITEMS[0]?.id ?? null);
  const [accountChoice, setAccountChoice] = useState<AccountTypeChoice>("personal_post_2023");
  const [goalChoice, setGoalChoice] = useState<LaunchGoalChoice>("first_launch");

  const primaryHref = isAuthenticated && isVerified ? "/app" : "/register?plan=standard";
  const primaryLabel = isAuthenticated && isVerified ? BRAND_COPY.heroSignedInCta : BRAND_COPY.heroPrimaryCta;

  const advisorResult = (() => {
    if (accountChoice === "organization_duns") {
      return {
        mandatoryLabel: "Exempt from mandatory 12-tester gate (D-U-N-S Organization)",
        tone: "info" as const,
        recommendation:
          "Verified Organization accounts can publish to Production without the mandatory 14-day personal gate, though running a Standard ($12 one-time) closed test with real human testers + physical ARM64 ADB QA catches crashes and SHA-1 bugs before public ratings.",
        suggestedPlan: "standard",
        suggestedLabel: "Optional pre-launch QA ($12 Standard)"
      };
    }
    if (accountChoice === "personal_legacy") {
      return {
        mandatoryLabel: "Usually exempt (Personal account created before Nov 13, 2023)",
        tone: "info" as const,
        recommendation:
          "Legacy personal accounts in good standing normally bypass the 12-tester lock. Verify inside Play Console -> Dashboard; if unlocked, you only need Closed Testing when validating risky SDK or API 35/36 upgrades.",
        suggestedPlan: "basic",
        suggestedLabel: "Verify in Console or run Basic ($6 one-time)"
      };
    }
    if (goalChoice === "rejection_recovery") {
      return {
        mandatoryLabel: "Mandatory fresh 14-day Closed Testing cycle + iterative releases",
        tone: "warning" as const,
        recommendation:
          "After a 'More testing required' rejection, avoid bare-minimum 12-tester runs. Recruiting 25 consented human testers across a 21-day + 3-day buffer window (Premium, $20 one-time) while shipping 2–3 versionCode updates builds strong release lineage.",
        suggestedPlan: "premium",
        suggestedLabel: "Start Rejection Recovery ($20 Premium)"
      };
    }
    if (goalChoice === "vibe_multi_release") {
      return {
        mandatoryLabel: "Mandatory 12+ testers for 14 consecutive days (High-Iteration Stack)",
        tone: "lime" as const,
        recommendation:
          "AI Studio, Capacitor, Expo, and Flutter builds benefit from 15 consented human testers + 2 buffer days AND separate physical-device ARM64 ADB QA (Standard, $12 one-time) to catch edge-to-edge insets, R8, and 16 KB issues early.",
        suggestedPlan: "standard",
        suggestedLabel: "Recommended: Standard ($12 one-time)"
      };
    }
    return {
      mandatoryLabel: "Mandatory: 12+ opted-in testers for 14 consecutive days",
      tone: "success" as const,
      recommendation:
        "Every new app on a post-November 2023 personal account must maintain >=12 opted-in testers for 14 uninterrupted days on a Closed Testing track. Standard ($12 one-time, 15 testers + 2 buffer days) protects your clock if 1–3 participants drop out.",
      suggestedPlan: "standard",
      suggestedLabel: "Start with Dropout Buffer ($12 Standard)"
    };
  })();

  const advisorCtaHref =
    isAuthenticated && isVerified
      ? `/app/plans?tier=${advisorResult.suggestedPlan}&start=1`
      : `/register?plan=${advisorResult.suggestedPlan}&next=${encodeURIComponent(`/app/plans?tier=${advisorResult.suggestedPlan}&start=1`)}`;

  return (
    <PublicLayout currentPath="/">
      {/* 1. HERO SECTION — Keyword-Rich H1 + Studio 3D PNG Showcase */}
      <section className="gt-public-hero" aria-labelledby="landing-hero-heading">
        <div className="gt-container-public gt-hero-grid">
          <div>
            <p className="gt-hero-eyebrow">
              <Sparkles size={15} aria-hidden="true" />
              <span>{BRAND_COPY.tagline}</span>
            </p>
            <h1 id="landing-hero-heading" className="gt-hero-h1">
              Google Play Closed Testing (12 Testers for 14 Days) —{" "}
              <span className="gt-hero-highlight">
                {BRAND_COPY.heroHeadlineLine1} {BRAND_COPY.heroHeadlineLine2}
              </span>
            </h1>
            <p className="gt-hero-sub">
              Coordinate <strong>12 to 25 real consented human testers</strong> via Google Groups (<span className="gt-mono">{CANONICAL_GOOGLE_GROUP}</span>), run separate <strong>physical-device ARM64 ADB diagnostics</strong>, and compile an evidence-backed <strong>Google Play Production Access</strong> submission — for a one-time per-app fee.
            </p>

            <ul className="gt-pill-list" aria-label="Core service highlights">
              <li className="gt-pill-item">
                <CheckCircle2 size={16} className="gt-pill-icon" aria-hidden="true" />
                <span>12–25 real consented human testers</span>
              </li>
              <li className="gt-pill-item">
                <CheckCircle2 size={16} className="gt-pill-icon" aria-hidden="true" />
                <span>Clock starts only after setup verification</span>
              </li>
              <li className="gt-pill-item">
                <CheckCircle2 size={16} className="gt-pill-icon" aria-hidden="true" />
                <span>One-time per app ($6–$20 · zero subscriptions)</span>
              </li>
              <li className="gt-pill-item">
                <CheckCircle2 size={16} className="gt-pill-icon" aria-hidden="true" />
                <span>Zero Play Console passwords shared</span>
              </li>
            </ul>

            <div className="gt-row">
              <Link to={primaryHref} className="gt-cta-link gt-cta-primary">
                <span>{primaryLabel}</span>
                <ArrowRight size={17} aria-hidden="true" />
              </Link>
              <Link to="/tools/closed-testing-timeline-calculator" className="gt-cta-link gt-cta-secondary">
                <Calculator size={16} aria-hidden="true" />
                <span>14-Day Timeline Calculator</span>
              </Link>
              <a href="#pricing" className="gt-cta-link gt-cta-secondary">
                <span>View one-time pricing</span>
              </a>
            </div>

            <p className="gt-small gt-muted gt-mt-md">
              {BRAND_COPY.googlePolicyCheckedNote}{" "}
              <a
                href={OFFICIAL_GOOGLE_CLOSED_TESTING_URL}
                target="_blank"
                rel="noopener noreferrer"
              >
                {BRAND_COPY.googlePolicyReferenceLabel}
                <ExternalLink size={12} className="gt-inline-icon" aria-hidden="true" />
              </a>
            </p>
          </div>

          {/* RIGHT ILLUSTRATIVE WORKFLOW PREVIEW WITH STUDIO PNG */}
          <aside className="gt-hero-preview-shell" aria-label="Illustrative workflow preview">
            <div className="gt-row-between">
              <span className="gt-preview-badge">
                <Smartphone size={13} aria-hidden="true" />
                <span>{BRAND_COPY.illustrativeBadge}</span>
              </span>
              <span className="gt-small gt-muted">Play Closed Track · API 35/36</span>
            </div>

            <div className="gt-hero-phone-frame">
              <div className="gt-hero-phone-notch" aria-hidden="true" />
              <img
                src={LANDING_STUDIO_ASSETS.heroClosedTestingConsole.src}
                width={LANDING_STUDIO_ASSETS.heroClosedTestingConsole.width}
                height={LANDING_STUDIO_ASSETS.heroClosedTestingConsole.height}
                alt={LANDING_STUDIO_ASSETS.heroClosedTestingConsole.alt}
                className="gt-hero-illustration"
                loading="eager"
                fetchPriority="high"
                decoding="async"
              />
              <div className="gt-row-between gt-mt-sm">
                <div>
                  <strong className="gt-card-title">Sample Indie App</strong>
                  <div className="gt-small gt-mono gt-muted">com.indiedev.sampleapp</div>
                </div>
                <StatusChip status="recruiting" label="Workflow sample" tone="info" />
              </div>

              <ul className="gt-checklist-sample">
                <li>
                  <span>1. Package ID imported from Gradle / Expo / Flutter</span>
                  <StatusChip status="complete" label="Step 1" tone="success" />
                </li>
                <li>
                  <span>2. One-time Dodo payment verified server-side</span>
                  <StatusChip status="paid_verified" label="Step 2" tone="success" />
                </li>
                <li>
                  <span>3. Google Group ({CANONICAL_GOOGLE_GROUP}) verified</span>
                  <StatusChip status="attested" label="Step 3" tone="info" />
                </li>
                <li>
                  <span>4. Human opt-ins &amp; physical ADB QA separated</span>
                  <StatusChip status="ongoing" label="Step 4" tone="lime" />
                </li>
              </ul>
            </div>

            <p className="gt-small gt-muted gt-mt-sm gt-mb-0">
              {BRAND_COPY.illustrativeCaption}
            </p>
          </aside>
        </div>
      </section>

      {/* 2. DARK CHARCOAL CONTRAST BAND — Verifiable Policy & Architecture Facts */}
      <section className="gt-mandate-band" aria-label="Google Play closed testing policy and service architecture facts">
        <div className="gt-container-public">
          <div className="gt-mandate-grid">
            <div className="gt-mandate-item">
              <span className="gt-mandate-metric">12 → 25</span>
              <span className="gt-mandate-label">Consented Human Testers</span>
              <p className="gt-mandate-detail">
                Meets Google Play&apos;s 12-tester minimum (updated from 20) with 15-seat and 25-seat dropout buffers.
              </p>
            </div>
            <div className="gt-mandate-item">
              <span className="gt-mandate-metric">14 – 24d</span>
              <span className="gt-mandate-label">Honest Continuity Window</span>
              <p className="gt-mandate-detail">
                GOOtester&apos;s clock never starts at checkout — only after Play Console Google Group setup is verified.
              </p>
            </div>
            <div className="gt-mandate-item">
              <span className="gt-mandate-metric">ARM64</span>
              <span className="gt-mandate-label">Separate Physical ADB QA</span>
              <p className="gt-mandate-detail">
                Real hardware RAM PSS, 60fps UI jank, and crash/ANR checks tracked separately — never counted as humans.
              </p>
            </div>
            <div className="gt-mandate-item">
              <span className="gt-mandate-metric">0 Secrets</span>
              <span className="gt-mandate-label">Zero Console Credentials</span>
              <p className="gt-mandate-detail">
                Keep 100% ownership of your Play Console login, 2FA, and keystore via native Google Groups access.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 3. STUDIO PNG FEATURE BENTO GRID — Anti-Monotony Visual Product Architecture */}
      <section className="gt-public-section" aria-labelledby="value-pillars-heading">
        <div className="gt-container-public gt-stack-lg">
          <div className="gt-section-header">
            <h2 id="value-pillars-heading" className="gt-section-title">
              Engineered for Google Play&apos;s 12-Tester Mandate &amp; Real Android Release QA
            </h2>
            <p className="gt-muted">
              Why solo Android developers, indie studios, and vibe coders choose structured human testing + isolated hardware telemetry over fragile test-for-test swaps or risky bot farms.
            </p>
          </div>

          <div className="gt-grid-3">
            <article className="gt-bento-card">
              <div className="gt-bento-media">
                <img
                  src={LANDING_STUDIO_ASSETS.pillarHumanTesters.src}
                  width={LANDING_STUDIO_ASSETS.pillarHumanTesters.width}
                  height={LANDING_STUDIO_ASSETS.pillarHumanTesters.height}
                  alt={LANDING_STUDIO_ASSETS.pillarHumanTesters.alt}
                  loading="lazy"
                  decoding="async"
                  className="gt-bento-img"
                />
              </div>
              <div className="gt-bento-body">
                <span className="gt-preview-badge">Human Opt-In Continuity</span>
                <h3 className="gt-card-title">12–25 Real Consented Testers with Dropout Margin</h3>
                <p className="gt-small gt-muted gt-m-0">
                  Recruiting exactly 12 testers leaves zero margin: a single uninstall on Day 11 resets Google Play&apos;s 14-consecutive-day counter to zero. Standard (15 testers + 2 buffer days) and Premium (25 testers + 3 buffer days) absorb natural churn safely.
                </p>
                <Link to="/google-play-12-testers" className="gt-small">
                  Explore 12-tester continuity architecture →
                </Link>
              </div>
            </article>

            <article className="gt-bento-card">
              <div className="gt-bento-media">
                <img
                  src={LANDING_STUDIO_ASSETS.pillarPhysicalAdbQa.src}
                  width={LANDING_STUDIO_ASSETS.pillarPhysicalAdbQa.width}
                  height={LANDING_STUDIO_ASSETS.pillarPhysicalAdbQa.height}
                  alt={LANDING_STUDIO_ASSETS.pillarPhysicalAdbQa.alt}
                  loading="lazy"
                  decoding="async"
                  className="gt-bento-img"
                />
              </div>
              <div className="gt-bento-body">
                <span className="gt-preview-badge">Isolated ARM64 Telemetry</span>
                <h3 className="gt-card-title">Physical-Device Android ADB Diagnostics</h3>
                <p className="gt-small gt-muted gt-m-0">
                  Included in Standard and Premium plans: real ARM64 hardware runs measure <span className="gt-mono">dumpsys meminfo</span> RAM PSS, <span className="gt-mono">gfxinfo</span> frame jank ratios, and fatal <span className="gt-mono">logcat</span> crashes in a dedicated QA ledger — never conflated with human opt-ins.
                </p>
                <Link to="/physical-device-android-qa" className="gt-small">
                  See physical-device ADB QA metrics →
                </Link>
              </div>
            </article>

            <article className="gt-bento-card">
              <div className="gt-bento-media">
                <img
                  src={LANDING_STUDIO_ASSETS.pillarProductionKit.src}
                  width={LANDING_STUDIO_ASSETS.pillarProductionKit.width}
                  height={LANDING_STUDIO_ASSETS.pillarProductionKit.height}
                  alt={LANDING_STUDIO_ASSETS.pillarProductionKit.alt}
                  loading="lazy"
                  decoding="async"
                  className="gt-bento-img"
                />
              </div>
              <div className="gt-bento-body">
                <span className="gt-preview-badge">Production Access Readiness</span>
                <h3 className="gt-card-title">Multi-Release Lineage &amp; 3-Question Evidence Kit</h3>
                <p className="gt-small gt-muted gt-m-0">
                  Google Play reviewers look for active bug fixing across <span className="gt-mono">versionCode</span> updates, not passive waiting. Track attributable tester feedback across releases, sync builds via CI (<span className="gt-mono">/api/v1/ci/release</span>), and export structured Production Access drafts.
                </p>
                <Link to="/sample-reports" className="gt-small">
                  Inspect sample evidence blueprints →
                </Link>
              </div>
            </article>
          </div>
        </div>
      </section>

      {/* 4. INTERACTIVE ELIGIBILITY & DROPOUT BUFFER ADVISOR */}
      <section id="eligibility-advisor" className="gt-public-section" aria-labelledby="advisor-heading">
        <div className="gt-container-public">
          <div className="gt-advisor-shell gt-stack-md">
            <div className="gt-row-between">
              <div>
                <span className="gt-preview-badge">Interactive Play Console Check</span>
                <h2 id="advisor-heading" className="gt-section-title gt-mt-sm">
                  Do you need 12 testers for 14 days — and how much buffer should you run?
                </h2>
              </div>
              <Link to="/tools/do-i-need-12-testers-checker" className="gt-cta-link gt-cta-secondary">
                <span>Open full eligibility tool</span>
              </Link>
            </div>

            <div className="gt-advisor-grid">
              <div className="gt-stack-md">
                <div className="gt-stack-xs">
                  <strong className="gt-small">1. Select your Google Play Developer account type:</strong>
                  <div className="gt-filter-bar" role="group" aria-label="Developer account type">
                    <button
                      type="button"
                      className="gt-filter-chip"
                      aria-pressed={accountChoice === "personal_post_2023"}
                      onClick={() => setAccountChoice("personal_post_2023")}
                    >
                      Personal (Created after Nov 13, 2023)
                    </button>
                    <button
                      type="button"
                      className="gt-filter-chip"
                      aria-pressed={accountChoice === "organization_duns"}
                      onClick={() => setAccountChoice("organization_duns")}
                    >
                      Organization (D-U-N-S Verified)
                    </button>
                    <button
                      type="button"
                      className="gt-filter-chip"
                      aria-pressed={accountChoice === "personal_legacy"}
                      onClick={() => setAccountChoice("personal_legacy")}
                    >
                      Personal (Pre-Nov 2023)
                    </button>
                  </div>
                </div>

                <div className="gt-stack-xs">
                  <strong className="gt-small">2. Select your current Android release scenario:</strong>
                  <div className="gt-filter-bar" role="group" aria-label="Android release scenario">
                    <button
                      type="button"
                      className="gt-filter-chip"
                      aria-pressed={goalChoice === "first_launch"}
                      onClick={() => setGoalChoice("first_launch")}
                    >
                      First Closed Testing Launch
                    </button>
                    <button
                      type="button"
                      className="gt-filter-chip"
                      aria-pressed={goalChoice === "vibe_multi_release"}
                      onClick={() => setGoalChoice("vibe_multi_release")}
                    >
                      Flutter / Expo / AI Studio App
                    </button>
                    <button
                      type="button"
                      className="gt-filter-chip"
                      aria-pressed={goalChoice === "rejection_recovery"}
                      onClick={() => setGoalChoice("rejection_recovery")}
                    >
                      Recovering From Rejection
                    </button>
                  </div>
                </div>
              </div>

              <div className="gt-advisor-result-box gt-stack-sm" aria-live="polite">
                <StatusChip status="advisor" label={advisorResult.mandatoryLabel} tone={advisorResult.tone} />
                <p className="gt-small gt-m-0">{advisorResult.recommendation}</p>
                <div className="gt-row">
                  <Link to={advisorCtaHref} className="gt-cta-link gt-cta-primary">
                    <span>{advisorResult.suggestedLabel}</span>
                    <ArrowRight size={16} aria-hidden="true" />
                  </Link>
                  <Link to="/methodology" className="gt-small">
                    Read verification methodology
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 5. OBJECTIVE TESTING MODEL COMPARISON MATRIX (High-Signal SEO/GEO Table) */}
      <section id="comparison-matrix" className="gt-public-section" aria-labelledby="comparison-matrix-heading">
        <div className="gt-container-public gt-stack-md">
          <div className="gt-row-between gt-section-header">
            <div>
              <h2 id="comparison-matrix-heading" className="gt-section-title">
                Managed Consented Human Testing vs. Common Alternatives
              </h2>
              <p className="gt-muted">
                Objective engineering trade-offs across the four ways indie developers approach Google Play&apos;s 12-tester / 14-day closed testing requirement.
              </p>
            </div>
            <Link to="/compare" className="gt-cta-link gt-cta-secondary">
              <span>All {SEO_COUNTS.compareCount} model comparisons</span>
            </Link>
          </div>

          <div className="gt-table-region">
            <table className="gt-table">
              <caption className="gt-blog-table-caption">
                2026 Google Play Closed Testing Fulfillment Models — Continuity, Security &amp; Evidence Comparison
              </caption>
              <thead>
                <tr>
                  <th scope="col">Evaluation Dimension</th>
                  <th scope="col">GOOtester ($6–$20 One-Time)</th>
                  <th scope="col">Test-for-Test Exchange Apps</th>
                  <th scope="col">Bot / Emulator Farms</th>
                  <th scope="col">DIY Friends &amp; Reddit</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td><strong>14-Day Opt-In Continuity</strong></td>
                  <td><strong>12, 15, or 25 consented humans + up to 3 buffer days</strong></td>
                  <td>High Day 4–9 uninstall churn once reciprocity credits clear</td>
                  <td>Synthetic accounts frequently purged mid-window</td>
                  <td>1 friend uninstalling on Day 11 resets counter to Day 0</td>
                </tr>
                <tr>
                  <td><strong>Play Integrity &amp; Account Safety</strong></td>
                  <td><strong>Real human Google accounts via Google Groups; zero password sharing</strong></td>
                  <td>Mixed real devices, often 10-second superficial launches</td>
                  <td>High risk: rooted emulators &amp; scripted ADB spoofers</td>
                  <td>Safe accounts, but slow opt-in coordination across time zones</td>
                </tr>
                <tr>
                  <td><strong>Physical-Device ARM64 ADB QA</strong></td>
                  <td><strong>Included on Standard/Premium (tracked strictly separately)</strong></td>
                  <td>None</td>
                  <td>Conflated dishonestly as &ldquo;human testers&rdquo;</td>
                  <td>Manual local testing on 1 personal handset only</td>
                </tr>
                <tr>
                  <td><strong>Production Access Evidence Kit</strong></td>
                  <td><strong>Version-bound feedback + 3-question report draft + SHA-256 manifest</strong></td>
                  <td>Generic one-word comments (&ldquo;nice app&rdquo;)</td>
                  <td>Fabricated or empty logs</td>
                  <td>Must manually compile spreadsheets and changelogs</td>
                </tr>
                <tr>
                  <td><strong>Developer Time Investment</strong></td>
                  <td><strong>~15 minutes Play Console Google Group setup + coding fixes</strong></td>
                  <td>8–15 hours testing 15–30 strangers&apos; apps daily</td>
                  <td>High rework cost if rejected or flagged</td>
                  <td>6–12 hours chasing opt-in screenshots &amp; country locks</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* 6. HOW IT WORKS + VIBE-CODING & 12-FRAMEWORK STACK SHOWCASE */}
      <section id="how-it-works" className="gt-public-section" aria-labelledby="how-it-works-heading">
        <div className="gt-container-public gt-stack-lg">
          <div className="gt-row-between gt-section-header">
            <div>
              <h2 id="how-it-works-heading" className="gt-section-title">
                How Google Play Closed Testing works with GOOtester
              </h2>
              <p className="gt-muted">
                Six transparent steps from Android package import to submitting your Production Access application inside Google Play Console.
              </p>
            </div>
            <Link to="/how-it-works" className="gt-cta-link gt-cta-secondary">
              Full 6-step workflow guide
            </Link>
          </div>

          <div className="gt-grid-3">
            {HOW_IT_WORKS_STEPS.map((step) => (
              <Card key={step.id} title={`${step.step}. ${step.title}`}>
                <p className="gt-small gt-muted gt-m-0">{step.summary}</p>
              </Card>
            ))}
          </div>

          {/* STUDIO PNG VIBE-CODING & 12-STACK PLAYBOOK SHOWCASE */}
          <div className="gt-vibe-showcase">
            <div>
              <img
                src={LANDING_STUDIO_ASSETS.workflowVibeCodingAab.src}
                width={LANDING_STUDIO_ASSETS.workflowVibeCodingAab.width}
                height={LANDING_STUDIO_ASSETS.workflowVibeCodingAab.height}
                alt={LANDING_STUDIO_ASSETS.workflowVibeCodingAab.alt}
                loading="lazy"
                decoding="async"
                className="gt-vibe-img"
              />
            </div>
            <div className="gt-stack-md">
              <span className="gt-preview-badge">
                <Code2 size={13} aria-hidden="true" />
                <span>{SEO_COUNTS.frameworksCount} Stack-Specific Android .aab Playbooks</span>
              </span>
              <h3 className="gt-section-title">
                Built for Flutter, Expo, Kotlin Compose &amp; AI Vibe-Coded Apps
              </h3>
              <p className="gt-small gt-muted gt-m-0">
                Shipping from Google AI Studio, Cursor, Claude Code, Lovable, Flutter, Expo EAS, or Unity? Follow our stack-specific release playbooks to package a compliant <span className="gt-mono">.aab</span>, pass Android 15/16 16 KB page checks, and automate release lineage via our open-source GitHub Action (<span className="gt-mono">/api/v1/ci/release</span>).
              </p>
              <div className="gt-hub-pill-grid" aria-label="Android framework release playbooks">
                {FRAMEWORK_STACK_LINKS.map((fw) => (
                  <Link key={fw.slug} to={`/frameworks/${fw.slug}`} className="gt-hub-pill">
                    <span>{fw.label}</span>
                  </Link>
                ))}
              </div>
              <div className="gt-row">
                <Link to="/frameworks" className="gt-cta-link gt-cta-secondary">
                  <Layers size={15} aria-hidden="true" />
                  <span>Browse all {SEO_COUNTS.frameworksCount} framework playbooks</span>
                </Link>
                <Link to="/vibe-coding-android-publishing" className="gt-small">
                  Vibe-coding publishing hub →
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 7. PRICING PREVIEW (Server-derived!) */}
      <section id="pricing" className="gt-public-section" aria-labelledby="pricing-preview-heading">
        <div className="gt-container-public">
          <div className="gt-row-between gt-section-header">
            <div>
              <h2 id="pricing-preview-heading" className="gt-section-title">
                Simple one-time pricing per Android app
              </h2>
              <p className="gt-muted">
                Live USD pricing loaded directly from server configuration. Taxes are calculated transparently by Dodo Payments at checkout — zero recurring subscriptions.
              </p>
            </div>
            <Link to="/pricing" className="gt-cta-link gt-cta-secondary">
              Compare all plans
            </Link>
          </div>

          {summaryQuery.isLoading ? (
            <div className="gt-grid-3">
              <div className="gt-plan-card gt-plan-card--skeleton"><Skeleton lines={8} /></div>
              <div className="gt-plan-card gt-plan-card--skeleton"><Skeleton lines={8} /></div>
              <div className="gt-plan-card gt-plan-card--skeleton"><Skeleton lines={8} /></div>
            </div>
          ) : summaryQuery.isError || tiers.length === 0 ? (
            <AlertBanner
              tone="warning"
              title="Live pricing temporarily unavailable"
              message="We could not verify current plan pricing and availability from the server. Please refresh or contact support before starting checkout."
              action={
                <Link to="/support" className="gt-cta-link gt-cta-secondary">
                  Contact support
                </Link>
              }
            />
          ) : (
            <div className="gt-grid-3">
              {tiers.map((plan) => {
                const desc = TIER_DESCRIPTIONS[plan.tier];
                const ctaTarget =
                  isAuthenticated && isVerified
                    ? `/app/plans?tier=${plan.tier}&start=1`
                    : `/register?plan=${plan.tier}&next=${encodeURIComponent(`/app/plans?tier=${plan.tier}&start=1`)}`;
                return (
                  <article
                    key={plan.tier}
                    className={`gt-plan-card ${plan.tier === "standard" ? "gt-plan-card-selected" : ""}`}
                  >
                    <div className="gt-stack-sm">
                      <div className="gt-row-between">
                        <h3 className="gt-card-title">{plan.name}</h3>
                        <StatusChip
                          status={plan.available ? "active" : "unavailable"}
                          label={plan.available ? desc.badge : "Unavailable"}
                          tone={plan.available ? "lime" : "neutral"}
                        />
                      </div>
                      <div>
                        <span className="gt-plan-price">
                          {formatMoneyMinor(plan.amount_cents, plan.currency)}
                        </span>{" "}
                        <span className="gt-plan-unit">{plan.currency} / app · one-time</span>
                      </div>
                      <p className="gt-small gt-muted">{desc.subtitle}</p>
                      <ul className="gt-feature-list">
                        {desc
                          .highlights(plan.testers_target, plan.duration_days, plan.buffer_days)
                          .map((bullet) => (
                            <li key={bullet}>
                              <CheckCircle2 size={16} className="gt-pill-icon" aria-hidden="true" />
                              <span>{bullet}</span>
                            </li>
                          ))}
                      </ul>
                    </div>

                    <div className="gt-stack-xs">
                      {plan.available ? (
                        <div className="gt-stack-xs">
                          <Link
                            to={ctaTarget}
                            className={`gt-cta-link gt-cta-full ${
                              plan.tier === "standard" ? "gt-cta-primary" : "gt-cta-secondary"
                            }`}
                          >
                            Select {plan.name}
                          </Link>
                          {plan.availability_note ? (
                            <p className="gt-availability-helper">{plan.availability_note}</p>
                          ) : null}
                        </div>
                      ) : (
                        <div className="gt-stack-xs">
                          <Link to="/support" className="gt-cta-link gt-cta-secondary gt-cta-full">
                            Capacity unavailable · Contact support
                          </Link>
                          {plan.availability_note ? (
                            <p className="gt-small gt-muted">{plan.availability_note}</p>
                          ) : null}
                        </div>
                      )}
                      <p className="gt-small gt-muted">{desc.note}</p>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {summaryQuery.data?.as_of ? (
            <p className="gt-small gt-muted gt-mt-md">
              Pricing verified as of {formatTimestampUtc(summaryQuery.data.as_of)}.{" "}
              <Link to="/legal/refund">Retest and refund eligibility depends on the service terms.</Link>
            </p>
          ) : null}
        </div>
      </section>

      {/* 8. FREE INTERACTIVE DEVELOPER TOOLS & PLAY CONSOLE ERROR RESCUE HUB */}
      <section id="developer-tools-errors" className="gt-public-section" aria-labelledby="tools-errors-heading">
        <div className="gt-container-public gt-stack-lg">
          <div className="gt-row-between gt-section-header">
            <div>
              <h2 id="tools-errors-heading" className="gt-section-title">
                Free Play Console Tools &amp; Exact-Match Error Encyclopedia
              </h2>
              <p className="gt-muted">
                Zero-signup browser utilities and step-by-step Play Console blocker diagnostics maintained by GOOtester&apos;s Android release engineering team.
              </p>
            </div>
            <div className="gt-row">
              <Link to="/tools" className="gt-cta-link gt-cta-secondary">
                <Wrench size={15} aria-hidden="true" />
                <span>All {SEO_COUNTS.toolsCount} Free Tools</span>
              </Link>
              <Link to="/errors" className="gt-cta-link gt-cta-secondary">
                <AlertTriangle size={15} aria-hidden="true" />
                <span>All {SEO_COUNTS.errorsCount} Error Guides</span>
              </Link>
            </div>
          </div>

          <div className="gt-grid-3">
            {FREE_TOOL_CARDS.map((tool) => (
              <Link key={tool.slug} to={`/tools/${tool.slug}`} className="gt-rescue-card">
                <div className="gt-stack-xs">
                  <span className="gt-preview-badge">{tool.badge} · Free Tool</span>
                  <h3 className="gt-card-title">{tool.title}</h3>
                  <p className="gt-small gt-muted gt-m-0">{tool.summary}</p>
                </div>
                <span className="gt-small">
                  Launch interactive tool →
                </span>
              </Link>
            ))}
          </div>

          <Card
            title="Debugging an active Google Play Console blocker right now?"
            subtitle="Jump straight to forensic root-cause checks and verification commands for the 6 most common Closed Testing errors:"
          >
            <div className="gt-grid-3">
              {TOP_ERROR_DIAGNOSTICS.map((err) => (
                <Link key={err.slug} to={`/errors/${err.slug}`} className="gt-rescue-card">
                  <div className="gt-stack-xs">
                    <span className="gt-small gt-mono gt-muted">{err.code}</span>
                    <strong className="gt-card-title">{err.title}</strong>
                  </div>
                  <span className="gt-small gt-muted">{err.surface} →</span>
                </Link>
              ))}
            </div>
          </Card>
        </div>
      </section>

      {/* 9. TRUST & PROVENANCE TRANSPARENCY */}
      <section className="gt-public-section" aria-labelledby="trust-heading">
        <div className="gt-container-public">
          <Card
            title="Transparent evidence, strict provenance & clear boundaries"
            subtitle="No approval guarantees, no inflated tester counters, and no Play Console credential sharing."
          >
            <div className="gt-grid-2">
              <div className="gt-stack-xs">
                <div className="gt-row">
                  <ShieldCheck size={18} className="gt-pill-icon" aria-hidden="true" />
                  <strong>Strict human vs. hardware separation</strong>
                </div>
                <p className="gt-small gt-muted">
                  Assigned tester slots are never shown as confirmed human opt-ins. Automated physical-device ARM64 QA checks live in an isolated ledger and never count toward human tester totals.
                </p>
              </div>
              <div className="gt-stack-xs">
                <div className="gt-row">
                  <ShieldCheck size={18} className="gt-pill-icon" aria-hidden="true" />
                  <strong>Google makes the final Production Access decision</strong>
                </div>
                <p className="gt-small gt-muted">
                  GOOtester displays observed service days separately from Google Play Console&apos;s consecutive day counter. Read our full{" "}
                  <Link to="/methodology">E-E-A-T Verification Methodology</Link> and{" "}
                  <Link to="/glossary">{SEO_COUNTS.glossaryCount}-term Play Console Glossary</Link>.
                </p>
              </div>
            </div>
          </Card>
        </div>
      </section>

      {/* 10. STUDIO PNG BLOG SPOTLIGHT + 6 TOPIC SILOS + INTERNATIONAL HUBS */}
      <section id="blog-preview" className="gt-public-section" aria-labelledby="blog-preview-heading">
        <div className="gt-container-public gt-stack-lg">
          <div className="gt-row-between gt-section-header">
            <div>
              <h2 id="blog-preview-heading" className="gt-section-title">
                Google Play Closed Testing &amp; Release Engineering Library ({SEO_COUNTS.blogCount} Guides)
              </h2>
              <p className="gt-muted">
                Deep long-form blueprints across 6 engineering topic clusters — from the 12-tester policy mandate and SHA-1 debugging to rejection recovery and Android Vitals stability.
              </p>
            </div>
            <Link to="/blog" className="gt-cta-link gt-cta-secondary">
              <BookOpen size={15} aria-hidden="true" />
              <span>Explore all {SEO_COUNTS.blogCount} guides</span>
            </Link>
          </div>

          <div className="gt-hub-pill-grid" aria-label="Engineering blog topic clusters">
            {TOPIC_SILO_LINKS.map((silo) => (
              <Link key={silo.id} to={`/blog/topic/${silo.id}`} className="gt-hub-pill">
                <span>{silo.label}</span>
              </Link>
            ))}
          </div>

          <div className="gt-grid-3">
            {[
              {
                num: "01",
                slug: "google-play-12-testers-14-days-complete-guide",
                category: "Play Console Policy",
                title: "Google Play 12 Testers for 14 Days: Complete 2026 Compliance Blueprint",
                summary:
                  `How the 14-consecutive-day opt-in counter works, setting up ${CANONICAL_GOOGLE_GROUP} safely, and preparing your Production Access application.`,
                cover: BLOG_CLUSTER_PNG_COVERS["policy-compliance"]!
              },
              {
                num: "07",
                slug: "fix-google-play-closed-testing-item-not-found-404-error",
                category: "Error Troubleshooting",
                title: "How to Fix Google Play Closed Testing 'Item Not Found' & HTTP 404 Errors",
                summary:
                  "Diagnose all 7 causes of opt-in link failures: unpublished Google Group changes, Publishing Overview holds, and Closed Track country locks.",
                cover: BLOG_CLUSTER_PNG_COVERS["play-console-troubleshooting"]!
              },
              {
                num: "13",
                slug: "fix-google-play-production-access-rejected-more-testing-required",
                category: "Rejection Recovery",
                title: "Google Play Production Access Rejected ('More Testing Required'): Recovery Playbook",
                summary:
                  "Forensic recovery protocol using a 15-to-25 tester buffer, 2–3 iterative AAB releases, and evidence-backed questionnaire answers.",
                cover: BLOG_CLUSTER_PNG_COVERS["rejection-recovery"]!
              }
            ].map((post) => (
              <article key={post.slug} className="gt-bento-card">
                <Link to={`/blog/${post.slug}`} className="gt-bento-media">
                  <img
                    src={post.cover.src}
                    alt={post.cover.alt}
                    width={post.cover.width}
                    height={post.cover.height}
                    loading="lazy"
                    decoding="async"
                    className="gt-bento-img"
                  />
                </Link>
                <div className="gt-bento-body">
                  <span className="gt-preview-badge">
                    Guide #{post.num} · {post.category}
                  </span>
                  <h3 className="gt-card-title">
                    <Link to={`/blog/${post.slug}`} className="gt-blog-card-title-link">
                      {post.title}
                    </Link>
                  </h3>
                  <p className="gt-small gt-muted gt-m-0">{post.summary}</p>
                  <Link to={`/blog/${post.slug}`} className="gt-cta-link gt-cta-secondary gt-cta-full">
                    <span>Read complete guide</span>
                    <ArrowRight size={15} aria-hidden="true" />
                  </Link>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* 11. EXPANDED TECHNICAL & POLICY FAQ ACCORDION */}
      <section id="faq" className="gt-public-section" aria-labelledby="faq-preview-heading">
        <div className="gt-container-public gt-stack-lg">
          <div className="gt-row-between gt-section-header">
            <div>
              <h2 id="faq-preview-heading" className="gt-section-title">
                Frequently asked questions about Google Play Closed Testing
              </h2>
              <p className="gt-muted">
                Clear answers about the 12-tester rule, opt-in HTTP 404 behavior, honest service clocks, and Production Access preparation.
              </p>
            </div>
            <Link to="/faq" className="gt-cta-link gt-cta-secondary">
              View all FAQs
            </Link>
          </div>

          <div className="gt-faq-list">
            {FAQ_ITEMS.slice(0, 8).map((item) => {
              const isOpen = openFaqId === item.id;
              return (
                <div key={item.id} className="gt-faq-item">
                  <button
                    type="button"
                    className="gt-faq-trigger"
                    aria-expanded={isOpen}
                    aria-controls={`landing-faq-panel-${item.id}`}
                    onClick={() => setOpenFaqId(isOpen ? null : item.id)}
                  >
                    <span>{item.question}</span>
                    {isOpen ? <ChevronUp size={18} aria-hidden="true" /> : <ChevronDown size={18} aria-hidden="true" />}
                  </button>
                  {isOpen ? (
                    <div id={`landing-faq-panel-${item.id}`} className="gt-faq-panel">
                      <p><SafeInlineText text={item.answer} /></p>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>

          {/* FINAL DARK CONVERSION BANNER + GLOBAL HREFLANG HUBS */}
          <div className="gt-dark-cta-banner">
            <div className="gt-stack-sm">
              <h2 className="gt-section-title">
                Ready to start your 14-day Google Play Closed Testing campaign?
              </h2>
              <p className="gt-dark-cta-sub">
                Import your Android package ID in seconds, add <span className="gt-mono">{CANONICAL_GOOGLE_GROUP}</span> to your Closed Testing track, and coordinate 12 to 25 consented human testers with one-time per-app pricing.
              </p>
              <div className="gt-row gt-small">
                <Globe size={14} aria-hidden="true" />
                <span>International Developer Hubs:</span>
                <Link to="/vi" className="gt-hub-pill">Tiếng Việt</Link>
                <Link to="/pt" className="gt-hub-pill">Português</Link>
                <Link to="/es" className="gt-hub-pill">Español</Link>
                <Link to="/id" className="gt-hub-pill">Bahasa Indonesia</Link>
                <Link to="/tr" className="gt-hub-pill">Türkçe</Link>
              </div>
            </div>
            <div className="gt-row">
              <Link to={primaryHref} className="gt-cta-link gt-cta-primary">
                <span>{primaryLabel}</span>
                <ArrowRight size={17} aria-hidden="true" />
              </Link>
              <Link to="/google-play-closed-testing-service" className="gt-cta-link gt-cta-secondary">
                <span>Service overview</span>
              </Link>
            </div>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
};
