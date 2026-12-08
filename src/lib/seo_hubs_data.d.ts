export type FreeToolSlug =
  | "closed-testing-timeline-calculator"
  | "do-i-need-12-testers-checker"
  | "play-testing-link-validator"
  | "production-access-questionnaire-builder"
  | "release-notes-changelog-generator"
  | "android-15-16kb-bundle-auditor"
  | "google-play-privacy-policy-data-deletion-generator"
  | "play-store-data-safety-sdk-mapper"
  | "digital-asset-links-assetlinks-generator"
  | "app-ads-txt-admob-validator"
  | "closed-testing-cost-roi-calculator"
  | "play-store-metadata-character-policy-checker"
  | "google-play-pre-submission-readiness-audit"
  | "android-developer-verification-2027-checker"
  | "play-console-app-content-declaration-finder"
  | "aab-version-code-abi-scheme-calculator";

export type BofuSolutionSlug =
  | "google-play-12-testers"
  | "google-play-closed-testing-service"
  | "production-access-rejection-recovery"
  | "physical-device-android-qa"
  | "vibe-coding-android-publishing"
  | "google-play-closed-testing-cost"
  | "for-agencies-and-freelancers"
  | "for-indie-game-studios"
  | "for-ai-agent-and-mcp-workflows"
  | "hire-12-google-play-testers"
  | "no-code-android-closed-testing"
  | "google-play-14-day-closed-testing-service"
  | "android-16-api-36-compliance-testing"
  | "android-closed-testing-qa-dashboard"
  | "google-play-closed-testing-bundles";

export type CompareGuideSlug =
  | "best-google-play-closed-testing-services-2026"
  | "managed-testing-vs-test-for-test-exchange-apps"
  | "managed-testing-vs-freelance-device-farms"
  | "managed-testing-vs-reddit-diy-recruitment"
  | "personal-account-closed-testing-vs-duns-organization"
  | "human-closed-testing-vs-firebase-robo-prelaunch"
  | "gootester-vs-reddit-r-androidclosedtesting-swaps"
  | "gootester-vs-fiverr-upwork-testers"
  | "closed-testing-vs-open-testing-vs-internal-testing"
  | "webview-capacitor-twa-vs-expo-flutter-play-review"
  | "gootester-vs-testers-community"
  | "gootester-vs-12tester"
  | "gootester-vs-ontest-app"
  | "gootester-vs-closedtestpro"
  | "gootester-vs-fasttesters-and-realapptesters"
  | "google-play-closed-testing-vs-firebase-app-distribution"
  | "google-play-vs-apple-app-store-indie-2026"
  | "gootester-vs-betatribe-and-testerbee"
  | "gootester-vs-intesters-and-testmyapps"
  | "google-play-closed-testing-vs-testflight";

export type SampleReportBlueprintId =
  | "human-continuity-lineage-blueprint"
  | "physical-device-adb-qa-blueprint"
  | "production-access-questionnaire-blueprint";

export type I18nLangCode =
  | "vi"
  | "pt"
  | "es"
  | "id"
  | "tr"
  | "ko"
  | "ja"
  | "de"
  | "fr"
  | "hi"
  | "pl"
  | "it"
  | "nl"
  | "th"
  | "zh";

export interface HubFaqItem {
  readonly question: string;
  readonly answer: string;
}

export interface HubTable {
  readonly headers: readonly string[];
  readonly rows: readonly (readonly string[])[];
}

export interface FreeToolStep {
  readonly title: string;
  readonly detail: string;
}

export interface FreeToolGuideSection {
  readonly heading: string;
  readonly paragraphs: readonly string[];
  readonly bullets?: readonly string[];
}

export interface FreeToolItem {
  readonly slug: FreeToolSlug;
  readonly title: string;
  readonly shortTitle: string;
  readonly subtitle: string;
  readonly metaTitle: string;
  readonly metaDescription: string;
  readonly badge: string;
  readonly canonicalPath: `/tools/${FreeToolSlug}`;
  readonly directAnswer?: string;
  readonly howToSteps: readonly FreeToolStep[];
  readonly guideSections: readonly FreeToolGuideSection[];
  readonly faqs: readonly HubFaqItem[];
  readonly relatedBlogSlugs: readonly string[];
}

export interface BofuSolutionSection {
  readonly heading: string;
  readonly paragraphs: readonly string[];
  readonly bullets?: readonly string[];
  readonly table?: HubTable;
}

