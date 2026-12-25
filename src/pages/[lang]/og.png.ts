import type { APIRoute } from "astro";
import { SUPPORTED_LANGS, useTranslations, type Lang } from "@/i18n";
import { renderSiteOgImage } from "@/utils/ogTemplate";
import config from "@/config";

export function getStaticPaths() {
  if (!config.features.dynamicOgImage) {
    return [];
  }

  return SUPPORTED_LANGS.map(lang => ({
    params: { lang },
  }));
}

export const GET: APIRoute = async ({ params }) => {
  if (!config.features.dynamicOgImage) {
    return new Response(null, { status: 404, statusText: "Not found" });
  }

  const lang = (params.lang ?? config.site.lang) as Lang;
  const t = useTranslations(lang);

  const pngBuffer = await renderSiteOgImage({
    siteTitle: config.site.title,
    description: t.siteDescription,
    subtitle: t.home.heroIntro,
    author: config.site.author,
    hostname: new URL(config.site.url).hostname,
  });

  return new Response(new Uint8Array(pngBuffer), {
    headers: { "Content-Type": "image/png" },
  });
};
