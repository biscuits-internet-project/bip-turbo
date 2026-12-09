import { CacheKeys } from "@bip/domain";
import { describe, expect, test, vi } from "vitest";
import { CacheInvalidationService } from "./cache-invalidation-service";

const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } as never;

function makeCache() {
  return {
    del: vi.fn().mockResolvedValue(undefined),
    delPattern: vi.fn().mockResolvedValue(undefined),
  };
}

function makeWithEdge() {
  const cache = makeCache();
  const cloudflareCache = {
    purgePaths: vi.fn().mockResolvedValue(undefined),
    purgeYearListings: vi.fn().mockResolvedValue(undefined),
    purgeShowsStats: vi.fn().mockResolvedValue(undefined),
  };
  const service = new CacheInvalidationService(cache as never, logger, cloudflareCache as never);
  return { service, cache, cloudflareCache };
}

describe("CacheInvalidationService.invalidateAttendanceCaches", () => {
  // Toggling attendance changes which shows appear in /songs filtered-by-user
  // results AND which setlists appear on the user-profile Shows Attended tab.
  // Both per-user caches must be wiped together — otherwise the profile shows
  // stale setlists or the /songs filter shows stale attendance hits.
  test("wipes both per-user filtered-songs and attended-setlists patterns", async () => {
    const cache = makeCache();
    const service = new CacheInvalidationService(cache as never, logger);

    await service.invalidateAttendanceCaches("u-rynow");

    expect(cache.delPattern).toHaveBeenCalledWith(CacheKeys.songs.allFilteredForUser("u-rynow"));
    expect(cache.delPattern).toHaveBeenCalledWith(CacheKeys.users.allAttendedSetlistsForUser("u-rynow"));
    // Both patterns scope by user — never wipe global caches from a single
    // user's attendance change.
    expect(cache.delPattern).toHaveBeenCalledTimes(2);
  });

  // The SetlistCard "personal gap chart" view reads this user's song-history
  // blob — toggling attendance changes its content and must wipe it.
  test("wipes the per-user song-history blob", async () => {
    const cache = makeCache();
    const service = new CacheInvalidationService(cache as never, logger);

    await service.invalidateAttendanceCaches("u-rynow");

    expect(cache.del).toHaveBeenCalledWith(CacheKeys.users.songHistory("u-rynow"));
  });
});

describe("CacheInvalidationService.invalidatePerformanceListings", () => {
  // The per-track Time column renders on three listing pages that each key off
  // their own cache: All-Timers, Jam Charts, and the per-day On-This-Day
  // all-timer list. A track duration save (manual or nugs/archive) must wipe
  // all three, or those pages keep showing stale times even after the show
  // detail page updates.
  test("wipes all-timers, jam-charts, and every on-this-day cache", async () => {
    const cache = makeCache();
    const service = new CacheInvalidationService(cache as never, logger);

    await service.invalidatePerformanceListings();

    expect(cache.del).toHaveBeenCalledWith(CacheKeys.songs.allTimers());
    expect(cache.del).toHaveBeenCalledWith(CacheKeys.songs.jamCharts());
    expect(cache.delPattern).toHaveBeenCalledWith(CacheKeys.songs.jamChartsOnThisDayAll());
  });
});

describe("CacheInvalidationService.invalidateShow", () => {
  test("clears Redis and purges the show's page from Cloudflare", async () => {
    const { service, cache, cloudflareCache } = makeWithEdge();

    await service.invalidateShow("2024-04-06-red-rocks");

    expect(cache.del).toHaveBeenCalledWith(CacheKeys.show.data("2024-04-06-red-rocks"));
    expect(cloudflareCache.purgePaths).toHaveBeenCalledWith(["/shows/2024-04-06-red-rocks"]);
  });

  // A visitor who misses at the edge between the two steps would otherwise re-cache
  // the old setlist from Redis for another hour.
  test("clears Redis before purging the edge", async () => {
    const { service, cache, cloudflareCache } = makeWithEdge();

    await service.invalidateShow("2024-04-06-red-rocks");

    expect(cache.del.mock.invocationCallOrder[0]).toBeLessThan(cloudflareCache.purgePaths.mock.invocationCallOrder[0]);
  });
});

