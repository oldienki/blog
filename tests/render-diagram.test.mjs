import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import {
  renderBeautifulMermaid,
  optimizeAndPrefixSvg,
} from "../scripts/render-diagram.mjs";

const HELPER_PATH = resolve(process.cwd(), "scripts/render-diagram.mjs");

describe("scripts/render-diagram.mjs", () => {
  describe("Happy path", () => {
    it("renders a flowchart via beautiful-mermaid with theme CSS variables", () => {
      const svg = renderBeautifulMermaid(
        "flowchart LR\n  A[Датчик] --> B[UART]"
      );
      assert.match(svg, /^<svg\b/);
      assert.match(svg, /var\(--background\)/);
      assert.match(svg, /var\(--foreground\)/);
      assert.match(svg, /var\(--accent\)/);
      assert.match(svg, /Датчик/);
      assert.match(svg, /UART/);
    });

    it("optimizes SVG, strips external Google Fonts @import, and prefixes IDs and styles", () => {
      const raw = renderBeautifulMermaid(
        "flowchart LR\n  A[Датчик] --> B[UART]"
      );
      const out = optimizeAndPrefixSvg(raw, "d-uart-");

      assert.match(out, /^<svg\b/);
      assert.match(out, /\bviewBox="/);
      assert.doesNotMatch(out, /fonts\.googleapis\.com/);
      assert.match(out, /\bid="d-uart-arrowhead"/);
      assert.match(out, /url\(#d-uart-arrowhead\)/);
      assert.doesNotMatch(out, /\bid="arrowhead"/);
      assert.match(out, /\bid="d-uart-svg"/);
      assert.match(out, /#d-uart-svg\b/);
    });

    it("supports stdin/stdout JSON CLI protocol for render and optimize actions", () => {
      const renderRes = spawnSync(process.execPath, [HELPER_PATH], {
        input: JSON.stringify({
          action: "render",
          source: "flowchart TD\n  A[Start] --> B[End]",
          idPrefix: "d-cli-",
        }),
        encoding: "utf-8",
      });

      assert.equal(renderRes.status, 0, renderRes.stderr);
      const renderJson = JSON.parse(renderRes.stdout);
      assert.equal(renderJson.ok, true);
      assert.match(renderJson.svg, /\bid="d-cli-svg"/);
      assert.match(renderJson.svg, /url\(#d-cli-arrowhead\)/);

      const rawMermaidCliSvg =
        '<svg id="my-svg" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 100 50">' +
        "<style>#my-svg .node rect{fill:#eee;}</style>" +
        '<defs><marker id="arrow"><path d="M0,0 L5,5"/></marker></defs>' +
        '<a xlink:href="#arrow"><line marker-end="url(#arrow)"/></a>' +
        "</svg>";

      const optRes = spawnSync(process.execPath, [HELPER_PATH], {
        input: JSON.stringify({
          action: "optimize",
          svg: rawMermaidCliSvg,
          idPrefix: "d-mmdc-l-",
        }),
        encoding: "utf-8",
      });

      assert.equal(optRes.status, 0, optRes.stderr);
      const optJson = JSON.parse(optRes.stdout);
      assert.equal(optJson.ok, true);
      assert.match(optJson.svg, /\bid="d-mmdc-l-my-svg"/);
      assert.match(optJson.svg, /#d-mmdc-l-my-svg\b/);
      assert.match(optJson.svg, /\bid="d-mmdc-l-arrow"/);
      assert.match(optJson.svg, /url\(#d-mmdc-l-arrow\)/);
      assert.match(optJson.svg, /\bhref="#d-mmdc-l-arrow"/);
      assert.doesNotMatch(optJson.svg, /xlink:href/);
      assert.doesNotMatch(optJson.svg, /xmlns:xlink/);
    });
  });

  describe("Edge cases", () => {
    it("handles SVG with zero IDs cleanly", () => {
      const input =
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><rect x="0" y="0" width="20" height="20"/></svg>';
      const out = optimizeAndPrefixSvg(input, "d-noid-");
      assert.match(out, /\bid="d-noid-svg"/);
      assert.match(out, /viewBox="0 0 20 20"/);
    });

    it("preserves Cyrillic text and XML special characters", () => {
      const svg = renderBeautifulMermaid(
        'flowchart LR\n  A["Буфер <TX & RX>"] --> B["Выход > 0"]'
      );
      const out = optimizeAndPrefixSvg(svg, "d-cyr-");
      assert.match(out, /Буфер/);
      assert.match(out, /&amp;/);
    });

    it("does not double-prefix IDs that already start with idPrefix", () => {
      const input =
        '<svg id="d-x-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">' +
        '<defs><marker id="d-x-arr"><path d="M0 0L5 5"/></marker></defs><line marker-end="url(#d-x-arr)"/></svg>';
      const out = optimizeAndPrefixSvg(input, "d-x-");
      assert.match(out, /\bid="d-x-arr"/);
      assert.doesNotMatch(out, /d-x-d-x-/);
    });
  });

  describe("Negative cases", () => {
    it("reports structured failure on unsupported diagram types via CLI", () => {
      const res = spawnSync(process.execPath, [HELPER_PATH], {
        input: JSON.stringify({
          action: "render",
          source: "packet-beta\n0-15: Source Port\n16-31: Destination Port",
          idPrefix: "d-pkt-",
        }),
        encoding: "utf-8",
      });

      assert.equal(res.status, 0, res.stderr);
      const payload = JSON.parse(res.stdout);
      assert.equal(payload.ok, false);
      assert.equal(typeof payload.error, "string");
      assert.ok(payload.error.length > 0);
    });

    it("throws on malformed non-SVG input", () => {
      assert.throws(() => optimizeAndPrefixSvg("not an svg", "d-bad-"), /svg/i);
    });

    it("throws on empty Mermaid source", () => {
      assert.throws(() => renderBeautifulMermaid("   "), /empty/i);
    });
  });
});
