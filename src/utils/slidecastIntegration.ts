import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
} from "node:fs";
import { join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import type { AstroIntegration } from "astro";
import { DEFAULT_SLIDECAST_DIR, SLIDECAST_FLAT_NAME_RE } from "./slidecast.ts";

export interface SlidecastIntegrationOptions {
  slidecastDir?: string;
}

const SLIDECAST_URL_RE = /^\/slidecast\/([A-Za-z0-9][A-Za-z0-9._-]*)\.json$/;

export function copySlidecastPacksToDist(
  slidecastDir: string,
  distDir: string
): string[] {
  if (!existsSync(slidecastDir)) return [];
  const jsonFiles = readdirSync(slidecastDir, { withFileTypes: true })
    .filter(
      e =>
        e.isFile() &&
        e.name.endsWith(".json") &&
        SLIDECAST_FLAT_NAME_RE.test(e.name.slice(0, -".json".length))
    )
    .map(e => e.name)
    .sort();

  if (jsonFiles.length === 0) return [];
  const targetDir = join(distDir, "slidecast");
  mkdirSync(targetDir, { recursive: true });
  for (const name of jsonFiles) {
    copyFileSync(join(slidecastDir, name), join(targetDir, name));
  }
  return jsonFiles;
}

/**
 * Resolve a `/slidecast/<name>.json` request path safely against `slidecastDir`.
 * Returns the contained absolute path if it exists, or null otherwise.
 */
export function resolveDevSlidecastJson(
  urlPath: string,
  slidecastDir: string
): string | null {
  const pathname = urlPath.split("?")[0];
  const match = SLIDECAST_URL_RE.exec(pathname);
  if (!match) return null;
  const stem = match[1];
  if (stem.includes("..")) return null;

  const root = resolve(slidecastDir);
  const fullPath = resolve(root, `${stem}.json`);
  const prefix = root.endsWith(sep) ? root : `${root}${sep}`;
  if (!fullPath.startsWith(prefix) || !existsSync(fullPath)) return null;
  return fullPath;
}

/**
 * Astro integration that serves `slidecast/*.json` directly in `astro dev`
 * and copies them to `dist/slidecast/` at build completion without duplicating
 * files in `public/`.
 */
export function slidecastIntegration(
  options: SlidecastIntegrationOptions = {}
): AstroIntegration {
  const slidecastDir = resolve(options.slidecastDir ?? DEFAULT_SLIDECAST_DIR);
  return {
    name: "sysnotes-slidecast-assets",
    hooks: {
      "astro:server:setup": ({ server }) => {
        server.middlewares.use((req, res, next) => {
          const reqUrl = req.url ?? "";
          const filePath = resolveDevSlidecastJson(reqUrl, slidecastDir);
          if (!filePath) {
            next();
            return;
          }
          res.statusCode = 200;
          res.setHeader("Content-Type", "application/json; charset=utf-8");
          res.setHeader("Cache-Control", "no-cache");
          res.end(readFileSync(filePath));
        });
      },
      "astro:build:done": ({ dir, logger }) => {
        const distDir = fileURLToPath(dir);
        const copied = copySlidecastPacksToDist(slidecastDir, distDir);
        if (copied.length > 0) {
          logger.info(
            `Copied ${copied.length} slidecast pack(s) to dist/slidecast/`
          );
        }
      },
    },
  };
}
