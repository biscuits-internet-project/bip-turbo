import { type ApiVenue, CacheKeys, venueListParams } from "@bip/domain";
import { venueMatchesSearch } from "~/lib/venue-filters";
import { API_V1_CACHE_TTL_SECONDS, apiV1Loader } from "~/server/api-v1/handler";
import { toApiVenue } from "~/server/api-v1/mappers";
import { venueStatsById } from "~/server/api-v1/venue-stats";
import { services } from "~/server/services";

const sameText = (a: string | null | undefined, b: string) => (a ?? "").trim().toLowerCase() === b.trim().toLowerCase();

// GET /api/v1/venues — every venue, alphabetical, with its stats-only show count.
export const loader = apiV1Loader({ params: venueListParams }, async ({ params }) => {
  const all = await services.cache.getOrSet<ApiVenue[]>(
    CacheKeys.apiV1.response("venues", {}),
    async () => {
      const [venues, stats] = await Promise.all([
        services.venues.findMany({ sort: [{ field: "name", direction: "asc" }] }),
        venueStatsById(),
      ]);
      return venues.map((venue) => toApiVenue(venue, stats.get(venue.id)));
    },
    { ttl: API_V1_CACHE_TTL_SECONDS },
  );

  const data = all.filter(
    (venue) =>
      (!params.q || venueMatchesSearch(venue, params.q)) &&
      (!params.state || sameText(venue.state, params.state)) &&
      (!params.country || sameText(venue.country, params.country)),
  );
  return { data, nextCursor: null };
});
