import type { APIRoute } from "astro";
import { getCollection } from "astro:content";
import { getPostLocale, getPostSlug } from "@/utils/getPostPaths";
import { postFilter } from "@/utils/postFilter";
import { renderPostOgImage } from "@/utils/ogTemplate";
import { SUPPORTED_LANGS } from "@/i18n";
import config from "@/config";

export async function getStaticPaths() {
  if (!config.features.dynamicOgImage) {
    return [];
  }

  const posts = await getCollection("posts").then(p =>
    p.filter(post => postFilter(post) && !post.data.ogImage)
  );

  return SUPPORTED_LANGS.flatMap(lang =>
    posts
      .filter(post => getPostLocale(post.id, post.filePath) === lang)
      .map(post => ({
        params: { lang, slug: getPostSlug(post.id, post.filePath) },
        props: post,
      }))
  );
}

export const GET: APIRoute = async ({ props }) => {
  if (!config.features.dynamicOgImage) {
    return new Response(null, { status: 404, statusText: "Not found" });
  }

  const pngBuffer = await renderPostOgImage({
    title: props.data.title,
    description: props.data.description,
    author: props.data.author,
    tags: props.data.tags,
    pubDatetime: props.data.pubDatetime,
    ogStyle: props.data.ogStyle,
    ogBackground: props.data.ogBackground,
    ogBackgroundOpacity: props.data.ogBackgroundOpacity,
    release: props.data.release,
    siteTitle: config.site.title,
    hostname: new URL(config.site.url).hostname,
  });

  return new Response(new Uint8Array(pngBuffer), {
    headers: { "Content-Type": "image/png" },
  });
};
