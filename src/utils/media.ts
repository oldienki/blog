import { existsSync, readFileSync } from "node:fs";
import { resolve, sep } from "node:path";
import { parse } from "smol-toml";

export const MEDIA_SCHEME = "media:";
export const DEFAULT_MEDIA_DIR = resolve(process.cwd(), "media");
export const DEFAULT_MEDIA_BASE_URL = "https://media.oldienki.xyz";

export interface MediaEntry {
  name: string;
  object: string;
  hash: string;
  url: string;
  source?: string;
  description?: string | Record<string, string>;
  width?: number;
  height?: number;
}

export function isMediaRef(value: unknown): value is string {
  return typeof value === "string" && value.startsWith(MEDIA_SCHEME);
}

/**
 * Resolve a `media:<name>` reference against `media/<name>.toml`.
 * Supports subdirectories (e.g. `media:2026/pcb` -> `media/2026/pcb.toml`).
 */
export function resolveMediaRef(
  ref: string,
  options?: { baseUrl?: string; mediaDir?: string }
): MediaEntry {
  if (!isMediaRef(ref)) {
    throw new Error(
      `Invalid media reference (expected "${MEDIA_SCHEME}..."): ${ref}`
    );
  }

  const rawName = ref
    .slice(MEDIA_SCHEME.length)
    .trim()
    .replace(/\.toml$/i, "");
  if (!rawName) {
    throw new Error(`Empty media reference: "${ref}"`);
  }

  const mediaDir = resolve(options?.mediaDir ?? DEFAULT_MEDIA_DIR);
  const tomlPath = resolve(mediaDir, `${rawName}.toml`);
  const mediaDirPrefix = mediaDir.endsWith(sep)
    ? mediaDir
    : `${mediaDir}${sep}`;

  if (!tomlPath.startsWith(mediaDirPrefix)) {
    throw new Error(`Media reference escapes media directory: "${ref}"`);
  }

  if (!existsSync(tomlPath)) {
    throw new Error(
      `Media metadata file not found for "${ref}": expected ${tomlPath}`
    );
  }

  const parsed = parse(readFileSync(tomlPath, "utf-8")) as Record<
    string,
    unknown
  >;

  const hash = typeof parsed.hash === "string" ? parsed.hash.trim() : "";
  const objectKey =
    typeof parsed.object === "string" && parsed.object.trim()
      ? parsed.object.trim()
      : hash;

  if (!objectKey) {
    throw new Error(
      `Media metadata "${tomlPath}" is missing required "object" or "hash" field.`
    );
  }

  const baseUrl = (options?.baseUrl ?? DEFAULT_MEDIA_BASE_URL).replace(
    /\/+$/,
    ""
  );
  const cleanKey = objectKey.replace(/^\/+/, "");

  const rawDesc = parsed.description;
  let description: string | Record<string, string> | undefined;
  if (typeof rawDesc === "string") {
    description = rawDesc;
  } else if (
    rawDesc &&
    typeof rawDesc === "object" &&
    !Array.isArray(rawDesc)
  ) {
    description = Object.fromEntries(
      Object.entries(rawDesc).filter(
        (entry): entry is [string, string] => typeof entry[1] === "string"
      )
    );
  }

  return {
    name: rawName,
    object: cleanKey,
    hash,
    url: `${baseUrl}/${cleanKey}`,
    source: typeof parsed.source === "string" ? parsed.source : undefined,
    description,
    width: typeof parsed.width === "number" ? parsed.width : undefined,
    height: typeof parsed.height === "number" ? parsed.height : undefined,
  };
}
