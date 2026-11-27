import {
  I18N_LANG_LOADERS,
  SUPPORTED_I18N_LANGS,
  type I18nLangBundle
} from "virtual:seo-i18n-index";

export { SUPPORTED_I18N_LANGS, type I18nLangBundle };

const SUPPORTED_SET = new Set<string>(SUPPORTED_I18N_LANGS);
const LANG_CACHE = new Map<string, I18nLangBundle>();
const LANG_INFLIGHT = new Map<string, Promise<I18nLangBundle | null>>();

export function isSupportedI18nLang(lang: string | undefined | null): boolean {
  if (!lang || typeof lang !== "string") return false;
  return SUPPORTED_SET.has(lang.trim().toLowerCase());
}

export function getCachedI18nLang(lang: string | undefined | null): I18nLangBundle | null {
  if (!lang || typeof lang !== "string") return null;
  return LANG_CACHE.get(lang.trim().toLowerCase()) ?? null;
}

export async function preloadI18nLang(
  lang: string | undefined | null
): Promise<I18nLangBundle | null> {
  if (!lang || typeof lang !== "string") return null;
  const key = lang.trim().toLowerCase();
  if (!SUPPORTED_SET.has(key)) return null;

  const cached = LANG_CACHE.get(key);
  if (cached) return cached;

  const loader = I18N_LANG_LOADERS[key];
  if (!loader) return null;

  let inflight = LANG_INFLIGHT.get(key);
  if (!inflight) {
    inflight = loader().then((bundle) => {
      LANG_CACHE.set(key, bundle);
      return bundle;
    });
    LANG_INFLIGHT.set(key, inflight);
  }
  return inflight;
}
