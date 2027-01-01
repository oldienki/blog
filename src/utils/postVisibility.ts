import dayjs from "dayjs";
import utc from "dayjs/plugin/utc.js";
import timezone from "dayjs/plugin/timezone.js";

dayjs.extend(utc);
dayjs.extend(timezone);

export interface PostVisibilityInput {
  draft?: boolean;
  pubDatetime: Date | string;
  timezone?: string;
}

export interface PostVisibilityOptions {
  isDev: boolean;
  defaultTimezone: string;
  now?: Date;
}

/**
 * Determine whether a post is visible for the current build mode:
 * - In `astro dev` (`isDev === true`), all posts including `draft: true` and
 *   future-dated posts are shown for local authoring and review.
 * - In production builds, drafts and posts scheduled for a later calendar day
 *   (in the post or site timezone) are excluded.
 */
export function shouldShowPost(
  data: PostVisibilityInput,
  options: PostVisibilityOptions
): boolean {
  if (options.isDev) return true;
  if (data.draft) return false;

  const tz = data.timezone || options.defaultTimezone || "UTC";
  const publishDay = dayjs(data.pubDatetime).tz(tz).startOf("day");
  const buildDay = dayjs(options.now ?? new Date())
    .tz(tz)
    .startOf("day");

  return !publishDay.isAfter(buildDay);
}
