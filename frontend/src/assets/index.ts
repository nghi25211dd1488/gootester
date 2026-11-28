/**
 * GOOtester V12-B First-Party Original Brand & Illustration Asset Registry.
 * Every asset is original vector SVG crafted to the Cream + Charcoal + Electric Lime
 * design tokens with explicit width/height to prevent Cumulative Layout Shift (CLS).
 * Zero third-party trademarks, zero storyboard mockups, zero fake metrics.
 */

export interface BrandAssetEntry {
  readonly id: string;
  readonly src: string;
  readonly width: number;
  readonly height: number;
  readonly alt: string;
}

export const BRAND_ASSETS = {
  logoMark: {
    id: "brand-logo-mark",
    src: "/assets/brand/logo-mark.svg",
    width: 64,
    height: 64,
    alt: "GOOtester mark"
  },
  logoMarkMono: {
    id: "brand-logo-mark-mono",
    src: "/assets/brand/logo-mark-mono.svg",
    width: 64,
    height: 64,
    alt: "GOOtester monochrome mark"
  },
  logoFullLight: {
    id: "brand-logo-full-light",
    src: "/assets/brand/logo-full-light.svg",
    width: 204,
    height: 48,
    alt: "GOOtester"
  },
  logoFullDark: {
    id: "brand-logo-full-dark",
    src: "/assets/brand/logo-full-dark.svg",
    width: 204,
    height: 48,
    alt: "GOOtester"
  },
  favicon: {
    id: "brand-favicon",
    src: "/assets/brand/favicon.svg",
    width: 32,
    height: 32,
    alt: "GOOtester icon"
  },
  appIcon192: {
    id: "brand-app-icon-192",
    src: "/assets/brand/app-icon-192.svg",
    width: 192,
    height: 192,
    alt: "GOOtester app icon"
  },
  heroPhoneChecklist: {
    id: "hero-phone-checklist",
    src: "/assets/brand/hero-phone-checklist.svg",
    width: 640,
    height: 480,
    alt: "Illustration of an app testing checklist"
  },
  mascotHero: {
    id: "mascot-hero",
    src: "/assets/brand/mascot-hero.svg",
    width: 280,
    height: 280,
    alt: "Goo mascot holding an app testing checklist"
  },
  mascotGoo3d: {
    id: "mascot-goo-3d",
    src: "/assets/brand/mascot-goo-3d.png",
    width: 256,
    height: 256,
    alt: "GOOtester 3D Goo mascot"
  },
  mascotEmpty: {
    id: "mascot-empty",
    src: "/assets/brand/mascot-empty.svg",
    width: 240,
    height: 200,
    alt: "Goo mascot inspecting an empty list"
  },
  mascotSetup: {
    id: "mascot-setup",
    src: "/assets/brand/mascot-setup.svg",
    width: 240,
    height: 200,
    alt: "Goo mascot preparing closed testing configuration"
  },
  mascotProductionReady: {
    id: "mascot-production-ready",
    src: "/assets/brand/mascot-production-ready.svg",
    width: 240,
    height: 200,
    alt: "Goo mascot holding a testing preparation dossier"
  },
  mascotError: {
    id: "mascot-error",
    src: "/assets/brand/mascot-error.svg",
    width: 240,
    height: 200,
    alt: "Goo mascot beside an unplugged cable"
  },
  stepSubmitApp: {
    id: "step-submit-app",
    src: "/assets/brand/step-submit-app.svg",
    width: 120,
    height: 120,
    alt: ""
  },
  stepCheckout: {
    id: "step-checkout",
    src: "/assets/brand/step-checkout.svg",
    width: 120,
    height: 120,
    alt: ""
  },
  stepPlaySetup: {
    id: "step-play-setup",
    src: "/assets/brand/step-play-setup.svg",
    width: 120,
    height: 120,
    alt: ""
  },
  stepHumanTesting: {
    id: "step-human-testing",
    src: "/assets/brand/step-human-testing.svg",
    width: 120,
    height: 120,
    alt: ""
  },
  stepFeedback: {
    id: "step-feedback",
    src: "/assets/brand/step-feedback.svg",
    width: 120,
    height: 120,
    alt: ""
  },
  stepProductionGuide: {
    id: "step-production-guide",
    src: "/assets/brand/step-production-guide.svg",
    width: 120,
    height: 120,
    alt: ""
  },
  emptyFeedback: {
    id: "empty-feedback",
    src: "/assets/brand/empty-feedback.svg",
    width: 200,
    height: 160,
    alt: ""
  },
  emptyOrders: {
    id: "empty-orders",
    src: "/assets/brand/empty-orders.svg",
    width: 200,
    height: 160,
    alt: ""
  },
  emptyDevices: {
    id: "empty-devices",
    src: "/assets/brand/empty-devices.svg",
    width: 200,
    height: 160,
    alt: ""
  },
  emptySupport: {
    id: "empty-support",
    src: "/assets/brand/empty-support.svg",
    width: 200,
    height: 160,
    alt: ""
  },
  emptyAlerts: {
    id: "empty-alerts",
    src: "/assets/brand/empty-alerts.svg",
    width: 200,
    height: 160,
    alt: ""
  },
  emptyReport: {
    id: "empty-report",
    src: "/assets/brand/empty-report.svg",
    width: 200,
    height: 160,
    alt: ""
  },
  ogCard: {
    id: "brand-og-card",
    src: "/assets/brand/og-card.svg",
    width: 1200,
    height: 630,
    alt: "GOOtester — Google Play closed testing, made simple"
  },
  ogCardPng: {
    id: "brand-og-card-png",
    src: "/assets/brand/og-card.png",
    width: 1200,
    height: 630,
    alt: "GOOtester — Google Play closed testing, made simple"
  }
} as const satisfies Record<string, BrandAssetEntry>;

