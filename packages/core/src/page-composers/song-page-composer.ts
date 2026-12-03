import {
  type AllTimersPageView,
  type Annotation,
  countSortedAfter,
  countSortedBetween,
  countSortedOnOrAfter,
  narrowSongKind,
  type SongKind,
  type SongPagePerformance,
  type SongPageView,
  type Track,
  type TrackMusicianDelta,
} from "@bip/domain";
import { Prisma } from "@prisma/client";
import type { DbClient } from "../_shared/database/models";
import { showOrderBySql, statsShowsSql } from "../_shared/show-ordering";
import { computeTrackGaps, sortTracksForGapWalk, type TrackForGapWalk } from "../_shared/track-gap";
import {
  mapTrackMusicianToDelta,
  mapTrackToDomainEntity,
  TRACK_FOOTNOTE_INCLUDE,
  TRACK_PERFORMER_INCLUDE,
} from "../setlists/setlist-service";
import type { SongService } from "../songs/song-service";
import type { StatsService } from "../stats/stats-service";
import { noteworthyTrackSql } from "../tracks/noteworthy-track";

/**
 * Filters for querying performances. All fields are optional — only active
 * filters produce SQL conditions, composed into dynamic WHERE clauses by
 * `buildFilterQuery`.
 */
/** Per-song aggregates returned by `buildFilteredSongRarity`. */
export interface FilteredSongRarity {
  filteredShowsSinceLastPlayed: number | null;
  filteredPercentSinceDebut: number | null;
  filteredAverageGapShows: number | null;
  dateFirstFilteredPlayed: Date;
  dateLastFilteredPlayed: Date;
}

export interface PerformanceFilterOptions {
  startDate?: Date;
  endDate?: Date;
  /**
   * Exclude performances INSIDE a date window — the SQL mirror of
   * `isOutsideEra`. Keeps only shows strictly before `excludeRangeStart` or
   * strictly after `excludeRangeEnd` (each bound optional). Drives the drummer
   * profile's "shows outside their era" view. Distinct from `startDate`/
   * `endDate`, which keep performances inside a window.
   */
  excludeRangeStart?: Date;
  excludeRangeEnd?: Date;
  kind?: SongKind;
  authorId?: string;
  attendedUserId?: string;
  encore?: boolean;
  setOpener?: boolean;
  setCloser?: boolean;
  segueIn?: boolean;
  segueOut?: boolean;
  standalone?: boolean;
  /** Narrow to performances where the song was played 2+ times in the same show. */
  split?: boolean;
  inverted?: boolean;
  dyslexic?: boolean;
  unfinished?: boolean;
  /**
   * Partial performances: only the named section of the song was played. A
   * track can carry more than one, so the three are independent toggles.
   */
  beginningOnly?: boolean;
  middleOnly?: boolean;
  endingOnly?: boolean;
  /**
   * Narrow to "jam chart" tracks: the curated/noteworthy set — tracks flagged
   * all-timer OR carrying a non-empty curated note. Drives both the "Jam Chart"
   * toggle chip and the /songs/jam-charts page scope (they're the same thing).
   */
  jamChart?: boolean;
  allTimer?: boolean;
  monthDay?: string;
  /**
   * Narrow to tracks a given musician played: in the show lineup with no
   * sat-out delta, OR carrying a present=true sit-in delta on the track.
   */
  playedByMusicianId?: string;
  /**
   * Scope the list to a single song by slug. Present → single-song view (the
   * song-detail performances tab), which also gets per-row filtered Gaps;
   * absent → cross-song list. Not a "narrowing" filter for the gate/gap checks
   * (a song scope alone is always allowed).
   */
  songSlug?: string;
}

/**
 * The attribute toggles backed by the `track_flags` bridge: filter option key →
 * the `TrackFlag` enum value the track must carry. Both the SQL builders and
 * `isNarrowingFilter` read this map, so a new flag chip is one entry rather
 * than a copy of the EXISTS subquery in each place.
 */
const TRACK_FLAG_FILTERS = {
  inverted: "INVERTED",
  dyslexic: "DYSLEXIC",
  unfinished: "UNFINISHED",
  beginningOnly: "BEGINNING_ONLY",
  middleOnly: "MIDDLE_ONLY",
  endingOnly: "ENDING_ONLY",
} as const;

type TrackFlagFilterKey = keyof typeof TRACK_FLAG_FILTERS;

const TRACK_FLAG_FILTER_BUILDERS = Object.fromEntries(
  Object.entries(TRACK_FLAG_FILTERS).map(([key, flag]) => [
    key,
    (options: PerformanceFilterOptions) =>
      options[key as TrackFlagFilterKey]
        ? {
            // The flag is a literal from the closed map above, not caller
            // input, so it is safe to inline rather than parameterize.
            condition: Prisma.sql`EXISTS (SELECT 1 FROM track_flags WHERE track_flags.track_id = tracks.id AND track_flags.flag = ${Prisma.raw(`'${flag}'::track_flag`)})`,
          }
        : null,
  ]),
);

export class SongPageComposer {
  constructor(
    private db: DbClient,
    private songService: SongService,
    private statsService?: StatsService,
  ) {}

