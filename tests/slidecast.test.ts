import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  isSlidecastRef,
  resolveSlidecastRef,
} from "../src/utils/slidecast.ts";
import {
  rehypeSlidecast,
  type HastNode,
} from "../src/utils/rehypeSlidecast.ts";
import {
  copySlidecastPacksToDist,
  resolveDevSlidecastJson,
} from "../src/utils/slidecastIntegration.ts";

function makeTempSlidecastDir(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), "slidecast-test-"));
  for (const [name, content] of Object.entries(files)) {
    writeFileSync(join(dir, name), content, "utf-8");
  }
  return dir;
}

function collectIds(node: HastNode, out: string[] = []): string[] {
  const id = node.properties?.id;
  if (typeof id === "string") out.push(id);
  if (Array.isArray(node.children)) {
    for (const child of node.children) collectIds(child, out);
  }
  return out;
}

function findElements(
  node: HastNode,
  tagName: string,
  out: HastNode[] = []
): HastNode[] {
  if (node.type === "element" && node.tagName === tagName) out.push(node);
  if (Array.isArray(node.children)) {
    for (const child of node.children) findElements(child, tagName, out);
  }
  return out;
}

const SVG_TOML = [
  "schema_version = 1",
  'name = "uart"',
  'default_lang = "ru"',
  'slide_format = "svg"',
  'aspect_ratio = "16:9"',
  "width = 960",
  "height = 540",
  'themes = ["light", "dark"]',
  "caption = true",
  'pack = "uart.json"',
  "",
  "[title]",
  'ru = "Шина UART"',
  'en = "UART Bus"',
].join("\n");

const SVG_PACK = JSON.stringify({
  schema_version: 1,
  pack_format: "slidecast-pack",
  id: "uart",
  default_lang: "ru",
  slide_format: "svg",
  aspect_ratio: "16:9",
  width: 960,
  height: 540,
  themes: ["light", "dark"],
  langs: {
    ru: {
      mode: "deepdive",
      title: "Шина UART",
      slides: [
        {
          id: "title",
          index: 1,
          heading: "Шина UART",
          chapter_index: 0,
          notes: "",
          light: '<svg id="s01-a" viewBox="0 0 960 540"><text>RU L</text></svg>',
          dark: '<svg id="s01-a" viewBox="0 0 960 540"><text>RU D</text></svg>',
        },
      ],
      chapters: [],
    },
    en: {
      mode: "deck",
      title: "UART Bus",
      slides: [
        {
          id: "title",
          index: 1,
          heading: "UART Bus",
          chapter_index: 0,
          notes: "",
          light: '<svg id="s01-a" viewBox="0 0 960 540"><text>EN L</text></svg>',
          dark: '<svg id="s01-a" viewBox="0 0 960 540"><text>EN D</text></svg>',
        },
      ],
      chapters: [],
    },
  },
});

const WEBP_TOML = [
  "schema_version = 1",
  'name = "demo-webp"',
  'default_lang = "en"',
  'slide_format = "webp"',
  'aspect_ratio = "16:9"',
  "width = 1600",
  "height = 900",
  'themes = ["light", "dark"]',
  "caption = false",
  'pack = "demo-webp.json"',
].join("\n");

const WEBP_PACK = JSON.stringify({
  schema_version: 1,
  pack_format: "slidecast-pack",
  id: "demo-webp",
  default_lang: "en",
  slide_format: "webp",
  aspect_ratio: "16:9",
  width: 1600,
  height: 900,
  themes: ["light", "dark"],
  langs: {
    en: {
      mode: "deck",
      title: "WebP Demo",
      slides: [
        {
          id: "title",
          index: 1,
          heading: "WebP Demo",
          chapter_index: 0,
          notes: "",
          light: "aaa111.webp",
          dark: "bbb222.webp",
        },
      ],
      chapters: [],
    },
  },
});

const HTML_TOML = [
  "schema_version = 1",
  'name = "demo-html"',
  'default_lang = "en"',
  'slide_format = "html"',
  'aspect_ratio = "16:9"',
  "width = 960",
  "height = 540",
  'themes = ["light", "dark"]',
  "caption = true",
  'pack = "demo-html.json"',
].join("\n");