export type BrandAssetKey = keyof typeof BRAND_ASSETS;

export const EMPTY_STATE_ASSET_MAP = {
  apps: BRAND_ASSETS.mascotEmpty,
  feedback: BRAND_ASSETS.emptyFeedback,
  orders: BRAND_ASSETS.emptyOrders,
  devices: BRAND_ASSETS.emptyDevices,
  support: BRAND_ASSETS.emptySupport,
  alerts: BRAND_ASSETS.emptyAlerts,
  report: BRAND_ASSETS.emptyReport,
  error: BRAND_ASSETS.mascotError
} as const;

export const LANDING_STUDIO_ASSETS = {
  heroClosedTestingConsole: {
    id: "hero-closed-testing-console",
    src: "/assets/landing/hero-closed-testing-console.png",
    width: 920,
    height: 686,
    alt: "3D studio illustration of GOOtester Android closed testing workflow showing 12+ consented human testers, 14-day continuity ring, and separate physical-device hardware telemetry"
  },
  pillarHumanTesters: {
    id: "pillar-human-testers",
    src: "/assets/landing/pillar-human-testers.png",
    width: 840,
    height: 564,
    alt: "12 to 25 consented human Android testers connected to a 14-day Google Play closed testing continuity shield"
  },
  pillarPhysicalAdbQa: {
    id: "pillar-physical-adb-qa",
    src: "/assets/landing/pillar-physical-adb-qa.png",
    width: 840,
    height: 564,
    alt: "Physical ARM64 Android smartphone in a hardware diagnostic dock measuring RAM PSS, 60fps UI frame stability, and crash-free execution"
  },
  pillarProductionKit: {
    id: "pillar-production-kit",
    src: "/assets/landing/pillar-production-kit.png",
    width: 840,
    height: 564,
    alt: "Iterative Android App Bundle release blocks (v1, v2, v3) compiling into a cryptographically verified Production Access evidence dossier"
  },
  workflowVibeCodingAab: {
    id: "workflow-vibe-coding-aab",
    src: "/assets/landing/workflow-vibe-coding-aab.png",
    width: 900,
    height: 604,
    alt: "Flutter, Expo, Kotlin, Capacitor, and AI-generated code transforming into a signed Android App Bundle (.aab) for Google Play closed testing"
  },
  hubTools3d: {
    id: "hub-tools-3d",
    src: "/assets/landing/hub-tools-3d.png",
    width: 840,
    height: 468,
    alt: "3D developer workbench with 14-day closed testing timeline slider, dropout calculator, and 16 KB alignment gauge"
  },
  hubCicdIntegrations3d: {
    id: "hub-cicd-integrations-3d",
    src: "/assets/landing/hub-cicd-integrations-3d.png",
    width: 840,
    height: 468,
    alt: "3D continuous integration pipeline connecting Git commits into an automated Android App Bundle (.aab) release gate"
  },
  blogCoverApi36Updates: {
    id: "blog-cover-api36-updates",
    src: "/assets/landing/blog-cover-api36-updates.png",
    width: 840,
    height: 468,
    alt: "Android API 35 and API 36 architectural plates with edge-to-edge system bar compliance shield"
  },
  blogCoverPostLaunch: {
    id: "blog-cover-post-launch",
    src: "/assets/landing/blog-cover-post-launch.png",
    width: 840,
    height: 468,
    alt: "Google Play staged rollout control console showing 10%, 50%, and 100% production release dials and stability radar"
  },
  hubBenchmarks3d: {
    id: "hub-benchmarks-3d",
    src: "/assets/landing/hub-benchmarks-3d.png",
    width: 840,
    height: 468,
    alt: "3D scientific benchmark console showing 14-day survival probability curve for 12, 15, and 25 tester cohorts"
  },
  bofuAgencies3d: {
    id: "bofu-agencies-3d",
    src: "/assets/landing/bofu-agencies-3d.png",
    width: 840,
    height: 468,
    alt: "3D multi-project agency portfolio dock managing client Android closed testing campaigns with zero password sharing"
  },
  bofuGamestudios3d: {
    id: "bofu-gamestudios-3d",
    src: "/assets/landing/bofu-gamestudios-3d.png",
    width: 840,
    height: 468,
    alt: "3D mobile gaming handheld performance rig displaying 60 FPS gauge and ARM64 thermal telemetry"
  },
  hubGlobalI18n3d: {
    id: "hub-global-i18n-3d",
    src: "/assets/landing/hub-global-i18n-3d.png",
    width: 840,
    height: 468,
    alt: "3D architectural developer globe connecting 15 international Google Play closed testing language hubs"
  },
  hubDeclarations3d: {
    id: "hub-declarations-3d",
    src: "/assets/landing/hub-declarations-3d.png",
    width: 840,
    height: 468,
    alt: "3D Android App Content policy compliance shield uniting Health, Financial, Child Safety, and AI declaration modules"
  },
  hubReadinessAudit3d: {
    id: "hub-readiness-audit-3d",
    src: "/assets/landing/hub-readiness-audit-3d.png",
    width: 840,
    height: 468,
    alt: "3D 100-point Google Play pre-submission readiness gauge beside an Android device and signed .aab package"
  },
  blogCoverDevVerification: {
    id: "blog-cover-dev-verification",
    src: "/assets/landing/blog-cover-dev-verification.png",
    width: 840,
    height: 468,
    alt: "3D Android developer cryptographic identity passkey card, signing key, and verified OS installation shield"
  },
  hubVibeBuilders3d: {
    id: "hub-vibe-builders-3d",
    src: "/assets/landing/hub-vibe-builders-3d.png",
    width: 840,
    height: 468,
    alt: "3D AI vibe-coding pipeline converting prompt and code blocks into a signed Google Play Android App Bundle (.aab)"
  }
} as const satisfies Record<string, BrandAssetEntry>;

