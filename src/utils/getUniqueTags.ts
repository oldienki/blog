import type { CollectionEntry } from "astro:content";
import type { Lang } from "@/i18n";
import { getPostLocale } from "./getPostPaths";
import { postFilter } from "./postFilter";
import { slugifyStr } from "./slugify";

type Tag = {
  tag: string;
  tagName: string;
};

/**
 * Builds a de-duplicated, sorted tag list from posts.
 *
 * - Drafts and scheduled posts are excluded via `postFilter()`
 * - When `lang` is provided, only posts from that locale directory are included
 * - `tag` is the slug used in URLs; `tagName` is the original label for display
 * - Uniqueness is based on the slug (so differently-cased labels collapse)
 */
export function getUniqueTags(posts: CollectionEntry<"posts">[], lang?: Lang) {
  const tags: Tag[] = posts
    .filter(
      post =>
        postFilter(post) &&
        (!lang || getPostLocale(post.id, post.filePath) === lang)
    )
    .flatMap(post => post.data.tags)
    .map(tag => ({ tag: slugifyStr(tag), tagName: tag }))
    .filter(
      (value, index, self) =>
        self.findIndex(tag => tag.tag === value.tag) === index
    )
    .sort((tagA, tagB) => tagA.tag.localeCompare(tagB.tag));
  return tags;
}
