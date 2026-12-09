import { CacheKeys, detailParams } from "@bip/domain";
import { API_V1_CACHE_TTL_SECONDS, apiV1Loader } from "~/server/api-v1/handler";
import { toApiShow } from "~/server/api-v1/mappers";
import { services } from "~/server/services";

// GET /api/v1/shows/:slug — one show with its full setlist.
export const loader = apiV1Loader({ params: detailParams }, async ({ routeParams }) => {
  const slug = routeParams.slug ?? "";
  const show = await services.cache.getOrSet(
    CacheKeys.apiV1.response("show", { slug }),
    async () => {
      const setlist = await services.setlists.findByShowSlug(slug);
      return setlist ? toApiShow(setlist) : null;
    },
    { ttl: API_V1_CACHE_TTL_SECONDS },
  );
  return show ? { data: show } : { notFound: "Show not found" };
});