  /** Returns null when no song has the slug, so the route can answer 404. */
  async build(songSlug: string): Promise<SongPageView | null> {
    const song = await this.songService.findBySlug(songSlug);

    if (!song) return null;

    // Computed off the cached stats-show-dates array; cheap enough that
    // recomputing below against `actualLastPlayedDate` is fine.
    let showsSinceLastPlayed: number | null = null;
    if (song.dateLastPlayed && this.statsService) {
      showsSinceLastPlayed = await this.statsService.getShowsSinceLastPlayed(song.dateLastPlayed);
    }

    // Get actual last performance date, venue, and show slug
    let actualLastPlayedDate: Date | null = null;
    let lastVenue: { name: string; city?: string; state?: string; country?: string } | null = null;
    let lastShowSlug: string | null = null;
    const lastPerformance = await this.db.$queryRaw<
      [
        {
          show_date: string | null;
          show_slug: string | null;
          venue_name: string | null;
          venue_city: string | null;
          venue_state: string | null;
          venue_country: string | null;
        },
      ]
    >`
      SELECT shows.date as show_date, shows.slug as show_slug, venues.name as venue_name, venues.city as venue_city, venues.state as venue_state, venues.country as venue_country
      FROM tracks
      JOIN shows ON tracks.show_id = shows.id
      LEFT JOIN venues ON shows.venue_id = venues.id
      WHERE tracks.song_id = ${song.id}::uuid
        AND ${statsShowsSql("shows")}
      ORDER BY ${showOrderBySql("shows", "DESC")}
      LIMIT 1
    `;

    if (lastPerformance[0]) {
      if (lastPerformance[0].show_date) {
        actualLastPlayedDate = new Date(lastPerformance[0].show_date);
      }
      if (lastPerformance[0].show_slug) {
        lastShowSlug = lastPerformance[0].show_slug;
      }
      if (lastPerformance[0].venue_name) {
        lastVenue = {
          name: lastPerformance[0].venue_name,
          city: lastPerformance[0].venue_city || undefined,
          state: lastPerformance[0].venue_state || undefined,
          country: lastPerformance[0].venue_country || undefined,
        };
      }
    }

    // Get first performance venue and show slug
    let firstVenue: { name: string; city?: string; state?: string; country?: string } | null = null;
    let firstShowSlug: string | null = null;
    const firstPerformance = await this.db.$queryRaw<
      [
        {
          show_slug: string | null;
          venue_name: string | null;
          venue_city: string | null;
          venue_state: string | null;
          venue_country: string | null;
        },
      ]
    >`
      SELECT shows.slug as show_slug, venues.name as venue_name, venues.city as venue_city, venues.state as venue_state, venues.country as venue_country
      FROM tracks
      JOIN shows ON tracks.show_id = shows.id
      LEFT JOIN venues ON shows.venue_id = venues.id
      WHERE tracks.song_id = ${song.id}::uuid
        AND ${statsShowsSql("shows")}
      ORDER BY ${showOrderBySql("shows", "ASC")}
      LIMIT 1
    `;

    if (firstPerformance[0]) {
      if (firstPerformance[0].show_slug) {
        firstShowSlug = firstPerformance[0].show_slug;
      }
      if (firstPerformance[0].venue_name) {
        firstVenue = {
          name: firstPerformance[0].venue_name,
          city: firstPerformance[0].venue_city || undefined,
          state: firstPerformance[0].venue_state || undefined,
          country: firstPerformance[0].venue_country || undefined,
        };
      }
    }

    // Recompute against the stats-eligible actual-last-played date — may
    // differ from song.dateLastPlayed if the most recent track sits on a
    // count_for_stats=false show.
    if (actualLastPlayedDate && this.statsService) {
      showsSinceLastPlayed = await this.statsService.getShowsSinceLastPlayed(actualLastPlayedDate);
    }

    const result = await this.queryPerformances({
      whereClause: Prisma.sql`tracks.song_id = ${song.id}::uuid`,
    });

    const performances = result.map((row) => ({
      ...this.transformToSongPagePerformanceView(row),
      kind: song.kind ?? undefined,
      // Single-song rows skip the song join; fill in title/slug from the
      // page's song context so cross-song renderers (e.g. the
      // noteworthy-track popover header) see a populated title.
      songTitle: song.title,
      songSlug: song.slug,
    }));
    await this.enrichPerformances(performances);

    const showsByYear = this.statsService ? await this.statsService.getShowsByYear() : {};
    const rarity = computeRarityStats(
      { dateFirstPlayed: song.dateFirstPlayed, timesPlayed: song.timesPlayed },
      showsByYear,
    );

    // Aggregate the closed gaps between consecutive stats-eligible plays
    // of this song. `tracks.gap` is NULL on debuts and populated for
    // every later performance, so MAX/AVG/percentile cover only real
    // closed intervals. Non-stats shows are excluded so late-night side
    // projects don't pollute the numbers. All three are null when the
    // song has been played at most once (no closed gap exists).
    const gapAggregateResult = await this.db.$queryRaw<
      [{ longest: number | null; average: number | null; median: number | null }]
    >`
      SELECT
        MAX(tracks.gap)::int AS longest,
        AVG(tracks.gap)::float AS average,
        percentile_cont(0.5) WITHIN GROUP (ORDER BY tracks.gap)::float AS median
      FROM tracks
      JOIN shows ON tracks.show_id = shows.id
      WHERE tracks.song_id = ${song.id}::uuid
        AND tracks.gap IS NOT NULL
        AND ${statsShowsSql("shows")}
    `;
    const longestGapShows = gapAggregateResult[0]?.longest ?? null;
    const averageGapShows = gapAggregateResult[0]?.average ?? null;
    const medianGapShows = gapAggregateResult[0]?.median ?? null;

    return {
      song: {
        ...song,
        actualLastPlayedDate,
        showsSinceLastPlayed,
        lastVenue,
        lastShowSlug,
        firstVenue,
        firstShowSlug,
        ...rarity,
        averageGapShows,
        medianGapShows,
        longestGapShows,
      },
      performances,
      showsByYear,
    };
  }

