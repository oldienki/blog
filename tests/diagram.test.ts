import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  isDiagramRef,
  inferLocaleFromPath,
  resolveDiagramRef,
  suffixSvgIds,
} from "../src/utils/diagram.ts";
import { rehypeDiagram, type HastNode } from "../src/utils/rehypeDiagram.ts";

function makeTempDiagramDir(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), "diagram-test-"));
  for (const [name, content] of Object.entries(files)) {
    writeFileSync(join(dir, name), content, "utf-8");
  }
  return dir;
}

function collectIds(node: HastNode, out: string[] = []): string[] {
  const id = node.properties?.id;
  if (typeof id === "string") out.push(id);
  if (Array.isArray(node.children)) {
    for (const child of node.children) {
      collectIds(child, out);
    }
  }
  return out;
}

function collectText(node: HastNode): string {
  if (node.type === "text" && typeof node.value === "string") return node.value;
  if (!Array.isArray(node.children)) return "";
  return node.children.map(collectText).join("");
}

function findElements(
  node: HastNode,
  tagName: string,
  out: HastNode[] = []
): HastNode[] {
  if (node.type === "element" && node.tagName === tagName) out.push(node);
  if (Array.isArray(node.children)) {
    for (const child of node.children) {
      findElements(child, tagName, out);
    }
  }
  return out;
}

