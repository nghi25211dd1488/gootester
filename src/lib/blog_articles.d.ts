export type BlogCategoryId =
  | "policy-compliance"
  | "play-console-troubleshooting"
  | "rejection-recovery"
  | "frameworks-vibe-coding"
  | "android-vitals-qa"
  | "strategy-comparisons";

export interface BlogCategoryMeta {
  readonly id: BlogCategoryId;
  readonly label: string;
  readonly shortLabel: string;
  readonly description: string;
}

export interface BlogCodeBlock {
  readonly language: string;
  readonly filename?: string;
  readonly code: string;
}

export interface BlogCallout {
  readonly tone: "info" | "warning" | "success";
  readonly title: string;
  readonly body: string;
}

export interface BlogTable {
  readonly caption?: string;
  readonly headers: readonly string[];
  readonly rows: readonly (readonly string[])[];
}

export interface BlogNumberedStep {
  readonly title: string;
  readonly detail: string;
}

export interface BlogSubsection {
  readonly subheading: string;
  readonly paragraphs: readonly string[];
  readonly bullets?: readonly string[];
  readonly codeBlock?: BlogCodeBlock;
  readonly callout?: BlogCallout;
}

export interface BlogSection {
  readonly id: string;
  readonly heading: string;
  readonly paragraphs: readonly string[];
  readonly bullets?: readonly string[];
  readonly numberedSteps?: readonly BlogNumberedStep[];
  readonly table?: BlogTable;
  readonly codeBlock?: BlogCodeBlock;
  readonly callout?: BlogCallout;
  readonly subsections?: readonly BlogSubsection[];
}

export interface BlogFaqItem {
  readonly question: string;
  readonly answer: string;
}

export interface BlogImageAsset {
  readonly src: string;
  readonly alt: string;
  readonly caption: string;
}

export interface BlogArticle {
  readonly slug: string;
  readonly guideNumber: number;
  readonly title: string;
  readonly subtitle: string;
  readonly metaTitle: string;
  readonly metaDescription: string;
  readonly category: BlogCategoryId;
  readonly categoryLabel: string;
  readonly publishedAt: string;
  readonly updatedAt: string;
  readonly readingTimeMinutes: number;
  readonly wordCount: number;
  readonly canonicalPath: string;
  readonly featured?: boolean;
  readonly author: {
    readonly name: string;
    readonly role: string;
  };
  readonly tags: readonly string[];
  readonly heroImage: BlogImageAsset;
  readonly diagramImage: BlogImageAsset;
  readonly keyTakeaways: readonly string[];
  readonly sections: readonly BlogSection[];
  readonly checklist: readonly string[];
  readonly faqs: readonly BlogFaqItem[];
  readonly relatedSlugs: readonly string[];
}

export const BLOG_CATEGORIES: readonly BlogCategoryMeta[];
export const BLOG_ARTICLES: readonly BlogArticle[];
export const BLOG_ARTICLES_BY_SLUG: Readonly<Record<string, BlogArticle>>;

export function computeArticleWordCount(article: Partial<BlogArticle>): number;
export function getBlogArticleBySlug(slug: string | undefined | null): BlogArticle | null;
export function getRelatedBlogArticles(article: BlogArticle, limit?: number): BlogArticle[];