const HTML_PACK = JSON.stringify({
  schema_version: 1,
  pack_format: "slidecast-pack",
  id: "demo-html",
  default_lang: "en",
  slide_format: "html",
  aspect_ratio: "16:9",
  width: 960,
  height: 540,
  themes: ["light", "dark"],
  langs: {
    en: {
      mode: "deck",
      title: "HTML Demo",
      slides: [
        {
          id: "title",
          index: 1,
          heading: "HTML Demo",
          chapter_index: 0,
          notes: "",
          light: '<section class="sc-slide sc-theme-light"><h1>HTML Light</h1></section>',
          dark: '<section class="sc-slide sc-theme-dark"><h1>HTML Dark</h1></section>',
        },
      ],
      chapters: [],
    },
  },
});

describe("slidecast resolver, rehypeSlidecast, and asset integration", () => {
  describe("Happy path", () => {
    it("resolves SVG slidecast and transforms standalone paragraph into <figure><sysnotes-player>", () => {
      const dir = makeTempSlidecastDir({
        "uart.toml": SVG_TOML,
        "uart.json": SVG_PACK,
      });
      try {
        assert.equal(isSlidecastRef("slidecast:uart"), true);
        assert.equal(isSlidecastRef("diagram:uart"), false);

        const entry = resolveSlidecastRef("slidecast:uart", "en", {
          slidecastDir: dir,
        });
        assert.equal(entry.resolvedLang, "en");
        assert.equal(entry.slideFormat, "svg");
        assert.equal(entry.cover.format, "svg");

        const tree: HastNode = {
          type: "root",
          children: [
            {
              type: "element",
              tagName: "p",
              children: [
                {
                  type: "element",
                  tagName: "img",
                  properties: { src: "slidecast:uart", alt: "UART Overview" },
                  children: [],
                },
              ],
            },
          ],
        };

        rehypeSlidecast({ slidecastDir: dir })(tree, {
          path: "/repo/src/content/posts/en/uart.md",
        });

        const figures = findElements(tree, "figure");
        assert.equal(figures.length, 1);
        const players = findElements(tree, "sysnotes-player");
        assert.equal(players.length, 1);
        assert.equal(players[0].properties?.dataSrc, "/slidecast/uart.json");
        assert.equal(players[0].properties?.dataLang, "en");
        assert.equal(players[0].properties?.dataDefaultLang, "ru");

        const captions = findElements(tree, "figcaption");
        assert.equal(captions.length, 1);
        assert.equal(captions[0].children?.[0]?.value, "UART Overview");
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });

    it("resolves WebP cover URLs against mediaBaseUrl and copies packs to dist", () => {
      const dir = makeTempSlidecastDir({
        "demo-webp.toml": WEBP_TOML,
        "demo-webp.json": WEBP_PACK,
      });
      const dist = mkdtempSync(join(tmpdir(), "slidecast-dist-"));
      try {
        const entry = resolveSlidecastRef("slidecast:demo-webp", "en", {
          slidecastDir: dir,
          mediaBaseUrl: "https://media.oldienki.xyz/",
        });
        assert.equal(entry.cover.format, "webp");
        if (entry.cover.format === "webp") {
          assert.equal(
            entry.cover.lightUrl,
            "https://media.oldienki.xyz/aaa111.webp"
          );
          assert.equal(
            entry.cover.darkUrl,
            "https://media.oldienki.xyz/bbb222.webp"
          );
        }

        const copied = copySlidecastPacksToDist(dir, dist);
        assert.deepEqual(copied, ["demo-webp.json"]);
        assert.equal(
          existsSync(join(dist, "slidecast", "demo-webp.json")),
          true
        );
        assert.equal(
          resolveDevSlidecastJson("/slidecast/demo-webp.json?v=1", dir),
          join(dir, "demo-webp.json")
        );
      } finally {
        rmSync(dir, { recursive: true, force: true });
        rmSync(dist, { recursive: true, force: true });
      }
    });

    it("resolves HTML slidecast and emits SSR cover fragments for light and dark themes", () => {
      const dir = makeTempSlidecastDir({
        "demo-html.toml": HTML_TOML,
        "demo-html.json": HTML_PACK,
      });
      try {
        const entry = resolveSlidecastRef("slidecast:demo-html", "en", {
          slidecastDir: dir,
        });
        assert.equal(entry.slideFormat, "html");
        assert.equal(entry.cover.format, "html");

        const tree: HastNode = {
          type: "root",
          children: [
            {
              type: "element",
              tagName: "p",
              children: [
                {
                  type: "element",
                  tagName: "img",
                  properties: { src: "slidecast:demo-html", alt: "HTML Slidecast" },
                  children: [],
                },
              ],
            },
          ],
        };
        rehypeSlidecast({ slidecastDir: dir })(tree, {
          path: "/repo/src/content/posts/en/demo.md",
        });

        const players = findElements(tree, "sysnotes-player");
        assert.equal(players.length, 1);
        assert.equal(players[0].properties?.dataSrc, "/slidecast/demo-html.json");
        const sections = findElements(tree, "section");
        assert.equal(sections.length, 2);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });
  });

  describe("Edge cases", () => {
    it("falls back to default_lang when post locale is absent and keeps SVG IDs unique across repeated embeds", () => {
      const dir = makeTempSlidecastDir({
        "uart.toml": SVG_TOML,
        "uart.json": SVG_PACK,
      });
      try {
        // Post is in Spanish ('es'), pack only has 'ru' and 'en' -> fallback to default_lang 'ru'
        const esEntry = resolveSlidecastRef("slidecast:uart", "es", {
          slidecastDir: dir,
        });
        assert.equal(esEntry.resolvedLang, "ru");

        const tree: HastNode = {
          type: "root",
          children: [
            {
              type: "element",
              tagName: "p",
              children: [
                {
                  type: "element",
                  tagName: "img",
                  properties: { src: "slidecast:uart", alt: "First" },
                  children: [],
                },
              ],
            },
            {
              type: "element",
              tagName: "p",
              children: [
                {
                  type: "element",
                  tagName: "img",
                  properties: { src: "slidecast:uart", alt: "Second" },
                  children: [],
                },
              ],
            },
          ],
        };

        rehypeSlidecast({ slidecastDir: dir, basePath: "/blog" })(tree, {
          path: "/repo/src/content/posts/es/uart.md",
        });

        const players = findElements(tree, "sysnotes-player");
        assert.equal(players.length, 2);
        assert.equal(
          players[0].properties?.dataSrc,
          "/blog/slidecast/uart.json"
        );
        assert.equal(players[0].properties?.dataLang, "es");
        const ids = collectIds(tree);
        assert.equal(ids.length, 4);
        assert.equal(new Set(ids).size, 4);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });
  });

  describe("Negative cases", () => {
    it("rejects path traversal, subdirectories, missing files, and unsafe dev middleware URLs", () => {
      const dir = makeTempSlidecastDir({
        "uart.toml": SVG_TOML,
      });
      try {
        assert.throws(
          () => resolveSlidecastRef("slidecast:../escape", "ru", { slidecastDir: dir }),
          /Invalid slidecast name/
        );
        assert.throws(
          () => resolveSlidecastRef("slidecast:sub/deck", "ru", { slidecastDir: dir }),
          /Invalid slidecast name/
        );
        assert.throws(
          () => resolveSlidecastRef("slidecast:missing", "ru", { slidecastDir: dir }),
          /catalog file not found/
        );
        // uart.toml exists, uart.json is missing
        assert.throws(
          () => resolveSlidecastRef("slidecast:uart", "ru", { slidecastDir: dir }),
          /pack JSON not found/
        );
        assert.equal(
          resolveDevSlidecastJson("/slidecast/../etc/passwd.json", dir),
          null
        );
        assert.equal(
          resolveDevSlidecastJson("/slidecast/nonexistent.json", dir),
          null
        );
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });
  });
});
