/**
 * GOOtester V13 — Internationalized Workspace UI Dictionary & Deterministic Command Matcher
 * -----------------------------------------------------------------------------------------
 * Default English + pilot Vietnamese (`vi`) & Japanese (`ja`) UI strings and command aliases.
 * Zero hardcoded raw DB enum strings exposed in UI.
 */
import type { WorkspaceLocale } from "./types";

export interface WorkspaceStrings {
  brandTitle: string;
  brandSubtitle: string;
  searchPlaceholder: string;
  searchShortcut: string;
  conversationsLabel: string;
  myApplicationsLabel: string;
  supportLabel: string;
  quickToolsLabel: string;
  connectAppShort: string;
  connectAppSub: string;
  composerPlaceholder: string;
  composerSupportPlaceholder: string;
  composerHint: string;
  sendMessage: string;
  toolsLabel: string;
  attachmentsLabel: string;
  skipReveal: string;
  loadEarlier: string;
  showNewer: string;
  newUpdatePill: string;
  offlineBanner: string;
  staleLabel: string;
  reconnectBtn: string;
  sessionExpiredTitle: string;
  sessionExpiredBody: string;
  signInAgain: string;
  openClassicView: string;
  retry: string;
  detailsHeading: string;
  close: string;
  sandboxBadge: string;
  unknownMessageNotice: string;
  notMeasured: string;
  humanVsQaDisclaimer: string;
  googleIndependenceDisclaimer: string;
  navChat: string;
  navApps: string;
  navPlans: string;
  navBilling: string;
  navTools: string;
  navSupport: string;
  navSettings: string;
}

const EN_STRINGS: WorkspaceStrings = {
  brandTitle: "Workspace",
  brandSubtitle: "Android testing, simplified.",
  searchPlaceholder: "Search anything",
  searchShortcut: "⌘ K",
  conversationsLabel: "CONVERSATIONS",
  myApplicationsLabel: "MY APPLICATIONS",
  supportLabel: "SUPPORT",
  quickToolsLabel: "QUICK TOOLS",
  connectAppShort: "Connect an app",
  connectAppSub: "After purchase",
  composerPlaceholder: "Ask GOOtester or type a command…",
  composerSupportPlaceholder: "Write a reply to this support ticket (never paste passwords or API keys)…",
  composerHint: "Try /status or /plan",
  sendMessage: "Send message",
  toolsLabel: "Tools",
  attachmentsLabel: "Attachments",
  skipReveal: "Skip",
  loadEarlier: "Load earlier messages",
  showNewer: "Show newer messages",
  newUpdatePill: "New update ↓",
  offlineBanner: "Offline — showing last synced state. Financial & account actions are paused.",
  staleLabel: "Stale",
  reconnectBtn: "Reconnect & sync",
  sessionExpiredTitle: "Your session has expired",
  sessionExpiredBody: "Sign in again to continue safely. Previous workspace views were cleared from memory.",
  signInAgain: "Sign in again",
  openClassicView: "Open classic dashboard",
  retry: "Retry",
  detailsHeading: "Details",
  close: "Close",
  sandboxBadge: "Sandbox",
  unknownMessageNotice: "This update uses a newer format — refresh or open the full view.",
  notMeasured: "Not measured",
  humanVsQaDisclaimer: "Automated physical-device QA is supplemental and separate from consented human testers.",
  googleIndependenceDisclaimer: "Google Play makes its own production access decision independently.",
  navChat: "Chat",
  navApps: "Apps",
  navPlans: "Plans",
  navBilling: "Billing",
  navTools: "Tools",
  navSupport: "Support",
  navSettings: "Settings"
};

const VI_STRINGS: Partial<WorkspaceStrings> = {
  brandSubtitle: "Kiểm thử Android, đơn giản hóa.",
  searchPlaceholder: "Tìm kiếm mọi thứ",
  composerPlaceholder: "Hỏi GOOtester hoặc nhập lệnh (/plan, /status)…",
  composerHint: "Thử /status hoặc /plan",
  sendMessage: "Gửi tin nhắn",
  toolsLabel: "Công cụ",
  skipReveal: "Bỏ qua",
  loadEarlier: "Tải tin nhắn cũ hơn",
  newUpdatePill: "Cập nhật mới ↓",
  retry: "Thử lại",
  close: "Đóng",
  notMeasured: "Chưa đo"
};

const JA_STRINGS: Partial<WorkspaceStrings> = {
  brandSubtitle: "Androidテストをシンプルに。",
  searchPlaceholder: "検索する",
  composerPlaceholder: "GOOtesterに質問またはコマンド入力 (/plan, /status)…",
  composerHint: "/status や /plan を試す",
  sendMessage: "送信",
  toolsLabel: "ツール",
  skipReveal: "スキップ",
  loadEarlier: "過去のメッセージを読み込む",
  newUpdatePill: "新しい更新 ↓",
  retry: "再試行",
  close: "閉じる",
  notMeasured: "未計測"
};

export function getWorkspaceStrings(locale: WorkspaceLocale = "en"): WorkspaceStrings {
  if (locale === "vi") return { ...EN_STRINGS, ...VI_STRINGS };
  if (locale === "ja") return { ...EN_STRINGS, ...JA_STRINGS };
  return EN_STRINGS;
}

