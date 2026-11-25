import type {
  BofuSolutionSection,
  FreeToolGuideSection,
  FreeToolStep,
  HubFaqItem
} from "./seo_hubs_data.js";
import type {
  PlayConsoleErrorSeverity,
  Wave3CodeSnippet,
  Wave3FaqItem,
  Wave3Section,
  Wave3TitledDetail
} from "./seo_wave3_data.js";

export type Wave6FreeToolSlug =
  | "google-play-privacy-policy-data-deletion-generator"
  | "play-store-data-safety-sdk-mapper"
  | "digital-asset-links-assetlinks-generator"
  | "app-ads-txt-admob-validator"
  | "closed-testing-cost-roi-calculator"
  | "play-store-metadata-character-policy-checker";

export type Wave6PlayConsoleErrorSlug =
  | "closed-testing-days-counter-not-updating"
  | "app-access-login-credentials-rejected"
  | "account-deletion-url-policy-violation"
  | "developer-account-scheduled-for-closure-inactivity"
  | "eu-digital-services-act-trader-verification-rejected"
  | "broken-functionality-pre-launch-crash-rejection";

export type Wave6BofuSolutionSlug =
  | "google-play-closed-testing-cost"
  | "for-agencies-and-freelancers"
  | "for-indie-game-studios"
  | "for-ai-agent-and-mcp-workflows";

export interface Wave6CaptionedTable {
  readonly caption: string;
  readonly headers: readonly string[];
  readonly rows: readonly (readonly string[])[];
}

export interface Wave6FreeToolItem {
  readonly slug: Wave6FreeToolSlug;
  readonly title: string;
  readonly shortTitle: string;
  readonly subtitle: string;
  readonly metaTitle: string;
  readonly metaDescription: string;
  readonly badge: string;
  readonly canonicalPath: `/tools/${Wave6FreeToolSlug}`;
  readonly directAnswer: string;
  readonly howToSteps: readonly FreeToolStep[];
  readonly guideSections: readonly FreeToolGuideSection[];
  readonly faqs: readonly HubFaqItem[];
  readonly relatedBlogSlugs: readonly string[];
}

export interface Wave6PlayConsoleErrorItem {
  readonly slug: Wave6PlayConsoleErrorSlug;
  readonly errorBannerText: string;
  readonly severity: PlayConsoleErrorSeverity;
  readonly surface: string;
  readonly title: string;
  readonly subtitle: string;
  readonly metaTitle: string;
  readonly metaDescription: string;
  readonly canonicalPath: `/errors/${Wave6PlayConsoleErrorSlug}`;
  readonly directAnswer: string;
  readonly rootCauses: readonly Wave3TitledDetail[];
  readonly fixSteps: readonly Wave3TitledDetail[];
  readonly diagnosticSnippet: Wave3CodeSnippet;
  readonly sections: readonly Wave3Section[];
  readonly faqs: readonly Wave3FaqItem[];
  readonly relatedBlogSlugs: readonly string[];
}

export interface Wave6BofuSolutionItem {
  readonly slug: Wave6BofuSolutionSlug;
  readonly canonicalPath: `/${Wave6BofuSolutionSlug}`;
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

export interface Benchmark2026Dataset {
  readonly title: string;
  readonly subtitle: string;
  readonly metaTitle: string;
  readonly metaDescription: string;
  readonly canonicalPath: "/benchmarks/google-play-closed-testing-2026";
  readonly updatedAt: "2026-11-26";
  readonly directAnswer: string;
  readonly methodologyNote: string;
  readonly binomialDropoutTable: Wave6CaptionedTable;
  readonly policyTimelineTable: Wave6CaptionedTable;
  readonly androidVitalsThresholdsTable: Wave6CaptionedTable;
  readonly sections: readonly Wave3Section[];
  readonly faqs: readonly HubFaqItem[];
}

export const WAVE6_FREE_TOOLS: readonly Wave6FreeToolItem[];
export const WAVE6_PLAY_ERRORS: readonly Wave6PlayConsoleErrorItem[];
export const WAVE6_BOFU_SOLUTIONS: readonly Wave6BofuSolutionItem[];
export const BENCHMARK_2026_DATASET: Benchmark2026Dataset;

export function getWave6ToolBySlug(
  slug: string | undefined | null
): Wave6FreeToolItem | null;

export function getWave6PlayErrorBySlug(
  slug: string | undefined | null
): Wave6PlayConsoleErrorItem | null;

export function getWave6BofuSolutionBySlug(
  slug: string | undefined | null
): Wave6BofuSolutionItem | null;
