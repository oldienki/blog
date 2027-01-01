import { existsSync, readFileSync } from "node:fs";
import { resolve, sep } from "node:path";
import { parse } from "smol-toml";
import {
  inferLocaleFromPath,
  suffixSvgIds,
  type DiagramLocale,
} from "./diagram.ts";
import { DEFAULT_MEDIA_BASE_URL } from "./media.ts";

export const SLIDECAST_SCHEME = "slidecast:";
export const DEFAULT_SLIDECAST_DIR = resolve(process.cwd(), "slidecast");
export const SLIDECAST_FLAT_NAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
export type SlidecastLocale = DiagramLocale;

export type SlidecastCover =
  | { format: "svg"; light: string; dark: string }
  | { format: "html"; light: string; dark: string }
  | { format: "webp"; lightUrl: string; darkUrl: string };

export interface SlidecastEntry {
  name: string;
  caption: boolean;
  defaultLang: string;
  resolvedLang: string;
  slideFormat: "svg" | "webp" | "html";
  aspectRatio: string;
  width: number;
  height: number;
  packFile: string;
  title: string;
  slideCount: number;
  mode: "deck" | "deepdive";
  cover: SlidecastCover;
}

export interface ResolveSlidecastOptions {
  slidecastDir?: string;
  mediaBaseUrl?: string;
}

export { inferLocaleFromPath, suffixSvgIds };

export function isSlidecastRef(value: unknown): value is string {
  return typeof value === "string" && value.startsWith(SLIDECAST_SCHEME);
}

export function validateSlidecastName(rawName: string, ref: string): string {
  const cleaned = rawName.trim().replace(/\.toml$/i, "");
  if (!cleaned) {
    throw new Error(`Empty slidecast reference: "${ref}"`);
  }
  if (
    cleaned.includes("/") ||
    cleaned.includes("\\") ||
    cleaned.includes("..") ||
    !SLIDECAST_FLAT_NAME_RE.test(cleaned)
  ) {
    throw new Error(
      `Invalid slidecast name "${cleaned}" (only flat filenames inside slidecast/ are allowed): "${ref}"`
    );
  }
  return cleaned;
}

interface RawPackSlide {
  id?: unknown;
  light?: unknown;
  dark?: unknown;
}

interface RawPackLang {
  mode?: unknown;
  title?: unknown;
  slides?: unknown;
}

interface RawPackFile {
  schema_version?: unknown;
  pack_format?: unknown;
  default_lang?: unknown;
  slide_format?: unknown;
  aspect_ratio?: unknown;
  width?: unknown;
  height?: unknown;
  langs?: unknown;
}

function resolveContainedFile(
  baseDir: string,
  filename: string,
  label: string
): string {
  if (
    !filename ||
    filename.includes("/") ||
    filename.includes("\\") ||
    filename.includes("..")
  ) {
    throw new Error(`Invalid ${label} filename "${filename}"`);
  }
  const fullPath = resolve(baseDir, filename);
  const prefix = baseDir.endsWith(sep) ? baseDir : `${baseDir}${sep}`;
  if (!fullPath.startsWith(prefix)) {
    throw new Error(`${label} escapes slidecast directory: "${filename}"`);
  }
  return fullPath;
}

/**
 * Resolve a flat `slidecast:<name>` reference against `slidecast/<name>.toml`
 * and its companion `slidecast/<name>.json` runtime pack.
 *
 * Falls back cleanly to `default_lang` when the requested post locale is not
 * yet present in `[langs]`.
 */