export interface LocalCommandItem {
  id: string;
  command: string;
  label: string;
  aliases: string[];
  description: string;
  target: "plans" | "connect" | "status" | "report" | "upload" | "billing" | "support" | "tools" | "settings" | "apps" | "help";
}

export const WORKSPACE_COMMANDS: ReadonlyArray<LocalCommandItem> = [
  {
    id: "cmd_plan",
    command: "/plan",
    label: "Buy a testing plan",
    aliases: ["buy a plan", "choose plan", "pricing", "mua gói", "chọn gói", "プラン", "購入"],
    description: "View live server pricing and start checkout",
    target: "plans"
  },
  {
    id: "cmd_connect",
    command: "/connect",
    label: "Connect an Android app",
    aliases: ["connect app", "bind app", "kết nối app", "gắn app", "アプリ接続"],
    description: "Bind an available purchased plan to an app",
    target: "connect"
  },
  {
    id: "cmd_status",
    command: "/status",
    label: "Check testing progress",
    aliases: ["check progress", "status", "tiến độ", "trạng thái", "ステータス", "進捗"],
    description: "Inspect current app service window and QA status",
    target: "status"
  },
  {
    id: "cmd_report",
    command: "/report",
    label: "Open QA & final report",
    aliases: ["view report", "results", "báo cáo", "kết quả", "レポート", "結果"],
    description: "Review observed vitals, screenshots, and production guidance",
    target: "report"
  },
  {
    id: "cmd_upload",
    command: "/upload",
    label: "Upload Android release (.apk)",
    aliases: ["upload apk", "release", "tải lên", "アップロード"],
    description: "Upload a compiled .apk binary for supplemental QA",
    target: "upload"
  },
  {
    id: "cmd_billing",
    command: "/billing",
    label: "Billing, orders & refunds",
    aliases: ["orders", "invoices", "receipts", "hóa đơn", "hoàn tiền", "請求", "返金"],
    description: "Review orders, immutable receipts, and owned plans",
    target: "billing"
  },
  {
    id: "cmd_support",
    command: "/support",
    label: "Support inbox & tickets",
    aliases: ["help desk", "ticket", "hỗ trợ", "liên hệ", "サポート", "問い合わせ"],
    description: "Open existing tickets or create a support request",
    target: "support"
  },
  {
    id: "cmd_tools",
    command: "/tools",
    label: "Developer tools, MCP & webhooks",
    aliases: ["integrations", "ci", "mcp", "webhooks", "pairing"],
    description: "Configure webhooks, agent pairing, and IDE starter kit",
    target: "tools"
  },
  {
    id: "cmd_settings",
    command: "/settings",
    label: "Account, theme & API keys",
    aliases: ["preferences", "theme", "security", "api keys"],
    description: "Manage theme, reduced motion, profile, and API keys",
    target: "settings"
  },
  {
    id: "cmd_help",
    command: "/help",
    label: "Workspace commands & help",
    aliases: ["commands", "trợ giúp", "ヘルプ"],
    description: "See supported commands and guidance",
    target: "help"
  }
];

export function formatMinorUsd(amountCents: number | null | undefined, currency = "USD"): string {
  if (amountCents === null || amountCents === undefined || !Number.isFinite(amountCents)) {
    return "—";
  }
  const major = amountCents / 100;
  const code = (currency || "USD").toUpperCase();
  if (code === "USD") {
    return Number.isInteger(major) ? `$${major}` : `$${major.toFixed(2)}`;
  }
  return `${major.toFixed(2)} ${code}`;
}

export function formatExactMinorUsd(amountCents: number | null | undefined, currency = "USD"): string {
  if (amountCents === null || amountCents === undefined || !Number.isFinite(amountCents)) {
    return "—";
  }
  const major = (amountCents / 100).toFixed(2);
  const code = (currency || "USD").toUpperCase();
  return code === "USD" ? `$${major} USD` : `${major} ${code}`;
}

const WORKSPACE_INTL_LOCALE: Record<WorkspaceLocale, string> = {
  en: "en-US",
  vi: "vi-VN",
  ja: "ja-JP"
};

export function resolveWorkspaceIntlLocale(locale: WorkspaceLocale = "en"): string {
  return WORKSPACE_INTL_LOCALE[locale] || "en-US";
}

export function formatShortTime(iso: string | null | undefined, locale: WorkspaceLocale = "en"): string {
  if (!iso) return "";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "";
  try {
    return new Date(ms).toLocaleTimeString(resolveWorkspaceIntlLocale(locale), { hour: "2-digit", minute: "2-digit" });
  } catch {
    return iso.slice(11, 16);
  }
}

export function formatShortDate(iso: string | null | undefined, locale: WorkspaceLocale = "en"): string {
  const todayLabel = locale === "vi" ? "Hôm nay" : locale === "ja" ? "今日" : "Today";
  if (!iso) return todayLabel;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return todayLabel;
  try {
    return new Date(ms).toLocaleDateString(resolveWorkspaceIntlLocale(locale), {
      month: "short",
      day: "numeric",
      year: "numeric"
    });
  } catch {
    return iso.slice(0, 10);
  }
}

export function formatMeasuredMetric(value: number | null | undefined, suffix = ""): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "Not measured";
  }
  return suffix ? `${value}${suffix}` : String(value);
}
