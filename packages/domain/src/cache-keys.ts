/**
 * Centralized cache key generation for consistent caching across the application
 */

// Type for filter values that can be serialized into cache keys
type FilterValue = string | number | boolean | null | undefined;
type CacheFilters = Record<string, FilterValue>;

export const CacheKeys = {
  /** Every URL in /sitemap.xml. Expires on its own; a sitemap a few hours behind is fine. */
  sitemap: () => "sitemap:urls:v1",

  /**
   * Show-related cache keys
   */
  show: {
    /** Complete show + setlist data for show page. :v16 bump: `setlist.show`
     *  no longer carries the raw query relations (tracks, showMusicians,
     *  venue) or searchText — those duplicated sets[].tracks / lineup / venue
     *  and made up ~60% of the payload. :v17 bump: `setlist.show` gained
     *  contentUpdatedAt. */
    data: (slug: string) => `show:${slug}:data:v17`,

    // Note: Reviews are loaded fresh from DB, not cached

    /** All cache keys for a show (for pattern deletion) */
    all: (slug: string) => `show:${slug}:*`,
    /** Every show.data entry across all slugs (for invalidations on
     *  mutations that ripple beyond a single show — e.g. a date shift
     *  on a tagged show changes neighbors' rock opera annotations). */
    allData: () => "show:*:data:*",
  },

  /**
   * Show listing cache keys
   */
  shows: {
    /** Paginated show listings with filters */
    list: (filters: CacheFilters) => {
      const filterHash = hashFilters(filters);
      // :v16 bump: `setlist.show` no longer carries the raw query relations
      // (tracks, showMusicians, venue) or searchText. :v17 bump: gained contentUpdatedAt.
      return `shows:list:${filterHash}:v17`;
    },

    /** All show listing caches (for pattern deletion) */
    allLists: () => `shows:list:*`,

    /** Show + all-timer counts for a calendar day (On This Day home page widget) */
    onThisDayCounts: (monthDay: string) => `shows:on-this-day-counts:${monthDay}`,

    /** Every show with its setlist rarity numbers, backing the shows stats table */
    // :v3 bump: the gap and vintage medians now match what a show's own page
    // reports — one row per song, continuous median.
    statsRows: () => `shows:stats-rows:v3`,

    /**
     * Set of listing request paths, query string included, that were served
     * with a long edge TTL. A show edit purges exactly these, so the filter
     * variants stay cacheable for a day without going stale. Scoped per listing
     * (`year:2001`, `shows-stats`) because each is purged independently.
     */
    servedUrlPaths: (scope: string) => `shows:served-url-paths:${scope}:v1`,
  },

  /**
   * archive.org full-catalog cache (date-indexed map of all Disco Biscuits recordings)
   */
  archiveDotOrg: {
    catalog: () => "archive-dot-org-catalog-disco-biscuits",
    /** Per-recording track list (title + duration seconds) from the metadata API. */
    recording: (identifier: string) => `archive-dot-org-recording:${identifier}:v1`,
  },

  /**
   * nugs.net catalog cache keys (keyed by nugs artist id)
   */
  nugs: {
    // :v2 — NugsRelease gained `containerId` (needed to fetch per-track
    // running times); pre-bump cached entries lack it.
    catalog: (artistId: number) => `nugs-catalog-artist-${artistId}:v2`,
    /** Per-container track list (title + totalRunningTime seconds) from catalog.container. */
    container: (containerId: number) => `nugs-container:${containerId}:v1`,
  },

  /**
   * Relisten full-catalog cache (date-indexed map of all Disco Biscuits shows)
   */
  relisten: {
    catalog: () => "relisten-catalog-disco-biscuits",
  },

  /**
   * Song-related cache keys
   */
  songs: {
    /** Full songs index page data */
    index: () => "songs:index:full:v6",
    /** All-timers page data */
    allTimers: () => "songs:all-timers:v9",
    /** Jam Charts page data (tracks that are all-timers OR carry a curated note) */
    jamCharts: () => "songs:jam-charts:v10",
    /** Songs with history content */
    histories: () => "songs:histories:v6",
    /** Jam charts (all-timers OR curated note) for a specific calendar day (On This Day page) */
    jamChartsOnThisDay: (monthDay: string) => `songs:jam-charts:on-this-day:${monthDay}:v1`,
    /** Every On-This-Day jam-chart cache across all calendar days (for pattern deletion). */
    jamChartsOnThisDayAll: () => "songs:jam-charts:on-this-day:*",
    /** Filtered song results by era/author/kind/musician/tags/attended */
    filtered: (filters: CacheFilters) => {
      const filterHash = hashFilters(filters);
      const attendedUserId = filters.attended;
      if (attendedUserId) {
        return `songs:filtered:user:${attendedUserId}:${filterHash}:v12`;
      }
      return `songs:filtered:${filterHash}:v12`;
    },
    /** All filtered song caches (for pattern deletion) */
    allFiltered: () => "songs:filtered:*",
    /** Filtered caches for a specific user's attendance (for pattern deletion) */
    allFilteredForUser: (userId: string) => `songs:filtered:user:${userId}:*`,
  },

  /**
   * Musician profile page cache keys
   */
  musicians: {
    /** Full musician profile payload (appearances, songs played/written,
     *  performances). :v8 bump: `stats` splits the old `songCount` into
     *  `songCount` (distinct repertoire) and `playCount` (every play), and the
     *  appearance show set is now stats-shows-only. */
    page: (slug: string) => `musician:${slug}:data:v8`,
    /** Every musician with their stats, for the /musicians index and the picker's
     *  top list. Fits the `allPages` pattern on purpose, so every mutation that
     *  clears the profiles clears this too. */
    withStats: () => "musician:_all:data:v1",
    /** Every musician profile cache (for pattern deletion on broad mutations). */
    allPages: () => "musician:*:data:*",
  },

  /**
   * Author profile page cache keys
   */
  authors: {
    /** Author profile payload (author + their songs). */
    page: (slug: string) => `author:${slug}:data:v1`,
    /** Every author profile cache (for pattern deletion on broad mutations). */
    allPages: () => "author:*:data:*",
  },

  /**
   * Per-user cache keys
   */
  users: {
    /**
     * Pre-built SetlistList payload (setlists + external sources) for one
     * page of a user's attended shows. Paginated because the heaviest users
     * have 400+ attended shows and the un-paginated payload is large enough
     * to be slow to deserialize/transport even from Redis. :v16 bump:
     * `setlist.show` no longer carries the raw query relations (tracks,
     * showMusicians, venue) or searchText. :v17 bump: gained contentUpdatedAt.
     */
    attendedSetlists: (userId: string, page: number) => `user:${userId}:attended-setlists:p${page}:v17`,
    /** All pages of a single user's attended-setlists caches (for per-user invalidation). */
    allAttendedSetlistsForUser: (userId: string) => `user:${userId}:attended-setlists:*`,
    /** All per-user attended-setlists caches (for pattern deletion on broad show mutations). */
    allAttendedSetlists: () => "user:*:attended-setlists:*",
    /**
     * Per-user attendance + setlist aggregate that backs the SetlistCard
     * "personal" view: sorted attended-show dates plus a {songId: dates[]}
     * map. Invalidated when the user toggles attendance and when any show
     * mutation changes the broader catalog.
     */
    songHistory: (userId: string) => `user:${userId}:song-history`,
    /** Pattern for invalidating every user's song-history blob on broad show mutations. */
    allSongHistory: () => "user:*:song-history",
  },

  /**
   * Rock opera cache keys. `performances` payloads back the resource-page
   * lists (Hot Air Balloon / CWB / RIM). Per-show annotation data is no
   * longer cached separately — SetlistService overlays it onto every
   * returned setlist, so it rides inside the existing show.data /
   * shows.list / users.attendedSetlists payloads.
   */
  rockOperas: {
    /** Resource-page list payload: setlists + external sources for one rock
     *  opera. :v14 bump: `setlist.show` no longer carries the raw query
     *  relations (tracks, showMusicians, venue) or searchText. :v15 bump:
     *  gained contentUpdatedAt. */
    performances: (slug: string) => `rock-operas:performances:${slug}:v15`,
    /** Pattern for invalidating every performances cache (broad mutations). */
    allPerformances: () => "rock-operas:performances:*",
  },

  /**
   * Home page cache keys
   */
  home: {
    /** Recent setlists for home page (limit + sort direction). :v16 bump:
     *  `setlist.show` no longer carries the raw query relations (tracks,
     *  showMusicians, venue) or searchText. :v17 bump: gained contentUpdatedAt. */
    recentSetlists: (limit: number) => `home:recent-setlists:${limit}:v17`,
  },

  /**
   * Cross-domain stats cache keys (denormalized aggregates that span shows
   * and songs and back rarity/normalization features).
   */
  stats: {
    /**
     * Map of `{year: showCount}` for the entire show catalog. `:v2` bump:
     * now excludes orphan stub shows (venue_id IS NULL); semantics changed,
     * pre-bump cached values would over-count by the number of stubs.
     */
    showsByYear: () => "stats:shows-by-year:v2",
    /**
     * Sorted ISO date strings (YYYY-MM-DD) for every count_for_stats=true
     * show. `:v2` bump: now excludes orphan stub shows (venue_id IS NULL).
     */
    showDates: () => "stats:show-dates:v2",
    /**
     * Catalog play-history blob: `{songId: [date, date, ...]}` with every
     * stats-track performance per song, dates sorted ascending. Backs the
     * gap-chart "Played Before" column — clients fetch this once per
     * session (lazy on first gap-chart open), then binary-search prior
     * counts client-side instead of paying a per-show server query.
     */
    songPlayDates: () => "stats:song-play-dates:v1",
  },

  /**
   * Public API (/api/v1) responses, keyed by endpoint + validated params (never by
   * caller), so many pollers asking the same thing share one computation. Show,
   * song and venue invalidations wipe the whole prefix.
   */
  apiV1: {
    response: (endpoint: string, params: CacheFilters) => `api-v1:${endpoint}:${hashFilters(params)}:v2`,
    all: () => "api-v1:*",
  },
} as const;