export const BLOG_CLUSTER_PNG_COVERS: Readonly<Record<string, BrandAssetEntry>> = {
  "policy-compliance": {
    id: "blog-cover-policy",
    src: "/assets/landing/blog-cover-policy.png",
    width: 840,
    height: 468,
    alt: "14-day closed testing compliance vault with 12 active tester nodes and buffer protection"
  },
  "play-console-troubleshooting": {
    id: "blog-cover-troubleshooting",
    src: "/assets/landing/blog-cover-troubleshooting.png",
    width: 840,
    height: 468,
    alt: "Diagnostic lens inspecting Android Play App Signing SHA-1 keys and opt-in routing"
  },
  "rejection-recovery": {
    id: "blog-cover-rejection-recovery",
    src: "/assets/landing/blog-cover-rejection-recovery.png",
    width: 840,
    height: 468,
    alt: "Multi-release recovery staircase leading to Google Play Production Access readiness"
  },
  "frameworks-vibe-coding": {
    id: "blog-cover-frameworks",
    src: "/assets/landing/blog-cover-frameworks.png",
    width: 840,
    height: 468,
    alt: "Code modules and AI prompts packaging into a signed Android App Bundle (.aab)"
  },
  "android-vitals-qa": {
    id: "blog-cover-vitals",
    src: "/assets/landing/blog-cover-vitals.png",
    width: 840,
    height: 468,
    alt: "Physical Android device displaying 60fps UI smoothness, RAM PSS, and crash-free vitals"
  },
  "strategy-comparisons": {
    id: "blog-cover-strategy",
    src: "/assets/landing/blog-cover-strategy.png",
    width: 840,
    height: 468,
    alt: "Engineering comparison scale and strategic decision matrix for Android closed testing models"
  }
} as const;