  async countAllTimersByMonthDay(monthDay: string): Promise<number> {
    const result = await this.db.$queryRaw<[{ count: string }]>`
      SELECT COUNT(*)::text as count
      FROM tracks
      JOIN shows ON tracks.show_id = shows.id
      WHERE tracks.all_timer = true
        AND shows.date LIKE ${`%-${monthDay}`}
        AND ${statsShowsSql("shows")}
    `;
    return Number.parseInt(result[0].count, 10);
  }

  /**
   * Build a filtered list of song performances — the single backend for the
   * song-detail tab, all-timers, jam-charts, and the musician page. The shape
   * is identical; only `options` differs:
   *  - `songSlug` set → single-song view. Also attaches each row's filtered Gap
   *    (shows since this song's previous performance within the active filter
   *    universe), the column the song-detail table renders.
   *  - no `songSlug` → cross-song list (each row a possibly different song),
   *    which omits the per-song gap walk and requires a narrowing filter — an
   *    unscoped, unfiltered query would scan every track ever played, so it
   *    throws `NeedsNarrowingFilterError` (the API layer maps it to a 400).
   */
  async buildSongPerformances(options?: PerformanceFilterOptions): Promise<AllTimersPageView> {
    const isSingleSong = !!options?.songSlug;
    if (!isSingleSong && !isNarrowingFilter(options)) throw new NeedsNarrowingFilterError();

    const view = await this.buildCrossSongPerformanceView(Prisma.sql`TRUE`, options);

    // The filtered Gap is per-song, so only the single-song view computes it.
    // Its universe is every show matching the OTHER (non-song) filters, so the
    // song scope is stripped before resolving the matching show dates.
    if (isSingleSong && isNarrowingFilter(options)) {
      const { songSlug: _songSlug, ...universeFilters } = options ?? {};
      const matchingShowDates = await this.getFilterMatchingShowDates(universeFilters);
      assignFilteredGaps(view.performances, matchingShowDates);
    }

    return view;
  }

  /**
   * Shared body of the cross-song performance views. Callers pass a base WHERE
   * condition (`TRUE` for the fully filter-driven `buildSongPerformances`); this
   * helper composes the rest of the pipeline — filter merging, the cross-song
   * SELECT with song title/slug, and per-track enrichment.
   */
  private async buildCrossSongPerformanceView(
    baseCondition: Prisma.Sql,
    options?: PerformanceFilterOptions,
  ): Promise<AllTimersPageView> {
    const { conditions, extraJoins } = SongPageComposer.buildFilterQuery([baseCondition], options);
    const whereClause = Prisma.join(conditions, " AND ");
    const result = await this.queryPerformances({
      whereClause,
      includeSongInfo: true,
      extraJoins,
    });

    const performances = (result as AllTimerPerformanceDto[]).map((row) => ({
      ...this.transformToSongPagePerformanceView(row),
      songTitle: row.song_title,
      songSlug: row.song_slug,
    }));
    await this.enrichPerformances(performances);

    return { performances };
  }

  /**
   * Count matching performances per song, grouped by song_id.
   * Used by /songs to show per-song counts when narrowing filters are active.
   * Counts distinct SHOWS (not tracks) so the "Filtered Plays" value shares the
   * all-time `Song.timesPlayed` semantic — unique shows, a song played twice in
   * one show counting once — and so stays at or below the all-time total.
   */
  async buildSongPerformanceCounts(options?: PerformanceFilterOptions): Promise<Record<string, number>> {
    // Always exclude count_for_stats=false shows so the "filtered plays"
    // column on /songs matches the global Song.timesPlayed semantic.
    const { conditions, extraJoins } = SongPageComposer.buildFilterQuery([statsShowsSql("shows")], options);

    const whereClause = conditions.length > 0 ? Prisma.sql`WHERE ${Prisma.join(conditions, " AND ")}` : Prisma.empty;

    const extraJoinsSql = extraJoins.length > 0 ? Prisma.sql`${Prisma.join(extraJoins, "\n      ")}` : Prisma.empty;

    const rows = await this.db.$queryRaw<Array<{ song_id: string; count: string }>>`
      SELECT tracks.song_id, COUNT(DISTINCT tracks.show_id)::text as count
      FROM tracks
      JOIN shows ON tracks.show_id = shows.id
      JOIN songs ON tracks.song_id = songs.id
      ${extraJoinsSql}
      LEFT JOIN tracks prevTracks ON tracks.show_id = prevTracks.show_id
        AND prevTracks.position = tracks.position - 1
        AND prevTracks.set = tracks.set
      ${whereClause}
      GROUP BY tracks.song_id
    `;

    const result: Record<string, number> = {};
    for (const row of rows) {
      result[row.song_id] = Number.parseInt(row.count, 10);
    }
    return result;
  }

