import { CacheKeys } from "@bip/domain";
import { renderSitemap } from "~/lib/sitemap";
import { services } from "~/server/services";

/** Rebuilt from the database at most every six hours. */
const SITEMAP_TTL_SECONDS = 6 * 60 * 60;

export async function loader() {
  const urls = await services.cache.getOrSet(CacheKeys.sitemap(), () => services.sitemap.urls(), {
    ttl: SITEMAP_TTL_SECONDS,
  });
  return new Response(renderSitemap(urls), {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": `public, max-age=3600, s-maxage=${SITEMAP_TTL_SECONDS}`,
    },
  });
}