describe("diagram resolver and rehypeDiagram", () => {
  describe("Happy path", () => {
    it("infers locales from posts and pages paths", () => {
      assert.equal(
        inferLocaleFromPath("/repo/src/content/posts/ru/261225-uart.md"),
        "ru"
      );
      assert.equal(
        inferLocaleFromPath("/repo/src/content/posts/en/261225-uart.mdx"),
        "en"
      );
      assert.equal(
        inferLocaleFromPath("/repo/src/content/pages/es/about.md"),
        "es"
      );
      assert.equal(inferLocaleFromPath(undefined), "ru");
    });

    it("resolves adaptive localized and default SVGs from diagram/*.toml", () => {
      const dir = makeTempDiagramDir({
        "uart.toml": [
          "caption = true",
          'renderer = "beautiful"',
          'source = "flowchart LR\\n  A --> B"',
          "[svg]",
          `ru = '''<svg id="d-uart-svg" viewBox="0 0 10 10"><text>Датчик</text></svg>'''`,
          `en = '''<svg id="d-uart-svg" viewBox="0 0 10 10"><text>Sensor</text></svg>'''`,
          `es = '''<svg id="d-uart-svg" viewBox="0 0 10 10"><text>Sensor ES</text></svg>'''`,
        ].join("\n"),
        "pins.toml": [
          'renderer = "beautiful"',
          'source = "flowchart LR\\n  TX --> RX"',
          "[svg]",
          `default = '''<svg id="d-pins-svg" viewBox="0 0 10 10"><text>TX</text></svg>'''`,
        ].join("\n"),
      });

      try {
        assert.equal(isDiagramRef("diagram:uart"), true);
        assert.equal(isDiagramRef("media:uart"), false);

        const enEntry = resolveDiagramRef("diagram:uart", "en", {
          diagramDir: dir,
        });
        assert.equal(enEntry.caption, true);
        assert.equal(enEntry.payload.mode, "adaptive");
        if (enEntry.payload.mode === "adaptive") {
          assert.match(enEntry.payload.svg, /Sensor/);
        }

        const pinsEntry = resolveDiagramRef("diagram:pins", "es", {
          diagramDir: dir,
        });
        assert.equal(pinsEntry.caption, false);
        assert.equal(pinsEntry.payload.mode, "adaptive");
        if (pinsEntry.payload.mode === "adaptive") {
          assert.match(pinsEntry.payload.svg, /TX/);
        }
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });

    it("resolves themed light/dark SVGs and transforms standalone <p><img></p> into <figure>", () => {
      const dir = makeTempDiagramDir({
        "pkt.toml": [
          "caption = true",
          'renderer = "browser"',
          'source = "packet-beta\\n0-15: Port"',
          "[svg.light]",
          `default = '''<svg id="d-pkt-l-svg" viewBox="0 0 10 10"><rect/></svg>'''`,
          "[svg.dark]",
          `default = '''<svg id="d-pkt-d-svg" viewBox="0 0 10 10"><rect/></svg>'''`,
        ].join("\n"),
      });

      try {
        const tree: HastNode = {
          type: "root",
          children: [
            {
              type: "element",
              tagName: "p",
              properties: {},
              children: [
                {
                  type: "element",
                  tagName: "img",
                  properties: { src: "diagram:pkt", alt: "Packet layout" },
                  children: [],
                },
              ],
            },
          ],
        };

        rehypeDiagram({ diagramDir: dir })(tree, {
          path: "/repo/src/content/posts/en/test.md",
        });

        assert.equal(tree.children?.length, 1);
        const fig = tree.children?.[0];
        assert.equal(fig?.tagName, "figure");
        assert.deepEqual(fig?.properties?.className, ["diagram-wrapper"]);
        assert.equal(findElements(tree, "p").length, 0);
        assert.equal(findElements(tree, "svg").length, 2);
        const captions = findElements(tree, "figcaption");
        assert.equal(captions.length, 1);
        assert.equal(collectText(captions[0]), "Packet layout");
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });
  });

  describe("Edge cases", () => {
    it("omits <figcaption> when caption is false and keeps aria-label", () => {
      const dir = makeTempDiagramDir({
        "simple.toml": [
          'renderer = "beautiful"',
          'source = "flowchart LR\\n  A --> B"',
          "[svg]",
          `default = '''<svg id="d-simple-svg" viewBox="0 0 10 10"><rect/></svg>'''`,
        ].join("\n"),
      });

      try {
        const tree: HastNode = {
          type: "root",
          children: [
            {
              type: "element",
              tagName: "p",
              properties: {},
              children: [
                {
                  type: "element",
                  tagName: "img",
                  properties: { src: "diagram:simple", alt: "Simple flow" },
                  children: [],
                },
              ],
            },
          ],
        };

        rehypeDiagram({ diagramDir: dir })(tree, {
          history: ["C:\\repo\\src\\content\\posts\\ru\\post.mdx"],
        });

        assert.equal(findElements(tree, "figcaption").length, 0);
        const fig = tree.children?.[0];
        assert.equal(fig?.properties?.ariaLabel, "Simple flow");
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });

    it("suffixes IDs when the same diagram appears multiple times on one page", () => {
      const dir = makeTempDiagramDir({
        "dup.toml": [
          'renderer = "beautiful"',
          'source = "flowchart LR\\n  A --> B"',
          "[svg]",
          `default = '''<svg id="d-dup-svg" viewBox="0 0 10 10"><style>#d-dup-svg text{fill:red}</style><defs><marker id="d-dup-arr"><path d="M0 0L2 2"/></marker></defs><line marker-end="url(#d-dup-arr)"/></svg>'''`,
        ].join("\n"),
      });

      try {
        const makeImgP = (): HastNode => ({
          type: "element",
          tagName: "p",
          properties: {},
          children: [
            {
              type: "element",
              tagName: "img",
              properties: { src: "diagram:dup", alt: "" },
              children: [],
            },
          ],
        });
        const otherImg: HastNode = {
          type: "element",
          tagName: "img",
          properties: { src: "media:photo", alt: "Photo" },
          children: [],
        };

        const tree: HastNode = {
          type: "root",
          children: [makeImgP(), otherImg, makeImgP()],
        };

        rehypeDiagram({ diagramDir: dir })(tree, {
          path: "/repo/src/content/posts/en/dup.md",
        });

        const ids = collectIds(tree);
        assert.equal(ids.length, new Set(ids).size, `Duplicate IDs: ${ids}`);
        assert.ok(ids.includes("d-dup-svg"));
        assert.ok(ids.includes("d-dup-svg-2"));
        assert.ok(ids.includes("d-dup-arr-2"));
        // Non-diagram img stays untouched
        assert.equal(findElements(tree, "img").length, 1);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });

    it("suffixSvgIds rewrites id, url(#...), href, and <style> references", () => {
      const svg =
        '<svg id="d-a-svg"><style>#d-a-svg #d-a-m{fill:red}</style>' +
        '<defs><marker id="d-a-m"/></defs><a href="#d-a-m"><line marker-end="url(#d-a-m)"/></a></svg>';
      const out = suffixSvgIds(svg, "-2");
      assert.match(out, /id="d-a-svg-2"/);
      assert.match(out, /id="d-a-m-2"/);
      assert.match(out, /#d-a-svg-2 #d-a-m-2\{/);
      assert.match(out, /href="#d-a-m-2"/);
      assert.match(out, /url\(#d-a-m-2\)/);
    });
  });

  describe("Negative cases", () => {
    it("rejects path traversal, subdirectories, empty name, missing file, and missing SVG key", () => {
      const dir = makeTempDiagramDir({
        "empty-svg.toml": [
          'renderer = "beautiful"',
          'source = "flowchart LR\\n  A --> B"',
          "[svg]",
          `ru = '''<svg id="d-empty-svg"><rect/></svg>'''`,
        ].join("\n"),
      });

      try {
        assert.throws(
          () => resolveDiagramRef("diagram:../secret", "en", { diagramDir: dir }),
          /invalid|flat|traversal/i
        );
        assert.throws(
          () => resolveDiagramRef("diagram:sub/dir", "en", { diagramDir: dir }),
          /invalid|flat/i
        );
        assert.throws(
          () => resolveDiagramRef("diagram:sub\\dir", "en", { diagramDir: dir }),
          /invalid|flat/i
        );
        assert.throws(
          () => resolveDiagramRef("diagram:", "en", { diagramDir: dir }),
          /empty|invalid/i
        );
        assert.throws(
          () => resolveDiagramRef("diagram:missing", "en", { diagramDir: dir }),
          /not found/i
        );
        assert.throws(
          () => resolveDiagramRef("diagram:empty-svg", "es", { diagramDir: dir }),
          /missing svg/i
        );
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });
  });
});