export function resolveBlogArticlePngCover(slug: string, category: string): BrandAssetEntry {
  const s = (slug || "").toLowerCase();
  if (
    s.includes("api-35") ||
    s.includes("api-36") ||
    s.includes("android-15") ||
    s.includes("android-16") ||
    s.includes("16-kb") ||
    s.includes("16kb") ||
    s.includes("edge-to-edge") ||
    s.includes("photo-picker")
  ) {
    return LANDING_STUDIO_ASSETS.blogCoverApi36Updates;
  }
  if (
    s.includes("github-actions") ||
    s.includes("fastlane") ||
    s.includes("ci-cd") ||
    s.includes("developer-api") ||
    s.includes("automated-release")
  ) {
    return LANDING_STUDIO_ASSETS.hubCicdIntegrations3d;
  }
  if (
    s.includes("staged-rollout") ||
    s.includes("in-app-updates") ||
    s.includes("in-app-feedback") ||
    s.includes("post-launch") ||
    s.includes("pre-registration")
  ) {
    return LANDING_STUDIO_ASSETS.blogCoverPostLaunch;
  }
  if (
    s.includes("verification") ||
    s.includes("trader-status") ||
    s.includes("duns") ||
    s.includes("dormant") ||
    s.includes("limited-distribution")
  ) {
    return LANDING_STUDIO_ASSETS.blogCoverDevVerification;
  }
  if (
    s.includes("declaration") ||
    s.includes("data-safety") ||
    s.includes("child-safety") ||
    s.includes("privacy-policy")
  ) {
    return LANDING_STUDIO_ASSETS.hubDeclarations3d;
  }
  if (
    s.includes("vibe-cod") ||
    s.includes("ai-studio") ||
    s.includes("bolt") ||
    s.includes("lovable") ||
    s.includes("replit") ||
    s.includes("appfunctions")
  ) {
    return LANDING_STUDIO_ASSETS.hubVibeBuilders3d;
  }
  return BLOG_CLUSTER_PNG_COVERS[category] ?? BLOG_CLUSTER_PNG_COVERS["policy-compliance"]!;
}
