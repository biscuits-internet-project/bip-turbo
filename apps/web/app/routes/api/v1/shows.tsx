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

type ShowSummary = ReturnType<typeof toShowSummary>;

// GET /api/v1/shows — the show listing, filtered, newest first by default.
export const loader = apiV1Loader({ params: showListParams, filtered: isFilteredShowListing }, async ({ params }) => {
  const range = params.timeRange ? await resolveTimeRange(params.timeRange) : {};
  if (!range) return { invalid: `timeRange: unknown time range "${params.timeRange}"` };
  const offset = params.cursor ? (decodeCursor(params.cursor) ?? 0) : 0;

  // A poll carries a new timestamp every time, so its cache entry would never be
  // read again; the updated_since query is indexed, so it runs uncached.
  function cached<T>(key: string, fetcher: () => Promise<T>): Promise<T> {
    if (params.updated_since !== undefined) return fetcher();
    return services.cache.getOrSet(key, fetcher, { ttl: API_V1_CACHE_TTL_SECONDS });
  }

  if (!isFilteredShowListing(params)) {
    return cached(CacheKeys.apiV1.response("shows", params), async () => {
      const { shows, hasMore } = await services.showListing.list({
        ...listingQuery(params, range.from, range.to),
        offset,
        limit: params.limit,
      });
      return { data: shows.map(toShowSummary), nextCursor: hasMore ? encodeCursor(offset + params.limit) : null };
    });
  }

  // Media and source flags aren't columns: every match is fetched and filtered in
  // memory, so the whole filtered list is cached once (keyed without the page)
  // and each page is a slice of it.
  const { cursor: _cursor, limit: _limit, ...filterParams } = params;
  const matching = await cached<ShowSummary[]>(CacheKeys.apiV1.response("shows-filtered", filterParams), () =>
    filterInMemory(params, range.from, range.to),
  );
  const nextOffset = offset + params.limit;
  return {
    data: matching.slice(offset, nextOffset),
    nextCursor: nextOffset < matching.length ? encodeCursor(nextOffset) : null,
  };
});

function listingQuery(params: ShowListParams, rangeFrom?: string, rangeTo?: string) {
  return {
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
  };
}

async function filterInMemory(params: ShowListParams, rangeFrom?: string, rangeTo?: string): Promise<ShowSummary[]> {
  const media = { photos: triState(params.photos), youtube: triState(params.youtube) };
  const external = {
    nugs: triState(params.nugs),
    archive: triState(params.archive),
    relisten: triState(params.relisten),
  };
  const { shows } = await services.showListing.list({
    ...listingQuery(params, rangeFrom, rangeTo),
    offset: 0,
    limit: null,
  });
  const needsSources = Object.values(external).some((value) => value !== undefined);
  const sources: Record<string, ShowExternalSources> = needsSources ? await computeShowExternalSources(shows) : {};
  return shows
    .filter(
      (show) =>
        matchesMediaCounts(media, show.showPhotosCount, show.showYoutubesCount) &&
        matchesExternalSources(external, sources[show.id]),
    )
    .map(toShowSummary);
}