describe("CacheInvalidationService edits to a single page", () => {
  test("a song rename clears the song index and both of its pages", async () => {
    const { service, cache, cloudflareCache } = makeWithEdge();

    await service.invalidateSong("old-name", "new-name");

    expect(cache.del).toHaveBeenCalledWith(CacheKeys.songs.index());
    expect(cloudflareCache.purgePaths).toHaveBeenCalledWith(["/songs"]);
    expect(cloudflareCache.purgePaths).toHaveBeenCalledWith(["/songs/old-name", "/songs/new-name"]);
  });

  test("new play counts purge only that song's page", async () => {
    const { service, cache, cloudflareCache } = makeWithEdge();

    await service.invalidateSongPage("jam");

    expect(cache.del).not.toHaveBeenCalled();
    expect(cloudflareCache.purgePaths).toHaveBeenCalledWith(["/songs/jam"]);
  });

  test("a venue edit purges the list and its page", async () => {
    const { service, cloudflareCache } = makeWithEdge();

    await service.invalidateVenue("red-rocks");

    expect(cloudflareCache.purgePaths).toHaveBeenCalledWith(["/venues", "/venues/red-rocks"]);
  });

  test("a musician edit clears Redis, the list and its page", async () => {
    const { service, cache, cloudflareCache } = makeWithEdge();

    await service.invalidateMusician("aron-magner");

    expect(cache.delPattern).toHaveBeenCalledWith(CacheKeys.musicians.allPages());
    expect(cloudflareCache.purgePaths).toHaveBeenCalledWith(["/musicians", "/musicians/aron-magner"]);
  });

  test("an author edit clears the song caches and its page", async () => {
    const { service, cache, cloudflareCache } = makeWithEdge();

    await service.invalidateAuthor("trey-parker");

    expect(cache.delPattern).toHaveBeenCalledWith(CacheKeys.authors.allPages());
    expect(cloudflareCache.purgePaths).toHaveBeenCalledWith(["/authors/trey-parker"]);
  });

  test("still clears Redis when Cloudflare isn't configured", async () => {
    const cache = makeCache();

    await new CacheInvalidationService(cache as never, logger).invalidateMusician("aron-magner");

    expect(cache.delPattern).toHaveBeenCalledWith(CacheKeys.musicians.allPages());
  });
});

describe("CacheInvalidationService.invalidateShowListings", () => {
  // Admin edits to show metadata (date, venue, etc.) bubble through here.
  // Per-user attended-setlists caches embed that metadata, so they must be
  // wiped along with the global show-listing caches. Pattern-wide wipe avoids
  // tracking which users attended which show.
  test("wipes per-user attended-setlists across all users on show-listing changes", async () => {
    const cache = makeCache();
    const service = new CacheInvalidationService(cache as never, logger);

    await service.invalidateShowListings([2018]);

    expect(cache.delPattern).toHaveBeenCalledWith(CacheKeys.users.allAttendedSetlists());
  });

  // Regression guard for the existing global show-listing invalidations —
  // adding the new attended-setlists pattern shouldn't have dropped any of
  // the original wipes.
  test("still wipes the original show-listing + stats caches", async () => {
    const cache = makeCache();
    const service = new CacheInvalidationService(cache as never, logger);

    await service.invalidateShowListings([2018]);

    expect(cache.delPattern).toHaveBeenCalledWith(CacheKeys.shows.allLists());
    expect(cache.delPattern).toHaveBeenCalledWith("home:*");
    expect(cache.del).toHaveBeenCalledWith(CacheKeys.stats.showsByYear());
    expect(cache.del).toHaveBeenCalledWith(CacheKeys.stats.showDates());
    expect(cache.del).toHaveBeenCalledWith(CacheKeys.stats.songPlayDates());
  });

  // Per-user song-history embeds track-level data from every attended show,
  // so any catalog-level show mutation can shift values. Wildcard wipe
  // avoids tracking which users were affected.
  test("wipes per-user song-history across all users", async () => {
    const cache = makeCache();
    const service = new CacheInvalidationService(cache as never, logger);

    await service.invalidateShowListings([2018]);

    expect(cache.delPattern).toHaveBeenCalledWith(CacheKeys.users.allSongHistory());
  });

  // Rock opera resource pages cache full Setlists (with tracks, annotations,
  // ratings, notes, date) for every tagged show. Any non-rock-opera mutation
  // on a tagged show — notes, a track edit, a rating, even a date shift —
  // makes that fat payload stale. Wildcard wipe so the cache rebuilds on the
  // next visit; cost is trivial (~3 keys for 3 rock operas).
  test("wipes the rock opera resource-page cache on show-listing changes", async () => {
    const cache = makeCache();
    const service = new CacheInvalidationService(cache as never, logger);

    await service.invalidateShowListings([2018]);

    expect(cache.delPattern).toHaveBeenCalledWith(CacheKeys.rockOperas.allPerformances());
  });

  // show.data caches per-slug Setlists with rockOperaPerformances baked
  // in by the SetlistService overlay. A date change on one tagged show
  // — or any rock opera assignment — shifts every neighbor's rank /
  // prev / next, so neighbor show.data entries are stale even though
  // their own row didn't move. Wipe the whole per-slug pattern so the
  // next request rebuilds with fresh annotations.
  test("wipes per-slug show.data on show-listing changes", async () => {
    const cache = makeCache();
    const service = new CacheInvalidationService(cache as never, logger);

    await service.invalidateShowListings([2018]);

    expect(cache.delPattern).toHaveBeenCalledWith(CacheKeys.show.allData());
  });

  // The unfiltered `/shows/year/:year` response is edge-cached for a day, so
  // a mutation must purge exactly the year(s) tied to that show; otherwise the
  // year listing stays stale at the edge even though Redis has been wiped.
  test("purges Cloudflare year listings for the supplied years", async () => {
    const cache = makeCache();
    const cloudflareCache = {
      purgeYearListings: vi.fn().mockResolvedValue(undefined),
      purgeShowsStats: vi.fn().mockResolvedValue(undefined),
    };
    const service = new CacheInvalidationService(cache as never, logger, cloudflareCache as never);

    await service.invalidateShowListings([2018, 2024]);

    expect(cloudflareCache.purgeYearListings).toHaveBeenCalledWith([2018, 2024]);
  });

  // An empty years array means "no edge entry to evict" — the API call
  // is skipped entirely. The Redis layer is still wiped above. A silent
  // fallback to a default year would hide caller bugs.
  test("skips Cloudflare purge when years is empty", async () => {
    const cache = makeCache();
    const cloudflareCache = {
      purgeYearListings: vi.fn().mockResolvedValue(undefined),
      purgeShowsStats: vi.fn().mockResolvedValue(undefined),
    };
    const service = new CacheInvalidationService(cache as never, logger, cloudflareCache as never);

    await service.invalidateShowListings([]);

    expect(cloudflareCache.purgeYearListings).not.toHaveBeenCalled();
  });

  // The stats table renders from the whole catalog, so unlike the year
  // listings it is staled by any show mutation regardless of which year moved.
  // Gating it on `years` would leave it serving a day-old table after an edit.
  test("purges the stats table even when no year listing is affected", async () => {
    const cache = makeCache();
    const cloudflareCache = {
      purgeYearListings: vi.fn().mockResolvedValue(undefined),
      purgeShowsStats: vi.fn().mockResolvedValue(undefined),
    };
    const service = new CacheInvalidationService(cache as never, logger, cloudflareCache as never);

    await service.invalidateShowListings([]);

    expect(cloudflareCache.purgeShowsStats).toHaveBeenCalled();
  });

  // Date-move edits pass both the old and new year, which collapse to one
  // year when the move stays within a calendar year. Dedupe lives in the
  // service so callers can pass duplicates without spamming Cloudflare.
  test("dedupes years before calling Cloudflare", async () => {
    const cache = makeCache();
    const cloudflareCache = {
      purgeYearListings: vi.fn().mockResolvedValue(undefined),
      purgeShowsStats: vi.fn().mockResolvedValue(undefined),
    };
    const service = new CacheInvalidationService(cache as never, logger, cloudflareCache as never);

    await service.invalidateShowListings([2018, 2018, 2019]);

    expect(cloudflareCache.purgeYearListings).toHaveBeenCalledWith([2018, 2019]);
  });
});

