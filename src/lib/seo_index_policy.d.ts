export type IndexTier = "wave_a" | "wave_b" | "wave_c" | "wave_d";

export interface RouteIndexPolicy {
  readonly path: string;
  readonly tier: IndexTier;
  readonly indexable: boolean;
  readonly inSitemap: boolean;
  readonly robotsMeta: string;
  readonly xRobotsTag: string | null;
  readonly redirectTarget: string | null;
}

export declare const INDEX_TIERS: Readonly<{
  WAVE_A: "wave_a";
  WAVE_B: "wave_b";
  WAVE_C: "wave_c";
  WAVE_D: "wave_d";
}>;

export declare const INDEX_ROBOTS_ALLOW: string;
export declare const INDEX_ROBOTS_NOINDEX_FOLLOW: string;
export declare const INDEX_ROBOTS_NOINDEX_NOFOLLOW: string;
export declare const ACTIVE_INDEXABLE_LOCALES: readonly string[];

export declare const WAVE_A_CORE_PATHS: readonly string[];
export declare const WAVE_A_TOOL_PATHS: readonly string[];
export declare const WAVE_A_BOFU_COMPARE_PATHS: readonly string[];
export declare const FLAGSHIP_BLOG_PATHS: readonly string[];
export declare const FLAGSHIP_LLMS_PATHS: readonly string[];
export declare const WAVE_A_BLOG_PATHS: readonly string[];
export declare const WAVE_A_SPECIALIST_PATHS: readonly string[];
export declare const WAVE_A_I18N_PATHS: readonly string[];
export declare const WAVE_A_INDEXABLE_PATHS: readonly string[];
export declare const WAVE_A_INDEXABLE_SET: ReadonlySet<string>;
export declare const WAVE_D_REDIRECTS: Readonly<Record<string, string>>;

export declare function isWaveCInternationalPath(normPath: string): boolean;
export declare function getWaveDRedirectTarget(normPath: string): string | null;
export declare function isLocaleIndexable(langCode: string): boolean;
export declare function getRouteIndexPolicy(normPath: string): RouteIndexPolicy;
export declare function isPathIndexable(normPath: string): boolean;
