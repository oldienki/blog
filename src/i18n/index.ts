import { getRelativeLocaleUrl } from "astro:i18n";
import { stripBase, stripLocale } from "@/utils/withBase";
import type { UIStrings } from "./types";

export { tplStr } from "./format";
export type { UIStrings } from "./types";

export const SUPPORTED_LANGS = ["en", "ru", "es"] as const;
export type Lang = (typeof SUPPORTED_LANGS)[number];
export const DEFAULT_LANG: Lang = "en";

export const LANGUAGES: Record<Lang, string> = {
  en: "EN",
  ru: "RU",
  es: "ES",
} as const;

export function isSupportedLang(lang: string | undefined): lang is Lang {
  return (
    typeof lang === "string" &&
    (SUPPORTED_LANGS as readonly string[]).includes(lang)
  );
}

const modules = import.meta.glob<{ default: UIStrings }>("./lang/*.ts", {
  eager: true,
});

const translations: Record<string, UIStrings> = {};
for (const [path, mod] of Object.entries(modules)) {
  const locale = path.slice("./lang/".length, -".ts".length);
  translations[locale] = mod.default;
}

type ResolvedStrings = { [K in keyof UIStrings]: Required<UIStrings[K]> };

/**
 * Returns UI strings for the given locale, falling back to English. Labels that
 * are optional until v8 fall back one by one.
 */
export function useTranslations(
  locale: string = DEFAULT_LANG
): ResolvedStrings {
  const t = translations[locale] ?? translations[DEFAULT_LANG];
  return {
    ...t,
    post: { tableOfContents: "Table of contents", ...t.post },
    a11y: { skipTableOfContents: "Skip table of contents", ...t.a11y },
  };
}

/**
 * Swaps the leading locale segment of `pathname` to `targetLang`.
 * Strips any configured Astro `base` prefix before resolving the target URL.
 */
export function getLocalizedPath(targetLang: Lang, pathname: string): string {
  let cleanPath = stripBase(pathname);
  for (const lang of SUPPORTED_LANGS) {
    const stripped = stripLocale(cleanPath, lang);
    if (stripped !== cleanPath) {
      cleanPath = stripped;
      break;
    }
  }
  const relative = cleanPath.replace(/^\/+/, "");
  return getRelativeLocaleUrl(targetLang, relative);
}
