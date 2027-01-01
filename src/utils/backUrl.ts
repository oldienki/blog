export interface ResolveBackUrlOptions {
  /** Raw `backUrl` read from `sessionStorage`. */
  storedBackUrl: string | null | undefined;
  /** Active locale of the current post page (e.g. `"ru"`). */
  activeLocale: string;
  /** Fallback URL for the active locale (e.g. `"/ru/"` or `"/blog/ru/"`). */
  defaultBackUrl: string;
  /** Supported locale codes (e.g. `["en", "ru", "es"]`). */
  supportedLocales: readonly string[];
  /** Optional Astro `BASE_URL` prefix (defaults to `"/"`). */
  baseUrl?: string;
}

const ORIGIN_SENTINEL = "https://example.invalid";

function normalizeBase(baseUrl: string | undefined): string {
  return (baseUrl ?? "/").replace(/\/+$/, "");
}

function stripBasePrefix(
  pathname: string,
  normalizedBase: string
): string | null {
  if (normalizedBase === "") {
    return pathname;
  }
  if (pathname === normalizedBase) {
    return "/";
  }
  if (pathname.startsWith(`${normalizedBase}/`)) {
    return pathname.slice(normalizedBase.length);
  }
  return null;
}

function withBasePrefix(path: string, normalizedBase: string): string {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return `${normalizedBase}${normalizedPath}`;
}

/**
 * Resolves a stored `sessionStorage.backUrl` against the active locale of the
 * current post page so the "Go back" link never jumps back to another locale.
 *
 * - Same-locale paths are preserved verbatim (including tags, pagination, query, hash).
 * - Cross-locale paths rewrite safe locale-prefixed sections to `activeLocale`,
 *   falling back to section roots for translated tag slugs and paginated post lists.
 * - Invalid, external, unlocalized, or unrecognized paths fall back to `defaultBackUrl`.
 */
export function resolveBackUrl({
  storedBackUrl,
  activeLocale,
  defaultBackUrl,
  supportedLocales,
  baseUrl,
}: ResolveBackUrlOptions): string {
  if (!activeLocale || !supportedLocales.includes(activeLocale)) {
    return defaultBackUrl;
  }

  if (
    typeof storedBackUrl !== "string" ||
    !storedBackUrl.startsWith("/") ||
    storedBackUrl.startsWith("//") ||
    storedBackUrl.includes("\\")
  ) {
    return defaultBackUrl;
  }

  let parsed: URL;
  try {
    parsed = new URL(storedBackUrl, ORIGIN_SENTINEL);
  } catch {
    return defaultBackUrl;
  }

  if (parsed.origin !== ORIGIN_SENTINEL) {
    return defaultBackUrl;
  }

  const normalizedBase = normalizeBase(baseUrl);
  const withoutBase = stripBasePrefix(parsed.pathname, normalizedBase);
  if (withoutBase === null) {
    return defaultBackUrl;
  }

  const segments = withoutBase.split("/").filter(Boolean);
  const storedLocale = segments[0];
  if (!storedLocale || !supportedLocales.includes(storedLocale)) {
    return defaultBackUrl;
  }

  if (storedLocale === activeLocale) {
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  }

  const rest = segments.slice(1);
  if (rest.length === 0) {
    return withBasePrefix(`/${activeLocale}/`, normalizedBase);
  }

  const section = rest[0];
  if (section === "posts") {
    return withBasePrefix(`/${activeLocale}/posts/`, normalizedBase);
  }
  if (section === "tags") {
    return withBasePrefix(`/${activeLocale}/tags/`, normalizedBase);
  }
  if (rest.length === 1 && (section === "archives" || section === "about")) {
    return withBasePrefix(`/${activeLocale}/${section}/`, normalizedBase);
  }
  if (rest.length === 1 && section === "search") {
    return `${withBasePrefix(`/${activeLocale}/search/`, normalizedBase)}${parsed.search}`;
  }

  return defaultBackUrl;
}
