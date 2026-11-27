import path from "node:path";
import { pathToFileURL } from "node:url";
import type { Plugin } from "vite";

const VIRTUAL_PREFIX = "\0";
const BLOG_CLUSTER_SIZE = 6;

const STATIC_VIRTUAL_IDS = new Set([
  "virtual:seo-counts",
  "virtual:seo-tools-index",
  "virtual:seo-tools-data",
  "virtual:seo-compare-data",
  "virtual:seo-bofu-data",
  "virtual:seo-sample-reports-data",
  "virtual:seo-glossary-data",
  "virtual:seo-frameworks-index",
  "virtual:seo-frameworks-data",
  "virtual:seo-errors-index",
  "virtual:seo-errors-data",
  "virtual:seo-methodology-data",
  "virtual:seo-declarations-data",
  "virtual:seo-benchmarks-data",
  "virtual:blog-catalog-index",
  "virtual:seo-i18n-index"
]);

function isSupportedVirtualId(id: string): boolean {
  if (STATIC_VIRTUAL_IDS.has(id)) return true;
  if (id.startsWith("virtual:blog-cluster/")) return true;
  if (id.startsWith("virtual:seo-i18n-lang/")) return true;
  return false;
}

function serializeJson(data: unknown): string {
  return `JSON.parse(${JSON.stringify(JSON.stringify(data))})`;
}

interface LoadedCatalogs {
  hubs: typeof import("../src/lib/seo_hubs_data.js");
  wave3: typeof import("../src/lib/seo_wave3_data.js");
  wave6Hubs: typeof import("../src/lib/seo_wave6_hubs.js");
  wave7Hubs: typeof import("../src/lib/seo_wave7_hubs.js");
  wave6I18n: typeof import("../src/lib/seo_wave6_i18n.js");
  blog: typeof import("../src/lib/blog_articles.js");
}

