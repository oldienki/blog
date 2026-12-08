import { getRelativeLocaleUrl } from "astro:i18n";
import { BLOG_PATH } from "@/content.config";
import { isSupportedLang, type Lang } from "@/i18n";
import { slugifyStr } from "./slugify";
import config from "@/config";

/**
 * Extracts the leading locale directory from a post's `filePath` or `id`.
 * Returns `undefined` when the post is not under a supported locale folder.
 */
export function getPostLocale(
  id: string,
  filePath: string | undefined
): Lang | undefined {
  const fromFilePath = filePath
    ?.replace(BLOG_PATH, "")
    .split("/")
    .find(segment => segment !== "");
  if (isSupportedLang(fromFilePath)) {
    return fromFilePath;
  }

  const fromId = id.split("/").find(segment => segment !== "");
  return isSupportedLang(fromId) ? fromId : undefined;
}

function getPostPathSegments(filePath: string | undefined): string[] {
  const segments =
    filePath
      ?.replace(BLOG_PATH, "")
      .split("/")
      .filter(path => path !== "") ?? [];

  const withoutLocale = isSupportedLang(segments[0])
    ? segments.slice(1)
    : segments;

  return withoutLocale
    .filter(path => !path.startsWith("_"))
    .slice(0, -1)
    .map(segment => slugifyStr(segment));
}

function getIdSlug(id: string): string {
  const postId = id.split("/");
  return postId.length > 0 ? String(postId[postId.length - 1]) : id;
}

function getPostSlugPath(id: string, filePath: string | undefined): string {
  const pathSegments = getPostPathSegments(filePath);
  const slug = getIdSlug(id);
  return pathSegments.length > 0
    ? [...pathSegments, slug].join("/")
    : String(slug);
}

/**
 * Returns the slug-only path for use as a route param in `getStaticPaths`.
 * No base prefix, no locale — Astro handles those at a higher level.
 * e.g. `/examples/my-post`
 */
export function getPostSlug(id: string, filePath: string | undefined): string {
  return `/${getPostSlugPath(id, filePath)}`;
}

/**
 * Returns a fully navigable URL for use in `<a href>` and RSS links.
 * Applies both locale routing and the configured Astro base via
 * `getRelativeLocaleUrl`.
 * e.g. `/posts/my-post` or `/en/posts/my-post`
 */
export function getPostUrl(
  id: string,
  filePath: string | undefined,
  locale: string | undefined = config.site.lang
): string {
  return getRelativeLocaleUrl(locale, `posts/${getPostSlugPath(id, filePath)}`);
}
