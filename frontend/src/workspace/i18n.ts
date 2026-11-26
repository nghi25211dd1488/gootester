/**
 * GOOtester V13.2 — Internationalized Workspace UI Dictionary & Deterministic Command Matcher
 * -------------------------------------------------------------------------------------------
 * Complete English (`en`), Vietnamese (`vi`), and Japanese (`ja`) UI strings and command aliases
 * for the Studio Chat workspace, Mission Control HUD, App Operations Hub, Quick Menu, and toasts.
 * Zero hardcoded raw DB enum strings exposed in UI; language switches via `?lang=` (zero storage).
 */
import type { WorkspaceLocale } from "./types";

export interface WorkspaceStrings {
  brandTitle: string;
  brandSubtitle: string;
  searchPlaceholder: string;
  searchShort: string;
  searchShortcut: string;
  conversationsLabel: string;
  myApplicationsLabel: string;
  supportLabel: string;
  quickToolsLabel: string;
  connectAppShort: string;
  connectAppSub: string;
  composerPlaceholder: string;
  composerCompactPlaceholder: string;
  composerSupportPlaceholder: string;
  composerHint: string;
  askFabLabel: string;
  collapseComposer: string;
  hideChatBar: string;
  showChatBar: string;
  focusModeHiddenToast: string;
  focusModeShownToast: string;
  quickActionsLabel: string;
  securityNoticeLabel: string;
  securityNoticeBody: string;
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
  navWorkspace: string;
  navChat: string;
  navApps: string;
  navMyApps: string;
  navPlans: string;
  navHub: string;
  navBilling: string;
  navTools: string;
  navSupport: string;
  navSettings: string;
  // Quick Menu & Locale
  quickMenuLabel: string;
  themeDarkLabel: string;
  themeLightLabel: string;
  languageLabel: string;
  languageSwitchedToast: string;
  themeSwitchedDarkToast: string;
  themeSwitchedLightToast: string;
  // Copy & Toast feedback
  copyLabel: string;
  copiedLabel: string;
  copiedToastPrefix: string;
  copyAllAnswers: string;
  copiedAllAnswersToast: string;
  // Mission Control HUD (6-Step Google Play Journey)
  missionLabel: string;
  stepPlan: string;
  stepPay: string;
  stepConnect: string;
  stepPlaySetup: string;
  stepTesting: string;
  stepProduction: string;
  hudNewSummary: string;
  hudChoosePlanCta: string;
  hudPendingSummary: string;
  hudReviewSummary: string;
  hudVerifyPaymentCta: string;
  hudViewOrderCta: string;
  hudPaidSummary: string;
  hudConnectAppCta: string;
  hudSetupSummary: string;
  hudCopyGroupCta: string;
  hudAutoSyncCta: string;
  hudCompleteSetupCta: string;
  hudWaitingSummary: string;
  hudQaEvidenceCta: string;
  hudUploadApkCta: string;
  hudProductionKitCta: string;
  hudCompletedSummary: string;
  hudFinalReportCta: string;
  hudTestNextAppCta: string;
  hudObservedOptIns: string;
  hudHardwareQa: string;
  hudDayTemplate: string;
  hudClockNotStarted: string;
  hudSyncingTelemetry: string;
  hudRecordedLabel: string;
  // App Operations Hub 5 Tabs
  hubTabQaStatus: string;
  hubTabEvidence: string;
  hubTabUploadApk: string;
  hubTabProductionKit: string;
  hubTabReportSettings: string;
  // Setup Speed-Run
  setupAutoSyncCalloutTitle: string;
  setupAutoSyncCalloutBody: string;
}

