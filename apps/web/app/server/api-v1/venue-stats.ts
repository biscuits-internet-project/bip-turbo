import { CacheKeys } from "@bip/domain";
import { services } from "~/server/services";
import { API_V1_CACHE_TTL_SECONDS } from "./handler";
import type { VenueStats } from "./mappers";

type VenueStatsRow = VenueStats & { venueId: string };

/**
 * Each venue's stats-only show count and first/last show date, by venue id.
 * The aggregate reads the whole shows table, so it is cached; show and venue
 * edits wipe every api-v1 key.
 */
export async function venueStatsById(): Promise<Map<string, VenueStats>> {
  const rows = await services.cache.getOrSet<VenueStatsRow[]>(
    CacheKeys.apiV1.response("venue-stats", {}),
    async () =>
      (await services.venues.getShowAggregates()).map((a) => ({
        venueId: a.venueId,
        showCount: a.statsShowCount,
        firstDate: a.statsFirstDate,
        lastDate: a.statsLastDate,
      })),
    { ttl: API_V1_CACHE_TTL_SECONDS },
  );
  return new Map(rows.map(({ venueId, ...stats }) => [venueId, stats]));
}
