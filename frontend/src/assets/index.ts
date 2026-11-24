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