const EN_STRINGS: WorkspaceStrings = {
  brandTitle: "Workspace",
  brandSubtitle: "Android testing, simplified.",
  searchPlaceholder: "Search anything",
  searchShort: "Search",
  searchShortcut: "⌘ K",
  conversationsLabel: "CONVERSATIONS",
  myApplicationsLabel: "MY APPLICATIONS",
  supportLabel: "SUPPORT",
  quickToolsLabel: "QUICK TOOLS",
  connectAppShort: "Connect an app",
  connectAppSub: "After purchase",
  composerPlaceholder: "Ask GOOtester or type a command…",
  composerCompactPlaceholder: "Ask GOO or /command…",
  composerSupportPlaceholder: "Write a reply to this support ticket (never paste passwords or API keys)…",
  composerHint: "Try /status or /plan",
  askFabLabel: "Ask GOO",
  collapseComposer: "Collapse chat bar",
  hideChatBar: "Hide chat bar",
  showChatBar: "Show chat bar",
  focusModeHiddenToast: "Chat bar hidden · Tap Ask GOO or press Ctrl/Cmd+. to restore",
  focusModeShownToast: "Chat bar restored",
  quickActionsLabel: "Quick actions",
  securityNoticeLabel: "Verified server truth & privacy guard",
  securityNoticeBody:
    "Verified server truth · Never paste private keys, Service Account JSON, API tokens, or card numbers in chat.",
  sendMessage: "Send message",
  toolsLabel: "Tools",
  attachmentsLabel: "Quick actions & attachments",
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
  openClassicView: "Classic dashboard",
  retry: "Retry",
  detailsHeading: "Details",
  close: "Close",
  sandboxBadge: "Sandbox",
  unknownMessageNotice: "This update uses a newer format — refresh or open the full view.",
  notMeasured: "Not measured",
  humanVsQaDisclaimer: "Automated physical-device QA is supplemental and separate from consented human testers.",
  googleIndependenceDisclaimer: "Google Play makes its own production access decision independently.",
  navWorkspace: "Workspace",
  navChat: "Chat",
  navApps: "Apps",
  navMyApps: "My Apps",
  navPlans: "Plans",
  navHub: "Hub",
  navBilling: "Billing",
  navTools: "Tools",
  navSupport: "Support",
  navSettings: "Settings",
  quickMenuLabel: "Workspace quick menu",
  themeDarkLabel: "Dark theme",
  themeLightLabel: "Light theme",
  languageLabel: "Language",
  languageSwitchedToast: "Language switched to English",
  themeSwitchedDarkToast: "Switched to Dark theme",
  themeSwitchedLightToast: "Switched to Light theme",
  copyLabel: "Copy",
  copiedLabel: "Copied ✓",
  copiedToastPrefix: "Copied",
  copyAllAnswers: "Copy All Answers",
  copiedAllAnswersToast: "Copied all Production Kit answers",
  missionLabel: "Google Play production journey",
  stepPlan: "Plan",
  stepPay: "Pay",
  stepConnect: "Connect",
  stepPlaySetup: "Play Setup",
  stepTesting: "14-Day Test",
  stepProduction: "Production",
  hudNewSummary: "12–25 real testers · 14 days · No package ID needed before payment",
  hudChoosePlanCta: "Choose Plan ($6+)",
  hudPendingSummary: "Confirming payment with server · Do not pay twice",
  hudReviewSummary: "Order under payment review · No duplicate payment needed",
  hudVerifyPaymentCta: "Verify Payment",
  hudViewOrderCta: "View Order",
  hudPaidSummary: "Plan ready · Connect your Android app to start Play setup",
  hudConnectAppCta: "Connect App Now",
  hudSetupSummary: "Add gootester-community@googlegroups.com in Play Console closed testing",
  hudCopyGroupCta: "Copy gootester-community@googlegroups.com",
  hudAutoSyncCta: "Play Auto-Sync",
  hudCompleteSetupCta: "Complete Setup",
  hudWaitingSummary: "Setup submitted · Service clock starts once testers opt in",
  hudQaEvidenceCta: "QA & Evidence",
  hudUploadApkCta: "Upload APK",
  hudProductionKitCta: "Production Kit",
  hudCompletedSummary: "14-day testing window completed · Review evidence & Play kit",
  hudFinalReportCta: "Final Report",
  hudTestNextAppCta: "Test Next App",
  hudObservedOptIns: "Observed Opt-ins",
  hudHardwareQa: "Hardware QA",
  hudDayTemplate: "Day {day} / {target}",
  hudClockNotStarted: "Clock: Not started",
  hudSyncingTelemetry: "Syncing telemetry…",
  hudRecordedLabel: "Recorded",
  hubTabQaStatus: "QA & Status",
  hubTabEvidence: "Evidence",
  hubTabUploadApk: "Upload APK",
  hubTabProductionKit: "Production Kit",
  hubTabReportSettings: "Report & Settings",
  setupAutoSyncCalloutTitle: "Skip manual steps: 1-Click Play Auto-Sync",
  setupAutoSyncCalloutBody:
    "Merge gootester-community@googlegroups.com into your Play Closed Testing track via the dedicated zero-retention Play API modal."
};

