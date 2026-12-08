export type FrameworkPlaybookSlug =
  | "flutter"
  | "expo-react-native"
  | "react-native-cli"
  | "kotlin-jetpack-compose"
  | "kotlin-multiplatform"
  | "capacitor-ionic"
  | "google-ai-studio"
  | "cursor-lovable-bolt"
  | "unity"
  | "godot"
  | "dotnet-maui"
  | "tauri-pwa-twa"
  | "replit-agent-android"
  | "windsurf-claude-code-android"
  | "bolt-new-to-google-play"
  | "lovable-supabase-android"
  | "lynx-js-android"
  | "jetpack-compose-ai-studio"
  | "flutterflow"
  | "thunkable"
  | "kodular-app-inventor"
  | "bubble-median-wrapper"
  | "construct-3-gdevelop"
  | "unreal-engine-android"
  | "nativescript"
  | "cordova-apache"
  | "libgdx-android"
  | "defold-gamemaker-android";

export type PlayConsoleErrorSlug =
  | "item-not-found-testing-url"
  | "app-not-available-for-this-account"
  | "production-access-more-testing-required"
  | "google-sign-in-api-exception-10"
  | "version-code-already-used"
  | "wrong-upload-key-sha1-mismatch"
  | "16kb-memory-page-size-not-supported"
  | "read-media-images-video-policy-violation"
  | "foreground-service-type-missing-or-rejected"
  | "advertising-id-manifest-declaration-mismatch"
  | "data-safety-policy-non-compliant"
  | "package-conflicts-with-existing-package"
  | "closed-testing-days-counter-not-updating"
  | "app-access-login-credentials-rejected"
  | "account-deletion-url-policy-violation"
  | "developer-account-scheduled-for-closure-inactivity"
  | "eu-digital-services-act-trader-verification-rejected"
  | "broken-functionality-pre-launch-crash-rejection"
  | "testers-opted-in-count-stuck-at-zero"
  | "developer-identity-payments-profile-name-mismatch"
  | "unverified-developer-install-blocked-brazil-indonesia-thailand"
  | "health-apps-declaration-organization-account-required"
  | "webview-spam-minimum-functionality-rejection"
  | "play-app-signing-key-upgrade-lost-keystore-reset"
  | "billing-library-version-deprecated-upgrade-required"
  | "android-16-edge-to-edge-system-bar-overlap"
  | "play-age-signals-significant-change-blocked"
  | "sms-call-log-permission-declaration-rejected"
  | "admob-ad-serving-limited-during-closed-testing"
  | "play-integrity-classic-api-deprecated-error"
  | "app-stuck-in-review-more-than-7-days"
  | "device-not-compatible-with-this-version"
  | "deceptive-behavior-impersonation-metadata-rejection"
  | "query-all-packages-permission-rejected"
  | "background-location-permission-video-rejected"
  | "pre-registration-locked-production-access-required";

export type PlayConsoleErrorSeverity =
  | "Blocker"
  | "Policy Rejection"
  | "Runtime Auth Failure";

export type MethodologyPillarId =
  | "strict-provenance-separation"
  | "honest-service-clock"
  | "zero-credential-security"
  | "cryptographic-evidence-integrity"
  | "editorial-review-process";

export interface Wave3CodeSnippet {
  readonly language: string;
  readonly filename: string;
  readonly code: string;
}

export interface Wave3TitledDetail {
  readonly title: string;
  readonly detail: string;
}

export interface Wave3Section {
  readonly heading: string;
  readonly paragraphs: readonly string[];
  readonly bullets?: readonly string[];
}

export interface Wave3FaqItem {
  readonly question: string;
  readonly answer: string;
}

export interface FrameworkPlaybookItem {
  readonly slug: FrameworkPlaybookSlug;
  readonly stackName: string;
  readonly badge: string;
  readonly title: string;
  readonly subtitle: string;
  readonly metaTitle: string;
  readonly metaDescription: string;
  readonly canonicalPath: `/frameworks/${FrameworkPlaybookSlug}`;
  readonly directAnswer?: string;
  readonly configFile: string;
  readonly packageIdField: string;
  readonly buildCommand: string;
  readonly configSnippet: Wave3CodeSnippet;
  readonly gotchas: readonly Wave3TitledDetail[];
  readonly sections: readonly Wave3Section[];
  readonly faqs: readonly Wave3FaqItem[];
  readonly relatedBlogSlugs: readonly string[];
}

export interface PlayConsoleErrorItem {
  readonly slug: PlayConsoleErrorSlug;
  readonly errorBannerText: string;
  readonly severity: PlayConsoleErrorSeverity;
  readonly surface: string;
  readonly title: string;
  readonly subtitle: string;
  readonly metaTitle: string;
  readonly metaDescription: string;
  readonly canonicalPath: `/errors/${PlayConsoleErrorSlug}`;
  readonly directAnswer?: string;
  readonly rootCauses: readonly Wave3TitledDetail[];
  readonly fixSteps: readonly Wave3TitledDetail[];
  readonly diagnosticSnippet: Wave3CodeSnippet;
  readonly sections: readonly Wave3Section[];
  readonly faqs: readonly Wave3FaqItem[];
  readonly relatedBlogSlugs: readonly string[];
}

export interface MethodologyPillarItem {
  readonly id: MethodologyPillarId;
  readonly heading: string;
  readonly summary: string;
  readonly paragraphs: readonly string[];
  readonly invariants: readonly string[];
}

export const FRAMEWORK_PLAYBOOKS: readonly FrameworkPlaybookItem[];
export const PLAY_CONSOLE_ERRORS: readonly PlayConsoleErrorItem[];
export const METHODOLOGY_PILLARS: readonly MethodologyPillarItem[];

export function getFrameworkPlaybookBySlug(
  slug: string | undefined | null
): FrameworkPlaybookItem | null;

export function getPlayConsoleErrorBySlug(
  slug: string | undefined | null
): PlayConsoleErrorItem | null;
