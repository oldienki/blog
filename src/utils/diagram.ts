import { existsSync, readFileSync } from "node:fs";
import { resolve, sep } from "node:path";
import { parse } from "smol-toml";

export const DIAGRAM_SCHEME = "diagram:";
export const DEFAULT_DIAGRAM_DIR = resolve(process.cwd(), "diagram");
export type DiagramLocale = "ru" | "en" | "es";

export type DiagramSvgPayload =
  | { mode: "adaptive"; svg: string }
  | { mode: "themed"; light: string; dark: string };

export interface DiagramEntry {
  name: string;
  caption: boolean;
  renderer: "beautiful" | "browser";
  payload: DiagramSvgPayload;
}

const FLAT_NAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const LOCALE_PATH_RE = /(?:^|\/)(?:posts|pages)\/(ru|en|es)(?:\/|$)/;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function isDiagramRef(value: unknown): value is string {
  return typeof value === "string" && value.startsWith(DIAGRAM_SCHEME);
}

/**
 * Infer content locale (`ru`, `en`, `es`) from an Astro content file path.
 * Falls back to `ru` when no locale segment is present.
 */
export function inferLocaleFromPath(filePath?: string): DiagramLocale {
  if (!filePath) return "ru";
  const normalized = filePath.replace(/\\/g, "/");
  const match = LOCALE_PATH_RE.exec(normalized);
  if (match && (match[1] === "ru" || match[1] === "en" || match[1] === "es")) {
    return match[1];
  }
  return "ru";
}

/**
 * Append `suffix` (e.g. `-2`) to every `id` and internal reference inside an
 * inline SVG string so repeated occurrences on the same page never collide.
 */
export function suffixSvgIds(svg: string, suffix: string): string {
  if (!suffix) return svg;

  const idMap = new Map<string, string>();
  for (const match of svg.matchAll(/\bid="([^"]+)"/g)) {
    const oldId = match[1];
    idMap.set(oldId, `${oldId}${suffix}`);
  }
  if (idMap.size === 0) return svg;

  let out = svg.replace(/\bid="([^"]+)"/g, (full, oldId: string) => {
    const nextId = idMap.get(oldId);
    return nextId ? `id="${nextId}"` : full;
  });

  out = out.replace(
    /url\(\s*(["']?)#([^)"'\s]+)\1\s*\)/g,
    (full, quote: string, oldId: string) => {
      const nextId = idMap.get(oldId);
      return nextId ? `url(${quote}#${nextId}${quote})` : full;
    }
  );

  out = out.replace(/\bhref="#([^"]+)"/g, (full, oldId: string) => {
    const nextId = idMap.get(oldId);
    return nextId ? `href="#${nextId}"` : full;
  });

  out = out.replace(
    /<style\b([^>]*)>([\s\S]*?)<\/style>/gi,
    (_m, attrs: string, css: string) => {
      let rewritten = css;
      for (const [oldId, nextId] of idMap.entries()) {
        const idRe = new RegExp(
          `#${escapeRegExp(oldId)}(?![A-Za-z0-9_-])`,
          "g"
        );
        rewritten = rewritten.replace(idRe, `#${nextId}`);
      }
      return `<style${attrs}>${rewritten}</style>`;
    }
  );

  return out;
}

function pickLocalizedSvg(
  table: Record<string, unknown>,
  lang: DiagramLocale,
  tomlPath: string,
  sectionLabel: string
): string {
  const direct = table[lang];
  if (typeof direct === "string" && direct.trim()) {
    return direct.trim();
  }
  const fallback = table.default;
  if (typeof fallback === "string" && fallback.trim()) {
    return fallback.trim();
  }
  throw new Error(
    `Diagram "${tomlPath}" is missing SVG entry for locale "${lang}" (or "default") in [${sectionLabel}]. Run \`just diagrams\` to render it.`
  );
}

/**
 * Resolve a flat `diagram:<name>` reference against `diagram/<name>.toml`.
 */
export function resolveDiagramRef(
  ref: string,
  lang: DiagramLocale = "ru",
  options?: { diagramDir?: string }
): DiagramEntry {
  if (!isDiagramRef(ref)) {
    throw new Error(
      `Invalid diagram reference (expected "${DIAGRAM_SCHEME}..."): ${ref}`
    );
  }

  const rawName = ref
    .slice(DIAGRAM_SCHEME.length)
    .trim()
    .replace(/\.toml$/i, "");
  if (!rawName) {
    throw new Error(`Empty diagram reference: "${ref}"`);
  }

  if (
    rawName.includes("/") ||
    rawName.includes("\\") ||
    rawName.includes("..") ||
    !FLAT_NAME_RE.test(rawName)
  ) {
    throw new Error(
      `Invalid diagram name "${rawName}" (only flat filenames inside diagram/ are allowed): "${ref}"`
    );
  }

  const diagramDir = resolve(options?.diagramDir ?? DEFAULT_DIAGRAM_DIR);
  const tomlPath = resolve(diagramDir, `${rawName}.toml`);
  const dirPrefix = diagramDir.endsWith(sep)
    ? diagramDir
    : `${diagramDir}${sep}`;

  if (!tomlPath.startsWith(dirPrefix)) {
    throw new Error(`Diagram reference escapes diagram directory: "${ref}"`);
  }

  if (!existsSync(tomlPath)) {
    throw new Error(
      `Diagram file not found for "${ref}": expected ${tomlPath}`
    );
  }

  const parsed = parse(readFileSync(tomlPath, "utf-8")) as Record<
    string,
    unknown
  >;

  const rawSvg = parsed.svg;
  if (!rawSvg || typeof rawSvg !== "object" || Array.isArray(rawSvg)) {
    throw new Error(
      `Diagram "${tomlPath}" is missing rendered [svg] table. Run \`just diagrams\` first.`
    );
  }

  const svgRecord = rawSvg as Record<string, unknown>;
  const lightObj = svgRecord.light;
  const darkObj = svgRecord.dark;

  let payload: DiagramSvgPayload;
  let inferredRenderer: "beautiful" | "browser";

  if (
    lightObj &&
    typeof lightObj === "object" &&
    !Array.isArray(lightObj) &&
    darkObj &&
    typeof darkObj === "object" &&
    !Array.isArray(darkObj)
  ) {
    payload = {
      mode: "themed",
      light: pickLocalizedSvg(
        lightObj as Record<string, unknown>,
        lang,
        tomlPath,
        "svg.light"
      ),
      dark: pickLocalizedSvg(
        darkObj as Record<string, unknown>,
        lang,
        tomlPath,
        "svg.dark"
      ),
    };
    inferredRenderer = "browser";
  } else {
    payload = {
      mode: "adaptive",
      svg: pickLocalizedSvg(svgRecord, lang, tomlPath, "svg"),
    };
    inferredRenderer = "beautiful";
  }

  const renderer =
    parsed.renderer === "browser" || parsed.renderer === "beautiful"
      ? parsed.renderer
      : inferredRenderer;

  return {
    name: rawName,
    caption: parsed.caption === true,
    renderer,
    payload,
  };
}
