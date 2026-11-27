/// <reference types="vite/client" />

declare module "virtual:seo-counts" {
  export interface SeoCounts {
    readonly toolsCount: number;
    readonly frameworksCount: number;
    readonly errorsCount: number;
    readonly declarationsCount: number;
    readonly compareCount: number;
    readonly bofuCount: number;
    readonly blogCount: number;
    readonly languagesCount: number;
    readonly glossaryCount: number;
  }
  export const SEO_COUNTS: SeoCounts;
}

declare module "virtual:seo-tools-index" {
  export interface FreeToolIndexItem {
    readonly slug: import("../../src/lib/seo_hubs_data.js").FreeToolSlug;
    readonly title: string;
    readonly shortTitle: string;
    readonly subtitle: string;
    readonly badge: string;
    readonly canonicalPath: `/tools/${import("../../src/lib/seo_hubs_data.js").FreeToolSlug}`;
  }
  export const FREE_TOOLS_INDEX: readonly FreeToolIndexItem[];
}

declare module "virtual:seo-tools-data" {
  export const FREE_TOOLS_CATALOG: readonly import("../../src/lib/seo_hubs_data.js").FreeToolItem[];
  export function getToolBySlug(
    slug: string | undefined | null
  ): import("../../src/lib/seo_hubs_data.js").FreeToolItem | null;
}

declare module "virtual:seo-compare-data" {
  export const COMPARE_GUIDES_CATALOG: readonly import("../../src/lib/seo_hubs_data.js").CompareGuideItem[];
  export function getCompareGuideBySlug(
    slug: string | undefined | null
  ): import("../../src/lib/seo_hubs_data.js").CompareGuideItem | null;
}

declare module "virtual:seo-bofu-data" {
  export const BOFU_SOLUTIONS_CATALOG: readonly import("../../src/lib/seo_hubs_data.js").BofuSolutionItem[];
  export function getBofuSolutionBySlug(
    slug: string | undefined | null
  ): import("../../src/lib/seo_hubs_data.js").BofuSolutionItem | null;
}

declare module "virtual:seo-sample-reports-data" {
  export const SAMPLE_REPORTS_BLUEPRINTS: readonly import("../../src/lib/seo_hubs_data.js").SampleReportBlueprint[];
}

declare module "virtual:seo-glossary-data" {
  export const GLOSSARY_TERMS: readonly import("../../src/lib/seo_hubs_data.js").GlossaryTermItem[];
}

declare module "virtual:seo-frameworks-index" {
  export interface FrameworkIndexItem {
    readonly slug: import("../../src/lib/seo_wave3_data.js").FrameworkPlaybookSlug;
    readonly stackName: string;
    readonly badge: string;
    readonly subtitle: string;
    readonly configFile: string;
  }
  export const FRAMEWORK_PLAYBOOKS_INDEX: readonly FrameworkIndexItem[];
}

declare module "virtual:seo-frameworks-data" {
  export const FRAMEWORK_PLAYBOOKS: readonly import("../../src/lib/seo_wave3_data.js").FrameworkPlaybookItem[];
  export function getFrameworkPlaybookBySlug(
    slug: string | undefined | null
  ): import("../../src/lib/seo_wave3_data.js").FrameworkPlaybookItem | null;
}

declare module "virtual:seo-errors-index" {
  export interface PlayConsoleErrorIndexItem {
    readonly slug: import("../../src/lib/seo_wave3_data.js").PlayConsoleErrorSlug;
    readonly title: string;
    readonly subtitle: string;
    readonly severity: import("../../src/lib/seo_wave3_data.js").PlayConsoleErrorSeverity;
    readonly surface: string;
    readonly errorBannerText: string;
  }
  export const PLAY_CONSOLE_ERRORS_INDEX: readonly PlayConsoleErrorIndexItem[];
}

declare module "virtual:seo-errors-data" {
  export const PLAY_CONSOLE_ERRORS: readonly import("../../src/lib/seo_wave3_data.js").PlayConsoleErrorItem[];
  export function getPlayConsoleErrorBySlug(
    slug: string | undefined | null
  ): import("../../src/lib/seo_wave3_data.js").PlayConsoleErrorItem | null;
}

declare module "virtual:seo-methodology-data" {
  export const METHODOLOGY_PILLARS: readonly import("../../src/lib/seo_wave3_data.js").MethodologyPillarItem[];
}

declare module "virtual:seo-declarations-data" {
  export const APP_CONTENT_DECLARATIONS: readonly import("../../src/lib/seo_wave7_hubs.js").AppContentDeclarationItem[];
  export function getDeclarationBySlug(
    slug: string | undefined | null
  ): import("../../src/lib/seo_wave7_hubs.js").AppContentDeclarationItem | null;
}

declare module "virtual:seo-benchmarks-data" {
  export const BENCHMARK_2026_DATASET: import("../../src/lib/seo_wave6_hubs.js").Benchmark2026Dataset;
}

declare module "virtual:blog-catalog-index" {
  export interface BlogIndexItem {
    readonly slug: string;
    readonly guideNumber: number;
    readonly title: string;
    readonly subtitle: string;
    readonly metaTitle: string;
    readonly metaDescription: string;
    readonly category: import("../../src/lib/blog_articles.js").BlogCategoryId;
    readonly categoryLabel: string;
    readonly publishedAt: string;
    readonly updatedAt: string;
    readonly readingTimeMinutes: number;
    readonly wordCount: number;
    readonly canonicalPath: string;
    readonly featured: boolean;
    readonly tags: readonly string[];
    readonly relatedSlugs: readonly string[];
    readonly clusterId: string;
  }
  export const BLOG_CATEGORIES: readonly import("../../src/lib/blog_articles.js").BlogCategoryMeta[];
  export const BLOG_INDEX_ITEMS: readonly BlogIndexItem[];
  export const BLOG_CLUSTER_LOADERS: Readonly<
    Record<
      string,
      () => Promise<{
        readonly ARTICLES: readonly import("../../src/lib/blog_articles.js").BlogArticle[];
      }>
    >
  >;
}

declare module "virtual:seo-i18n-index" {
  export interface I18nCrossLocaleVariant {
    readonly langCode: string;
    readonly nativeLangName: string;
    readonly canonicalPath: string;
  }
  export interface I18nLangBundle {
    readonly HUB: import("../../src/lib/seo_hubs_data.js").I18nLandingHub | null;
    readonly GUIDES: readonly import("../../src/lib/seo_wave6_i18n.js").I18nPillarGuide[];
    readonly CROSS_LOCALE_BY_TOPIC: Readonly<Record<string, readonly I18nCrossLocaleVariant[]>>;
  }
  export const SUPPORTED_I18N_LANGS: readonly import("../../src/lib/seo_hubs_data.js").I18nLangCode[];
  export const I18N_LANG_LOADERS: Readonly<Record<string, () => Promise<I18nLangBundle>>>;
}
