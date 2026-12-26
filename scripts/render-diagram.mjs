import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { renderMermaidSVG } from "beautiful-mermaid";
import { optimize } from "svgo";

const BEAUTIFUL_OPTIONS = {
  bg: "var(--background)",
  fg: "var(--foreground)",
  accent: "var(--accent)",
  muted: "var(--muted-foreground)",
  border: "var(--border)",
  font: "Google Sans Code",
  transparent: true,
};

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Render Mermaid text using `beautiful-mermaid` with site CSS custom properties.
 */
export function renderBeautifulMermaid(source) {
  if (typeof source !== "string" || !source.trim()) {
    throw new Error("Mermaid source is empty.");
  }
  return renderMermaidSVG(source, BEAUTIFUL_OPTIONS);
}

/**
 * Scope top-level bare CSS rules (`svg`, `text`, `.class`) inside an inline
 * `<style>` block to `#<rootId>` so inline diagram styles never leak onto
 * other SVGs on the same page.
 */
function scopeInlineStyleBlock(css, rootId) {
  const cleaned = css
    .replace(/@import\s+url\([^)]*fonts\.googleapis\.com[^)]*\)\s*;?/gi, "")
    .trim();

  if (!cleaned) return "";

  const rootSelector = `#${rootId}`;
  return cleaned.replace(
    /(^|})\s*([^{}@][^{}]*)\{/g,
    (_fullMatch, boundary, selectorList) => {
      const scoped = selectorList
        .split(",")
        .map(rawSel => {
          const sel = rawSel.trim();
          if (!sel) return sel;
          if (sel.includes(rootSelector)) return sel;
          if (sel === "svg") return rootSelector;
          if (/^svg(?=[\s.:[#>,+~])/.test(sel)) {
            return `${rootSelector}${sel.slice(3)}`;
          }
          return `${rootSelector} ${sel}`;
        })
        .join(", ");
      return `${boundary}${scoped}{`;
    }
  );
}

/**
 * Optimize an SVG string with SVGO, normalize MDX-hostile namespace attributes,
 * prefix all internal IDs/references, and scope inline `<style>` rules.
 */
export function optimizeAndPrefixSvg(svg, idPrefix) {
  if (typeof svg !== "string") {
    throw new Error("Expected SVG input to be a string.");
  }
  const stripped = svg
    .trim()
    .replace(/^<\?xml[^>]*\?>\s*/i, "")
    .replace(/^<!DOCTYPE[^>]*>\s*/i, "")
    .trim();

  if (!/^<svg\b/i.test(stripped)) {
    throw new Error("Input does not contain a valid <svg> root element.");
  }

  const normalized = stripped
    .replace(/\s+xmlns:xlink="[^"]*"/g, "")
    .replace(/\bxlink:href="/g, 'href="')
    .replace(
      /<style\b([^>]*)>([\s\S]*?)<\/style>/gi,
      (_m, attrs, css) =>
        `<style${attrs}>${css.replace(/@import\s+url\([^)]*fonts\.googleapis\.com[^)]*\)\s*;?/gi, "")}</style>`
    );

  const svgoResult = optimize(normalized, {
    multipass: true,
    plugins: [
      {
        name: "preset-default",
        params: {
          overrides: {
            cleanupIds: false,
            inlineStyles: false,
            minifyStyles: false,
            mergeStyles: false,
            removeHiddenElems: false,
            removeUselessDefs: false,
            removeUnknownsAndDefaults: false,
          },
        },
      },
    ],
  });

  let out = svgoResult.data.trim();
  const safePrefix = typeof idPrefix === "string" ? idPrefix : "";

  const rootOpenMatch = /^<svg\b[^>]*>/i.exec(out);
  if (!rootOpenMatch) {
    throw new Error("Optimized output does not start with <svg>.");
  }
  const rootOpenTag = rootOpenMatch[0];
  const existingRootIdMatch = /\bid="([^"]+)"/.exec(rootOpenTag);

  let rootId;
  if (existingRootIdMatch) {
    const origRootId = existingRootIdMatch[1];
    rootId =
      safePrefix && !origRootId.startsWith(safePrefix)
        ? `${safePrefix}${origRootId}`
        : origRootId;
  } else {
    rootId = `${safePrefix}svg`;
    out = out.replace(/^<svg\b/i, `<svg id="${rootId}"`);
  }

  if (safePrefix) {
    const idMap = new Map();
    for (const match of out.matchAll(/\bid="([^"]+)"/g)) {
      const oldId = match[1];
      if (!oldId.startsWith(safePrefix)) {
        idMap.set(oldId, `${safePrefix}${oldId}`);
      }
    }

    if (idMap.size > 0) {
      out = out.replace(/\bid="([^"]+)"/g, (full, oldId) => {
        const nextId = idMap.get(oldId);
        return nextId ? `id="${nextId}"` : full;
      });

      out = out.replace(
        /url\(\s*(["']?)#([^)"'\s]+)\1\s*\)/g,
        (full, quote, oldId) => {
          const nextId = idMap.get(oldId);
          return nextId ? `url(${quote}#${nextId}${quote})` : full;
        }
      );

      out = out.replace(/\bhref="#([^"]+)"/g, (full, oldId) => {
        const nextId = idMap.get(oldId);
        return nextId ? `href="#${nextId}"` : full;
      });

      out = out.replace(
        /<style\b([^>]*)>([\s\S]*?)<\/style>/gi,
        (_m, attrs, css) => {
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
    }
  }

  out = out.replace(
    /<style\b([^>]*)>([\s\S]*?)<\/style>/gi,
    (_m, attrs, css) => {
      const scoped = scopeInlineStyleBlock(css, rootId);
      return scoped ? `<style${attrs}>${scoped}</style>` : "";
    }
  );

  return out;
}

function runCli() {
  const rawInput = readFileSync(0, "utf-8");
  let request;
  try {
    request = JSON.parse(rawInput);
  } catch (err) {
    process.stdout.write(
      JSON.stringify({
        ok: false,
        error: `Invalid JSON input: ${err instanceof Error ? err.message : String(err)}`,
      })
    );
    return;
  }

  try {
    if (request.action === "render") {
      const rawSvg = renderBeautifulMermaid(request.source);
      const svg = optimizeAndPrefixSvg(rawSvg, request.idPrefix ?? "");
      process.stdout.write(JSON.stringify({ ok: true, svg }));
      return;
    }
    if (request.action === "optimize") {
      const svg = optimizeAndPrefixSvg(request.svg, request.idPrefix ?? "");
      process.stdout.write(JSON.stringify({ ok: true, svg }));
      return;
    }
    process.stdout.write(
      JSON.stringify({
        ok: false,
        error: `Unknown action: ${String(request.action)}`,
      })
    );
  } catch (err) {
    process.stdout.write(
      JSON.stringify({
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      })
    );
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  runCli();
}
