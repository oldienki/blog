import type { APIRoute } from "astro";
import { useTranslations } from "@/i18n";
import { renderSiteOgImage } from "@/utils/ogTemplate";
import config from "@/config";

export const GET: APIRoute = async () => {
  const t = useTranslations(config.site.lang);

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
