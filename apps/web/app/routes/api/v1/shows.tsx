import { CacheKeys, decodeCursor, encodeCursor, type ShowListParams, showListParams } from "@bip/domain";
import type { ShowExternalSources } from "~/components/setlist/show-external-badges";
import { matchesExternalSources, matchesMediaCounts } from "~/lib/show-source-filters";
import type { TriState } from "~/lib/tri-state-filter";
import { isFilteredShowListing } from "~/server/api-v1/filtered";
import { API_V1_CACHE_TTL_SECONDS, apiV1Loader } from "~/server/api-v1/handler";
import { toShowSummary } from "~/server/api-v1/mappers";
import { earlierOf, laterOf, resolveTimeRange } from "~/server/api-v1/time-range";
import { services } from "~/server/services";
import { computeShowExternalSources } from "~/server/show-external-sources";

const triState = (value: boolean | undefined): TriState | undefined =>
  value === undefined ? undefined : value ? "positive" : "negative";

// GET /api/v1/shows — the show listing, filtered, newest first by default.
export const loader = apiV1Loader({ params: showListParams, filtered: isFilteredShowListing }, async ({ params }) => {
  const range = params.timeRange ? await resolveTimeRange(params.timeRange) : {};
  if (!range) return { invalid: `timeRange: unknown time range "${params.timeRange}"` };

  return services.cache.getOrSet(
    CacheKeys.apiV1.response("shows", params),
    () => listShows(params, range.from, range.to),
    { ttl: API_V1_CACHE_TTL_SECONDS },
  );
});

async function listShows(params: ShowListParams, rangeFrom?: string, rangeTo?: string) {
  const offset = params.cursor ? (decodeCursor(params.cursor) ?? 0) : 0;
  const media = { photos: triState(params.photos), youtube: triState(params.youtube) };
  const external = {
    nugs: triState(params.nugs),
    archive: triState(params.archive),
    relisten: triState(params.relisten),
  };
  const filtersInMemory = Object.values({ ...media, ...external }).some((value) => value !== undefined);

  const { shows, hasMore } = await services.showListing.list({
    year: params.year,
    from: laterOf(params.from, rangeFrom),
    to: earlierOf(params.to, rangeTo),
    venueSlug: params.venue,
    state: params.state,
    country: params.country,
    monthDay: params.monthDay,
    songSlug: params.song,
    musicianSlug: params.musician,
    // A poller asking what changed needs shows that left the stats set too.
    statsOnly: params.statsOnly ?? params.updated_since === undefined,
    updatedSince: params.updated_since ? new Date(params.updated_since) : undefined,
    sort: params.sort,
    order: params.order,
    // Media and source flags aren't columns: fetch every match, filter, then page.
    offset: filtersInMemory ? 0 : offset,
    limit: filtersInMemory ? null : params.limit,
  });

  if (!filtersInMemory) {
    return { data: shows.map(toShowSummary), nextCursor: hasMore ? encodeCursor(offset + params.limit) : null };
  }

  const needsSources = Object.values(external).some((value) => value !== undefined);
  const sources: Record<string, ShowExternalSources> = needsSources ? await computeShowExternalSources(shows) : {};
  const matching = shows.filter(
    (show) =>
      matchesMediaCounts(media, show.showPhotosCount, show.showYoutubesCount) &&
      matchesExternalSources(external, sources[show.id]),
  );
  const page = matching.slice(offset, offset + params.limit);
  const nextOffset = offset + params.limit;
  return { data: page.map(toShowSummary), nextCursor: nextOffset < matching.length ? encodeCursor(nextOffset) : null };
}