const VI_STRINGS: Partial<WorkspaceStrings> = {
  brandSubtitle: "Kiểm thử Android, đơn giản hóa.",
  searchPlaceholder: "Tìm kiếm mọi thứ",
  searchShort: "Tìm kiếm",
  conversationsLabel: "HỘI THOẠI",
  myApplicationsLabel: "ỨNG DỤNG CỦA TÔI",
  supportLabel: "HỖ TRỢ",
  quickToolsLabel: "CÔNG CỤ NHANH",
  connectAppShort: "Kết nối ứng dụng",
  connectAppSub: "Sau khi thanh toán",
  composerPlaceholder: "Hỏi GOOtester hoặc nhập lệnh (/plan, /status)…",
  composerCompactPlaceholder: "Hỏi GOO hoặc /lệnh…",
  composerSupportPlaceholder: "Trả lời yêu cầu hỗ trợ (không dán mật khẩu hoặc khóa API)…",
  composerHint: "Thử /status hoặc /plan",
  askFabLabel: "Hỏi GOO",
  collapseComposer: "Thu gọn thanh chat",
  hideChatBar: "Ẩn thanh chat",
  showChatBar: "Hiện thanh chat",
  focusModeHiddenToast: "Đã ẩn thanh chat · Nhấn Hỏi GOO hoặc Ctrl/Cmd+. để mở lại",
  focusModeShownToast: "Đã hiện thanh chat",
  quickActionsLabel: "Thao tác nhanh",
  securityNoticeLabel: "Dữ liệu máy chủ & bảo vệ bí mật",
  securityNoticeBody:
    "Dữ liệu xác thực từ máy chủ · Không dán khóa riêng, Service Account JSON, mã API hoặc số thẻ vào khung chat.",
  sendMessage: "Gửi tin nhắn",
  toolsLabel: "Công cụ",
  attachmentsLabel: "Thao tác nhanh & tệp đính kèm",
  skipReveal: "Bỏ qua",
  loadEarlier: "Tải tin nhắn cũ hơn",
  showNewer: "Hiện tin nhắn mới hơn",
  newUpdatePill: "Cập nhật mới ↓",
  offlineBanner: "Ngoại tuyến — đang hiển thị trạng thái đồng bộ gần nhất. Thao tác thanh toán tạm dừng.",
  staleLabel: "Chưa mới nhất",
  reconnectBtn: "Kết nối lại",
  sessionExpiredTitle: "Phiên đăng nhập đã hết hạn",
  sessionExpiredBody: "Đăng nhập lại để tiếp tục an toàn. Dữ liệu phiên cũ đã được xóa khỏi bộ nhớ.",
  signInAgain: "Đăng nhập lại",
  openClassicView: "Giao diện cổ điển",
  retry: "Thử lại",
  detailsHeading: "Chi tiết",
  close: "Đóng",
  sandboxBadge: "Sandbox",
  unknownMessageNotice: "Bản cập nhật này dùng định dạng mới hơn — hãy tải lại hoặc mở giao diện đầy đủ.",
  notMeasured: "Chưa đo",
  humanVsQaDisclaimer: "Kiểm thử thiết bị vật lý tự động chỉ bổ trợ và tách biệt với người kiểm thử thật.",
  googleIndependenceDisclaimer: "Google Play đưa ra quyết định cấp quyền Production một cách độc lập.",
  navWorkspace: "Không gian",
  navChat: "Chat",
  navApps: "Ứng dụng",
  navMyApps: "Ứng dụng",
  navPlans: "Gói dịch vụ",
  navHub: "Trung tâm",
  navBilling: "Thanh toán",
  navTools: "Công cụ",
  navSupport: "Hỗ trợ",
  navSettings: "Cài đặt",
  quickMenuLabel: "Menu nhanh",
  themeDarkLabel: "Giao diện tối",
  themeLightLabel: "Giao diện sáng",
  languageLabel: "Ngôn ngữ",
  languageSwitchedToast: "Đã chuyển sang Tiếng Việt",
  themeSwitchedDarkToast: "Đã chuyển sang giao diện tối",
  themeSwitchedLightToast: "Đã chuyển sang giao diện sáng",
  copyLabel: "Sao chép",
  copiedLabel: "Đã chép ✓",
  copiedToastPrefix: "Đã sao chép",
  copyAllAnswers: "Sao chép tất cả câu trả lời",
  copiedAllAnswersToast: "Đã sao chép toàn bộ bộ câu trả lời Production",
  missionLabel: "Hành trình lên Production trên Google Play",
  stepPlan: "Chọn gói",
  stepPay: "Thanh toán",
  stepConnect: "Kết nối",
  stepPlaySetup: "Cài đặt Play",
  stepTesting: "Test 14 ngày",
  stepProduction: "Production",
  hudNewSummary: "12–25 tester thật · 14 ngày · Không cần Package ID trước khi thanh toán",
  hudChoosePlanCta: "Chọn gói ($6+)",
  hudPendingSummary: "Đang xác minh thanh toán với máy chủ · Không thanh toán lại",
  hudReviewSummary: "Đơn hàng đang chờ xét duyệt · Không cần thanh toán lại",
  hudVerifyPaymentCta: "Xác minh thanh toán",
  hudViewOrderCta: "Xem đơn hàng",
  hudPaidSummary: "Gói đã sẵn sàng · Kết nối ứng dụng Android để bắt đầu cài đặt Play",
  hudConnectAppCta: "Kết nối ứng dụng",
  hudSetupSummary: "Thêm gootester-community@googlegroups.com vào kênh Closed Testing trên Play Console",
  hudCopyGroupCta: "Chép gootester-community@googlegroups.com",
  hudAutoSyncCta: "Play Auto-Sync",
  hudCompleteSetupCta: "Hoàn tất cài đặt",
  hudWaitingSummary: "Đã gửi cài đặt · Đồng hồ 14 ngày bắt đầu khi tester tham gia",
  hudQaEvidenceCta: "QA & Bằng chứng",
  hudUploadApkCta: "Tải lên APK",
  hudProductionKitCta: "Bộ câu trả lời",
  hudCompletedSummary: "Hoàn tất chu kỳ 14 ngày · Xem báo cáo & bộ câu trả lời Play",
  hudFinalReportCta: "Báo cáo cuối",
  hudTestNextAppCta: "Test ứng dụng mới",
  hudObservedOptIns: "Opt-in ghi nhận",
  hudHardwareQa: "QA thiết bị",
  hudDayTemplate: "Ngày {day} / {target}",
  hudClockNotStarted: "Đồng hồ: Chưa bắt đầu",
  hudSyncingTelemetry: "Đang đồng bộ…",
  hudRecordedLabel: "Đã ghi nhận",
  hubTabQaStatus: "QA & Tiến độ",
  hubTabEvidence: "Bằng chứng",
  hubTabUploadApk: "Tải APK",
  hubTabProductionKit: "Bộ Production",
  hubTabReportSettings: "Báo cáo & Cài đặt",
  setupAutoSyncCalloutTitle: "Bỏ qua thao tác thủ công: 1-Click Play Auto-Sync",
  setupAutoSyncCalloutBody:
    "Tự động thêm gootester-community@googlegroups.com vào kênh Closed Testing qua biểu mẫu bảo mật không lưu khóa."
};

