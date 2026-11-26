export type Wave7I18nLangCode = "pl" | "it" | "nl" | "th" | "zh";

export type AllWave7I18nLangCode =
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

export type Wave7I18nGuideTopicSlug =
  | "12-testers-14-days"
  | "fix-item-not-found-404"
  | "production-access-rejected-fix"
  | "developer-verification-2027";

export type Wave7I18nEnglishCanonicalEquivalent =
  | "/blog/google-play-12-testers-14-days-complete-guide"
  | "/errors/item-not-found-testing-url"
  | "/errors/production-access-more-testing-required"
  | "/blog/android-certified-device-developer-verification-2027-guide";

export interface Wave7FaqItem {
  readonly question: string;
  readonly answer: string;
}

export interface Wave7HubTable {
  readonly headers: readonly string[];
  readonly rows: readonly (readonly string[])[];
}

export interface Wave7I18nPlanCard {
  readonly tier: "basic" | "standard" | "premium";
  readonly name: string;
  readonly priceUsd: "$6" | "$12" | "$20";
  readonly unitLabel: string;
  readonly summary: string;
  readonly features: readonly string[];
  readonly ctaLabel: string;
  readonly popular?: boolean;
}

export interface Wave7I18nStepItem {
  readonly step: number;
  readonly title: string;
  readonly detail: string;
}

export interface Wave7I18nLandingHub {
  readonly langCode: Wave7I18nLangCode;
  readonly hreflang: Wave7I18nLangCode;
  readonly ogLocale: string;
  readonly nativeName: string;
  readonly canonicalPath: `/${Wave7I18nLangCode}`;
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
  readonly plans: readonly Wave7I18nPlanCard[];
  readonly stepsHeading: string;
  readonly steps: readonly Wave7I18nStepItem[];
  readonly comparisonHeading: string;
  readonly comparisonTable: Wave7HubTable;
  readonly faqsHeading: string;
  readonly faqs: readonly Wave7FaqItem[];
  readonly disclaimer: string;
}

export interface Wave7GuideTopicMeta {
  readonly topicSlug: Wave7I18nGuideTopicSlug;
  readonly englishPath: Wave7I18nEnglishCanonicalEquivalent;
  readonly englishTitle: string;
  readonly category: string;
}

export interface Wave7GuideSection {
  readonly heading: string;
  readonly paragraphs: readonly string[];
  readonly bullets: readonly string[];
}

export interface Wave7I18nPillarGuide {
  readonly langCode: AllWave7I18nLangCode;
  readonly nativeLangName: string;
  readonly topicSlug: Wave7I18nGuideTopicSlug;
  readonly englishCanonicalEquivalent: Wave7I18nEnglishCanonicalEquivalent;
  readonly canonicalPath: `/${AllWave7I18nLangCode}/guides/${Wave7I18nGuideTopicSlug}`;
  readonly title: string;
  readonly subtitle: string;
  readonly metaTitle: string;
  readonly metaDescription: string;
  readonly directAnswer: string;
  readonly ctaPrimaryLabel: string;
  readonly backToHubLabel: string;
  readonly sections: readonly Wave7GuideSection[];
  readonly checklist: readonly string[];
  readonly faqs: readonly Wave7FaqItem[];
}

export const WAVE7_SUPPORTED_I18N_LANGS: readonly Wave7I18nLangCode[];
export const ALL_WAVE7_SUPPORTED_I18N_LANGS: readonly AllWave7I18nLangCode[];
export const WAVE7_GUIDE_TOPIC_SLUGS: readonly Wave7I18nGuideTopicSlug[];

export const WAVE7_I18N_LANDING_HUBS: Readonly<
  Record<Wave7I18nLangCode, Wave7I18nLandingHub>
>;

export const WAVE7_NEW_GUIDE_TOPIC_META: Wave7GuideTopicMeta;

export const WAVE7_I18N_PILLAR_GUIDES: readonly Wave7I18nPillarGuide[];

export function getWave7I18nHubByLang(
  langCode: string | undefined | null
): Wave7I18nLandingHub | null;

export function getWave7I18nPillarGuide(
  langCode: string | undefined | null,
  topicSlug?: string | undefined | null
): Wave7I18nPillarGuide | null;

export function getWave7I18nGuidesByLang(
  langCode: string | undefined | null
): readonly Wave7I18nPillarGuide[];

export function getWave7I18nGuidesByTopic(
  topicSlug: string | undefined | null
): readonly Wave7I18nPillarGuide[];
