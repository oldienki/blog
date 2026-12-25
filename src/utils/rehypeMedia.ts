import { isMediaRef, resolveMediaRef } from "./media";

interface RehypeMediaOptions {
  baseUrl?: string;
  mediaDir?: string;
}

interface HastNode {
  type?: string;
  tagName?: string;
  properties?: Record<string, unknown>;
  children?: HastNode[];
}

/**
 * Rehype plugin that resolves `media:<name>` references in `<img src>` and
 * `<a href>` against `media/<name>.toml` metadata files, replacing them with
 * public content-addressed bucket URLs and attaching `width`/`height`/`loading`.
 */
export const rehypeMedia =
  (options: RehypeMediaOptions = {}) =>
  (tree: HastNode) => {
    const walk = (node: HastNode) => {
      if (node.type === "element" && node.properties) {
        if (node.tagName === "img" && isMediaRef(node.properties.src)) {
          const entry = resolveMediaRef(node.properties.src, options);
          node.properties.src = entry.url;
          if (entry.width && node.properties.width === undefined) {
            node.properties.width = entry.width;
          }
          if (entry.height && node.properties.height === undefined) {
            node.properties.height = entry.height;
          }
          if (node.properties.loading === undefined) {
            node.properties.loading = "lazy";
          }
        } else if (node.tagName === "a" && isMediaRef(node.properties.href)) {
          const entry = resolveMediaRef(node.properties.href, options);
          node.properties.href = entry.url;
        }
      }

      if (Array.isArray(node.children)) {
        for (const child of node.children) {
          walk(child);
        }
      }
    };

    walk(tree);
  };
