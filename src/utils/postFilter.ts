import type { CollectionEntry } from "astro:content";
import config from "@/config";
import { resolveTimezone } from "./resolveTimezone";
import { shouldShowPost } from "./postVisibility";

/**
 * Determines whether a post is eligible to be listed/rendered.
 *
 * - In dev (`astro dev`), shows all posts including `draft: true` and
 *   future-dated posts for convenient local authoring and previewing.
 * - In production builds, excludes `draft: true` and posts whose `pubDatetime`
 *   falls on a later calendar day than the build date in the post/site timezone.
 */
export function postFilter({ data }: CollectionEntry<"posts">) {
  return shouldShowPost(
    {
      draft: data.draft,
      pubDatetime: data.pubDatetime,
      timezone: resolveTimezone(data.timezone ?? config.site.timezone),
    },
    {
      isDev: import.meta.env.DEV,
      defaultTimezone: resolveTimezone(config.site.timezone),
    }
  );
}