  /**
   * Per-song aggregates restricted to the active filter scope. Returns
   * filtered-version analogs of the three rarity columns on /songs:
   *   - filteredShowsSinceLastPlayed: matching-universe shows strictly
   *     after this song's last filtered play
   *   - filteredPercentSinceDebut: filteredTimesPlayed divided by the
   *     count of matching-universe shows on or after this song's first
   *     filtered play
   *   - filteredAverageGapShows: mean closed gap within the filter scope —
   *     matching shows strictly between first and last filtered plays
   *     divided by (filteredTimesPlayed - 1)
   *
   * Only computed for the survivor set the loader already produced. Songs
   * absent from the result map are left untouched by the caller; the UI
   * renders em-dash for missing entries.
   */
  async buildFilteredSongRarity(
    songIds: string[],
    options: PerformanceFilterOptions,
  ): Promise<Map<string, FilteredSongRarity>> {
    if (songIds.length === 0) return new Map();

    const matchingShowDates = await this.getFilterMatchingShowDates(options);
    if (matchingShowDates.length === 0) return new Map();

    const { conditions, extraJoins } = SongPageComposer.buildFilterQuery([statsShowsSql("shows")], options);
    conditions.push(Prisma.sql`tracks.song_id = ANY(${songIds}::uuid[])`);

    const whereClause = Prisma.sql`WHERE ${Prisma.join(conditions, " AND ")}`;
    const extraJoinsSql = extraJoins.length > 0 ? Prisma.sql`${Prisma.join(extraJoins, "\n      ")}` : Prisma.empty;

    const rows = await this.db.$queryRaw<
      Array<{ song_id: string; show_count: string; first_date: string; last_date: string }>
    >`
      SELECT
        tracks.song_id,
        COUNT(DISTINCT tracks.show_id)::text AS show_count,
        to_char(MIN(shows.date::date), 'YYYY-MM-DD') AS first_date,
        to_char(MAX(shows.date::date), 'YYYY-MM-DD') AS last_date
      FROM tracks
      JOIN shows ON tracks.show_id = shows.id
      JOIN songs ON tracks.song_id = songs.id
      ${extraJoinsSql}
      LEFT JOIN tracks prevTracks ON tracks.show_id = prevTracks.show_id
        AND prevTracks.position = tracks.position - 1
        AND prevTracks.set = tracks.set
      ${whereClause}
      GROUP BY tracks.song_id
    `;

    const out = new Map<string, FilteredSongRarity>();
    for (const row of rows) {
      const filteredTimesPlayed = Number.parseInt(row.show_count, 10);
      const filteredShowsSinceLastPlayed = countSortedAfter(matchingShowDates, row.last_date);
      const showsOnOrAfterDebut = countSortedOnOrAfter(matchingShowDates, row.first_date);
      const filteredPercentSinceDebut = showsOnOrAfterDebut === 0 ? null : filteredTimesPlayed / showsOnOrAfterDebut;
      // Mean closed gap within the filter scope. Numerator counts only
      // matching shows strictly BETWEEN the first and last filtered plays,
      // excluding the trailing dry spell after the last play and the
      // pre-first-play stretch. Without that bracketing, an early-clustered
      // song with a long quiet tail inside the filter would have its avg
      // inflated by the tail. Requires ≥ 2 plays for a closed gap to exist.
      const filteredAverageGapShows =
        filteredTimesPlayed < 2
          ? null
          : countSortedBetween(matchingShowDates, row.first_date, row.last_date) / (filteredTimesPlayed - 1);
      out.set(row.song_id, {
        filteredShowsSinceLastPlayed,
        filteredPercentSinceDebut,
        filteredAverageGapShows,
        dateFirstFilteredPlayed: new Date(row.first_date),
        dateLastFilteredPlayed: new Date(row.last_date),
      });
    }
    return out;
  }

  /**
   * Returns sorted ISO date strings (`YYYY-MM-DD`) for the stats-eligible
   * shows that contain at least one track matching the active filters.
   * Drives the "shows between" denominator for the Filtered Gap column on
   * song detail and the filtered rarity aggregates on /songs.
   *
   * The query reuses the same JOINs as `buildSongPerformanceCounts` so the
   * filter SQL composes consistently — anything that affects which
   * performances count also affects which shows qualify here.
   */
  async getFilterMatchingShowDates(options: PerformanceFilterOptions): Promise<string[]> {
    const { conditions, extraJoins } = SongPageComposer.buildFilterQuery([statsShowsSql("shows")], options);

    const whereClause = conditions.length > 0 ? Prisma.sql`WHERE ${Prisma.join(conditions, " AND ")}` : Prisma.empty;
    const extraJoinsSql = extraJoins.length > 0 ? Prisma.sql`${Prisma.join(extraJoins, "\n      ")}` : Prisma.empty;

    const rows = await this.db.$queryRaw<Array<{ d: string }>>`
      SELECT DISTINCT to_char(shows.date::date, 'YYYY-MM-DD') AS d
      FROM tracks
      JOIN shows ON tracks.show_id = shows.id
      JOIN songs ON tracks.song_id = songs.id
      ${extraJoinsSql}
      LEFT JOIN tracks prevTracks ON tracks.show_id = prevTracks.show_id
        AND prevTracks.position = tracks.position - 1
        AND prevTracks.set = tracks.set
      ${whereClause}
      ORDER BY d
    `;
    return rows.map((row) => row.d);
  }