const JA_STRINGS: Partial<WorkspaceStrings> = {
  brandSubtitle: "Androidテストをシンプルに。",
  searchPlaceholder: "検索する",
  searchShort: "検索",
  conversationsLabel: "スレッド",
  myApplicationsLabel: "マイアプリ",
  supportLabel: "サポート",
  quickToolsLabel: "クイックツール",
  connectAppShort: "アプリを接続",
  connectAppSub: "購入後",
  composerPlaceholder: "GOOtesterに質問またはコマンド入力 (/plan, /status)…",
  composerCompactPlaceholder: "GOOに質問または /コマンド…",
  composerSupportPlaceholder: "サポートへの返信を入力（パスワードやAPIキーは貼らないでください）…",
  composerHint: "/status や /plan を試す",
  askFabLabel: "GOOに聞く",
  collapseComposer: "チャットバーを折りたたむ",
  hideChatBar: "チャットバーを隠す",
  showChatBar: "チャットバーを表示",
  focusModeHiddenToast: "チャットバーを非表示にしました · GOOに聞く または Ctrl/Cmd+. で再表示",
  focusModeShownToast: "チャットバーを表示しました",
  quickActionsLabel: "クイック操作",
  securityNoticeLabel: "サーバー検証データと機密保護",
  securityNoticeBody:
    "サーバー検証済みデータ · 秘密鍵、Service Account JSON、APIトークン、カード番号をチャットに貼らないでください。",
  sendMessage: "送信",
  toolsLabel: "ツール",
  attachmentsLabel: "クイック操作と添付",
  skipReveal: "スキップ",
  loadEarlier: "過去のメッセージを読み込む",
  showNewer: "新しいメッセージを表示",
  newUpdatePill: "新しい更新 ↓",
  offlineBanner: "オフライン — 最後の同期状態を表示しています。決済・アカウント操作は一時停止中です。",
  staleLabel: "未同期",
  reconnectBtn: "再接続して同期",
  sessionExpiredTitle: "セッションの有効期限が切れました",
  sessionExpiredBody: "安全に続行するため再ログインしてください。以前の画面データはメモリから消去されました。",
  signInAgain: "再ログイン",
  openClassicView: "クラシック画面",
  retry: "再試行",
  detailsHeading: "詳細",
  close: "閉じる",
  sandboxBadge: "Sandbox",
  unknownMessageNotice: "この更新は新しい形式です — 再読み込みまたは完全表示を開いてください。",
  notMeasured: "未計測",
  humanVsQaDisclaimer: "自動実機QAは補助機能であり、同意済み人間テスターとは分離されています。",
  googleIndependenceDisclaimer: "Google Playは独自に製品版アクセスを審査・決定します。",
  navWorkspace: "ワークスペース",
  navChat: "チャット",
  navApps: "アプリ",
  navMyApps: "マイアプリ",
  navPlans: "プラン",
  navHub: "ハブ",
  navBilling: "請求",
  navTools: "ツール",
  navSupport: "サポート",
  navSettings: "設定",
  quickMenuLabel: "クイックメニュー",
  themeDarkLabel: "ダークテーマ",
  themeLightLabel: "ライトテーマ",
  languageLabel: "言語",
  languageSwitchedToast: "日本語に切り替えました",
  themeSwitchedDarkToast: "ダークテーマに切り替えました",
  themeSwitchedLightToast: "ライトテーマに切り替えました",
  copyLabel: "コピー",
  copiedLabel: "コピー済み ✓",
  copiedToastPrefix: "コピーしました",
  copyAllAnswers: "すべての回答をコピー",
  copiedAllAnswersToast: "Production回答キットをすべてコピーしました",
  missionLabel: "Google Play 製品版リリース進捗",
  stepPlan: "プラン",
  stepPay: "決済",
  stepConnect: "アプリ接続",
  stepPlaySetup: "Play設定",
  stepTesting: "14日間テスト",
  stepProduction: "製品版申請",
  hudNewSummary: "12〜25名の実テスター · 14日間 · 決済前のパッケージID入力は不要",
  hudChoosePlanCta: "プランを選ぶ ($6〜)",
  hudPendingSummary: "サーバーで決済を確認中 · 重複決済は不要です",
  hudReviewSummary: "注文を確認中です · 重複決済は不要です",
  hudVerifyPaymentCta: "決済を確認",
  hudViewOrderCta: "注文を表示",
  hudPaidSummary: "プラン準備完了 · Androidアプリを接続してPlay設定へ",
  hudConnectAppCta: "アプリを接続",
  hudSetupSummary: "Play Consoleのクローズドテストに gootester-community@googlegroups.com を追加",
  hudCopyGroupCta: "gootester-community@googlegroups.com をコピー",
  hudAutoSyncCta: "Play Auto-Sync",
  hudCompleteSetupCta: "設定を完了",
  hudWaitingSummary: "設定提出済み · テスター参加確認後に14日間の計測を開始します",
  hudQaEvidenceCta: "QAと証跡",
  hudUploadApkCta: "APKアップロード",
  hudProductionKitCta: "申請回答キット",
  hudCompletedSummary: "14日間のテスト期間完了 · レポートと申請回答キットを確認",
  hudFinalReportCta: "最終レポート",
  hudTestNextAppCta: "次のアプリをテスト",
  hudObservedOptIns: "確認済みオプトイン",
  hudHardwareQa: "実機QA",
  hudDayTemplate: "{day} / {target} 日目",
  hudClockNotStarted: "計測: 未開始",
  hudSyncingTelemetry: "同期中…",
  hudRecordedLabel: "記録済み",
  hubTabQaStatus: "QA・進捗",
  hubTabEvidence: "証跡",
  hubTabUploadApk: "APK送信",
  hubTabProductionKit: "申請キット",
  hubTabReportSettings: "レポート・設定",
  setupAutoSyncCalloutTitle: "手動設定をスキップ: 1クリック Play Auto-Sync",
  setupAutoSyncCalloutBody:
    "認証情報を保存しない専用フォームから Play Console クローズドテストへ gootester-community@googlegroups.com を安全に追加します。"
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
    description: "Manage theme, reduced motion, language, profile, and API keys",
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
