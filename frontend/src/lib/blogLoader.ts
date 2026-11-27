import {
  BLOG_CATEGORIES,
  BLOG_CLUSTER_LOADERS,
  BLOG_INDEX_ITEMS,
  type BlogIndexItem
} from "virtual:blog-catalog-index";
import type { BlogArticle } from "../../../src/lib/blog_articles.js";

export { BLOG_CATEGORIES, BLOG_INDEX_ITEMS, type BlogIndexItem };

const INDEX_BY_SLUG = new Map<string, BlogIndexItem>(
  BLOG_INDEX_ITEMS.map((item) => [item.slug.toLowerCase(), item])
);

const ARTICLE_CACHE = new Map<string, BlogArticle>();
const CLUSTER_INFLIGHT = new Map<string, Promise<void>>();

export function getBlogIndexItemBySlug(slug: string | undefined | null): BlogIndexItem | null {
  if (!slug || typeof slug !== "string") return null;
  const key = slug.trim().toLowerCase().replace(/^\/+|\/+$/g, "");
  return INDEX_BY_SLUG.get(key) ?? null;
}

export function getCachedBlogArticleBySlug(slug: string | undefined | null): BlogArticle | null {
  if (!slug || typeof slug !== "string") return null;
  const key = slug.trim().toLowerCase().replace(/^\/+|\/+$/g, "");
  return ARTICLE_CACHE.get(key) ?? null;
}

export async function preloadBlogArticleBySlug(
  slug: string | undefined | null
): Promise<BlogArticle | null> {
  const indexItem = getBlogIndexItemBySlug(slug);
  if (!indexItem) return null;

  const cached = ARTICLE_CACHE.get(indexItem.slug.toLowerCase());
  if (cached) return cached;

  const loader = BLOG_CLUSTER_LOADERS[indexItem.clusterId];
  if (!loader) return null;

  let inflight = CLUSTER_INFLIGHT.get(indexItem.clusterId);
  if (!inflight) {
    inflight = loader().then((mod) => {
      for (const art of mod.ARTICLES) {
        ARTICLE_CACHE.set(art.slug.toLowerCase(), art);
      }
    });
    CLUSTER_INFLIGHT.set(indexItem.clusterId, inflight);
  }
  await inflight;
  return ARTICLE_CACHE.get(indexItem.slug.toLowerCase()) ?? null;
}

export function getRelatedBlogIndexItems(
  item: Pick<BlogIndexItem, "slug" | "category" | "relatedSlugs">,
  limit = 3
): BlogIndexItem[] {
  const seen = new Set<string>([item.slug]);
  const out: BlogIndexItem[] = [];

  for (const relSlug of item.relatedSlugs || []) {
    if (out.length >= limit) break;
    const match = getBlogIndexItemBySlug(relSlug);
    if (match && !seen.has(match.slug)) {
      seen.add(match.slug);
      out.push(match);
    }
  }

  for (const candidate of BLOG_INDEX_ITEMS) {
    if (out.length >= limit) break;
    if (candidate.category === item.category && !seen.has(candidate.slug)) {
      seen.add(candidate.slug);
      out.push(candidate);
    }
  }

  for (const candidate of BLOG_INDEX_ITEMS) {
    if (out.length >= limit) break;
    if (!seen.has(candidate.slug)) {
      seen.add(candidate.slug);
      out.push(candidate);
    }
  }

  return out;
}
