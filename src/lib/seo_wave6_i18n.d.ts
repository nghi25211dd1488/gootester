export type Wave6I18nLangCode = "ko" | "ja" | "de" | "fr" | "hi";

export type AllI18nLangCode =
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

export type I18nGuideTopicSlug =
  | "12-testers-14-days"
  | "fix-item-not-found-404"
  | "production-access-rejected-fix"
  | "developer-verification-2027";

export type I18nEnglishCanonicalEquivalent =
  | "/blog/google-play-12-testers-14-days-complete-guide"
  | "/errors/item-not-found-testing-url"
  | "/errors/production-access-more-testing-required"
  | "/blog/android-certified-device-developer-verification-2027-guide";

export interface Wave6FaqItem {
  readonly question: string;
  readonly answer: string;
}

export interface Wave6HubTable {
  readonly headers: readonly string[];
  readonly rows: readonly (readonly string[])[];
}

export interface Wave6I18nPlanCard {
  readonly tier: "basic" | "standard" | "premium";
  readonly name: string;
  readonly priceUsd: "$6" | "$12" | "$20";
  readonly unitLabel: string;
  readonly summary: string;
  readonly features: readonly string[];
  readonly ctaLabel: string;
  readonly popular?: boolean;
}

export interface Wave6I18nStepItem {
  readonly step: number;
  readonly title: string;
  readonly detail: string;
}

export interface Wave6I18nLandingHub {
  readonly langCode: Wave6I18nLangCode;
  readonly hreflang: Wave6I18nLangCode;
  readonly ogLocale: string;
  readonly nativeName: string;
  readonly canonicalPath: `/${Wave6I18nLangCode}`;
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
  readonly plans: readonly Wave6I18nPlanCard[];
  readonly stepsHeading: string;
  readonly steps: readonly Wave6I18nStepItem[];
  readonly comparisonHeading: string;
  readonly comparisonTable: Wave6HubTable;
  readonly faqsHeading: string;
  readonly faqs: readonly Wave6FaqItem[];
  readonly disclaimer: string;
}

export interface I18nGuideTopicMeta {
  readonly topicSlug: I18nGuideTopicSlug;
  readonly englishPath: I18nEnglishCanonicalEquivalent;
  readonly englishTitle: string;
  readonly category: string;
}

export interface I18nGuideSection {
  readonly heading: string;
  readonly paragraphs: readonly string[];
  readonly bullets: readonly string[];
}

export interface I18nPillarGuide {
  readonly langCode: AllI18nLangCode;
  readonly nativeLangName: string;
  readonly topicSlug: I18nGuideTopicSlug;
  readonly englishCanonicalEquivalent: I18nEnglishCanonicalEquivalent;
  readonly canonicalPath: `/${AllI18nLangCode}/guides/${I18nGuideTopicSlug}`;
  readonly title: string;
  readonly subtitle: string;
  readonly metaTitle: string;
  readonly metaDescription: string;
  readonly directAnswer: string;
  readonly ctaPrimaryLabel: string;
  readonly backToHubLabel: string;
  readonly sections: readonly I18nGuideSection[];
  readonly checklist: readonly string[];
  readonly faqs: readonly Wave6FaqItem[];
}

export const WAVE6_SUPPORTED_I18N_LANGS: readonly Wave6I18nLangCode[];
export const ALL_SUPPORTED_I18N_LANGS: readonly AllI18nLangCode[];
export const I18N_GUIDE_TOPIC_SLUGS: readonly I18nGuideTopicSlug[];

export const WAVE6_I18N_LANDING_HUBS: Readonly<
  Record<Wave6I18nLangCode, Wave6I18nLandingHub>
>;

export const I18N_GUIDE_TOPICS: Readonly<
  Record<I18nGuideTopicSlug, I18nGuideTopicMeta>
>;

export const I18N_PILLAR_GUIDES: readonly I18nPillarGuide[];

export function getWave6I18nHubByLang(
  langCode: string | undefined | null
): Wave6I18nLandingHub | null;

export function getI18nPillarGuide(
  langCode: string | undefined | null,
  topicSlug?: string | undefined | null
): I18nPillarGuide | null;

export function getI18nGuidesByLang(
  langCode: string | undefined | null
): readonly I18nPillarGuide[];

export function getI18nGuidesByTopic(
  topicSlug: string | undefined | null
): readonly I18nPillarGuide[];
