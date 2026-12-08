import type {
  CompareGuideSection,
  FreeToolGuideSection,
  FreeToolStep,
  HubFaqItem,
  HubTable
} from "./seo_hubs_data.js";
import type {
  PlayConsoleErrorSeverity,
  Wave3CodeSnippet,
  Wave3FaqItem,
  Wave3Section,
  Wave3TitledDetail
} from "./seo_wave3_data.js";

export type AppContentDeclarationSlug =
  | "health-apps-declaration"
  | "financial-features-declaration"
  | "child-safety-standards-csae"
  | "ai-generated-content-policy"
  | "data-safety-and-account-deletion"
  | "advertising-id-ad-id-declaration"
  | "foreground-service-permissions"
  | "government-apps-and-official-affiliation"
  | "target-audience-and-families-policy"
  | "vpn-and-exact-alarm-special-access"
  | "play-age-signals-and-minor-safety"
  | "sms-call-log-and-credential-manager";

export type Wave7FreeToolSlug =
  | "google-play-pre-submission-readiness-audit"
  | "android-developer-verification-2027-checker"
  | "play-console-app-content-declaration-finder"
  | "aab-version-code-abi-scheme-calculator";

export type Wave7FrameworkPlaybookSlug =
  | "replit-agent-android"
  | "windsurf-claude-code-android"
  | "bolt-new-to-google-play"
  | "lovable-supabase-android"
  | "lynx-js-android"
  | "jetpack-compose-ai-studio";

export type Wave7PlayConsoleErrorSlug =
  | "testers-opted-in-count-stuck-at-zero"
  | "developer-identity-payments-profile-name-mismatch"
  | "unverified-developer-install-blocked-brazil-indonesia-thailand"
  | "health-apps-declaration-organization-account-required"
  | "webview-spam-minimum-functionality-rejection"
  | "play-app-signing-key-upgrade-lost-keystore-reset";

export type Wave7CompareGuideSlug =
  | "gootester-vs-reddit-r-androidclosedtesting-swaps"
  | "gootester-vs-fiverr-upwork-testers"
  | "closed-testing-vs-open-testing-vs-internal-testing"
  | "webview-capacitor-twa-vs-expo-flutter-play-review";

export interface AppContentDeclarationSection {
  readonly heading: string;
  readonly paragraphs: readonly string[];
  readonly bullets: readonly string[];
}

export interface AppContentDeclarationItem {
  readonly slug: AppContentDeclarationSlug;
  readonly canonicalPath: `/declarations/${AppContentDeclarationSlug}`;
  readonly consoleLocation: string;
  readonly mandatoryFor: string;
  readonly accountRequirement: string;
  readonly title: string;
  readonly subtitle: string;
  readonly metaTitle: string;
  readonly metaDescription: string;
  readonly directAnswer: string;
  readonly whoMustDeclare: readonly string[];
  readonly stepByStepAnswers: readonly Wave3TitledDetail[];
  readonly commonRejectionTraps: readonly Wave3TitledDetail[];
  readonly sections: readonly AppContentDeclarationSection[];
  readonly faqs: readonly HubFaqItem[];
  readonly relatedBlogSlugs: readonly string[];
}

export interface Wave7FreeToolItem {
  readonly slug: Wave7FreeToolSlug;
  readonly title: string;
  readonly shortTitle: string;
  readonly subtitle: string;
  readonly metaTitle: string;
  readonly metaDescription: string;
  readonly badge: string;
  readonly canonicalPath: `/tools/${Wave7FreeToolSlug}`;
  readonly directAnswer: string;
  readonly howToSteps: readonly FreeToolStep[];
  readonly guideSections: readonly FreeToolGuideSection[];
  readonly faqs: readonly HubFaqItem[];
  readonly relatedBlogSlugs: readonly string[];
}

export interface Wave7FrameworkPlaybookItem {
  readonly slug: Wave7FrameworkPlaybookSlug;
  readonly stackName: string;
  readonly badge: string;
  readonly title: string;
  readonly subtitle: string;
  readonly metaTitle: string;
  readonly metaDescription: string;
  readonly canonicalPath: `/frameworks/${Wave7FrameworkPlaybookSlug}`;
  readonly directAnswer: string;
  readonly configFile: string;
  readonly packageIdField: string;
  readonly buildCommand: string;
  readonly configSnippet: Wave3CodeSnippet;
  readonly gotchas: readonly Wave3TitledDetail[];
  readonly sections: readonly Wave3Section[];
  readonly faqs: readonly Wave3FaqItem[];
  readonly relatedBlogSlugs: readonly string[];
}

export interface Wave7PlayConsoleErrorItem {
  readonly slug: Wave7PlayConsoleErrorSlug;
  readonly errorBannerText: string;
  readonly severity: PlayConsoleErrorSeverity;
  readonly surface: string;
  readonly title: string;
  readonly subtitle: string;
  readonly metaTitle: string;
  readonly metaDescription: string;
  readonly canonicalPath: `/errors/${Wave7PlayConsoleErrorSlug}`;
  readonly directAnswer: string;
  readonly rootCauses: readonly Wave3TitledDetail[];
  readonly fixSteps: readonly Wave3TitledDetail[];
  readonly diagnosticSnippet: Wave3CodeSnippet;
  readonly sections: readonly Wave3Section[];
  readonly faqs: readonly Wave3FaqItem[];
  readonly relatedBlogSlugs: readonly string[];
}

export interface Wave7CompareGuideItem {
  readonly slug: Wave7CompareGuideSlug;
  readonly canonicalPath: `/compare/${Wave7CompareGuideSlug}`;
  readonly title: string;
  readonly subtitle: string;
  readonly metaTitle: string;
  readonly metaDescription: string;
  readonly directAnswer: string;
  readonly verdictSummary: string;
  readonly matrix: HubTable;
  readonly sections: readonly CompareGuideSection[];
  readonly faqs: readonly HubFaqItem[];
  readonly relatedBlogSlugs: readonly string[];
}

export const APP_CONTENT_DECLARATIONS: readonly AppContentDeclarationItem[];
export const WAVE7_FREE_TOOLS: readonly Wave7FreeToolItem[];
export const WAVE7_FRAMEWORKS: readonly Wave7FrameworkPlaybookItem[];
export const WAVE7_PLAY_ERRORS: readonly Wave7PlayConsoleErrorItem[];
export const WAVE7_COMPARE_GUIDES: readonly Wave7CompareGuideItem[];

export function getDeclarationBySlug(
  slug: string | undefined | null
): AppContentDeclarationItem | null;

export function getWave7ToolBySlug(
  slug: string | undefined | null
): Wave7FreeToolItem | null;

export function getWave7FrameworkBySlug(
  slug: string | undefined | null
): Wave7FrameworkPlaybookItem | null;

export function getWave7PlayErrorBySlug(
  slug: string | undefined | null
): Wave7PlayConsoleErrorItem | null;

export function getWave7CompareGuideBySlug(
  slug: string | undefined | null
): Wave7CompareGuideItem | null;