describe("public API (v1) response caches", () => {
  // Every v1 response is cached under api-v1:*. Any edit to shows, setlists, songs
  // or venues can change some of them, so each of those invalidations wipes them all.
  test.each([
    [
      "invalidateShowComprehensive",
      (s: CacheInvalidationService) => s.invalidateShowComprehensive("id", "2001-12-31", [2001]),
    ],
    ["invalidateShowListings", (s: CacheInvalidationService) => s.invalidateShowListings([2001])],
    ["invalidateSongCaches", (s: CacheInvalidationService) => s.invalidateSongCaches()],
    ["invalidateVenue", (s: CacheInvalidationService) => s.invalidateVenue("the-trocadero")],
    // /shows?musician=… filters by musician slug.
    ["invalidateMusician", (s: CacheInvalidationService) => s.invalidateMusician("aron-magner")],
  ])("%s wipes them", async (_name, invalidate) => {
    const { service, cache } = makeWithEdge();
    await invalidate(service);
    expect(cache.delPattern).toHaveBeenCalledWith(CacheKeys.apiV1.all());
  });

  // Reviews call invalidateShow alone and aren't part of the API, so a review
  // must not throw away the cached whole-catalog aggregates.
  test("invalidateShow alone (a review) leaves them", async () => {
    const { service, cache } = makeWithEdge();
    await service.invalidateShow("2001-12-31");
    expect(cache.delPattern).not.toHaveBeenCalledWith(CacheKeys.apiV1.all());
  });

  test("response keys sit under the wiped prefix and don't depend on param order", () => {
    const a = CacheKeys.apiV1.response("shows", { year: 2001, limit: 100 });
    expect(a.startsWith("api-v1:shows:")).toBe(true);
    expect(CacheKeys.apiV1.response("shows", { limit: 100, year: 2001 })).toBe(a);
    expect(CacheKeys.apiV1.response("shows", { limit: 100, year: 2002 })).not.toBe(a);
  });
});