export function seoDataSplitPlugin(frontendDir: string): Plugin {
  const repoRoot = path.resolve(frontendDir, "..");
  let cachePromise: Promise<LoadedCatalogs> | null = null;

  const loadCatalogs = (): Promise<LoadedCatalogs> => {
    if (!cachePromise) {
      const importLib = (name: string) =>
        import(pathToFileURL(path.join(repoRoot, "src", "lib", name)).href);
      cachePromise = Promise.all([
        importLib("seo_hubs_data.js"),
        importLib("seo_wave3_data.js"),
        importLib("seo_wave6_hubs.js"),
        importLib("seo_wave7_hubs.js"),
        importLib("seo_wave6_i18n.js"),
        importLib("blog_articles.js")
      ]).then(([hubs, wave3, wave6Hubs, wave7Hubs, wave6I18n, blog]) => ({
        hubs,
        wave3,
        wave6Hubs,
        wave7Hubs,
        wave6I18n,
        blog
      }));
    }
    return cachePromise;
  };

  return {
    name: "gootester-seo-data-split",
    resolveId(id) {
      if (isSupportedVirtualId(id)) {
        return `${VIRTUAL_PREFIX}${id}`;
      }
      return null;
    },
    async load(id) {
      if (!id.startsWith(VIRTUAL_PREFIX)) return null;
      const vid = id.slice(VIRTUAL_PREFIX.length);
      if (!isSupportedVirtualId(vid)) return null;

      const catalogs = await loadCatalogs();

      if (vid === "virtual:seo-counts") {
        const counts = {
          toolsCount: catalogs.hubs.FREE_TOOLS_CATALOG.length,
          frameworksCount: catalogs.wave3.FRAMEWORK_PLAYBOOKS.length,
          errorsCount: catalogs.wave3.PLAY_CONSOLE_ERRORS.length,
          declarationsCount: catalogs.wave7Hubs.APP_CONTENT_DECLARATIONS.length,
          compareCount: catalogs.hubs.COMPARE_GUIDES_CATALOG.length,
          bofuCount: catalogs.hubs.BOFU_SOLUTIONS_CATALOG.length,
          blogCount: catalogs.blog.BLOG_ARTICLES.length,
          languagesCount: catalogs.hubs.SUPPORTED_I18N_LANGS.length,
          glossaryCount: catalogs.hubs.GLOSSARY_TERMS.length
        };
        return `export const SEO_COUNTS = Object.freeze(${JSON.stringify(counts)});\n`;
      }

      if (vid === "virtual:seo-tools-index") {
        const items = catalogs.hubs.FREE_TOOLS_CATALOG.map((t) => ({
          slug: t.slug,
          title: t.title,
          shortTitle: t.shortTitle,
          subtitle: t.subtitle,
          badge: t.badge,
          canonicalPath: t.canonicalPath
        }));
        return `export const FREE_TOOLS_INDEX = ${serializeJson(items)};\n`;
      }

      if (vid === "virtual:seo-tools-data") {
        return [
          `export const FREE_TOOLS_CATALOG = ${serializeJson(catalogs.hubs.FREE_TOOLS_CATALOG)};`,
          `export function getToolBySlug(slug) {`,
          `  const k = typeof slug === "string" ? slug.trim().toLowerCase().replace(/^\\/+|\\/+$/g, "") : "";`,
          `  return FREE_TOOLS_CATALOG.find((t) => t.slug === k) || null;`,
          `}`
        ].join("\n");
      }

      if (vid === "virtual:seo-compare-data") {
        return [
          `export const COMPARE_GUIDES_CATALOG = ${serializeJson(catalogs.hubs.COMPARE_GUIDES_CATALOG)};`,
          `export function getCompareGuideBySlug(slug) {`,
          `  const k = typeof slug === "string" ? slug.trim().toLowerCase().replace(/^\\/+|\\/+$/g, "") : "";`,
          `  return COMPARE_GUIDES_CATALOG.find((c) => c.slug === k) || null;`,
          `}`
        ].join("\n");
      }

      if (vid === "virtual:seo-bofu-data") {
        return [
          `export const BOFU_SOLUTIONS_CATALOG = ${serializeJson(catalogs.hubs.BOFU_SOLUTIONS_CATALOG)};`,
          `export function getBofuSolutionBySlug(slug) {`,
          `  const k = typeof slug === "string" ? slug.trim().toLowerCase().replace(/^\\/+|\\/+$/g, "") : "";`,
          `  return BOFU_SOLUTIONS_CATALOG.find((s) => s.slug === k) || null;`,
          `}`
        ].join("\n");
      }

      if (vid === "virtual:seo-sample-reports-data") {
        return `export const SAMPLE_REPORTS_BLUEPRINTS = ${serializeJson(catalogs.hubs.SAMPLE_REPORTS_BLUEPRINTS)};\n`;
      }

      if (vid === "virtual:seo-glossary-data") {
        return `export const GLOSSARY_TERMS = ${serializeJson(catalogs.hubs.GLOSSARY_TERMS)};\n`;
      }

      if (vid === "virtual:seo-frameworks-index") {
        const items = catalogs.wave3.FRAMEWORK_PLAYBOOKS.map((fw) => ({
          slug: fw.slug,
          stackName: fw.stackName,
          badge: fw.badge,
          subtitle: fw.subtitle,
          configFile: fw.configFile
        }));
        return `export const FRAMEWORK_PLAYBOOKS_INDEX = ${serializeJson(items)};\n`;
      }

      if (vid === "virtual:seo-frameworks-data") {
        return [
          `export const FRAMEWORK_PLAYBOOKS = ${serializeJson(catalogs.wave3.FRAMEWORK_PLAYBOOKS)};`,
          `export function getFrameworkPlaybookBySlug(slug) {`,
          `  const k = typeof slug === "string" ? slug.trim().toLowerCase().replace(/^\\/+|\\/+$/g, "") : "";`,
          `  return FRAMEWORK_PLAYBOOKS.find((fw) => fw.slug === k) || null;`,
          `}`
        ].join("\n");
      }

      if (vid === "virtual:seo-errors-index") {
        const items = catalogs.wave3.PLAY_CONSOLE_ERRORS.map((err) => ({
          slug: err.slug,
          title: err.title,
          subtitle: err.subtitle,
          severity: err.severity,
          surface: err.surface,
          errorBannerText: err.errorBannerText
        }));
        return `export const PLAY_CONSOLE_ERRORS_INDEX = ${serializeJson(items)};\n`;
      }

      if (vid === "virtual:seo-errors-data") {
        return [
          `export const PLAY_CONSOLE_ERRORS = ${serializeJson(catalogs.wave3.PLAY_CONSOLE_ERRORS)};`,
          `export function getPlayConsoleErrorBySlug(slug) {`,
          `  const k = typeof slug === "string" ? slug.trim().toLowerCase().replace(/^\\/+|\\/+$/g, "") : "";`,
          `  return PLAY_CONSOLE_ERRORS.find((e) => e.slug === k) || null;`,
          `}`
        ].join("\n");
      }

      if (vid === "virtual:seo-methodology-data") {
        return `export const METHODOLOGY_PILLARS = ${serializeJson(catalogs.wave3.METHODOLOGY_PILLARS)};\n`;
      }

      if (vid === "virtual:seo-declarations-data") {
        return [
          `export const APP_CONTENT_DECLARATIONS = ${serializeJson(catalogs.wave7Hubs.APP_CONTENT_DECLARATIONS)};`,
          `export function getDeclarationBySlug(slug) {`,
          `  const k = typeof slug === "string" ? slug.trim().toLowerCase().replace(/^\\/+|\\/+$/g, "") : "";`,
          `  return APP_CONTENT_DECLARATIONS.find((d) => d.slug === k) || null;`,
          `}`
        ].join("\n");
      }

      if (vid === "virtual:seo-benchmarks-data") {
        return `export const BENCHMARK_2026_DATASET = ${serializeJson(catalogs.wave6Hubs.BENCHMARK_2026_DATASET)};\n`;
      }

      if (vid === "virtual:blog-catalog-index") {
        const articles = catalogs.blog.BLOG_ARTICLES;
        const clusterCount = Math.ceil(articles.length / BLOG_CLUSTER_SIZE);
        const indexItems = articles.map((a, idx) => ({
          slug: a.slug,
          guideNumber: a.guideNumber,
          title: a.title,
          subtitle: a.subtitle,
          metaTitle: a.metaTitle,
          metaDescription: a.metaDescription,
          category: a.category,
          categoryLabel: a.categoryLabel,
          publishedAt: a.publishedAt,
          updatedAt: a.updatedAt,
          readingTimeMinutes: a.readingTimeMinutes,
          wordCount: a.wordCount,
          canonicalPath: a.canonicalPath,
          featured: Boolean(a.featured),
          tags: a.tags || [],
          relatedSlugs: a.relatedSlugs || [],
          clusterId: `c${Math.floor(idx / BLOG_CLUSTER_SIZE)}`
        }));
        const loaderLines: string[] = [];
        for (let i = 0; i < clusterCount; i++) {
          loaderLines.push(`  "c${i}": () => import("virtual:blog-cluster/c${i}")`);
        }
        return [
          `export const BLOG_CATEGORIES = ${serializeJson(catalogs.blog.BLOG_CATEGORIES)};`,
          `export const BLOG_INDEX_ITEMS = ${serializeJson(indexItems)};`,
          `export const BLOG_CLUSTER_LOADERS = {`,
          loaderLines.join(",\n"),
          `};`
        ].join("\n");
      }

      if (vid.startsWith("virtual:blog-cluster/")) {
        const clusterKey = vid.slice("virtual:blog-cluster/".length);
        const match = /^c(\d+)$/.exec(clusterKey);
        if (!match) return `export const ARTICLES = [];\n`;
        const idx = Number.parseInt(match[1]!, 10);
        const start = idx * BLOG_CLUSTER_SIZE;
        const slice = catalogs.blog.BLOG_ARTICLES.slice(start, start + BLOG_CLUSTER_SIZE);
        return `export const ARTICLES = ${serializeJson(slice)};\n`;
      }

      if (vid === "virtual:seo-i18n-index") {
        const langs = Array.from(catalogs.hubs.SUPPORTED_I18N_LANGS);
        const loaderLines = langs.map(
          (lang) => `  ${JSON.stringify(lang)}: () => import("virtual:seo-i18n-lang/${lang}")`
        );
        return [
          `export const SUPPORTED_I18N_LANGS = ${JSON.stringify(langs)};`,
          `export const I18N_LANG_LOADERS = {`,
          loaderLines.join(",\n"),
          `};`
        ].join("\n");
      }

      if (vid.startsWith("virtual:seo-i18n-lang/")) {
        const lang = vid.slice("virtual:seo-i18n-lang/".length).trim().toLowerCase();
        const hub = catalogs.hubs.getI18nHubByLang(lang);
        const guides = catalogs.wave6I18n.getI18nGuidesByLang(lang);
        const crossLocaleByTopic: Record<
          string,
          Array<{ langCode: string; nativeLangName: string; canonicalPath: string }>
        > = {};
        for (const g of guides) {
          const variants = catalogs.wave6I18n.getI18nGuidesByTopic(g.topicSlug);
          crossLocaleByTopic[g.topicSlug] = variants.map((v) => ({
            langCode: v.langCode,
            nativeLangName: v.nativeLangName,
            canonicalPath: v.canonicalPath
          }));
        }
        return [
          `export const HUB = ${serializeJson(hub)};`,
          `export const GUIDES = ${serializeJson(guides)};`,
          `export const CROSS_LOCALE_BY_TOPIC = ${serializeJson(crossLocaleByTopic)};`
        ].join("\n");
      }

      return null;
    }
  };
}
