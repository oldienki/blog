import { fromHtml } from "hast-util-from-html";
import {
  inferLocaleFromPath,
  isDiagramRef,
  resolveDiagramRef,
  suffixSvgIds,
} from "./diagram.ts";
import type { DiagramSvgPayload } from "./diagram.ts";

export interface RehypeDiagramOptions {
  diagramDir?: string;
}

export interface HastNode {
  type?: string;
  tagName?: string;
  value?: string;
  properties?: Record<string, unknown>;
  children?: HastNode[];
}

export interface VFileLike {
  path?: string;
  history?: string[];
}

function parseSvgToHastNodes(svgMarkup: string): HastNode[] {
  const fragment = fromHtml(svgMarkup, { fragment: true });
  return (fragment.children as unknown as HastNode[]).filter(
    child => child.type === "element"
  );
}

function isStandaloneDiagramParagraph(node: HastNode): HastNode | null {
  if (node.type !== "element" || node.tagName !== "p") return null;
  if (!Array.isArray(node.children)) return null;

  let diagramImg: HastNode | null = null;
  for (const child of node.children) {
    if (
      child.type === "text" &&
      typeof child.value === "string" &&
      /^\s*$/.test(child.value)
    ) {
      continue;
    }
    if (
      child.type === "element" &&
      child.tagName === "img" &&
      isDiagramRef(child.properties?.src) &&
      diagramImg === null
    ) {
      diagramImg = child;
      continue;
    }
    return null;
  }

  return diagramImg;
}

function buildDiagramFigure(
  payload: DiagramSvgPayload,
  alt: string,
  showCaption: boolean,
  idSuffix: string
): HastNode {
  const scrollChildren: HastNode[] = [];

  if (payload.mode === "adaptive") {
    const svg = idSuffix ? suffixSvgIds(payload.svg, idSuffix) : payload.svg;
    scrollChildren.push(...parseSvgToHastNodes(svg));
  } else {
    const lightSvg = idSuffix
      ? suffixSvgIds(payload.light, idSuffix)
      : payload.light;
    const darkSvg = idSuffix
      ? suffixSvgIds(payload.dark, idSuffix)
      : payload.dark;

    scrollChildren.push(
      {
        type: "element",
        tagName: "span",
        properties: { className: ["diagram-light"] },
        children: parseSvgToHastNodes(lightSvg),
      },
      {
        type: "element",
        tagName: "span",
        properties: { className: ["diagram-dark"] },
        children: parseSvgToHastNodes(darkSvg),
      }
    );
  }

  const figureChildren: HastNode[] = [
    {
      type: "element",
      tagName: "div",
      properties: {
        className: ["diagram-scroll"],
        tabIndex: 0,
      },
      children: scrollChildren,
    },
  ];

  if (showCaption && alt) {
    figureChildren.push({
      type: "element",
      tagName: "figcaption",
      properties: {},
      children: [{ type: "text", value: alt }],
    });
  }

  const figureProps: Record<string, unknown> = {
    className: ["diagram-wrapper"],
  };
  if (alt) {
    figureProps.ariaLabel = alt;
  }

  return {
    type: "element",
    tagName: "figure",
    properties: figureProps,
    children: figureChildren,
  };
}

/**
 * Rehype plugin that replaces `![](diagram:<name>)` images with localized,
 * theme-aware inline SVG `<figure>` blocks loaded from `diagram/<name>.toml`.
 */
export const rehypeDiagram =
  (options: RehypeDiagramOptions = {}) =>
  (tree: HastNode, file?: VFileLike) => {
    const filePath = file?.path ?? file?.history?.[0];
    const lang = inferLocaleFromPath(filePath);
    const seenCounts = new Map<string, number>();

    const convertImg = (imgNode: HastNode): HastNode => {
      const ref = imgNode.properties?.src as string;
      const alt =
        typeof imgNode.properties?.alt === "string"
          ? imgNode.properties.alt.trim()
          : "";
      const entry = resolveDiagramRef(ref, lang, options);
      const count = (seenCounts.get(entry.name) ?? 0) + 1;
      seenCounts.set(entry.name, count);
      const idSuffix = count > 1 ? `-${count}` : "";
      return buildDiagramFigure(entry.payload, alt, entry.caption, idSuffix);
    };

    const walk = (node: HastNode) => {
      if (!Array.isArray(node.children)) return;

      node.children = node.children.map(child => {
        const standaloneImg = isStandaloneDiagramParagraph(child);
        if (standaloneImg) {
          return convertImg(standaloneImg);
        }
        if (
          child.type === "element" &&
          child.tagName === "img" &&
          isDiagramRef(child.properties?.src)
        ) {
          return convertImg(child);
        }
        walk(child);
        return child;
      });
    };

    walk(tree);
  };
