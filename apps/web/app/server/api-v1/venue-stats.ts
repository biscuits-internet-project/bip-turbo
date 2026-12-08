import { services } from "~/server/services";
import type { VenueStats } from "./mappers";

/** Each venue's stats-only show count and first/last show date, by venue id. */
export async function venueStatsById(): Promise<Map<string, VenueStats>> {
  const aggregates = await services.venues.getShowAggregates();
  return new Map(
    aggregates.map((a) => [a.venueId, { showCount: a.statsShowCount, firstDate: a.firstDate, lastDate: a.lastDate }]),
  );
}