  /**
   * Maps each filter field to a function that returns its SQL condition
   * (WHERE clause) or join. Returns null when the filter is inactive.
   * Value-carrying filters (dates, IDs) interpolate their values into
   * parameterized SQL. Boolean filters produce static SQL fragments.
   */
  static readonly FILTER_BUILDERS: Record<
    string,
    (options: PerformanceFilterOptions) => { condition?: Prisma.Sql; join?: Prisma.Sql } | null
  > = {
    startDate: (o) =>
      o.startDate ? { condition: Prisma.sql`shows.date >= ${o.startDate.toISOString().slice(0, 10)}` } : null,
    endDate: (o) =>
      o.endDate ? { condition: Prisma.sql`shows.date <= ${o.endDate.toISOString().slice(0, 10)}` } : null,
    // Inverse of startDate/endDate: exclude the window, keep the outside. Each
    // bound is a strict comparison (the boundary dates — a drummer's first/last
    // show — are IN era), ORed and parenthesized so the OR doesn't bind loosely
    // once AND-joined into the surrounding WHERE.
    excludeRange: (o) => {
      const parts: Prisma.Sql[] = [];
      if (o.excludeRangeStart) parts.push(Prisma.sql`shows.date < ${o.excludeRangeStart.toISOString().slice(0, 10)}`);
      if (o.excludeRangeEnd) parts.push(Prisma.sql`shows.date > ${o.excludeRangeEnd.toISOString().slice(0, 10)}`);
      if (parts.length === 0) return null;
      return { condition: Prisma.sql`(${Prisma.join(parts, " OR ")})` };
    },
    kind: (o) => (o.kind ? { condition: Prisma.sql`songs.kind = ${o.kind}` } : null),
    authorId: (o) =>
      o.authorId
        ? {
            condition: Prisma.sql`EXISTS (SELECT 1 FROM song_authors sa WHERE sa.song_id = tracks.song_id AND sa.author_id = ${o.authorId}::uuid)`,
          }
        : null,
    attendedUserId: (o) =>
      o.attendedUserId
        ? {
            join: Prisma.sql`JOIN attendances ON attendances.show_id = shows.id AND attendances.user_id = ${o.attendedUserId}::uuid`,
          }
        : null,
    encore: (o) => (o.encore ? { condition: Prisma.sql`tracks.set LIKE 'E%'` } : null),
    setOpener: (o) =>
      o.setOpener
        ? {
            condition: Prisma.sql`tracks.position = (SELECT MIN(t2.position) FROM tracks t2 WHERE t2.show_id = tracks.show_id AND t2.set = tracks.set) AND tracks.set NOT LIKE 'E%'`,
          }
        : null,
    setCloser: (o) =>
      o.setCloser
        ? {
            condition: Prisma.sql`tracks.position = (SELECT MAX(t2.position) FROM tracks t2 WHERE t2.show_id = tracks.show_id AND t2.set = tracks.set) AND tracks.set NOT LIKE 'E%'`,
          }
        : null,
    segueOut: (o) => (o.segueOut ? { condition: Prisma.sql`tracks.segue IS NOT NULL AND tracks.segue != ''` } : null),
    segueIn: (o) =>
      o.segueIn ? { condition: Prisma.sql`prevTracks.segue IS NOT NULL AND prevTracks.segue != ''` } : null,
    standalone: (o) =>
      o.standalone
        ? {
            condition: Prisma.sql`(tracks.segue IS NULL OR tracks.segue = '') AND (prevTracks.segue IS NULL OR prevTracks.segue = '')`,
          }
        : null,
    // "Split" = the same song appears 2+ times in one show. A correlated count
    // over sibling tracks of the same song in the same show; > 1 means it was
    // broken into multiple performances.
    split: (o) =>
      o.split
        ? {
            condition: Prisma.sql`(SELECT COUNT(*) FROM tracks t2 WHERE t2.show_id = tracks.show_id AND t2.song_id = tracks.song_id) > 1`,
          }
        : null,
    allTimer: (o) => (o.allTimer ? { condition: Prisma.sql`tracks.all_timer = true` } : null),
    // Scope to one song by slug via a subquery so callers pass the readable
    // slug (not a resolved id). An unknown slug yields no rows.
    songSlug: (o) =>
      o.songSlug ? { condition: Prisma.sql`tracks.song_id = (SELECT id FROM songs WHERE slug = ${o.songSlug})` } : null,
    // "Jam chart" = the curated/noteworthy set, defined once in noteworthyTrackSql.
    jamChart: (o) => (o.jamChart ? { condition: noteworthyTrackSql("tracks") } : null),
    monthDay: (o) => (o.monthDay ? { condition: Prisma.sql`shows.date LIKE ${`%-${o.monthDay}`}` } : null),
    ...TRACK_FLAG_FILTER_BUILDERS,
    // "Played by musician": the track matches when the musician is in the
    // show lineup AND has no sat-out delta on this track, OR has a sit-in
    // (present=true) delta on this track.
    //
    // A JOIN to the musician's track ids rather than a per-track
    // `EXISTS ... OR EXISTS` condition. Postgres can't estimate that OR: it
    // guessed ~15k of 23k tracks for a guest who played 277, costed the plan
    // past the JIT threshold, and spent ~0.5s of a ~0.55s query compiling it.
    // The derived table is estimated from the musician's own rows, so the plan
    // starts from them and stays cheap. UNION keeps the ids unique, so the JOIN
    // can't multiply track rows.
    playedByMusicianId: (o) =>
      o.playedByMusicianId
        ? {
            join: Prisma.sql`JOIN (
              SELECT t.id AS track_id
              FROM show_musicians sm
              JOIN tracks t ON t.show_id = sm.show_id
              WHERE sm.musician_id = ${o.playedByMusicianId}::uuid
                AND NOT EXISTS (SELECT 1 FROM track_musicians tm
                        WHERE tm.track_id = t.id AND tm.musician_id = ${o.playedByMusicianId}::uuid AND tm.present = false)
              UNION
              SELECT tm.track_id
              FROM track_musicians tm
              WHERE tm.musician_id = ${o.playedByMusicianId}::uuid AND tm.present = true
            ) played_by_musician ON played_by_musician.track_id = tracks.id`,
          }
        : null,
  };

  /** Combine base conditions with active filter conditions and joins. */
  static buildFilterQuery(
    baseConditions: Prisma.Sql[],
    options?: PerformanceFilterOptions,
  ): { conditions: Prisma.Sql[]; extraJoins: Prisma.Sql[] } {
    const conditions = [...baseConditions];
    const extraJoins: Prisma.Sql[] = [];

    if (!options) return { conditions, extraJoins };

    for (const builder of Object.values(SongPageComposer.FILTER_BUILDERS)) {
      const result = builder(options);
      if (result?.condition) conditions.push(result.condition);
      if (result?.join) extraJoins.push(result.join);
    }

    return { conditions, extraJoins };
  }