export function resolveSlidecastRef(
  ref: string,
  lang: SlidecastLocale = "ru",
  options?: ResolveSlidecastOptions
): SlidecastEntry {
  if (!isSlidecastRef(ref)) {
    throw new Error(
      `Invalid slidecast reference (expected "${SLIDECAST_SCHEME}..."): ${ref}`
    );
  }

  const name = validateSlidecastName(ref.slice(SLIDECAST_SCHEME.length), ref);
  const slidecastDir = resolve(options?.slidecastDir ?? DEFAULT_SLIDECAST_DIR);
  const tomlPath = resolveContainedFile(
    slidecastDir,
    `${name}.toml`,
    "slidecast TOML"
  );

  if (!existsSync(tomlPath)) {
    throw new Error(
      `Slidecast catalog file not found for "${ref}": expected ${tomlPath}`
    );
  }

  const parsed = parse(readFileSync(tomlPath, "utf-8")) as Record<
    string,
    unknown
  >;
  const packFile =
    typeof parsed.pack === "string" && parsed.pack.trim()
      ? parsed.pack.trim()
      : `${name}.json`;
  const jsonPath = resolveContainedFile(
    slidecastDir,
    packFile,
    "slidecast pack JSON"
  );

  if (!existsSync(jsonPath)) {
    throw new Error(
      `Slidecast pack JSON not found for "${ref}": expected ${jsonPath}`
    );
  }

  const pack = JSON.parse(readFileSync(jsonPath, "utf-8")) as RawPackFile;
  if (pack.pack_format !== "slidecast-pack" || pack.schema_version !== 1) {
    throw new Error(
      `Invalid slidecast pack "${jsonPath}": expected schema_version=1 and pack_format="slidecast-pack"`
    );
  }

  const slideFormat =
    pack.slide_format === "svg" ||
    pack.slide_format === "webp" ||
    pack.slide_format === "html"
      ? pack.slide_format
      : null;
  if (!slideFormat) {
    throw new Error(
      `Unsupported slide_format in "${jsonPath}": ${String(pack.slide_format)}`
    );
  }

  const langsMap =
    pack.langs && typeof pack.langs === "object" && !Array.isArray(pack.langs)
      ? (pack.langs as Record<string, RawPackLang>)
      : null;
  if (!langsMap || Object.keys(langsMap).length === 0) {
    throw new Error(`Slidecast pack "${jsonPath}" has no language entries`);
  }

  const defaultLang =
    typeof parsed.default_lang === "string" && parsed.default_lang.trim()
      ? parsed.default_lang.trim()
      : typeof pack.default_lang === "string" && pack.default_lang.trim()
        ? pack.default_lang.trim()
        : Object.keys(langsMap)[0];

  if (!langsMap[defaultLang]) {
    throw new Error(
      `Slidecast "${tomlPath}" default_lang "${defaultLang}" is missing from "${jsonPath}"`
    );
  }

  const resolvedLang = langsMap[lang] ? lang : defaultLang;
  const langEntry = langsMap[resolvedLang];
  const slides = Array.isArray(langEntry.slides)
    ? (langEntry.slides as RawPackSlide[])
    : [];
  if (slides.length === 0) {
    throw new Error(
      `Slidecast "${jsonPath}" language "${resolvedLang}" contains zero slides`
    );
  }

  const firstSlide = slides[0];
  const lightVal =
    typeof firstSlide.light === "string" ? firstSlide.light.trim() : "";
  const darkVal =
    typeof firstSlide.dark === "string" ? firstSlide.dark.trim() : "";
  const fallbackLight = lightVal || darkVal;
  const fallbackDark = darkVal || lightVal;
  if (!fallbackLight) {
    throw new Error(
      `Slidecast "${jsonPath}" language "${resolvedLang}" slide 1 is missing light/dark cover`
    );
  }

  const mediaBase = (options?.mediaBaseUrl ?? DEFAULT_MEDIA_BASE_URL).replace(
    /\/+$/,
    ""
  );
  const cover: SlidecastCover =
    slideFormat === "svg"
      ? { format: "svg", light: fallbackLight, dark: fallbackDark }
      : slideFormat === "html"
        ? { format: "html", light: fallbackLight, dark: fallbackDark }
        : {
            format: "webp",
            lightUrl: `${mediaBase}/${fallbackLight.replace(/^\/+/, "")}`,
            darkUrl: `${mediaBase}/${fallbackDark.replace(/^\/+/, "")}`,
          };

  const titleTable =
    parsed.title &&
    typeof parsed.title === "object" &&
    !Array.isArray(parsed.title)
      ? (parsed.title as Record<string, unknown>)
      : null;
  const localizedTitle =
    (titleTable && typeof titleTable[resolvedLang] === "string"
      ? String(titleTable[resolvedLang]).trim()
      : "") ||
    (typeof langEntry.title === "string" ? langEntry.title.trim() : "") ||
    name;

  return {
    name,
    caption: parsed.caption !== false,
    defaultLang,
    resolvedLang,
    slideFormat,
    aspectRatio:
      typeof pack.aspect_ratio === "string" && pack.aspect_ratio.trim()
        ? pack.aspect_ratio.trim()
        : "16:9",
    width: typeof pack.width === "number" ? pack.width : 960,
    height: typeof pack.height === "number" ? pack.height : 540,
    packFile,
    title: localizedTitle,
    slideCount: slides.length,
    mode: langEntry.mode === "deepdive" ? "deepdive" : "deck",
    cover,
  };
}
