import {
  type ApiPerformance,
  CacheKeys,
  compareByShowDate,
  decodeCursor,
  encodeCursor,
  performanceListParams,
  type SongPagePerformance,
} from "@bip/domain";
import { parsePerformanceFilters } from "~/lib/performance-filter-params";
import { isFilteredPerformanceListing } from "~/server/api-v1/filtered";
import { API_V1_CACHE_TTL_SECONDS, apiV1Loader } from "~/server/api-v1/handler";
import { toPerformance } from "~/server/api-v1/mappers";
import { toSiteSongFilterUrl } from "~/server/api-v1/song-filters";
import { services } from "~/server/services";

const newestFirst = (a: SongPagePerformance, b: SongPagePerformance) => compareByShowDate(b, a);
const bestRatedFirst = (a: SongPagePerformance, b: SongPagePerformance) =>
  (b.rating ?? Number.NEGATIVE_INFINITY) - (a.rating ?? Number.NEGATIVE_INFINITY) || newestFirst(a, b);

// GET /api/v1/songs/:slug/performances — every time the song was played, filtered like the song page.
export const loader = apiV1Loader(
  { params: performanceListParams, filtered: isFilteredPerformanceListing },
  async ({ params, routeParams }) => {
    const slug = routeParams.slug ?? "";
    const { cursor, limit, sort, ...filterParams } = params;

    const filter = await toSiteSongFilterUrl(filterParams);
    if ("invalid" in filter) return filter;

    const all = await services.cache.getOrSet<ApiPerformance[] | null>(
      CacheKeys.apiV1.response("performances", { slug, sort, filters: filter.url.search }),
      async () => {
        if (!(await services.songs.findBySlug(slug))) return null;
        const options = { ...(await parsePerformanceFilters(filter.url, {})), songSlug: slug };
        const { performances } = await services.songPageComposer.buildSongPerformances(options);
        return [...performances].sort(sort === "rating" ? bestRatedFirst : newestFirst).map(toPerformance);
      },
      { ttl: API_V1_CACHE_TTL_SECONDS },
    );
    if (!all) return { notFound: "Song not found" };

    const offset = cursor ? (decodeCursor(cursor) ?? 0) : 0;
    const next = offset + limit;
    return { data: all.slice(offset, next), nextCursor: next < all.length ? encodeCursor(next) : null };
  },
);