  private async queryPerformances(options: {
    whereClause: Prisma.Sql;
    includeSongInfo?: boolean;
    extraJoins?: Prisma.Sql[];
  }): Promise<PerformanceDto[]> {
    const songColumns = options.includeSongInfo
      ? Prisma.sql`, songs.title as song_title, songs.slug as song_slug, songs.kind as song_kind`
      : Prisma.empty;
    const songJoin = options.includeSongInfo ? Prisma.sql`JOIN songs ON tracks.song_id = songs.id` : Prisma.empty;
    const extraJoinsSql =
      options.extraJoins && options.extraJoins.length > 0
        ? Prisma.sql`${Prisma.join(options.extraJoins, "\n      ")}`
        : Prisma.empty;

    return this.db.$queryRaw<PerformanceDto[]>`
      SELECT
        shows.id,
        shows.date,
        shows.venue_id,
        shows.slug,
        shows.day_order,
        shows.count_for_stats,
        venues.id as venue_id,
        venues.name as venue_name,
        venues.city as venue_city,
        venues.state as venue_state,
        venues.country as venue_country,
        venues.slug as venue_slug,
        tracks.id as track_id,
        tracks.song_id,
        tracks.segue,
        tracks.set,
        tracks.position,
        tracks.all_timer,
        tracks.average_rating,
        tracks.ratings_count,
        tracks.note,
        tracks.gap,
        tracks.duration,
        tracks.duration_source,
        tracks.previous_performance_show_id,
        (
          SELECT COUNT(DISTINCT encoreTracks.set)
          FROM tracks encoreTracks
          WHERE encoreTracks.show_id = tracks.show_id
            AND encoreTracks.set ~* '^E[0-9]+$'
        ) as encores_in_set,
        prevShows.slug as previous_show_slug,
        prevShows.date as previous_show_date
        ${songColumns},
        nextTracks.segue as next_track_segue,
        prevTracks.segue as prev_track_segue,
        nextSongs.id as next_song_id,
        nextSongs.title as next_song_title,
        nextSongs.slug as next_song_slug,
        prevSongs.id as prev_song_id,
        prevSongs.title as prev_song_title,
        prevSongs.slug as prev_song_slug
      FROM tracks
      ${songJoin}
      JOIN shows ON tracks.show_id = shows.id
      LEFT JOIN venues ON shows.venue_id = venues.id
      ${extraJoinsSql}
      LEFT JOIN tracks nextTracks ON tracks.show_id = nextTracks.show_id
        AND nextTracks.position = tracks.position + 1
        AND nextTracks.set = tracks.set
      LEFT JOIN songs nextSongs ON nextTracks.song_id = nextSongs.id
      LEFT JOIN tracks prevTracks ON tracks.show_id = prevTracks.show_id
        AND prevTracks.position = tracks.position - 1
        AND prevTracks.set = tracks.set
      LEFT JOIN songs prevSongs ON prevTracks.song_id = prevSongs.id
      LEFT JOIN shows prevShows ON tracks.previous_performance_show_id = prevShows.id
      WHERE ${options.whereClause}
      ORDER BY ${showOrderBySql("shows", "DESC")}, tracks.set, tracks.position
    `;
  }

  private async enrichPerformances(performances: SongPagePerformance[]): Promise<void> {
    const trackIds = performances.map((p) => p.trackId);
    const annotations = await this.db.annotation.findMany({
      where: { trackId: { in: trackIds } },
      orderBy: { createdAt: "desc" },
    });

    const annotationsByTrackId = new Map<string, Annotation[]>();
    for (const annotation of annotations) {
      const trackAnnotations = annotationsByTrackId.get(annotation.trackId) || [];
      trackAnnotations.push(annotation);
      annotationsByTrackId.set(annotation.trackId, trackAnnotations);
    }
    for (const performance of performances) {
      performance.annotations = annotationsByTrackId.get(performance.trackId) || [];
    }

    // Reuse the setlist's footnote include + mappers so the Notes column's
    // data-driven footnotes derive from identical gating (flags, recurrence
    // clauses, completion links, performer deltas) — the wording can't drift.
    const footnoteTracks = await this.db.track.findMany({
      where: { id: { in: trackIds } },
      relationLoadStrategy: "join",
      include: { ...TRACK_FOOTNOTE_INCLUDE, ...TRACK_PERFORMER_INCLUDE },
    });
    const tracksById = new Map<string, Track>();
    const deltasByTrackId = new Map<string, TrackMusicianDelta[]>();
    for (const track of footnoteTracks) {
      tracksById.set(track.id, mapTrackToDomainEntity(track));
      deltasByTrackId.set(
        track.id,
        (track.trackMusicians ?? []).map((tm) => mapTrackMusicianToDelta(tm, track.id)),
      );
    }
    attachTrackFootnoteData(performances, tracksById, deltasByTrackId);

    await this.computePerformanceTags(performances);
  }

  private async computePerformanceTags(performances: SongPagePerformance[]): Promise<void> {
    const setPositionData = await this.fetchSetPositionData(performances);
    for (const performance of performances) {
      performance.tags = computeTagsForPerformance(performance, setPositionData);
    }
  }

  /**
   * Fetches the min/max track positions for each (show, set) pair touched by the
   * given performances. Used to identify set openers and closers.
   */
  private async fetchSetPositionData(
    performances: SongPagePerformance[],
  ): Promise<Map<string, { min: number; max: number }>> {
    const setPositionData = new Map<string, { min: number; max: number }>();
    const showIds = [...new Set(performances.map((p) => p.show.id))];

    if (showIds.length === 0) {
      return setPositionData;
    }

    const setRanges = await this.db.$queryRaw<
      Array<{ show_id: string; set: string; min_position: number; max_position: number }>
    >`
      SELECT show_id, set, MIN(position) as min_position, MAX(position) as max_position
      FROM tracks
      WHERE show_id = ANY(${showIds}::uuid[])
      GROUP BY show_id, set
    `;

    for (const range of setRanges) {
      setPositionData.set(buildSetPositionKey(range.show_id, range.set), {
        min: range.min_position,
        max: range.max_position,
      });
    }

    return setPositionData;
  }

