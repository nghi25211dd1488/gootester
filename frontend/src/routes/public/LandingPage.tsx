import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Check,
  CheckCheck,
  CheckCircle2,
  Cpu,
  ExternalLink,
  FileCheck2,
  Fingerprint,
  Globe,
  Layers,
  Lock,
  MessageSquare,
  Minus,
  Pause,
  Play,
  Plus,
  Shield,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Users,
  Wrench
} from "lucide-react";
import {
  AlertBanner,
  PublicLayout,
  SafeInlineText,
  Skeleton,
  StatusChip
} from "../../components";
import { InteractiveEarthGlobe } from "../../components/InteractiveEarthGlobe";
import { SEO_COUNTS } from "virtual:seo-counts";
import { CANONICAL_GOOGLE_GROUP } from "../../../../src/lib/seo_titles.js";
import { BRAND_ASSETS } from "../../assets";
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

const VERIFIED_CAPABILITY_LINKS = [
  { label: "14-Day Streak Shield", href: "/google-play-12-testers" },
  { label: "Zero-Upload API 36 Scanner", href: "/tools/android-15-16kb-bundle-auditor" },
  { label: "Production Answer Co-Pilot", href: "/tools/production-access-questionnaire-builder" },
  { label: "GitHub Actions Auto-Push", href: "/integrations" },
  { label: "Shareable Proof Links", href: "/sample-reports" },
  { label: "Physical ARM64 ADB QA", href: "/physical-device-android-qa" },
  { label: "Vibe-Coding Android Launch", href: "/vibe-coding-android-publishing" },
  { label: "14-Day Timeline Calculator", href: "/tools/closed-testing-timeline-calculator" }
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

const CORNERSTONE_GUIDES = [
  {
    slug: "google-play-12-testers-14-days-complete-guide",
    label: "Guide #01",
    title: "Google Play 12 Testers for 14 Days: Complete Compliance Blueprint"
  },
  {
    slug: "fix-google-play-closed-testing-item-not-found-404-error",
    label: "Guide #07",
    title: "How to Fix Play Closed Testing 'Item Not Found' & HTTP 404 Errors"
  },
  {
    slug: "fix-google-play-production-access-rejected-more-testing-required",
    label: "Guide #13",
    title: "Production Access Rejected ('More Testing Required'): Recovery Playbook"
  }
] as const;

const INTERNATIONAL_HUB_LINKS = [
  { path: "/vi", label: "Tiếng Việt" },
  { path: "/pt", label: "Português" },
  { path: "/es", label: "Español" },
  { path: "/id", label: "Bahasa Indonesia" },
  { path: "/tr", label: "Türkçe" },
  { path: "/de", label: "Deutsch" },
  { path: "/ja", label: "日本語" },
  { path: "/ko", label: "한국어" },
  { path: "/fr", label: "Français" },
  { path: "/hi", label: "हिन्दी" }
] as const;

const TIMELINE_STAGES = [
  {
    id: "day-1",
    dayLabel: "Day 1",
    shortLabel: "Setup & testers join",
    kicker: "Day 01",
    heading: "Testers opt in after Play Console setup checks.",
    summary: `Register your Android package ID, add ${CANONICAL_GOOGLE_GROUP} to your Closed testing track, and share your opt-in URL. GOOtester starts the service window only after setup readiness is verified.`,
    bullets: [
      HOW_IT_WORKS_STEPS[0].title,
      HOW_IT_WORKS_STEPS[2].title,
      "Zero Play Console passwords, 2FA codes, or signing keystores shared"
    ],
    statusText: "Setup verified · Testers joining",
    dayCounterText: "Day 1 of 14",
    activeMaxDay: 1
  },
  {
    id: "day-7",
    dayLabel: "Day 7",
    shortLabel: "Real feedback & v2 release",
    kicker: "Day 07",
    heading: "Review real feedback and ship an iterative v2 build.",
    summary:
      "Inspect attributable human feedback by release version alongside separate physical ARM64 ADB diagnostics (crashes, ANRs, RAM, screenshots), then ship fixes to show active testing.",
    bullets: [
      HOW_IT_WORKS_STEPS[3].title,
      HOW_IT_WORKS_STEPS[4].title,
      "14-Day Streak Shield standby buffer steps in if any participant drops out"
    ],
    statusText: "Mid-window · v2 release synced",
    dayCounterText: "Day 7 of 14",
    activeMaxDay: 7
  },
  {
    id: "day-14",
    dayLabel: "Day 14",
    shortLabel: "Production Kit ready",
    kicker: "Day 14",
    heading: "Compile your Production Access evidence kit.",
    summary:
      "Review all 6 Play Readiness signals, export your version-bound evidence ledger, and draft grounded answers for Google Play's 3 Production Access questions before applying in Play Console.",
    bullets: [
      HOW_IT_WORKS_STEPS[5].title,
      "Production Answer Co-Pilot drafts grounded in observed events",
      "You submit directly in your own Google Play Console"
    ],
    statusText: "14-day window complete · Kit ready",
    dayCounterText: "Day 14 of 14",
    activeMaxDay: 14
  },
  {
    id: "day-16",
    dayLabel: "Day 16+",
    shortLabel: "Built-in buffer days",
    kicker: "Day 16+",
    heading: "Extra buffer days absorb natural churn safely.",
    summary:
      "Standard (15 testers, +2 buffer days) and Premium (25 testers, 21d + 3 buffer days) maintain active coverage past Google's 14-day minimum so single dropouts never reset your progress.",
    bullets: [
      "Standard adds 15 consented testers + 2 buffer days (16-day total)",
      "Premium expands to 25 testers across 21 + 3 buffer days (24-day total)",
      "Retest review path available under our service terms if needed"
    ],
    statusText: "Buffer days active · Extra margin",
    dayCounterText: "Day 16 of 16 (buffer)",
    activeMaxDay: 16
  }
] as const;

const CALENDAR_DAYS = Array.from({ length: 16 }, (_, idx) => idx + 1);

const HERO_PREVIEW_TESTERS = [
  { initial: "A", tone: "gt-lp-avatar-dot" },
  { initial: "R", tone: "gt-lp-avatar-dot gt-lp-avatar-dot--lavender" },
  { initial: "J", tone: "gt-lp-avatar-dot gt-lp-avatar-dot--sage" },
  { initial: "M", tone: "gt-lp-avatar-dot" },
  { initial: "+8", tone: "gt-lp-avatar-dot gt-lp-avatar-dot--dark" }
] as const;

export const LandingPage: React.FC = () => {
  const { isAuthenticated, isVerified } = useAuth();
  const summaryQuery = usePublicSummary();
  const tiers = extractPricingTiers(summaryQuery.data);

  const [motionPaused, setMotionPaused] = useState(false);
  const [marqueePaused, setMarqueePaused] = useState(false);
  const [timelinePaused, setTimelinePaused] = useState(false);
  const [activeStageIdx, setActiveStageIdx] = useState(0);
  const [openFaqId, setOpenFaqId] = useState<string | null>(FAQ_ITEMS[0]?.id ?? null);
  const [accountChoice, setAccountChoice] = useState<AccountTypeChoice>("personal_post_2023");
  const [goalChoice, setGoalChoice] = useState<LaunchGoalChoice>("first_launch");

  useEffect(() => {
    if (timelinePaused) return;
    if (
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }
    const intervalId = window.setInterval(() => {
      setActiveStageIdx((prev) => (prev + 1) % TIMELINE_STAGES.length);
    }, 6000);
    return () => window.clearInterval(intervalId);
  }, [timelinePaused]);

  const primaryHref = isAuthenticated && isVerified ? "/app" : "/register?plan=standard";

  const activeStage = TIMELINE_STAGES[activeStageIdx] ?? TIMELINE_STAGES[0];
  const openTierCount = tiers.filter((t) => t.available).length;
  const standardTier = tiers.find((t) => t.tier === "standard");
  const basicTier = tiers.find((t) => t.tier === "basic");
  const premiumTier = tiers.find((t) => t.tier === "premium");

  const heroPrimaryLabel =
    isAuthenticated && isVerified
      ? BRAND_COPY.heroSignedInCta
      : basicTier?.available
        ? `Get testers from ${formatMoneyMinor(basicTier.amount_cents, basicTier.currency)}`
        : BRAND_COPY.heroPrimaryCta;

  const formatTierSuffix = (tierObj: typeof standardTier) =>
    tierObj ? ` (${formatMoneyMinor(tierObj.amount_cents, tierObj.currency)} one-time)` : "";

  const advisorResult = (() => {
    if (accountChoice === "organization_duns") {
      return {
        mandatoryLabel: "Exempt from mandatory 12-tester gate (D-U-N-S Organization)",
        tone: "info" as const,
        recommendation:
          "Verified Organization accounts can publish to Production without the mandatory 14-day personal gate, though running a Standard closed test with real human testers + physical ARM64 ADB QA catches crashes and SHA-1 bugs before public ratings.",
        suggestedPlan: "standard" as const,
        suggestedLabel: `Optional pre-launch QA · Standard${formatTierSuffix(standardTier)}`
      };
    }
    if (accountChoice === "personal_legacy") {
      return {
        mandatoryLabel: "Usually exempt (Personal account created before Nov 13, 2023)",
        tone: "info" as const,
        recommendation:
          "Legacy personal accounts in good standing normally bypass the 12-tester lock. Confirm inside Play Console -> Dashboard; if unlocked, use Closed Testing when validating risky SDK or API 35/36 upgrades.",
        suggestedPlan: "basic" as const,
        suggestedLabel: `Verify in Console or run Basic${formatTierSuffix(basicTier)}`
      };
    }
    if (goalChoice === "rejection_recovery") {
      return {
        mandatoryLabel: "Mandatory fresh 14-day Closed Testing cycle + iterative releases",
        tone: "warning" as const,
        recommendation:
          "After a 'More testing required' rejection, avoid bare-minimum 12-tester runs. Coordinating 25 consented human testers across a 21-day + 3-day buffer window (Premium) while shipping 2–3 versionCode updates builds clear release lineage.",
        suggestedPlan: "premium" as const,
        suggestedLabel: `Start Rejection Recovery · Premium${formatTierSuffix(premiumTier)}`
      };
    }
    if (goalChoice === "vibe_multi_release") {
      return {
        mandatoryLabel: "Mandatory 12+ testers for 14 consecutive days (High-Iteration Stack)",
        tone: "lime" as const,
        recommendation:
          "AI Studio, Capacitor, Expo, and Flutter builds benefit from 15 consented human testers + 2 buffer days AND separate physical-device ARM64 ADB QA (Standard) to catch edge-to-edge insets, R8, and 16 KB alignment issues early.",
        suggestedPlan: "standard" as const,
        suggestedLabel: `Recommended: Standard${formatTierSuffix(standardTier)}`
      };
    }
    return {
      mandatoryLabel: "Mandatory: 12+ opted-in testers for 14 consecutive days",
      tone: "success" as const,
      recommendation:
        "Every new app on a post-November 2023 personal account must maintain >=12 opted-in testers for 14 uninterrupted days on a Closed Testing track. Standard (15 testers + 2 buffer days) protects your clock if 1–3 participants drop out.",
      suggestedPlan: "standard" as const,
      suggestedLabel: `Start with Dropout Buffer · Standard${formatTierSuffix(standardTier)}`
    };
  })();

  const advisorCtaHref =
    isAuthenticated && isVerified
      ? `/app/plans?tier=${advisorResult.suggestedPlan}&start=1`
      : `/register?plan=${advisorResult.suggestedPlan}&next=${encodeURIComponent(`/app/plans?tier=${advisorResult.suggestedPlan}&start=1`)}`;

  const handleTimelineTabKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, currentIdx: number) => {
    let nextIdx: number | null = null;
    if (event.key === "ArrowRight") {
      nextIdx = (currentIdx + 1) % TIMELINE_STAGES.length;
    } else if (event.key === "ArrowLeft") {
      nextIdx = (currentIdx - 1 + TIMELINE_STAGES.length) % TIMELINE_STAGES.length;
    } else if (event.key === "Home") {
      nextIdx = 0;
    } else if (event.key === "End") {
      nextIdx = TIMELINE_STAGES.length - 1;
    }
    if (nextIdx !== null) {
      event.preventDefault();
      setActiveStageIdx(nextIdx);
      const nextTab = TIMELINE_STAGES[nextIdx];
      if (nextTab) {
        const el = document.getElementById(`lp-tab-${nextTab.id}`);
        el?.focus();
      }
    }
  };

  return (
    <PublicLayout currentPath="/">
      <div className="gt-lp">
        {/* 1. 2-COLUMN SPLIT HERO */}
        <section className="gt-lp-hero" aria-labelledby="landing-hero-heading">
          <div className="gt-container-public gt-lp-hero-grid">
            <div>
              <p className="gt-lp-eyebrow-pill">
                <Smartphone size={14} aria-hidden="true" />
                <span>Google Play closed testing · 14-day workflow</span>
              </p>

              <h1 id="landing-hero-heading" className="gt-lp-hero-h1">
                <span className="gt-lp-hero-h1-line">Get 12–25 real</span>
                <span className="gt-lp-hero-h1-line">Android testers</span>
                <span className="gt-lp-hero-h1-line">for 14+ days.</span>
              </h1>

              <p className="gt-lp-hero-sub">
                Coordinate consented human testers via Google Groups (
                <span className="gt-mono">{CANONICAL_GOOGLE_GROUP}</span>) with zero Play Console
                passwords shared. Track real human participation separately from physical ARM64 ADB
                diagnostics — one-time payment per app.
              </p>

              <div className="gt-lp-cta-row">
                <Link to={primaryHref} className="gt-lp-pill-primary">
                  <span>{heroPrimaryLabel}</span>
                  <ArrowRight size={17} aria-hidden="true" />
                </Link>
                <a href="#how-it-works" className="gt-lp-ghost-link">
                  <span>See how it works</span>
                  <ArrowRight size={16} aria-hidden="true" />
                </a>
              </div>

              <p className="gt-lp-trust-line">
                <ShieldCheck size={16} className="gt-lp-trust-icon" aria-hidden="true" />
                <span>
                  Zero Play Console passwords · Official Google Group opt-in · Separate physical ARM64 QA
                </span>
              </p>

              <div className="gt-lp-status-pill" aria-live="polite">
                {summaryQuery.isLoading ? (
                  <>
                    <span className="gt-lp-status-dot gt-lp-status-dot--loading" aria-hidden="true" />
                    <span>Checking live server pricing &amp; capacity…</span>
                  </>
                ) : summaryQuery.isError || tiers.length === 0 ? (
                  <>
                    <span className="gt-lp-status-dot gt-lp-status-dot--paused" aria-hidden="true" />
                    <span>Live pricing unavailable — verify on pricing page</span>
                  </>
                ) : openTierCount > 0 ? (
                  <>
                    <span className="gt-lp-status-dot" aria-hidden="true" />
                    <span>
                      Live server status: {openTierCount} of {tiers.length} plans open
                      {summaryQuery.data?.observed_approved_devices
                        ? ` · ${summaryQuery.data.observed_approved_devices} ARM64 QA device${summaryQuery.data.observed_approved_devices === 1 ? "" : "s"} registered`
                        : ""}
                    </span>
                  </>
                ) : (
                  <>
                    <span className="gt-lp-status-dot gt-lp-status-dot--paused" aria-hidden="true" />
                    <span>Live server status: Campaign capacity temporarily paused</span>
                  </>
                )}
                <span className="gt-lp-status-sep" aria-hidden="true">·</span>
                <a
                  href={OFFICIAL_GOOGLE_CLOSED_TESTING_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="gt-lp-policy-link"
                >
                  <span>Official Play policy</span>
                  <ExternalLink size={12} aria-hidden="true" />
                </a>
              </div>
            </div>

            {/* Right Studio Phone Preview + Globe + Floating Glass Callouts */}
            <div
              className="gt-lp-hero-visual"
              role="region"
              data-paused={motionPaused ? "true" : "false"}
              aria-label="Illustrative preview of the 14-day closed testing journey"
            >
              <div className="gt-lp-hero-stage">
                <div className="gt-lp-float-chip gt-lp-float-chip--top">
                  <span className="gt-lp-float-icon" aria-hidden="true">
                    <CheckCircle2 size={16} />
                  </span>
                  <div className="gt-lp-float-text">
                    <strong>Google Group verified</strong>
                    <span>Opt-in check before clock starts</span>
                  </div>
                </div>

                <div className="gt-lp-phone-stage-center">
                  <InteractiveEarthGlobe paused={motionPaused} className="gt-lp-globe-canvas" />

                  <div className="gt-lp-ornament gt-lp-ornament--tr" aria-hidden="true">
                    <Smartphone size={18} strokeWidth={1.8} />
                  </div>
                  <div className="gt-lp-ornament gt-lp-ornament--bl" aria-hidden="true">
                    <ShieldCheck size={18} strokeWidth={1.8} />
                  </div>

                  <div className="gt-lp-phone-card">
                    <div className="gt-lp-phone-screen">
                      <div className="gt-lp-phone-sheen" aria-hidden="true" />
                      <div className="gt-lp-phone-statusbar" aria-hidden="true">
                        <span className="gt-lp-phone-time">9:41</span>
                        <span className="gt-lp-phone-notch" />
                        <span className="gt-lp-phone-sys">
                          <span className="gt-lp-phone-bars">
                            <span />
                            <span />
                            <span />
                          </span>
                          <span className="gt-lp-phone-battery" />
                        </span>
                      </div>

                      <img
                        src={BRAND_ASSETS.mascotGoo3d.src}
                        width={BRAND_ASSETS.mascotGoo3d.width}
                        height={BRAND_ASSETS.mascotGoo3d.height}
                        alt={BRAND_ASSETS.mascotGoo3d.alt}
                        className="gt-lp-phone-mascot"
                        loading="eager"
                        decoding="async"
                      />
                      <p className="gt-lp-phone-kicker">Google Play closed testing</p>
                      <p className="gt-lp-phone-title">Real testers. All 14 days.</p>

                      <div className="gt-lp-ring-wrap">
                        <svg className="gt-lp-ring-svg" viewBox="0 0 100 100" aria-hidden="true">
                          <circle className="gt-lp-ring-track" cx="50" cy="50" r="43" />
                          <circle className="gt-lp-ring-arc" cx="50" cy="50" r="43" />
                        </svg>
                        <div className="gt-lp-ring-center">
                          <span className="gt-lp-ring-num">14/14</span>
                          <span className="gt-lp-ring-sub">days · Illustrative</span>
                        </div>
                        <span className="gt-lp-ring-check" aria-hidden="true">
                          <Check size={13} strokeWidth={3} />
                        </span>
                      </div>

                      <div className="gt-lp-phone-testers-row">
                        <div className="gt-lp-avatar-stack" aria-hidden="true">
                          {HERO_PREVIEW_TESTERS.map((item) => (
                            <span key={item.initial} className={item.tone}>
                              {item.initial}
                            </span>
                          ))}
                        </div>
                        <div className="gt-lp-phone-testers-meta">
                          <strong>12–25 testers</strong>
                          <span>Consented Android phones</span>
                        </div>
                      </div>

                      <div className="gt-lp-phone-footer-bar">
                        <ShieldCheck size={14} aria-hidden="true" />
                        <span>Illustrative preview · 14-day workflow</span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="gt-lp-float-chip gt-lp-float-chip--bottom">
                  <span className="gt-lp-float-icon" aria-hidden="true">
                    <Cpu size={16} />
                  </span>
                  <div className="gt-lp-float-text">
                    <strong>Separate ARM64 QA</strong>
                    <span>Crashes &amp; RAM logged apart</span>
                  </div>
                </div>
              </div>

              <div className="gt-lp-visual-footer">
                <p className="gt-lp-illustrative-note">
                  Illustrative preview — live tester &amp; QA metrics appear after verified events.
                </p>
                <button
                  type="button"
                  className="gt-lp-motion-btn"
                  aria-pressed={motionPaused}
                  data-paused={motionPaused ? "true" : "false"}
                  onClick={() => setMotionPaused((prev) => !prev)}
                >
                  {motionPaused ? <Play size={13} aria-hidden="true" /> : <Pause size={13} aria-hidden="true" />}
                  <span>Pause motion</span>
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* 2. HONEST DUAL-ROW STACK & CAPABILITY MARQUEE */}
        <section className="gt-lp-section gt-lp-section--compact" aria-labelledby="stack-marquee-heading">
          <div className="gt-container-public">
            <div className="gt-lp-marquee-header">
              <div>
                <span className="gt-lp-eyebrow-pill">Android stacks &amp; release workflows</span>
                <h2 id="stack-marquee-heading" className="gt-lp-marquee-title">
                  Built for every Android stack &amp; Play Console workflow
                </h2>
              </div>
              <button
                type="button"
                className="gt-lp-motion-btn"
                aria-label="Pause stack and capability marquee"
                aria-pressed={marqueePaused}
                data-paused={marqueePaused ? "true" : "false"}
                onClick={() => setMarqueePaused((prev) => !prev)}
              >
                {marqueePaused ? <Play size={13} aria-hidden="true" /> : <Pause size={13} aria-hidden="true" />}
                <span>Pause</span>
              </button>
            </div>

            <div className="gt-lp-marquee-stack" data-paused={marqueePaused ? "true" : "false"}>
              <div className="gt-lp-marquee-viewport">
                <div className="gt-lp-marquee-track">
                  <div className="gt-lp-marquee-group" aria-label="Supported Android frameworks">
                    {FRAMEWORK_STACK_LINKS.map((fw) => (
                      <Link key={fw.slug} to={`/frameworks/${fw.slug}`} className="gt-lp-marquee-pill">
                        <span>{fw.label}</span>
                      </Link>
                    ))}
                  </div>
                  <div className="gt-lp-marquee-group gt-lp-marquee-clone" aria-hidden="true">
                    {FRAMEWORK_STACK_LINKS.map((fw) => (
                      <span key={`clone-${fw.slug}`} className="gt-lp-marquee-pill">
                        {fw.label}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              <div className="gt-lp-marquee-viewport">
                <div className="gt-lp-marquee-track gt-lp-marquee-track--reverse">
                  <div className="gt-lp-marquee-group" aria-label="GOOtester platform capabilities">
                    {VERIFIED_CAPABILITY_LINKS.map((cap) => (
                      <Link key={cap.label} to={cap.href} className="gt-lp-marquee-pill gt-lp-marquee-pill--cap">
                        <Check size={14} aria-hidden="true" />
                        <span>{cap.label}</span>
                      </Link>
                    ))}
                  </div>
                  <div className="gt-lp-marquee-group gt-lp-marquee-clone" aria-hidden="true">
                    {VERIFIED_CAPABILITY_LINKS.map((cap) => (
                      <span key={`clone-${cap.label}`} className="gt-lp-marquee-pill gt-lp-marquee-pill--cap">
                        {cap.label}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 3. 3-COLUMN FACTS STRIP (VERTICAL HAIRLINE DIVIDERS) */}
        <section className="gt-lp-facts-strip" aria-labelledby="facts-strip-heading">
          <div className="gt-container-public">
            <h2 id="facts-strip-heading" className="gt-sr-only">
              Key GOOtester closed testing architecture facts
            </h2>
            <div className="gt-lp-facts-grid">
              <div className="gt-lp-fact-col">
                <h3 className="gt-lp-fact-title">12–25 real testers</h3>
                <p className="gt-lp-fact-desc">
                  Consented people on their own Android phones via{" "}
                  <span className="gt-mono">{CANONICAL_GOOGLE_GROUP}</span>.
                </p>
              </div>
              <div className="gt-lp-fact-col">
                <h3 className="gt-lp-fact-title">14–24 days of coverage</h3>
                <p className="gt-lp-fact-desc">
                  Clock begins only after Play Console closed-track access is verified; built-in
                  buffer days on Standard &amp; Premium.
                </p>
              </div>
              <div className="gt-lp-fact-col">
                <h3 className="gt-lp-fact-title">Separate real-device QA</h3>
                <p className="gt-lp-fact-desc">
                  Physical ARM64 ADB diagnostics (crashes, ANRs, screenshots, RAM) reported strictly
                  separately from human tester counts.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* 4. EDITORIAL BENTO FEATURE SECTION */}
        <section className="gt-lp-section" aria-labelledby="bento-heading">
          <div className="gt-container-public">
            <div className="gt-lp-bento-header">
              <h2 id="bento-heading" className="gt-lp-section-h2">
                Real testers.
                <br />
                Less chasing.
              </h2>
              <p className="gt-lp-lead">
                Closed testing shouldn&apos;t mean begging friends, juggling swap groups, or
                wondering why Play Console stalls mid-window.
              </p>
            </div>

            <div className="gt-lp-bento-grid">
              {/* Left Sage Card: Orbital Diagram */}
              <article className="gt-lp-bento-panel gt-lp-bento-panel--sage">
                <div>
                  <span className="gt-lp-bento-icon" aria-hidden="true">
                    <Fingerprint size={20} />
                  </span>
                  <h3 className="gt-lp-bento-h3">Real people. Real Android phones.</h3>
                  <p className="gt-lp-bento-copy">
                    Your app is opted into and used on real Android devices via Google Groups —
                    never handing over your Play Console login, 2FA, or signing keystore.
                  </p>
                </div>

                <div
                  className="gt-lp-orbit"
                  data-paused={motionPaused ? "true" : "false"}
                  aria-label="Illustrative orbital diagram showing your app connected to pseudonymous human testers"
                >
                  <svg className="gt-lp-orbit-svg" viewBox="0 0 320 200" aria-hidden="true">
                    <ellipse
                      className="gt-lp-orbit-ring-a"
                      cx="160"
                      cy="100"
                      rx="124"
                      ry="62"
                      transform="rotate(-14 160 100)"
                    />
                    <ellipse
                      className="gt-lp-orbit-ring-b"
                      cx="160"
                      cy="100"
                      rx="124"
                      ry="62"
                      transform="rotate(16 160 100)"
                    />
                  </svg>
                  <span className="gt-lp-orbit-bead gt-lp-orbit-bead--lime" aria-hidden="true" />
                  <span className="gt-lp-orbit-bead gt-lp-orbit-bead--lavender" aria-hidden="true" />
                  <span className="gt-lp-orbit-node gt-lp-orbit-node--a" aria-hidden="true">A</span>
                  <span className="gt-lp-orbit-node gt-lp-orbit-node--r" aria-hidden="true">R</span>
                  <span className="gt-lp-orbit-node gt-lp-orbit-node--j" aria-hidden="true">J</span>
                  <span className="gt-lp-orbit-node gt-lp-orbit-node--m" aria-hidden="true">M</span>
                  <span className="gt-lp-orbit-check" aria-hidden="true">
                    <Check size={14} strokeWidth={3} />
                  </span>

                  <div className="gt-lp-orbit-app">
                    <img
                      src={BRAND_ASSETS.mascotGoo3d.src}
                      width={BRAND_ASSETS.mascotGoo3d.width}
                      height={BRAND_ASSETS.mascotGoo3d.height}
                      alt={BRAND_ASSETS.mascotGoo3d.alt}
                      className="gt-lp-orbit-app-img"
                      loading="lazy"
                      decoding="async"
                    />
                    <span className="gt-lp-orbit-app-label">Your app</span>
                  </div>
                </div>

                <p className="gt-lp-bento-caption">
                  <Lock size={13} aria-hidden="true" />
                  <span>Your Play Console stays yours. Zero passwords shared.</span>
                </p>
              </article>

              {/* Right Lavender Card: Play Readiness Score & Production Answer Co-Pilot */}
              <article className="gt-lp-bento-panel gt-lp-bento-panel--lavender">
                <div>
                  <span className="gt-lp-bento-icon" aria-hidden="true">
                    <Sparkles size={20} />
                  </span>
                  <h3 className="gt-lp-bento-h3">Readiness guidance. Before you apply.</h3>
                  <p className="gt-lp-bento-copy">
                    Monitor 6 Play Readiness signals and draft honest, version-bound answers for
                    Google Play&apos;s Production Access questionnaire with our Answer Co-Pilot.
                  </p>
                </div>

                <div className="gt-lp-copilot-preview">
                  <div className="gt-lp-copilot-q">
                    Production Answer Co-Pilot: what changed between v1.0 and v1.2?
                  </div>
                  <div className="gt-lp-copilot-a-wrap">
                    <div className="gt-lp-copilot-a">
                      <div className="gt-lp-copilot-a-head">
                        <span>Play Readiness Score · Co-Pilot</span>
                        <span className="gt-lp-copilot-score">6 signals checked</span>
                      </div>
                      <p className="gt-lp-copilot-a-body">
                        Version 1.2.0 resolved the Day-4 onboarding crash reported by tester notes;
                        separate physical ARM64 ADB QA recorded 0 crashes across smoke runs.
                      </p>
                      <span className="gt-lp-copilot-read" aria-hidden="true">
                        <CheckCheck size={15} />
                      </span>
                    </div>
                    <img
                      src={BRAND_ASSETS.mascotGoo3d.src}
                      width={BRAND_ASSETS.mascotGoo3d.width}
                      height={BRAND_ASSETS.mascotGoo3d.height}
                      alt=""
                      aria-hidden="true"
                      className="gt-lp-copilot-mascot"
                      loading="lazy"
                      decoding="async"
                    />
                  </div>
                </div>

                <p className="gt-lp-bento-caption">
                  <FileCheck2 size={13} aria-hidden="true" />
                  <span>Illustrative workflow preview</span>
                </p>
              </article>
            </div>

            {/* Row 2: 3 Compact Borderless Icon Columns */}
            <div className="gt-lp-subfeatures">
              <div className="gt-lp-subfeature-item">
                <span className="gt-lp-subfeature-icon" aria-hidden="true">
                  <Shield size={18} />
                </span>
                <h3 className="gt-lp-subfeature-title">14-Day Streak Shield</h3>
                <p className="gt-lp-subfeature-desc">
                  Standby replacement buffer steps in when any participant drops out, protecting
                  Google&apos;s 12-tester consecutive continuity threshold.
                </p>
              </div>
              <div className="gt-lp-subfeature-item">
                <span className="gt-lp-subfeature-icon" aria-hidden="true">
                  <Users size={18} />
                </span>
                <h3 className="gt-lp-subfeature-title">Built-in dropout buffer</h3>
                <p className="gt-lp-subfeature-desc">
                  Pick 12, 15, or 25 consented human testers across 14 to 24 service days with zero
                  recurring subscriptions.
                </p>
              </div>
              <div className="gt-lp-subfeature-item">
                <span className="gt-lp-subfeature-icon" aria-hidden="true">
                  <Cpu size={18} />
                </span>
                <h3 className="gt-lp-subfeature-title">Zero-upload APK &amp; ADB QA</h3>
                <p className="gt-lp-subfeature-desc">
                  Client-side 16 KB / API 36 bundle checks in your browser plus separate physical
                  ARM64 device screenshots and crash logs.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* 5. DEEP FOREST-GREEN INTERACTIVE DAY-BY-DAY TIMELINE */}
        <section id="how-it-works" className="gt-lp-section" aria-labelledby="how-it-works-heading">
          <div className="gt-container-public">
            <div className="gt-lp-timeline-box" data-paused={timelinePaused ? "true" : "false"}>
              <div className="gt-lp-timeline-head">
                <h2 id="how-it-works-heading" className="gt-lp-timeline-h2">
                  Your test,
                  <br />
                  day by day.
                </h2>
                <div className="gt-lp-timeline-intro">
                  <p>
                    From Play Console Google Group verification to your Production Access kit.
                    Explore what happens across each milestone.
                  </p>
                  <button
                    type="button"
                    className="gt-lp-timeline-pause"
                    aria-pressed={timelinePaused}
                    data-paused={timelinePaused ? "true" : "false"}
                    onClick={() => setTimelinePaused((prev) => !prev)}
                  >
                    {timelinePaused ? <Play size={14} aria-hidden="true" /> : <Pause size={14} aria-hidden="true" />}
                    <span>Pause timeline</span>
                  </button>
                </div>
              </div>

              <div
                className="gt-lp-tablist"
                role="tablist"
                aria-label="Closed testing day-by-day milestones"
              >
                {TIMELINE_STAGES.map((stage, idx) => {
                  const isActive = idx === activeStageIdx;
                  const isReached = idx <= activeStageIdx;
                  const isCompleted = idx < activeStageIdx;
                  return (
                    <button
                      key={stage.id}
                      id={`lp-tab-${stage.id}`}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      aria-controls="lp-timeline-tabpanel"
                      tabIndex={isActive ? 0 : -1}
                      data-reached={isReached ? "true" : "false"}
                      data-completed={isCompleted ? "true" : "false"}
                      className="gt-lp-tab"
                      onClick={() => setActiveStageIdx(idx)}
                      onKeyDown={(ev) => handleTimelineTabKeyDown(ev, idx)}
                    >
                      <span
                        key={isActive ? `progress-${activeStageIdx}` : `idle-${stage.id}`}
                        className="gt-lp-tab-progress"
                        aria-hidden="true"
                      />
                      <span className="gt-lp-tab-day">{stage.dayLabel}</span>
                      <span className="gt-lp-tab-label">{stage.shortLabel}</span>
                    </button>
                  );
                })}
              </div>

              <div
                id="lp-timeline-tabpanel"
                role="tabpanel"
                aria-labelledby={`lp-tab-${activeStage.id}`}
                className="gt-lp-timeline-panel"
              >
                <div key={activeStage.id} className="gt-lp-stage-content">
                  <p className="gt-lp-stage-kicker">{activeStage.kicker}</p>
                  <h3 className="gt-lp-stage-h3">{activeStage.heading}</h3>
                  <p className="gt-lp-stage-copy">{activeStage.summary}</p>
                  <ul className="gt-lp-stage-bullets">
                    {activeStage.bullets.map((bullet) => (
                      <li key={bullet}>
                        <CheckCircle2 size={16} className="gt-lp-stage-check" aria-hidden="true" />
                        <span>{bullet}</span>
                      </li>
                    ))}
                  </ul>
                  <Link to="/how-it-works" className="gt-lp-stage-link">
                    <span>Read the full 6-step guide</span>
                    <ArrowRight size={16} aria-hidden="true" />
                  </Link>
                </div>

                <div className="gt-lp-journey-card">
                  <div className="gt-lp-journey-top">
                    <span className="gt-lp-journey-brand">
                      <img
                        src={BRAND_ASSETS.mascotGoo3d.src}
                        width={BRAND_ASSETS.mascotGoo3d.width}
                        height={BRAND_ASSETS.mascotGoo3d.height}
                        alt=""
                        aria-hidden="true"
                      />
                      <span>Your testing journey</span>
                    </span>
                    <span className="gt-lp-journey-preview-tag">Illustrative preview</span>
                  </div>

                  <div className="gt-lp-journey-meta">
                    <span className="gt-lp-journey-status">
                      <span className="gt-lp-journey-dot" aria-hidden="true" />
                      <span>{activeStage.statusText}</span>
                    </span>
                    <span>{activeStage.dayCounterText}</span>
                  </div>

                  <ol className="gt-lp-cal-grid" aria-label="16-day closed testing milestone grid">
                    {CALENDAR_DAYS.map((dayNum) => {
                      const isBuffer = dayNum > 14;
                      const isActiveTile = dayNum <= activeStage.activeMaxDay;
                      const tileClasses = [
                        "gt-lp-cal-tile",
                        isBuffer ? "gt-lp-cal-tile--buffer" : "",
                        isActiveTile ? "gt-lp-cal-tile--active" : ""
                      ]
                        .filter(Boolean)
                        .join(" ");
                      return (
                        <li
                          key={dayNum}
                          className={tileClasses}
                          data-day={dayNum}
                          data-active={isActiveTile ? "true" : "false"}
                        >
                          <span>{dayNum}</span>
                          {isActiveTile ? (
                            <Check size={12} strokeWidth={3} className="gt-lp-cal-tile-check" aria-hidden="true" />
                          ) : null}
                        </li>
                      );
                    })}
                  </ol>

                  <div className="gt-lp-cal-legend">
                    <span>Days 1–14: Required closed testing window</span>
                    <span>Days 15–16: Dashed buffer days (Standard / Premium)</span>
                  </div>

                  <div className="gt-lp-journey-note">
                    <strong>Play Console source of truth</strong>
                    Your official Play timer always lives in your own Google Play Console.
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 6. LIVE SERVER-HYDRATED PRICING SECTION */}
        <section id="pricing" className="gt-lp-section" aria-labelledby="pricing-preview-heading">
          <div className="gt-container-public">
            <div className="gt-lp-pricing-head">
              <span className="gt-lp-eyebrow-pill">One-time per app · Zero subscriptions</span>
              <h2 id="pricing-preview-heading" className="gt-lp-section-h2">
                Choose your testers.
                <br />
                Transparent one-time plans.
              </h2>
              <p className="gt-lp-lead">
                Live USD pricing loaded directly from GOOtester&apos;s server configuration — pay
                once per Android package with zero recurring charges.
              </p>
            </div>

            {summaryQuery.isLoading ? (
              <div className="gt-lp-pricing-grid">
                <div className="gt-plan-card gt-plan-card--skeleton"><Skeleton lines={8} /></div>
                <div className="gt-plan-card gt-plan-card--skeleton"><Skeleton lines={8} /></div>
                <div className="gt-plan-card gt-plan-card--skeleton"><Skeleton lines={8} /></div>
              </div>
            ) : summaryQuery.isError || tiers.length === 0 ? (
              <AlertBanner
                tone="warning"
                title="Live pricing temporarily unavailable"
                message="We could not verify current plan pricing and capacity from the server. Check the pricing page or contact support before starting checkout."
                action={
                  <Link to="/pricing" className="gt-cta-link gt-cta-secondary">
                    Go to pricing page
                  </Link>
                }
              />
            ) : (
              <div className="gt-lp-pricing-grid">
                {tiers.map((plan) => {
                  const desc = TIER_DESCRIPTIONS[plan.tier];
                  const isFeatured = plan.tier === "standard";
                  const ctaTarget =
                    isAuthenticated && isVerified
                      ? `/app/plans?tier=${plan.tier}&start=1`
                      : `/register?plan=${plan.tier}&next=${encodeURIComponent(`/app/plans?tier=${plan.tier}&start=1`)}`;
                  const formattedPrice = formatMoneyMinor(plan.amount_cents, plan.currency);
                  const TierIcon =
                    plan.tier === "basic" ? Smartphone : plan.tier === "standard" ? Users : ShieldCheck;

                  return (
                    <article
                      key={plan.tier}
                      className={`gt-lp-tier-card ${isFeatured ? "gt-lp-tier-card--featured" : ""}`}
                    >
                      <div>
                        <div className="gt-lp-tier-top">
                          <span className="gt-lp-tier-icon" aria-hidden="true">
                            <TierIcon size={18} />
                          </span>
                          {!plan.available ? (
                            <StatusChip status="unavailable" label="Unavailable" tone="neutral" />
                          ) : isFeatured ? (
                            <span className="gt-lp-best-value-pill">Best value</span>
                          ) : (
                            <span className="gt-lp-tier-badge">{desc.badge}</span>
                          )}
                        </div>

                        <h3 className="gt-lp-tier-name">{plan.name}</h3>
                        <p className="gt-lp-tier-sub">{desc.subtitle}</p>

                        <div className="gt-lp-tier-price-row">
                          <span className="gt-lp-tier-price">{formattedPrice}</span>
                          <span className="gt-lp-tier-unit">{plan.currency} · one-time per app</span>
                        </div>

                        {plan.available ? (
                          <Link
                            to={ctaTarget}
                            className={`gt-lp-tier-cta ${isFeatured ? "gt-lp-tier-cta--featured" : ""}`}
                          >
                            <span>Choose {plan.name} · {formattedPrice}</span>
                            <ArrowUpRight size={16} aria-hidden="true" />
                          </Link>
                        ) : (
                          <Link to="/support" className="gt-lp-tier-cta gt-lp-tier-cta--disabled">
                            <span>Capacity unavailable · Contact support</span>
                          </Link>
                        )}
                      </div>

                      <div className="gt-stack-sm">
                        <hr className="gt-lp-tier-divider" />
                        <p className="gt-lp-tier-summary-line">
                          <strong>{plan.testers_target} testers</strong> · for {plan.duration_days} days
                          {plan.buffer_days > 0 ? ` (+${plan.buffer_days} buffer)` : ""}
                        </p>
                        <ul className="gt-lp-tier-bullets">
                          {desc
                            .highlights(plan.testers_target, plan.duration_days, plan.buffer_days)
                            .map((bullet) => (
                              <li key={bullet}>
                                <Check size={15} className="gt-lp-tier-check" aria-hidden="true" />
                                <span>{bullet}</span>
                              </li>
                            ))}
                        </ul>
                        {plan.availability_note ? (
                          <p className="gt-availability-helper">{plan.availability_note}</p>
                        ) : null}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}

            <div className="gt-lp-payment-trust">
              <div className="gt-lp-payment-trust-row">
                <Lock size={14} aria-hidden="true" />
                <span>
                  One-time payment per app. Secure checkout &amp; transparent tax calculation via
                  Dodo Payments.
                </span>
              </div>
              <div>
                <span>
                  Shipping multiple apps? Save up to 20% with Multi-App Credit Bundles in Console and
                  earn $2 developer referral credits.{" "}
                </span>
                <Link to="/pricing">Compare full plan matrix →</Link>
                {summaryQuery.data?.as_of ? (
                  <span> · Verified {formatTimestampUtc(summaryQuery.data.as_of)}</span>
                ) : null}
              </div>
            </div>

            <div className="gt-lp-safeguard">
              <div className="gt-lp-safeguard-left">
                <span className="gt-lp-safeguard-icon" aria-hidden="true">
                  <ShieldCheck size={22} />
                </span>
                <div>
                  <h3 className="gt-lp-safeguard-title">
                    Clear retest review &amp; strict evidence separation.
                  </h3>
                  <p className="gt-lp-safeguard-copy">
                    Google Play solely reviews and determines Production Access eligibility. If
                    Google requests additional testing or coverage falls short, eligible campaigns
                    can request a retest or refund review under our service terms. Automated
                    physical-device ARM64 QA never counts as human testers.
                  </p>
                </div>
              </div>
              <div className="gt-lp-safeguard-links">
                <Link to="/legal/refund" className="gt-lp-text-link">
                  <span>Retest &amp; refund policy</span>
                  <ArrowUpRight size={15} aria-hidden="true" />
                </Link>
                <Link to="/methodology" className="gt-lp-text-link">
                  <span>Provenance methodology</span>
                  <ArrowUpRight size={15} aria-hidden="true" />
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* 7. COMPACT DEVELOPER RESOURCE & SEO HUB */}
        <section id="developer-tools-errors" className="gt-lp-section" aria-labelledby="resource-hub-heading">
          <div className="gt-container-public gt-lp-hub-grid">
            {/* Left Sticky Column */}
            <div className="gt-lp-hub-sticky">
              <div>
                <span className="gt-lp-eyebrow-pill">
                  <Wrench size={14} aria-hidden="true" />
                  <span>Play Console tools &amp; guides</span>
                </span>
                <h2 id="resource-hub-heading" className="gt-lp-section-h2 gt-mt-sm">
                  Built for indie &amp; vibe-coded Android apps
                </h2>
                <p className="gt-lp-lead gt-mt-sm">
                  Explore {SEO_COUNTS.toolsCount} zero-signup Play Console utilities,{" "}
                  {SEO_COUNTS.frameworksCount} framework playbooks, {SEO_COUNTS.errorsCount} error
                  fixes, and {SEO_COUNTS.blogCount} engineering guides.
                </p>
              </div>

              {/* Compact Interactive Account Eligibility Quick-Check */}
              <div className="gt-lp-eligibility-box">
                <h3 className="gt-lp-eligibility-h3">Account Eligibility Quick-Check</h3>
                <div className="gt-stack-xs">
                  <span className="gt-small gt-muted">Developer account type</span>
                  <div className="gt-filter-bar" role="group" aria-label="Developer account type">
                    <button
                      type="button"
                      className="gt-filter-chip"
                      aria-pressed={accountChoice === "personal_post_2023"}
                      onClick={() => setAccountChoice("personal_post_2023")}
                    >
                      Personal (Post-Nov 2023)
                    </button>
                    <button
                      type="button"
                      className="gt-filter-chip"
                      aria-pressed={accountChoice === "organization_duns"}
                      onClick={() => setAccountChoice("organization_duns")}
                    >
                      Organization (D-U-N-S)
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
                  <span className="gt-small gt-muted">Release scenario</span>
                  <div className="gt-filter-bar" role="group" aria-label="Android release scenario">
                    <button
                      type="button"
                      className="gt-filter-chip"
                      aria-pressed={goalChoice === "first_launch"}
                      onClick={() => setGoalChoice("first_launch")}
                    >
                      First Closed Test
                    </button>
                    <button
                      type="button"
                      className="gt-filter-chip"
                      aria-pressed={goalChoice === "vibe_multi_release"}
                      onClick={() => setGoalChoice("vibe_multi_release")}
                    >
                      Flutter / Expo / AI Studio
                    </button>
                    <button
                      type="button"
                      className="gt-filter-chip"
                      aria-pressed={goalChoice === "rejection_recovery"}
                      onClick={() => setGoalChoice("rejection_recovery")}
                    >
                      Rejection Recovery
                    </button>
                  </div>
                </div>

                <div className="gt-lp-eligibility-result" aria-live="polite">
                  <StatusChip status="advisor" label={advisorResult.mandatoryLabel} tone={advisorResult.tone} />
                  <p className="gt-small gt-m-0">{advisorResult.recommendation}</p>
                  <div className="gt-row">
                    <Link to={advisorCtaHref} className="gt-lp-pill-outline">
                      <span>{advisorResult.suggestedLabel}</span>
                      <ArrowRight size={14} aria-hidden="true" />
                    </Link>
                    <a
                      href={OFFICIAL_GOOGLE_CLOSED_TESTING_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="gt-small"
                    >
                      <span>{BRAND_COPY.googlePolicyReferenceLabel}</span>
                      <ExternalLink size={12} className="gt-inline-icon" aria-hidden="true" />
                    </a>
                  </div>
                </div>
              </div>

              {/* Directory Navigation Pills */}
              <div className="gt-hub-pill-grid" aria-label="GOOtester engineering directory">
                <Link to="/tools" className="gt-hub-pill">
                  <Wrench size={13} aria-hidden="true" />
                  <span>Free Tools ({SEO_COUNTS.toolsCount})</span>
                </Link>
                <Link to="/frameworks" className="gt-hub-pill">
                  <Layers size={13} aria-hidden="true" />
                  <span>Frameworks ({SEO_COUNTS.frameworksCount})</span>
                </Link>
                <Link to="/errors" className="gt-hub-pill">
                  <AlertTriangle size={13} aria-hidden="true" />
                  <span>Error Fixes ({SEO_COUNTS.errorsCount})</span>
                </Link>
                <Link to="/blog" className="gt-hub-pill">
                  <BookOpen size={13} aria-hidden="true" />
                  <span>Blog ({SEO_COUNTS.blogCount})</span>
                </Link>
                <Link to="/compare" className="gt-hub-pill">
                  <span>Compare ({SEO_COUNTS.compareCount})</span>
                </Link>
                <Link to="/declarations" className="gt-hub-pill">
                  <span>Declarations ({SEO_COUNTS.declarationsCount})</span>
                </Link>
                <Link to="/benchmarks/google-play-closed-testing-2026" className="gt-hub-pill">
                  <span>2026 Benchmarks</span>
                </Link>
                <Link to="/methodology" className="gt-hub-pill">
                  <span>Methodology</span>
                </Link>
                <Link to="/sample-reports" className="gt-hub-pill">
                  <span>Sample Reports</span>
                </Link>
                <Link to="/glossary" className="gt-hub-pill">
                  <span>Glossary ({SEO_COUNTS.glossaryCount})</span>
                </Link>
              </div>
            </div>

            {/* Right Soft-Sage Rounded Resource Card */}
            <div className="gt-lp-hub-card">
              <div>
                <div className="gt-lp-hub-group-head">
                  <h3 className="gt-lp-hub-group-h3">Free Tools</h3>
                  <Link to="/tools" className="gt-small">
                    All {SEO_COUNTS.toolsCount} tools →
                  </Link>
                </div>
                <div className="gt-lp-hub-list">
                  {FREE_TOOL_CARDS.map((tool) => (
                    <Link key={tool.slug} to={`/tools/${tool.slug}`} className="gt-lp-hub-item">
                      <span className="gt-lp-hub-item-meta">{tool.badge}</span>
                      <span className="gt-lp-hub-item-title">{tool.title}</span>
                    </Link>
                  ))}
                </div>
              </div>

              <hr className="gt-lp-hub-divider" />

              <div>
                <div className="gt-lp-hub-group-head">
                  <h3 className="gt-lp-hub-group-h3">Top Error Fixes</h3>
                  <Link to="/errors" className="gt-small">
                    All {SEO_COUNTS.errorsCount} diagnostics →
                  </Link>
                </div>
                <div className="gt-lp-hub-list">
                  {TOP_ERROR_DIAGNOSTICS.map((err) => (
                    <Link key={err.slug} to={`/errors/${err.slug}`} className="gt-lp-hub-item">
                      <span className="gt-lp-hub-item-meta gt-mono">{err.code}</span>
                      <span className="gt-lp-hub-item-title">{err.title}</span>
                    </Link>
                  ))}
                </div>
              </div>

              <hr className="gt-lp-hub-divider" />

              <div>
                <div className="gt-lp-hub-group-head">
                  <h3 className="gt-lp-hub-group-h3">Topic Guides &amp; Playbooks</h3>
                  <Link to="/blog" className="gt-small">
                    All {SEO_COUNTS.blogCount} guides →
                  </Link>
                </div>
                <div className="gt-hub-pill-grid">
                  {TOPIC_SILO_LINKS.map((silo) => (
                    <Link key={silo.id} to={`/blog/topic/${silo.id}`} className="gt-hub-pill">
                      <span>{silo.label}</span>
                    </Link>
                  ))}
                </div>
                <div className="gt-lp-hub-list gt-mt-sm">
                  {CORNERSTONE_GUIDES.map((post) => (
                    <Link key={post.slug} to={`/blog/${post.slug}`} className="gt-lp-hub-item">
                      <span className="gt-lp-hub-item-meta">{post.label}</span>
                      <span className="gt-lp-hub-item-title">{post.title}</span>
                    </Link>
                  ))}
                  <Link to="/google-play-closed-testing-service" className="gt-lp-hub-item">
                    <span className="gt-lp-hub-item-meta">Service Scope</span>
                    <span className="gt-lp-hub-item-title">Google Play Closed Testing Overview</span>
                  </Link>
                </div>
              </div>

              <hr className="gt-lp-hub-divider" />

              <div>
                <div className="gt-lp-hub-group-head">
                  <h3 className="gt-lp-hub-group-h3">
                    <Globe size={15} className="gt-inline-icon-left" aria-hidden="true" />
                    <span>International Developer Hubs</span>
                  </h3>
                </div>
                <div className="gt-hub-pill-grid">
                  {INTERNATIONAL_HUB_LINKS.map((hub) => (
                    <Link key={hub.path} to={hub.path} className="gt-hub-pill">
                      <span>{hub.label}</span>
                    </Link>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 8. 2-COLUMN SPLIT FAQ ACCORDION */}
        <section id="faq" className="gt-lp-section" aria-labelledby="faq-preview-heading">
          <div className="gt-container-public gt-lp-faq-grid">
            <div className="gt-stack-md">
              <h2 id="faq-preview-heading" className="gt-lp-section-h2">
                Your questions,
                <br />
                answered.
              </h2>
              <p className="gt-lp-lead">
                Everything else you&apos;re wondering about the 12-tester rule, opt-in HTTP 404
                checks, and honest service clocks before getting started.
              </p>
              <div className="gt-stack-sm">
                <Link to="/support" className="gt-lp-text-link">
                  <MessageSquare size={16} aria-hidden="true" />
                  <span>Contact GOOtester support</span>
                  <ArrowUpRight size={15} aria-hidden="true" />
                </Link>
                <div>
                  <Link to="/faq" className="gt-lp-pill-outline">
                    View all FAQs
                  </Link>
                </div>
              </div>
            </div>

            <div className="gt-lp-faq-list">
              {FAQ_ITEMS.slice(0, 8).map((item) => {
                const isOpen = openFaqId === item.id;
                const panelId = `landing-faq-panel-${item.id}`;
                return (
                  <div key={item.id} className="gt-lp-faq-row">
                    <h3 className="gt-heading-inherit">
                      <button
                        type="button"
                        className="gt-lp-faq-btn"
                        aria-expanded={isOpen}
                        aria-controls={panelId}
                        onClick={() => setOpenFaqId(isOpen ? null : item.id)}
                      >
                        <span>{item.question}</span>
                        <span className="gt-lp-faq-plus" aria-hidden="true">
                          {isOpen ? <Minus size={16} /> : <Plus size={16} />}
                        </span>
                      </button>
                    </h3>
                    {isOpen ? (
                      <div id={panelId} className="gt-lp-faq-answer">
                        <p><SafeInlineText text={item.answer} /></p>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* 9. SOFT SAGE FINALE CTA BANNER */}
        <section className="gt-lp-section gt-lp-section--compact" aria-labelledby="finale-cta-heading">
          <div className="gt-container-public">
            <div className="gt-lp-finale-banner">
              <div className="gt-lp-finale-arc gt-lp-finale-arc--left" aria-hidden="true" />
              <div className="gt-lp-finale-arc gt-lp-finale-arc--right" aria-hidden="true" />
              <div className="gt-lp-finale-arc gt-lp-finale-arc--outer" aria-hidden="true" />

              <div className="gt-lp-finale-badge">
                <img
                  src={BRAND_ASSETS.mascotGoo3d.src}
                  width={BRAND_ASSETS.mascotGoo3d.width}
                  height={BRAND_ASSETS.mascotGoo3d.height}
                  alt={BRAND_ASSETS.mascotGoo3d.alt}
                  loading="lazy"
                  decoding="async"
                />
              </div>

              <p className="gt-lp-finale-kicker">Google Play closed testing, structured.</p>
              <h2 id="finale-cta-heading" className="gt-lp-finale-h2">
                Get your testers.
                <br />
                Start your 14 days.
              </h2>

              <Link to={primaryHref} className="gt-lp-pill-primary">
                <span>{heroPrimaryLabel}</span>
                <ArrowUpRight size={17} aria-hidden="true" />
              </Link>

              <p className="gt-lp-finale-sub">
                One-time per app · Zero subscriptions · Zero Play Console passwords.
              </p>
            </div>
          </div>
        </section>
      </div>
    </PublicLayout>
  );
};
