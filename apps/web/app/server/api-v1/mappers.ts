import type {
  ApiPerformance,
  ApiShow,
  ApiSong,
  ApiTrack,
  ApiVenue,
  SearchResult,
  SearchResultItem,
  Setlist,
  Show,
  ShowSummary,
  Song,
  SongPagePerformance,
  SongSummary,
  TrackLight,
  Venue,
  VenueMinimal,
  VenueSummary,
} from "@bip/domain";
import { isNoteworthy } from "~/components/track/noteworthy-marker";

/**
 * Service results → the public API's shapes. Every v1 response goes through one
 * of these, so nothing reaches a client that a schema in @bip/domain/api-v1
 * doesn't name: no song text, nothing about users.
 */

function isoDate(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  return typeof value === "string" ? value.slice(0, 10) : value.toISOString().slice(0, 10);
}

/** DYSLEXIC → dyslexic, ENDING_ONLY → endingOnly. */
function camelFlag(flag: string): string {
  return flag.toLowerCase().replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase());
}

export function toVenueSummary(venue: Venue | VenueMinimal): VenueSummary {
  return { slug: venue.slug, name: venue.name, city: venue.city, state: venue.state ?? null, country: venue.country };
}

export type VenueStats = { showCount: number; firstDate: string | null; lastDate: string | null };

export function toApiVenue(venue: Venue | VenueMinimal, stats: VenueStats | undefined): ApiVenue {
  return {
    ...toVenueSummary(venue),
    showCount: stats?.showCount ?? 0,
    firstShowDate: stats?.firstDate ?? null,
    lastShowDate: stats?.lastDate ?? null,
  };
}

export function toShowSummary(show: Show): ShowSummary {
  return {
    slug: show.slug,
    date: show.date,
    dayOrder: show.dayOrder ?? null,
    venue: show.venue ? toVenueSummary(show.venue) : null,
    countForStats: show.countForStats,
    rating: show.ratingsCount > 0 ? (show.averageRating ?? null) : null,
    ratingsCount: show.ratingsCount,
    updatedAt: (show.contentUpdatedAt ?? show.updatedAt).toISOString(),
  };
}

function toApiTrack(track: TrackLight, footnotes: string[]): ApiTrack {
  return {
    position: track.position,
    song: { slug: track.song?.slug ?? "", title: track.song?.title ?? "" },
    segue: track.segue || null,
    note: track.note?.trim() || null,
    footnotes,
    flags: (track.flags ?? []).map(camelFlag),
    allTimer: !!track.allTimer,
    jamChart: isNoteworthy(track),
    duration: track.duration ?? null,
  };
}

export function toApiShow(setlist: Setlist): ApiShow {
  const footnotesByTrack = new Map<string, string[]>();
  for (const annotation of setlist.annotations) {
    const text = annotation.desc?.trim();
    if (!text) continue;
    footnotesByTrack.set(annotation.trackId, [...(footnotesByTrack.get(annotation.trackId) ?? []), text]);
  }

  return {
    ...toShowSummary({ ...setlist.show, venue: setlist.venue }),
    notes: setlist.show.notes?.trim() || null,
    sets: setlist.sets.map((set) => ({
      label: set.label,
      tracks: set.tracks.map((track) => toApiTrack(track, footnotesByTrack.get(track.id) ?? [])),
    })),
  };
}

export function toSongSummary(song: Song): SongSummary {
  return {
    slug: song.slug,
    title: song.title,
    kind: song.kind ?? null,
    authors: (song.authors ?? []).map((author) => ({ slug: author.slug, name: author.name })),
    timesPlayed: song.timesPlayed,
    debutDate: isoDate(song.dateFirstPlayed),
    lastPlayedDate: isoDate(song.dateLastPlayed),
    showsSinceLastPlayed: song.showsSinceLastPlayed ?? null,
    guitarTabsUrl: song.guitarTabsUrl ?? null,
  };
}

type StoredGap = { date?: unknown; previous?: unknown };

export function toApiSong(song: Song): ApiSong {
  const yearlyPlays: Record<string, number> = {};
  for (const [year, count] of Object.entries(song.yearlyPlayData ?? {})) {
    if (typeof count === "number") yearlyPlays[year] = count;
  }

  // Stored as { "<gap in shows>": { date, previous, delta_days } }.
  const longestGaps = Object.entries((song.longestGapsData ?? {}) as Record<string, StoredGap>)
    .filter(([shows, gap]) => /^\d+$/.test(shows) && typeof gap?.date === "string" && typeof gap?.previous === "string")
    .map(([shows, gap]) => ({ shows: Number(shows), date: gap.date as string, previousDate: gap.previous as string }))
    .sort((a, b) => b.shows - a.shows);

  return {
    ...toSongSummary(song),
    yearlyPlays,
    longestGaps,
    averageGapShows: song.averageGapShows ?? null,
    medianGapShows: song.medianGapShows ?? null,
  };
}

export function toPerformance(performance: SongPagePerformance): ApiPerformance {
  const ref = (track: SongPagePerformance["songBefore"]) =>
    track ? { slug: track.songSlug, title: track.songTitle } : null;
  return {
    show: { slug: performance.show.slug, date: performance.show.date },
    venue: performance.venue ? toVenueSummary(performance.venue) : null,
    set: performance.set ?? null,
    position: performance.position ?? null,
    segueIn: !!performance.songBefore?.segue,
    segueOut: !!performance.segue,
    songBefore: ref(performance.songBefore),
    songAfter: ref(performance.songAfter),
    flags: (performance.flags ?? []).map(camelFlag),
    allTimer: !!performance.allTimer,
    gap: performance.gap ?? null,
  };
}

const EXPOSED_SEARCH_TYPES = new Set(["show", "song", "venue"]);

export function toSearchResult(result: SearchResult): SearchResultItem | null {
  if (!EXPOSED_SEARCH_TYPES.has(result.entityType)) return null;
  return {
    type: result.entityType as SearchResultItem["type"],
    slug: result.entitySlug,
    title: result.displayText,
    date: result.date ? result.date.slice(0, 10) : null,
  };
}