  private transformToSongPagePerformanceView(row: PerformanceDto): SongPagePerformance {
    return transformToSongPagePerformanceView(row);
  }
}

/**
 * Build the lookup key used for set-position data. The triple-pipe separator
 * is unlikely to appear in show IDs or set labels.
 */
export function buildSetPositionKey(showId: string, set: string): string {
  return `${showId}|||${set}`;
}

/**
 * True when the active filter set actually narrows which performances
 * count — i.e., would produce a meaningfully different result than the
 * all-time view. `cover` and `authorId` are intentionally excluded:
 * they pick which songs surface (on /songs) but every performance of a
 * surfacing song still counts, so they don't change per-song gap math.
 *
 * Used to gate the per-row filteredGap computation in
 * `buildSongPerformances` — skipping the work entirely when no narrowing
 * filter is active.
 */
export function isNarrowingFilter(options: PerformanceFilterOptions | undefined): boolean {
  if (!options) return false;
  if ((Object.keys(TRACK_FLAG_FILTERS) as TrackFlagFilterKey[]).some((key) => options[key])) return true;
  return Boolean(
    options.startDate ||
      options.endDate ||
      options.excludeRangeStart ||
      options.excludeRangeEnd ||
      options.attendedUserId ||
      options.encore ||
      options.setOpener ||
      options.setCloser ||
      options.segueIn ||
      options.segueOut ||
      options.standalone ||
      options.split ||
      options.jamChart ||
      options.allTimer ||
      options.monthDay ||
      options.playedByMusicianId,
  );
}

/**
 * Thrown by `buildFilteredSongPerformances` when no narrowing filter is
 * active. The cross-song performance query is unbounded without one, so the
 * composer refuses; the API layer maps this to a "needs a filter" response
 * rather than a 500.
 */
export class NeedsNarrowingFilterError extends Error {
  constructor() {
    super("A narrowing filter is required to list cross-song performances.");
    this.name = "NeedsNarrowingFilterError";
  }
}

/**
 * Mutates each performance in `performances` to set `filteredGap` against
 * the supplied `matchingShowDates` (the canonical-ordered ISO dates of
 * shows in the active filter's universe). Reuses the pure `computeTrackGaps`
 * walk used for all-time `Track.gap` — same algorithm, different denominator.
 * Within-show repeats share the gap of their show's first track.
 *
 * Called after `enrichPerformances` so the performances already have their
 * `show` and `position` fields populated.
 */
export function assignFilteredGaps(performances: SongPagePerformance[], matchingShowDates: string[]): void {
  if (performances.length === 0) return;

  const walkInput: TrackForGapWalk[] = performances.map((performance) => ({
    trackId: performance.trackId,
    showId: performance.show.id,
    showDate: performance.show.date,
    dayOrder: performance.show.dayOrder ?? null,
    // Every filtered performance participates in the filtered-universe walk.
    // The filtered set is the universe, so each row advances the "last
    // performance" cursor — no count_for_stats sub-distinction here.
    showCountForStats: true,
    set: performance.set ?? "",
    position: performance.position ?? 0,
  }));

  const sorted = sortTracksForGapWalk(walkInput);
  const results = computeTrackGaps(sorted, matchingShowDates);

  const gapByTrackId = new Map<string, number | null>();
  for (const result of results) {
    gapByTrackId.set(result.trackId, result.gap);
  }

  for (const performance of performances) {
    performance.filteredGap = gapByTrackId.get(performance.trackId) ?? null;
  }
}

/**
 * Copy the footnote-bearing fields from each mapped domain Track onto its
 * matching performance row, so the Notes column can render the same data-driven
 * footnotes the setlist shows. Pure: no DB. Tracks absent from the maps (none in
 * practice) default to empty, leaving the row footnote-free.
 */
export function attachTrackFootnoteData(
  performances: SongPagePerformance[],
  tracksById: Map<string, Track>,
  deltasByTrackId: Map<string, TrackMusicianDelta[]>,
): void {
  for (const performance of performances) {
    const track = tracksById.get(performance.trackId);
    performance.flags = track?.flags ?? [];
    performance.flagRecurrences = track?.flagRecurrences ?? [];
    performance.segueRecurrences = track?.segueRecurrences ?? [];
    performance.completes = track?.completes ?? [];
    performance.completedBy = track?.completedBy ?? [];
    performance.trackMusicianDeltas = deltasByTrackId.get(performance.trackId) ?? [];
  }
}

/**
 * Compute the performance tags (encore, opener/closer, segues, standalone,
 * inverted, dyslexic, unfinished) for a single performance. Pure function: no
 * DB, no side effects. Reads the structured `flags` populated by enrichment.
 */
export function computeTagsForPerformance(
  performance: SongPagePerformance,
  setPositionData: Map<string, { min: number; max: number }>,
): NonNullable<SongPagePerformance["tags"]> {
  const tags: NonNullable<SongPagePerformance["tags"]> = {};

  // Encore (sets that start with "E") - check this first
  const isEncore = performance.set?.startsWith("E");
  if (isEncore) {
    tags.encore = true;
  }

  // Set opener/closer (only for non-encore sets)
  if (performance.set && performance.position !== undefined && !isEncore) {
    const setRange = setPositionData.get(buildSetPositionKey(performance.show.id, performance.set));
    if (setRange) {
      tags.setOpener = performance.position === setRange.min;
      tags.setCloser = performance.position === setRange.max;
    }
  }

  // Segue in/out
  const hasSegueIn = performance.songBefore?.segue;
  const hasSegueOut = performance.segue;
  tags.segueIn = !!hasSegueIn;
  tags.segueOut = !!hasSegueOut;

  // Standalone (no segue in or out)
  tags.standalone = !hasSegueIn && !hasSegueOut;

  // Inverted/Dyslexic/Unfinished from structured track flags.
  const flags = performance.flags ?? [];
  tags.inverted = flags.includes("INVERTED");
  tags.dyslexic = flags.includes("DYSLEXIC");
  tags.unfinished = flags.includes("UNFINISHED");

  return tags;
}