export interface BofuSolutionItem {
  readonly slug: BofuSolutionSlug;
  readonly canonicalPath: `/${BofuSolutionSlug}`;
  readonly eyebrow: string;
  readonly title: string;
  readonly subtitle: string;
  readonly metaTitle: string;
  readonly metaDescription: string;
  readonly directAnswer?: string;
  readonly heroBullets: readonly string[];
  readonly sections: readonly BofuSolutionSection[];
  readonly faqs: readonly HubFaqItem[];
  readonly relatedBlogSlugs: readonly string[];
}

export interface CompareGuideSection {
  readonly heading: string;
  readonly paragraphs: readonly string[];
  readonly bullets?: readonly string[];
}

export interface CompareGuideItem {
  readonly slug: CompareGuideSlug;
  readonly canonicalPath: `/compare/${CompareGuideSlug}`;
  readonly title: string;
  readonly subtitle: string;
  readonly metaTitle: string;
  readonly metaDescription: string;
  readonly directAnswer?: string;
  readonly verdictSummary: string;
  readonly matrix: HubTable;
  readonly sections: readonly CompareGuideSection[];
  readonly faqs: readonly HubFaqItem[];
  readonly relatedBlogSlugs: readonly string[];
}

export interface SampleReportBlueprint {
  readonly id: SampleReportBlueprintId;
  readonly badge: "Illustrative Reference Deliverable Blueprint";
  readonly title: string;
  readonly summary: string;
  readonly sampleTable: HubTable;
  readonly sampleJsonOrText: string;
  readonly explanationParagraphs: readonly string[];
}

export interface GlossaryTermItem {
  readonly slug: string;
  readonly term: string;
  readonly category: string;
  readonly shortDefinition: string;
  readonly technicalDetail: string;
  readonly relatedBlogSlug: string;
}

export interface I18nPlanCard {
  readonly tier: "basic" | "standard" | "premium";
  readonly name: string;
  readonly priceUsd: "$6" | "$12" | "$20";
  readonly unitLabel: string;
  readonly summary: string;
  readonly features: readonly string[];
  readonly ctaLabel: string;
  readonly popular?: boolean;
}

export interface I18nStepItem {
  readonly step: number;
  readonly title: string;
  readonly detail: string;
}

export interface I18nLandingHub {
  readonly langCode: I18nLangCode;
  readonly hreflang: I18nLangCode;
  readonly ogLocale: string;
  readonly nativeName: string;
  readonly canonicalPath: `/${I18nLangCode}`;
  readonly metaTitle: string;
  readonly metaDescription: string;
  readonly eyebrow: string;
  readonly heroTitle: string;
  readonly heroSubtitle: string;
  readonly ctaPrimary: string;
  readonly ctaSecondary: string;
  readonly trustPills: readonly string[];
  readonly plansHeading: string;
  readonly plansSubheading: string;
  readonly plans: readonly I18nPlanCard[];
  readonly stepsHeading: string;
  readonly steps: readonly I18nStepItem[];
  readonly comparisonHeading: string;
  readonly comparisonTable: HubTable;
  readonly faqsHeading: string;
  readonly faqs: readonly HubFaqItem[];
  readonly disclaimer: string;
}

export const FREE_TOOLS_CATALOG: readonly FreeToolItem[];
export const BOFU_SOLUTIONS_CATALOG: readonly BofuSolutionItem[];
export const COMPARE_GUIDES_CATALOG: readonly CompareGuideItem[];
export const SAMPLE_REPORTS_BLUEPRINTS: readonly SampleReportBlueprint[];
export const GLOSSARY_TERMS: readonly GlossaryTermItem[];
export const I18N_LANDING_HUBS: Readonly<Record<I18nLangCode, I18nLandingHub>>;
export const SUPPORTED_I18N_LANGS: readonly I18nLangCode[];

export function getToolBySlug(slug: string | undefined | null): FreeToolItem | null;
export function getBofuSolutionBySlug(slug: string | undefined | null): BofuSolutionItem | null;
export function getCompareGuideBySlug(slug: string | undefined | null): CompareGuideItem | null;
export function getGlossaryTermBySlug(slug: string | undefined | null): GlossaryTermItem | null;
export function getI18nHubByLang(lang: string | undefined | null): I18nLandingHub | null;
