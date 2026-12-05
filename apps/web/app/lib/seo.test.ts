import type { Setlist, Song, TourDate, Venue } from "@bip/domain";
import { describe, expect, it } from "vitest";
import {
  getOnThisDayMeta,
  getShowMeta,
  getShowStructuredData,
  getShowsMeta,
  getSongMeta,
  getSongsMeta,
  getTourDatesMeta,
  getTourDatesStructuredData,
  getVenueMeta,
} from "./seo";

/**
 * Link tags must use React Router's `{ tagName: "link", ... }` descriptor. The
 * Remix v2 shape `{ link: { rel, href } }` still *typechecks*, because the
 * `MetaDescriptor` union ends in an index-signature catch-all, but React Router
 * skips descriptors it does not recognize and renders nothing at all. Every
 * canonical tag in this app was once silently absent from production for exactly
 * that reason. Canonicals now come from the root (see `lib/canonical.ts`).
 */
describe("meta descriptors", () => {
  it("uses no Remix-style link descriptors", () => {
    for (const meta of [getShowsMeta(1998), getSongsMeta()]) {
      expect(meta.some((m) => "link" in m)).toBe(false);
    }
  });
});

/**
 * Page titles/descriptions are built from the venue location. International
 * venues store a null state, which used to render as the literal "null" in the
 * tab title ("Reykjavik, null"). These pin that the country fills in instead.
 */
function titleContent(meta: Array<Record<string, unknown>>): string {
  const tag = meta.find((m) => m.title !== undefined);
  return String(tag?.title ?? "");
}

function descriptionContent(meta: Array<Record<string, unknown>>): string {
  const tag = meta.find((m) => m.name === "description");
  return String(tag?.content ?? "");
}

const harpa = {
  id: "v1",
  name: "Harpa Concert Hall",
  slug: "harpa-concert-hall",
  city: "Reykjavik",
  state: null,
  country: "Iceland",
  createdAt: new Date(),
  updatedAt: new Date(),
  timesPlayed: 1,
} as unknown as Venue;

describe("getVenueMeta", () => {
  it("uses the country when the venue has no state (no 'null' in the title)", () => {
    const title = titleContent(getVenueMeta(harpa));
    expect(title).toContain("Reykjavik, Iceland");
    expect(title).not.toContain("null");
  });
});

describe("getShowMeta", () => {
  it("uses the country when the show's venue has no state", () => {
    const setlist = {
      show: { slug: "2023-05-22-harpa", date: "2023-05-22" },
      venue: harpa,
      sets: [],
    } as unknown as Setlist;
    const title = titleContent(getShowMeta(setlist));
    expect(title).toContain("Reykjavik, Iceland");
    expect(title).not.toContain("null");
  });
});

function song(overrides: Partial<Song>): Song {
  return {
    id: "s1",
    title: "Caves of the East x Something About Us",
    slug: "caves-of-the-east-x-something-about-us",
    timesPlayed: 1,
    ...overrides,
  } as unknown as Song;
}

/**
 * The by-line names whoever actually wrote the song. Attributing every song to
 * the band put "Dancing Queen by The Disco Biscuits" in the tab title and the
 * search snippet for covers and mashups alike.
 */
describe("getSongMeta", () => {
  it("credits the song's authors rather than the band", () => {
    const meta = getSongMeta(song({ authorName: "Marc Brownstein, Daft Punk" }));
    expect(titleContent(meta)).toContain("by Marc Brownstein, Daft Punk");
    expect(descriptionContent(meta)).toContain("by Marc Brownstein, Daft Punk");
  });

  it.each([
    ["null", null],
    ["undefined", undefined],
    ["empty", ""],
  ])("falls back to the band when a song's authorName is %s", (_label, authorName) => {
    const title = titleContent(getSongMeta(song({ title: "Simulations", authorName })));
    expect(title).toContain("Simulations by The Disco Biscuits");
  });
});

function tourDate(overrides: Partial<TourDate> = {}): TourDate {
  return {
    venueName: "Ogden Theatre",
    formattedStartDate: "Jan 7, 2027",
    formattedEndDate: "Jan 7, 2027",
    date: "2027-01-08T02:00:00Z",
    startDateLocal: "2027-01-07",
    endDateLocal: "2027-01-07",
    details: "",
    address: "Denver, CO",
    ticketUrl: "https://link.seated.com/abc",
    isSoldOut: false,
    ...overrides,
  };
}

/**
 * "disco biscuits tour" brings this page thousands of impressions, so its snippet
 * has to say which years and which show is next rather than a generic line.
 */
