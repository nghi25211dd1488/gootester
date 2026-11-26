export const tokens = {
  color: {
    bg: "#F7F6EF",
    surface: "#FFFFFF",
    surfaceMuted: "#F0F1E8",
    ink: "#151A16",
    muted: "#525D54",
    border: "#D5D9CE",
    lime: "#C1FA45",
    limeHover: "#ACE82E",
    limeTint: "#EBF9CC",
    nav: "#161E19",
    navInk: "#F5F7F1",
    navMuted: "#B8C4B9",
    success: "#237A2A",
    successBg: "#E9F5E4",
    warning: "#8A5700",
    warningBg: "#FFF1CF",
    danger: "#B42318",
    dangerBg: "#FEECE8",
    info: "#2456B5",
    infoBg: "#E9F0FF",
    focus: "#2456B5"
  },
  space: {
    1: 4,
    2: 8,
    3: 12,
    4: 16,
    5: 20,
    6: 24,
    8: 32,
    10: 40,
    12: 48,
    16: 64,
    24: 96
  },
  radius: {
    sm: 6,
    md: 10,
    lg: 14,
    xl: 20,
    pill: 999
  },
  breakpoint: {
    phoneNarrow: 320,
    phone: 390,
    tablet: 768,
    stack: 920,
    sidebar: 1024,
    desktop: 1280,
    wide: 1440
  },
  layout: {
    publicMax: 1200,
    workspaceMax: 1440,
    sidebarCustomer: 232,
    sidebarAdmin: 248,
    headerHeight: 64,
    mobileHeaderHeight: 56,
    minControlHeight: 44
  }
} as const;

export type SemanticTone =
  | "neutral"
  | "info"
  | "success"
  | "warning"
  | "danger"
  | "lime";

export const OFFICIAL_GOOGLE_CLOSED_TESTING_URL =
  "https://support.google.com/googleplay/android-developer/answer/14151465";

export const APPROVED_CHECKOUT_HOSTS = [
  "checkout.dodopayments.com",
  "test.checkout.dodopayments.com"
] as const;

export function formatMoneyMinor(
  amountMinor: number | null | undefined,
  currency = "USD"
): string {
  if (amountMinor === null || amountMinor === undefined || !Number.isFinite(amountMinor)) {
    return "— / Not measured";
  }
  const major = amountMinor / 100;
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: currency.toUpperCase(),
      minimumFractionDigits: Number.isInteger(major) ? 0 : 2,
      maximumFractionDigits: 2
    }).format(major);
  } catch {
    return `${currency.toUpperCase()} ${major.toFixed(2)}`;
  }
}

export function formatMeasuredMetric(
  value: number | null | undefined,
  status: string | null | undefined,
  unit: string,
  sampleCount?: number | null
): string {
  const normalized = (status || "").toLowerCase();
  if (
    value === null ||
    value === undefined ||
    !Number.isFinite(value) ||
    (normalized && normalized !== "measured")
  ) {
    return "— / Not measured";
  }
  const formatted = Number.isInteger(value) ? String(value) : value.toFixed(2);
  const sampleSuffix =
    typeof sampleCount === "number" && sampleCount > 0 ? ` (n=${sampleCount})` : "";
  return `${formatted} ${unit}${sampleSuffix}`;
}

export function formatTimestampUtc(iso: string | null | undefined): string {
  if (!iso) return "Not recorded";
  const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(iso.trim())
    ? `${iso.trim().replace(" ", "T")}Z`
    : iso;
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) return "Not recorded";
  return `${date.toISOString().replace("T", " ").slice(0, 16)} UTC`;
}

export function safeLocalNextPath(raw: string | null | undefined, fallback = "/app"): string {
  if (!raw || typeof raw !== "string") return fallback;
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.includes("\\")) {
    return fallback;
  }
  if (/^\/[a-z]+:/i.test(trimmed)) return fallback;
  return trimmed;
}

export const CANONICAL_ORIGINS = {
  public: "https://gootester.com",
  dashboard: "https://dashboard.gootester.com",
  admin: "https://admin.gootester.com"
} as const;

export function resolveSubdomainAwareHref(rawHref: string, currentHostname?: string): string {
  const trimmed = (rawHref || "").trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) {
    return trimmed;
  }
  const host = (
    currentHostname ??
    (typeof window !== "undefined" && window.location ? window.location.hostname : "")
  )
    .trim()
    .toLowerCase();

  const isStagingFamily =
    host === "staging.gootester.com" ||
    host === "staging-dashboard.gootester.com" ||
    host === "staging-admin.gootester.com";
  const origins = isStagingFamily
    ? {
        public: "https://staging.gootester.com",
        dashboard: "https://staging-dashboard.gootester.com",
        admin: "https://staging-admin.gootester.com"
      }
    : CANONICAL_ORIGINS;

  const isMain = host === "gootester.com" || host === "www.gootester.com" || host === "staging.gootester.com";
  const isDash = host === "dashboard.gootester.com" || host === "staging-dashboard.gootester.com";
  const isAdmin = host === "admin.gootester.com" || host === "staging-admin.gootester.com";
  if (!isMain && !isDash && !isAdmin) {
    return trimmed;
  }

  const pathOnly = trimmed.split("?")[0]?.split("#")[0] || "/";
  const isAdminPath = pathOnly === "/admin" || pathOnly.startsWith("/admin/");
  const isCustomerOrAuthPath =
    pathOnly === "/app" ||
    pathOnly.startsWith("/app/") ||
    pathOnly === "/dashboard" ||
    pathOnly === "/console" ||
    pathOnly === "/login" ||
    pathOnly === "/register" ||
    pathOnly === "/verify-email" ||
    pathOnly === "/forgot-password" ||
    pathOnly === "/reset-password";
  const isPublicMarketingPath =
    pathOnly === "/" ||
    pathOnly === "/pricing" ||
    pathOnly === "/how-it-works" ||
    pathOnly === "/faq" ||
    pathOnly === "/support" ||
    pathOnly.startsWith("/legal/");

  if (isMain) {
    if (isAdminPath) return `${origins.admin}${trimmed}`;
    if (isCustomerOrAuthPath) return `${origins.dashboard}${trimmed}`;
    return trimmed;
  }
  if (isDash) {
    if (isAdminPath) return `${origins.admin}${trimmed}`;
    if (isPublicMarketingPath) return `${origins.public}${trimmed}`;
    return trimmed;
  }
  if (isAdmin) {
    if (pathOnly === "/app" || pathOnly.startsWith("/app/") || pathOnly === "/register") {
      return `${origins.dashboard}${trimmed}`;
    }
    if (isPublicMarketingPath) return `${origins.public}${trimmed}`;
    return trimmed;
  }
  return trimmed;
}

export function safeExternalHref(
  raw: string | null | undefined,
  allowedHosts?: readonly string[]
): string | null {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) return trimmed;
  if (trimmed.startsWith("#")) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return null;
    if (allowedHosts && allowedHosts.length > 0 && !allowedHosts.includes(parsed.hostname)) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}
