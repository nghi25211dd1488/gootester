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

export type Wave9CompareGuideSlug =
  | "google-play-vs-apple-app-store-indie-2026"
  | "gootester-vs-betatribe-and-testerbee"
  | "gootester-vs-intesters-and-testmyapps"
  | "google-play-closed-testing-vs-testflight";

export type Wave9FrameworkPlaybookSlug =
  | "nativescript"
  | "cordova-apache"
  | "libgdx-android"
  | "defold-gamemaker-android";

export type Wave9PlayConsoleErrorSlug =
  | "app-stuck-in-review-more-than-7-days"
  | "device-not-compatible-with-this-version"
  | "deceptive-behavior-impersonation-metadata-rejection"
  | "query-all-packages-permission-rejected"
  | "background-location-permission-video-rejected"
  | "pre-registration-locked-production-access-required";

export type Wave9BofuSolutionSlug =
  | "android-closed-testing-qa-dashboard"
  | "google-play-closed-testing-bundles";

export interface Wave9CompareGuideItem {
  readonly slug: Wave9CompareGuideSlug;
  readonly canonicalPath: `/compare/${Wave9CompareGuideSlug}`;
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

export interface Wave9FrameworkPlaybookItem {
  readonly slug: Wave9FrameworkPlaybookSlug;
  readonly stackName: string;
  readonly badge: string;
  readonly title: string;
  readonly subtitle: string;
  readonly metaTitle: string;
  readonly metaDescription: string;
  readonly canonicalPath: `/frameworks/${Wave9FrameworkPlaybookSlug}`;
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

export interface Wave9PlayConsoleErrorItem {
  readonly slug: Wave9PlayConsoleErrorSlug;
  readonly errorBannerText: string;
  readonly severity: PlayConsoleErrorSeverity;
  readonly surface: string;
  readonly title: string;
  readonly subtitle: string;
  readonly metaTitle: string;
  readonly metaDescription: string;
  readonly canonicalPath: `/errors/${Wave9PlayConsoleErrorSlug}`;
  readonly directAnswer: string;
  readonly rootCauses: readonly Wave3TitledDetail[];
  readonly fixSteps: readonly Wave3TitledDetail[];
  readonly diagnosticSnippet: Wave3CodeSnippet;
  readonly sections: readonly Wave3Section[];
  readonly faqs: readonly Wave3FaqItem[];
  readonly relatedBlogSlugs: readonly string[];
}

export interface Wave9BofuSolutionItem {
  readonly slug: Wave9BofuSolutionSlug;
  readonly canonicalPath: `/${Wave9BofuSolutionSlug}`;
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

export const WAVE9_COMPARE_GUIDES: readonly Wave9CompareGuideItem[];
export const WAVE9_FRAMEWORKS: readonly Wave9FrameworkPlaybookItem[];
export const WAVE9_PLAY_ERRORS: readonly Wave9PlayConsoleErrorItem[];
export const WAVE9_BOFU_SOLUTIONS: readonly Wave9BofuSolutionItem[];

export function getWave9CompareGuideBySlug(
  slug: string | undefined | null
): Wave9CompareGuideItem | null;

export function getWave9FrameworkBySlug(
  slug: string | undefined | null
): Wave9FrameworkPlaybookItem | null;

export function getWave9PlayErrorBySlug(
  slug: string | undefined | null
): Wave9PlayConsoleErrorItem | null;

export function getWave9BofuSolutionBySlug(
  slug: string | undefined | null
): Wave9BofuSolutionItem | null;
