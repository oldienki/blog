import { fromHtml } from "hast-util-from-html";
import {
  inferLocaleFromPath,
  isSlidecastRef,
  resolveSlidecastRef,
  suffixSvgIds,
  type SlidecastEntry,
} from "./slidecast.ts";
import { DEFAULT_MEDIA_BASE_URL } from "./media.ts";

export interface RehypeSlidecastOptions {
  slidecastDir?: string;
  mediaBaseUrl?: string;
  basePath?: string;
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

function isStandaloneSlidecastParagraph(node: HastNode): HastNode | null {
  if (node.type !== "element" || node.tagName !== "p") return null;
  if (!Array.isArray(node.children)) return null;

  let slidecastImg: HastNode | null = null;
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
      isSlidecastRef(child.properties?.src) &&
      slidecastImg === null
    ) {
      slidecastImg = child;
      continue;
    }
    return null;
  }
  return slidecastImg;
}

function buildPackUrl(packFile: string, basePath: string): string {
  const cleanBase = basePath.replace(/\/+$/, "");
  const cleanFile = packFile.replace(/^\/+/, "");
  return `${cleanBase}/slidecast/${cleanFile}`;
}

function buildSsrCoverNodes(
  entry: SlidecastEntry,
  alt: string,
  idSuffix: string
): HastNode[] {
  if (entry.cover.format === "svg" || entry.cover.format === "html") {
    const lightMarkup = idSuffix
      ? suffixSvgIds(entry.cover.light, `${idSuffix}-l`)
      : suffixSvgIds(entry.cover.light, "-sc-l");
    const darkMarkup = idSuffix
      ? suffixSvgIds(entry.cover.dark, `${idSuffix}-d`)
      : suffixSvgIds(entry.cover.dark, "-sc-d");

    return [
      {
        type: "element",
        tagName: "div",
        properties: { className: ["slidecast-cover"] },
        children: [
          {
            type: "element",
            tagName: "span",
            properties: { className: ["slidecast-cover-light"] },
            children: parseSvgToHastNodes(lightMarkup),
          },
          {
            type: "element",
            tagName: "span",
            properties: { className: ["slidecast-cover-dark"] },
            children: parseSvgToHastNodes(darkMarkup),
          },
        ],
      },
    ];
  }

  const label = alt || entry.title;
  return [
    {
      type: "element",
      tagName: "div",
      properties: { className: ["slidecast-cover"] },
      children: [
        {
          type: "element",
          tagName: "img",
          properties: {
            className: ["slidecast-cover-light"],
            src: entry.cover.lightUrl,
            alt: label,
            width: entry.width || undefined,
            height: entry.height || undefined,
            loading: "lazy",
          },
          children: [],
        },
        {
          type: "element",
          tagName: "img",
          properties: {
            className: ["slidecast-cover-dark"],
            src: entry.cover.darkUrl,
            alt: label,
            width: entry.width || undefined,
            height: entry.height || undefined,
            loading: "lazy",
          },
          children: [],
        },
      ],
    },
  ];
}

function buildSlidecastFigure(
  entry: SlidecastEntry,
  postLang: string,
  alt: string,
  idSuffix: string,
  mediaBaseUrl: string,
  basePath: string
): HastNode {
  const playerNode: HastNode = {
    type: "element",
    tagName: "sysnotes-player",
    properties: {
      dataSrc: buildPackUrl(entry.packFile, basePath),
      dataLang: postLang,
      dataDefaultLang: entry.defaultLang,
      dataMediaBase: mediaBaseUrl.replace(/\/+$/, ""),
      dataTitle: alt || entry.title,
      dataAspectRatio: entry.aspectRatio,
    },
    children: buildSsrCoverNodes(entry, alt, idSuffix),
  };

  const figureChildren: HastNode[] = [playerNode];
  if (entry.caption && alt) {
    figureChildren.push({
      type: "element",
      tagName: "figcaption",
      properties: {},
      children: [{ type: "text", value: alt }],
    });
  }

  const figureProps: Record<string, unknown> = {
    className: ["slidecast-wrapper"],
  };
  if (alt || entry.title) {
    figureProps.ariaLabel = alt || entry.title;
  }

  return {
    type: "element",
    tagName: "figure",
    properties: figureProps,
    children: figureChildren,
  };
}

/**
 * Rehype plugin that replaces `![Caption](slidecast:<name>)` embeds with
 * `<figure class="slidecast-wrapper"><sysnotes-player ...>` plus lightweight
 * SSR cover markup (slide 1 in light and dark variants).
 */
export const rehypeSlidecast =
  (options: RehypeSlidecastOptions = {}) =>
  (tree: HastNode, file?: VFileLike) => {
    const filePath = file?.path ?? file?.history?.[0];
    const postLang = inferLocaleFromPath(filePath);
    const mediaBaseUrl = options.mediaBaseUrl ?? DEFAULT_MEDIA_BASE_URL;
    const basePath = options.basePath ?? "";
    const seenCounts = new Map<string, number>();

    const convertImg = (imgNode: HastNode): HastNode => {
      const ref = imgNode.properties?.src as string;
      const alt =
        typeof imgNode.properties?.alt === "string"
          ? imgNode.properties.alt.trim()
          : "";
      const entry = resolveSlidecastRef(ref, postLang, {
        slidecastDir: options.slidecastDir,
        mediaBaseUrl,
      });
      const count = (seenCounts.get(entry.name) ?? 0) + 1;
      seenCounts.set(entry.name, count);
      const idSuffix = `-sc-${entry.name}-${count}`;
      return buildSlidecastFigure(
        entry,
        postLang,
        alt,
        idSuffix,
        mediaBaseUrl,
        basePath
      );
    };

    const walk = (node: HastNode) => {
      if (!Array.isArray(node.children)) return;

      node.children = node.children.map(child => {
        const standaloneImg = isStandaloneSlidecastParagraph(child);
        if (standaloneImg) {
          return convertImg(standaloneImg);
        }
        if (
          child.type === "element" &&
          child.tagName === "img" &&
          isSlidecastRef(child.properties?.src)
        ) {
          return convertImg(child);
        }
        walk(child);
        return child;
      });
    };

    walk(tree);
  };
