import type { SearchResult, Setlist, Show, Song, SongPagePerformance, Venue } from "@bip/domain";
import {
  apiShowSchema,
  apiSongSchema,
  apiVenueSchema,
  performanceSchema,
  searchResultSchema,
  showSummarySchema,
  songSummarySchema,
} from "@bip/domain";
import { describe, expect, test } from "vitest";
import {
  toApiShow,
  toApiSong,
  toApiVenue,
  toPerformance,
  toSearchResult,
  toShowSummary,
  toSongSummary,
} from "./mappers";

const venue = {
  id: "00000000-0000-0000-0000-000000000001",
  name: "The Trocadero",
  slug: "the-trocadero",
  city: "Philadelphia",
  state: "PA",
  country: "USA",
  street: "1003 Arch St",
} as unknown as Venue;

const show = {
  id: "00000000-0000-0000-0000-0000000000a1",
  slug: "2000-08-18",
  date: "2000-08-18",
  dayOrder: null,
  countForStats: true,
  averageRating: 4.2,
  ratingsCount: 12,
  notes: "Show note",
  updatedAt: new Date("2026-01-01T00:00:00Z"),
  contentUpdatedAt: new Date("2026-02-02T12:00:00Z"),
  venue,
} as unknown as Show;

const track = (id: string, position: number, set: string, extra: Record<string, unknown> = {}) => ({
  id,
  set,
  position,
  segue: null,
  note: null,
  allTimer: false,
  flags: [],
  song: { id: `song-${id}`, slug: `song-${id}`, title: `Song ${id}` },
  ...extra,
});

describe("toApiSong", () => {
  const song = {
    slug: "basis-for-a-day",
    title: "Basis for a Day",
    kind: "original",
    authors: [{ id: "a", name: "Jon Gutwillig", slug: "jon-gutwillig" }],
    timesPlayed: 400,
    dateFirstPlayed: new Date("1995-06-01T00:00:00Z"),
    dateLastPlayed: new Date("2026-04-01T00:00:00Z"),
    showsSinceLastPlayed: 3,
    guitarTabsUrl: "https://example.com/tabs",
    lyrics: "words",
    tabs: "e|---",
    notes: "contributor prose",
    history: "more prose",
    featuredLyric: "a line",
    yearlyPlayData: { "1995": 3, "1996": 14 },
    longestGapsData: {
      "180": { date: "2004-12-29", previous: "2004-07-10", delta_days: 172 },
      "262": { date: "2012-07-12", previous: "2012-01-28", delta_days: 166 },
    },
    averageGapShows: 4.5,
    medianGapShows: 3,
  } as unknown as Song;

  test("never exposes song text, but keeps the tabs link", () => {
    const out = toApiSong(song) as Record<string, unknown>;
    for (const key of ["lyrics", "tabs", "notes", "history", "featuredLyric"]) expect(out).not.toHaveProperty(key);
    expect(out.guitarTabsUrl).toBe("https://example.com/tabs");
  });

  test("turns stored gap data into a list, longest first", () => {
    expect(toApiSong(song).longestGaps).toEqual([
      { shows: 262, date: "2012-07-12", previousDate: "2012-01-28" },
      { shows: 180, date: "2004-12-29", previousDate: "2004-07-10" },
    ]);
  });

  test("matches the public schemas", () => {
    expect(() => apiSongSchema.parse(toApiSong(song))).not.toThrow();
    expect(() => songSummarySchema.parse(toSongSummary(song))).not.toThrow();
    expect(toSongSummary(song)).toMatchObject({ debutDate: "1995-06-01", lastPlayedDate: "2026-04-01" });
  });
});

describe("toShowSummary", () => {
  test("nulls the rating when nobody has rated the show", () => {
    expect(toShowSummary({ ...show, ratingsCount: 0 }).rating).toBeNull();
  });

  test("reports the content timestamp, not the row's", () => {
    expect(toShowSummary(show).updatedAt).toBe("2026-02-02T12:00:00.000Z");
  });

  test("drops venue fields outside the summary and matches the schema", () => {
    const out = toShowSummary(show);
    expect(out.venue).toEqual({
      slug: "the-trocadero",
      name: "The Trocadero",
      city: "Philadelphia",
      state: "PA",
      country: "USA",
    });
    expect(() => showSummarySchema.parse(out)).not.toThrow();
  });
});