describe("getTourDatesMeta", () => {
  it("names the span of years and the next show", () => {
    const meta = getTourDatesMeta([
      tourDate({
        formattedStartDate: "Dec 12, 2026",
        startDateLocal: "2026-12-12",
        venueName: "Ardmore Music Hall",
        address: "Ardmore, PA",
      }),
      tourDate(),
    ]);
    expect(titleContent(meta)).toBe("The Disco Biscuits Tour Dates 2026–2027 | Biscuits Internet Project");
    expect(descriptionContent(meta)).toContain(
      "Next show: Dec 12, 2026 at Ardmore Music Hall, Ardmore, PA. 2 dates announced.",
    );
  });

  it("names a single year once", () => {
    expect(titleContent(getTourDatesMeta([tourDate()]))).toBe(
      "The Disco Biscuits Tour Dates 2027 | Biscuits Internet Project",
    );
  });

  it("still describes the page when nothing is announced", () => {
    const meta = getTourDatesMeta([]);
    expect(titleContent(meta)).toBe("The Disco Biscuits Tour Dates | Biscuits Internet Project");
    expect(descriptionContent(meta)).toContain("No new dates are announced");
  });
});

describe("getTourDatesStructuredData", () => {
  const events = (dates: TourDate[]) => JSON.parse(getTourDatesStructuredData(dates)) as Array<Record<string, unknown>>;

  it("lists each date as an event with its ticket link", () => {
    const [event] = events([tourDate()]);
    expect(event["@type"]).toBe("MusicEvent");
    // The venue's date, not the next day in UTC.
    expect(event.startDate).toBe("2027-01-07");
    expect(event.endDate).toBe("2027-01-07");
    expect(event.location).toEqual({ "@type": "Place", name: "Ogden Theatre", address: "Denver, CO" });
    expect(event.offers).toEqual({
      "@type": "Offer",
      url: "https://link.seated.com/abc",
      availability: "https://schema.org/InStock",
    });
  });

  it("marks a sold-out date sold out", () => {
    const [event] = events([tourDate({ isSoldOut: true })]);
    expect((event.offers as { availability: string }).availability).toBe("https://schema.org/SoldOut");
  });
});

describe("getShowStructuredData", () => {
  const event = () =>
    JSON.parse(
      getShowStructuredData({
        show: { slug: "2023-05-22-harpa", date: "2023-05-22" },
        venue: harpa,
        sets: [],
      } as unknown as Setlist),
    ) as Record<string, unknown>;

  // Past shows used to carry an invented sold-out $0 ticket. Tickets for a past
  // show can't be bought, so there's no offer at all.
  it("makes up no ticket offer for a past show", () => {
    expect(event().offers).toBeUndefined();
  });

  it("carries the event fields Search Console asked for", () => {
    expect(event()).toMatchObject({
      endDate: "2023-05-22",
      eventStatus: "https://schema.org/EventScheduled",
      organizer: { "@type": "MusicGroup", name: "The Disco Biscuits" },
    });
    expect(event().image).toEqual(expect.stringMatching(/^https:\/\//));
  });
});

describe("getOnThisDayMeta", () => {
  const robots = (meta: Array<Record<string, unknown>>) => meta.find((m) => m.name === "robots")?.content;

  it("leads with how many shows were played that day and when", () => {
    const meta = getOnThisDayMeta({
      displayLabel: "November 25",
      showYears: [2023, 1997, 2010],
      listedShowCount: 3,
      jamChartCount: 2,
    });
    expect(descriptionContent(meta)).toBe(
      "The Disco Biscuits have played 3 shows on November 25 from 1997 to 2023, with full setlists. Plus 2 jam-chart performances from this date.",
    );
    expect(robots(meta)).toBeUndefined();
  });

  it("names a lone year without a range", () => {
    const meta = getOnThisDayMeta({ displayLabel: "March 4", showYears: [2001], listedShowCount: 1, jamChartCount: 0 });
    expect(descriptionContent(meta)).toBe(
      "The Disco Biscuits have played 1 show on March 4 in 2001, with full setlists.",
    );
  });

  // An empty date is thin content; keep it out of the index but let crawlers follow its links.
  it("marks a date with nothing on it noindex", () => {
    const meta = getOnThisDayMeta({ displayLabel: "February 29", showYears: [], listedShowCount: 0, jamChartCount: 0 });
    expect(robots(meta)).toBe("noindex,follow");
  });

  // A soundcheck isn't a stat, so it isn't counted, but the page still lists it.
  it("keeps a date indexable when it lists only shows that don't count for stats", () => {
    const meta = getOnThisDayMeta({ displayLabel: "June 1", showYears: [], listedShowCount: 1, jamChartCount: 0 });
    expect(robots(meta)).toBeUndefined();
  });
});
