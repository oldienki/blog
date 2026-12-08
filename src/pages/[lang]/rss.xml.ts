import type { APIRoute } from "astro";
import rss from "@astrojs/rss";
import { getCollection } from "astro:content";
import { getSortedPosts } from "@/utils/getSortedPosts";
import { getPostUrl } from "@/utils/getPostPaths";
import { SUPPORTED_LANGS, useTranslations, type Lang } from "@/i18n";
import config from "@/config";

export function getStaticPaths() {
  return SUPPORTED_LANGS.map(lang => ({ params: { lang } }));
}

export const GET: APIRoute = async ({ params }) => {
  const lang = params.lang as Lang;
  const posts = await getCollection("posts");
  const sortedPosts = getSortedPosts(posts, lang);
  const t = useTranslations(lang);

  return rss({
    title: config.site.title,
    description: t.siteDescription,
    site: config.site.url,
    customData: `<language>${lang}</language>`,
    items: sortedPosts.map(({ data, id, filePath }) => ({
      link: getPostUrl(id, filePath, lang),
      title: data.title,
      description: data.description,
      pubDate: new Date(data.modDatetime ?? data.pubDatetime),
    })),
  });
};