describe("toApiShow", () => {
  const setlist = {
    show,
    venue,
    sets: [
      {
        label: "Set 1",
        sort: 1,
        tracks: [track("t1", 1, "S1", { segue: ">", duration: 754 }), track("t2", 2, "S1", { flags: ["ENDING_ONLY"] })],
      },
      { label: "Encore", sort: 3, tracks: [track("t3", 1, "E1", { allTimer: true })] },
    ],
    annotations: [
      { id: "n1", trackId: "t2", desc: "With a Shem Rah Boo tease" },
      { id: "n2", trackId: "t2", desc: null },
    ],
  } as unknown as Setlist;

  test("puts each footnote on its own track and keeps set order", () => {
    const out = toApiShow(setlist);
    expect(out.sets.map((s) => s.label)).toEqual(["Set 1", "Encore"]);
    expect(out.sets[0].tracks.map((t) => t.footnotes)).toEqual([[], ["With a Shem Rah Boo tease"]]);
    expect(out.sets[0].tracks[0].segue).toBe(">");
  });

  test("names flags in camelCase and marks all-timers as jam chart entries", () => {
    const out = toApiShow(setlist);
    expect(out.sets[0].tracks[1].flags).toEqual(["endingOnly"]);
    expect(out.sets[1].tracks[0]).toMatchObject({ allTimer: true, jamChart: true });
    expect(out.sets[0].tracks[0].jamChart).toBe(false);
  });

  test("carries each track's duration in seconds, null when unknown", () => {
    const out = toApiShow(setlist);
    expect(out.sets[0].tracks.map((t) => t.duration)).toEqual([754, null]);
  });

  test("matches the schema", () => {
    expect(() => apiShowSchema.parse(toApiShow(setlist))).not.toThrow();
  });
});

describe("toApiVenue", () => {
  test("adds the stats aggregates and matches the schema", () => {
    const out = toApiVenue(venue, { showCount: 7, firstDate: "1999-01-01", lastDate: "2004-04-04" });
    expect(out).toMatchObject({ showCount: 7, firstShowDate: "1999-01-01", lastShowDate: "2004-04-04" });
    expect(out).not.toHaveProperty("street");
    expect(() => apiVenueSchema.parse(out)).not.toThrow();
  });

  test("a venue with no counted shows reports zero", () => {
    expect(toApiVenue(venue, undefined)).toMatchObject({ showCount: 0, firstShowDate: null, lastShowDate: null });
  });
});

describe("toPerformance", () => {
  const performance = {
    trackId: "t1",
    show: { slug: "2000-08-18", date: "2000-08-18" },
    venue,
    songBefore: { songSlug: "above-the-waves", songTitle: "Above the Waves", segue: ">" },
    songAfter: undefined,
    segue: null,
    set: "S2",
    position: 3,
    allTimer: true,
    flags: ["DYSLEXIC"],
    gap: 4,
  } as unknown as SongPagePerformance;

  test("derives segue in from the previous track and segue out from this one", () => {
    expect(toPerformance(performance)).toMatchObject({
      segueIn: true,
      segueOut: false,
      songBefore: { slug: "above-the-waves", title: "Above the Waves" },
      songAfter: null,
      flags: ["dyslexic"],
    });
  });

  test("matches the schema", () => {
    expect(() => performanceSchema.parse(toPerformance(performance))).not.toThrow();
  });
});

describe("toSearchResult", () => {
  const base = { id: "x", entityId: "y", score: 1, url: "/", displayText: "Text" };

  test("maps shows, songs and venues", () => {
    const out = toSearchResult({
      ...base,
      entityType: "show",
      entitySlug: "2000-08-18",
      date: "2000-08-18",
    } as SearchResult);
    expect(out).toEqual({ type: "show", slug: "2000-08-18", title: "Text", date: "2000-08-18" });
    expect(() => searchResultSchema.parse(out)).not.toThrow();
  });

  test("drops result types the API doesn't expose", () => {
    expect(toSearchResult({ ...base, entityType: "track", entitySlug: "t" } as SearchResult)).toBeNull();
  });
});
