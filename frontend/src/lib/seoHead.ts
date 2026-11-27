import { CANONICAL_PUBLIC_ORIGIN } from "../../../src/lib/seo_titles.js";

export interface SeoHeadUpdate {
  title?: string;
  description?: string;
  canonicalPath?: string;
}

function normalizeCanonicalPath(raw: string): string {
  const cleaned = raw === "/index.html" ? "/" : raw.replace(/\/+$/, "") || "/";
  if (cleaned === "/legal/refunds") return "/legal/refund";
  return cleaned.startsWith("/") ? cleaned : `/${cleaned}`;
}

export function isStagingHostname(hostname: string | undefined | null): boolean {
  return Boolean(hostname && /^staging(?:[.-]|$)/i.test(hostname));
}

export function applySeoHead({ title, description, canonicalPath }: SeoHeadUpdate): void {
  if (typeof document === "undefined") return;

  if (title) {
    document.title = title;
  }

  if (description) {
    let metaDesc = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    if (!metaDesc) {
      metaDesc = document.createElement("meta");
      metaDesc.setAttribute("name", "description");
      document.head.appendChild(metaDesc);
    }
    metaDesc.setAttribute("content", description);
  }

  if (canonicalPath) {
    if (typeof window !== "undefined" && isStagingHostname(window.location.hostname)) {
      const existing = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
      if (existing) existing.remove();
      return;
    }

    const norm = normalizeCanonicalPath(canonicalPath);
    const canonicalUrl = `${CANONICAL_PUBLIC_ORIGIN}${norm === "/" ? "/" : norm}`;
    let canonicalLink = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonicalLink) {
      canonicalLink = document.createElement("link");
      canonicalLink.setAttribute("rel", "canonical");
      document.head.appendChild(canonicalLink);
    }
    canonicalLink.setAttribute("href", canonicalUrl);
  }
}
