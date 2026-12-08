import type { CollectionEntry } from "astro:content";
import type { Lang } from "@/i18n";
import { getPostLocale } from "./getPostPaths";
import { postFilter } from "./postFilter";

/**
 * Returns posts that are eligible to be shown to users, sorted by “last updated”
 * descending (uses `modDatetime` when present, otherwise `pubDatetime`).
 *
 * When `lang` is provided, only posts from that locale directory are included.
 * Filtering respects drafts and scheduled posts via `postFilter()`.
 */
export function getSortedPosts(posts: CollectionEntry<"posts">[], lang?: Lang) {
  return posts
    .filter(
      post =>
        postFilter(post) &&
        (!lang || getPostLocale(post.id, post.filePath) === lang)
    )
    .sort(
      (a, b) =>
        Math.floor(
          new Date(b.data.modDatetime ?? b.data.pubDatetime).getTime() / 1000
        ) -
        Math.floor(
          new Date(a.data.modDatetime ?? a.data.pubDatetime).getTime() / 1000
        )
    );
}