/**
 * Map a raw DB DTO row to a SongPagePerformance view. Pure function.
 */
export function transformToSongPagePerformanceView(row: PerformanceDto): SongPagePerformance {
  return {
    trackId: row.track_id,
    show: {
      id: row.id,
      slug: row.slug,
      date: row.date,
      venueId: row.venue_id,
      dayOrder: row.day_order,
      countForStats: row.count_for_stats,
    },
    venue:
      row.venue_id && row.venue_slug && row.venue_name
        ? {
            id: row.venue_id,
            slug: row.venue_slug,
            name: row.venue_name,
            city: row.venue_city || "",
            state: row.venue_state,
            country: row.venue_country || "",
          }
        : undefined,
    songBefore:
      row.prev_song_id && row.prev_song_slug && row.prev_song_title
        ? {
            id: row.prev_song_id,
            songId: row.prev_song_id,
            segue: row.prev_track_segue,
            songSlug: row.prev_song_slug,
            songTitle: row.prev_song_title,
          }
        : undefined,
    songAfter:
      row.next_song_id && row.next_song_slug && row.next_song_title
        ? {
            id: row.next_song_id,
            songId: row.next_song_id,
            segue: row.next_track_segue,
            songSlug: row.next_song_slug,
            songTitle: row.next_song_title,
          }
        : undefined,
    rating: row.average_rating || undefined,
    ratingsCount: row.ratings_count || undefined,
    notes: row.note || undefined,
    allTimer: row.all_timer,
    segue: row.segue,
    set: row.set,
    position: row.position,
    kind: narrowSongKind(row.song_kind),
    duration: row.duration ?? null,
    durationSource: row.duration_source ?? null,
    gap: row.gap,
    encoresInSet: Number(row.encores_in_set),
    previousPerformanceShowId: row.previous_performance_show_id,
    previousShow:
      row.previous_show_slug && row.previous_show_date
        ? { slug: row.previous_show_slug, date: row.previous_show_date }
        : undefined,
  };
}

/**
 * Compute the catalogue-relative rarity numbers shown on the song detail
 * page. Pure function — no DB, no side effects. Year-bucket granularity
 * matches the per-year show-count cache (`stats:shows-by-year`); the
 * debut year is counted on the "since" side, so Before + Since always
 * equals totalShows.
 */
export function computeRarityStats(
  song: { dateFirstPlayed: Date | null; timesPlayed: number },
  showsByYear: Record<number, number>,
): {
  totalShows: number;
  showsBeforeDebut: number | null;
  showsSinceDebut: number | null;
  percentOfAllShows: number | null;
  percentSinceDebut: number | null;
} {
  const totalShows = Object.values(showsByYear).reduce((sum, count) => sum + count, 0);
  const percentOfAllShows = totalShows === 0 ? null : song.timesPlayed / totalShows;

  if (!song.dateFirstPlayed) {
    return {
      totalShows,
      showsBeforeDebut: null,
      showsSinceDebut: null,
      percentOfAllShows,
      percentSinceDebut: null,
    };
  }

  const debutYear = song.dateFirstPlayed.getUTCFullYear();
  const showsSinceDebut = Object.entries(showsByYear)
    .filter(([year]) => Number(year) >= debutYear)
    .reduce((sum, [, count]) => sum + count, 0);
  const showsBeforeDebut = totalShows - showsSinceDebut;
  const percentSinceDebut = showsSinceDebut === 0 ? null : song.timesPlayed / showsSinceDebut;

  return {
    totalShows,
    showsBeforeDebut,
    showsSinceDebut,
    percentOfAllShows,
    percentSinceDebut,
  };
}

export type PerformanceDto = {
  // Show fields
  id: string;
  date: string;
  venue_id: string;
  slug: string;
  day_order: number | null;
  count_for_stats: boolean;

  // Venue fields
  venue_name: string | null;
  venue_city: string | null;
  venue_state: string | null;
  venue_slug: string | null;
  venue_country: string | null;

  // Track fields
  track_id: string;
  song_id: string;
  segue: string | null;
  set: string;
  position: number;
  all_timer: boolean;
  average_rating: number;
  ratings_count: number;
  note: string | null;
  gap: number | null;
  duration: number | null;
  duration_source: string | null;
  previous_performance_show_id: string | null;
  // Distinct encore count for this track's show, so cross-show tables can
  // collapse "E1" → "E" when the show had a single encore.
  encores_in_set: bigint | number;
  previous_show_slug: string | null;
  previous_show_date: string | null;

  // Next/Prev track fields
  next_track_segue: string | null;
  prev_track_segue: string | null;

  // Next/Prev song fields
  next_song_id: string | null;
  next_song_title: string | null;
  next_song_slug: string | null;
  prev_song_id: string | null;
  prev_song_title: string | null;
  prev_song_slug: string | null;

  // Song fields (present when songs table is joined)
  song_kind?: string | null;
};

type AllTimerPerformanceDto = PerformanceDto & {
  song_title: string;
  song_slug: string;
  song_kind: string | null;
};