/**
 * Hash a filter object into a cache-key segment.
 *
 * Widened from a single 32-bit accumulator: several filter values are free-form strings
 * taken straight off the query string, so the hash is attacker-reachable. At 32 bits a
 * birthday search needs only ~2^16 requests to find two filter sets sharing a key, at
 * which point one request is served the other's cached payload. Two independently seeded
 * accumulators combine to 53 bits (the exact-integer range), moving that to ~2^26.5.
 *
 * Not a security boundary — nothing here crosses an auth check, and the worst case is a
 * wrong public song list — but it should not be brute-forceable in an afternoon.
 * Deliberately dependency-free and pure JS: this module is imported by client code, so it
 * cannot reach for node:crypto.
 */
function hashFilters(filters: CacheFilters): string {
  const sortedKeys = Object.keys(filters).sort();
  const normalized = sortedKeys.map((key) => `${key}:${filters[key]}`).join("|");

  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < normalized.length; i++) {
    const char = normalized.charCodeAt(i);
    h1 = Math.imul(h1 ^ char, 2654435761);
    h2 = Math.imul(h2 ^ char, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);

  // 53 bits: the high accumulator contributes 21, the low one 32.
  const combined = 4294967296 * (2097151 & h2) + (h1 >>> 0);
  return combined.toString(36);
}
