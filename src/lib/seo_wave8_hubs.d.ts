import type {
  BofuSolutionSection,
  CompareGuideSection,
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
import type { AppContentDeclarationSection } from "./seo_wave7_hubs.js";

export type Wave8CompareGuideSlug =
  | "gootester-vs-testers-community"
  | "gootester-vs-12tester"
  | "gootester-vs-ontest-app"
  | "gootester-vs-closedtestpro"
  | "gootester-vs-fasttesters-and-realapptesters"
  | "google-play-closed-testing-vs-firebase-app-distribution";

export type Wave8FrameworkPlaybookSlug =
  | "flutterflow"
  | "thunkable"
  | "kodular-app-inventor"
  | "bubble-median-wrapper"
  | "construct-3-gdevelop"
  | "unreal-engine-android";

export type Wave8PlayConsoleErrorSlug =
  | "billing-library-version-deprecated-upgrade-required"
  | "android-16-edge-to-edge-system-bar-overlap"
  | "play-age-signals-significant-change-blocked"
  | "sms-call-log-permission-declaration-rejected"
  | "admob-ad-serving-limited-during-closed-testing"
  | "play-integrity-classic-api-deprecated-error";

export type Wave8DeclarationSlug =
  | "play-age-signals-and-minor-safety"
  | "sms-call-log-and-credential-manager";

export type Wave8BofuSolutionSlug =
  | "hire-12-google-play-testers"
  | "no-code-android-closed-testing"
  | "google-play-14-day-closed-testing-service"
  | "android-16-api-36-compliance-testing";

export interface Wave8CompareGuideItem {
  readonly slug: Wave8CompareGuideSlug;
  readonly canonicalPath: `/compare/${Wave8CompareGuideSlug}`;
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

export interface Wave8FrameworkPlaybookItem {
  readonly slug: Wave8FrameworkPlaybookSlug;
  readonly stackName: string;
  readonly badge: string;
  readonly title: string;
  readonly subtitle: string;
  readonly metaTitle: string;
  readonly metaDescription: string;
  readonly canonicalPath: `/frameworks/${Wave8FrameworkPlaybookSlug}`;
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

export interface Wave8PlayConsoleErrorItem {
  readonly slug: Wave8PlayConsoleErrorSlug;
  readonly errorBannerText: string;
  readonly severity: PlayConsoleErrorSeverity;
  readonly surface: string;
  readonly title: string;
  readonly subtitle: string;
  readonly metaTitle: string;
  readonly metaDescription: string;
  readonly canonicalPath: `/errors/${Wave8PlayConsoleErrorSlug}`;
  readonly directAnswer: string;
  readonly rootCauses: readonly Wave3TitledDetail[];
  readonly fixSteps: readonly Wave3TitledDetail[];
  readonly diagnosticSnippet: Wave3CodeSnippet;
  readonly sections: readonly Wave3Section[];
  readonly faqs: readonly Wave3FaqItem[];
  readonly relatedBlogSlugs: readonly string[];
}

export interface Wave8DeclarationItem {
  readonly slug: Wave8DeclarationSlug;
  readonly canonicalPath: `/declarations/${Wave8DeclarationSlug}`;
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

export interface Wave8BofuSolutionItem {
  readonly slug: Wave8BofuSolutionSlug;
  readonly canonicalPath: `/${Wave8BofuSolutionSlug}`;
  readonly eyebrow: string;
  readonly title: string;
  readonly subtitle: string;
  readonly metaTitle: string;
  readonly metaDescription: string;
  readonly directAnswer: string;
  readonly heroBullets: readonly string[];
  readonly sections: readonly BofuSolutionSection[];
  readonly faqs: readonly HubFaqItem[];
  readonly relatedBlogSlugs: readonly string[];
}

export const WAVE8_COMPARE_GUIDES: readonly Wave8CompareGuideItem[];
export const WAVE8_FRAMEWORKS: readonly Wave8FrameworkPlaybookItem[];
export const WAVE8_PLAY_ERRORS: readonly Wave8PlayConsoleErrorItem[];
export const WAVE8_DECLARATIONS: readonly Wave8DeclarationItem[];
export const WAVE8_BOFU_SOLUTIONS: readonly Wave8BofuSolutionItem[];

export function getWave8CompareGuideBySlug(
  slug: string | undefined | null
): Wave8CompareGuideItem | null;

export function getWave8FrameworkBySlug(
  slug: string | undefined | null
): Wave8FrameworkPlaybookItem | null;

export function getWave8PlayErrorBySlug(
  slug: string | undefined | null
): Wave8PlayConsoleErrorItem | null;

export function getWave8DeclarationBySlug(
  slug: string | undefined | null
): Wave8DeclarationItem | null;

export function getWave8BofuSolutionBySlug(
  slug: string | undefined | null
): Wave8BofuSolutionItem | null;
