export interface CoreRouteSeoEntry {
  readonly title: string;
  readonly description: string;
  readonly canonicalPath: string;
  readonly ogType: "website" | "article";
  readonly ogImagePath: string;
  readonly markdownMirrorPath: string;
  readonly lastmod: string;
}

export interface BlogTopicSeoEntry {
  readonly title: string;
  readonly description: string;
}

export declare const CANONICAL_PUBLIC_ORIGIN: string;
export declare const CANONICAL_GOOGLE_GROUP: string;
export declare const EDITORIAL_TEAM_NAME: string;
export declare const EDITORIAL_TEAM_URL: string;

export declare const CORE_ROUTE_SEO: Readonly<Record<string, CoreRouteSeoEntry>>;
export declare const BLOG_TOPIC_SEO: Readonly<Record<string, BlogTopicSeoEntry>>;
export declare const PUBLIC_PAGE_TITLES: Readonly<Record<string, string>>;
export declare const PUBLIC_PAGE_DESCRIPTIONS: Readonly<Record<string, string>>;

export declare function getCoreRouteSeo(pathname: string): CoreRouteSeoEntry | null;
export declare function formatDetailSeoTitle(
  rawTitle: string,
  options?: { suffix?: string; maxChars?: number }
): string;
export declare function formatSeoDescription(
  rawDescription: string,
  options?: { maxChars?: number }
): string;
