import { decodeCursor, encodeCursor, venueShowsParams } from "@bip/domain";
import { apiV1Loader } from "~/server/api-v1/handler";
import { toApiVenue, toShowSummary } from "~/server/api-v1/mappers";
import { venueStatsById } from "~/server/api-v1/venue-stats";
import { services } from "~/server/services";

// GET /api/v1/venues/:slug — one venue and a page of its shows, newest first.
export const loader = apiV1Loader({ params: venueShowsParams }, async ({ params, routeParams }) => {
  const venue = await services.venues.findBySlug(routeParams.slug ?? "");
  if (!venue) return { notFound: "Venue not found" };

  const offset = params.cursor ? (decodeCursor(params.cursor) ?? 0) : 0;
  const [stats, { shows, hasMore }] = await Promise.all([
    venueStatsById(),
    services.showListing.list({
      venueSlug: venue.slug,
      statsOnly: false,
      sort: "date",
      order: "desc",
      offset,
      limit: params.limit,
    }),
  ]);

  return {
    data: { venue: toApiVenue(venue, stats.get(venue.id)), shows: shows.map(toShowSummary) },
    nextCursor: hasMore ? encodeCursor(offset + params.limit) : null,
  };
});
