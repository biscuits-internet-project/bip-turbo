import type { LoaderFunctionArgs } from "react-router-dom";
import { beforeEach, describe, expect, test, vi } from "vitest";

const consumeRateLimit = vi.fn().mockResolvedValue({ limit: 30, remaining: 29, resetSeconds: 10 });
vi.mock("~/server/api-caller", () => ({
  authenticateApiCaller: vi.fn().mockResolvedValue({ kind: "apiKey", userId: "u1" }),
  apiCallerIdentity: () => "user:u1",
  raisedLimit: () => undefined,
}));
vi.mock("~/server/rate-limit", () => ({ consumeRateLimit, rateLimitHeaders: () => ({}) }));
vi.mock("~/lib/logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

const venuesFindMany = vi.fn();
const venuesFindBySlug = vi.fn();
const getShowAggregates = vi.fn();
const showListingList = vi.fn();
const search = vi.fn();
const searchSegues = vi.fn();
const getOrSet = vi.fn((_key: string, fetcher: () => Promise<unknown>) => fetcher());
vi.mock("~/server/services", () => ({
  services: {
    venues: { findMany: venuesFindMany, findBySlug: venuesFindBySlug, getShowAggregates },
    showListing: { list: showListingList },
    postgresSearch: { search, searchSegues },
    cache: { getOrSet },
  },
}));

const { loader: venuesLoader } = await import("./venues");
const { loader: venueLoader } = await import("./venues.$slug");
const { loader: searchLoader } = await import("./search");
const { loader: seguesLoader } = await import("./segues");

const trocadero = {
  id: "v1",
  slug: "the-trocadero",
  name: "The Trocadero",
  city: "Philadelphia",
  state: "PA",
  country: "USA",
};
const fillmore = {
  id: "v2",
  slug: "the-fillmore",
  name: "The Fillmore",
  city: "San Francisco",
  state: "CA",
  country: "USA",
};

async function get(loader: typeof venuesLoader, path: string, params: Record<string, string> = {}) {
  const args = {
    request: new Request(`https://discobiscuits.net/api/v1${path}`, { headers: { Authorization: "Bearer x" } }),
    params,
    context: {},
  } as unknown as LoaderFunctionArgs;
  const response = (await loader(args)) as Response;
  return { status: response.status, body: await response.json() };
}

beforeEach(() => {
  vi.clearAllMocks();
  venuesFindMany.mockResolvedValue([trocadero, fillmore]);
  getShowAggregates.mockResolvedValue([
    {
      venueId: "v1",
      showCount: 9,
      statsShowCount: 7,
      firstDate: "1998-01-01",
      lastDate: "2005-05-05",
      statsFirstDate: "1999-01-01",
      statsLastDate: "2004-04-04",
    },
    {
      venueId: "v2",
      showCount: 1,
      statsShowCount: 0,
      firstDate: "2001-01-01",
      lastDate: "2001-01-01",
      statsFirstDate: null,
      statsLastDate: null,
    },
  ]);
});

describe("GET /api/v1/venues", () => {
  test("reports stats-only counts and first/last dates", async () => {
    const { body } = await get(venuesLoader, "/venues");
    const troc = body.data.find((v: { slug: string }) => v.slug === "the-trocadero");
    expect(troc).toMatchObject({ showCount: 7, firstShowDate: "1999-01-01", lastShowDate: "2004-04-04" });
    const fillmore = body.data.find((v: { slug: string }) => v.slug === "the-fillmore");
    expect(fillmore).toMatchObject({ showCount: 0, firstShowDate: null, lastShowDate: null });
  });

  test("filters by state and by a name or city search", async () => {
    expect((await get(venuesLoader, "/venues?state=PA")).body.data.map((v: { slug: string }) => v.slug)).toEqual([
      "the-trocadero",
    ]);
    expect((await get(venuesLoader, "/venues?q=san fran")).body.data.map((v: { slug: string }) => v.slug)).toEqual([
      "the-fillmore",
    ]);
  });
});

describe("GET /api/v1/venues/:slug", () => {
  test("returns the venue with a page of its shows", async () => {
    venuesFindBySlug.mockResolvedValue(trocadero);
    showListingList.mockResolvedValue({ shows: [], hasMore: false });
    const { status, body } = await get(venueLoader, "/venues/the-trocadero?limit=10", { slug: "the-trocadero" });
    expect(status).toBe(200);
    expect(body.data.venue).toMatchObject({ slug: "the-trocadero", showCount: 7, firstShowDate: "1999-01-01" });
    // The whole-table venue aggregate is read through the cache, not recomputed per request.
    expect(getOrSet).toHaveBeenCalledWith(expect.stringMatching(/^api-v1:venue-stats:/), expect.any(Function), {
      ttl: 600,
    });
    expect(body.data.shows).toEqual([]);
    expect(showListingList).toHaveBeenCalledWith(
      expect.objectContaining({ venueSlug: "the-trocadero", statsOnly: false, offset: 0, limit: 10 }),
    );
  });

  test("an unknown venue is a 404", async () => {
    venuesFindBySlug.mockResolvedValue(null);
    expect((await get(venueLoader, "/venues/nope", { slug: "nope" })).status).toBe(404);
  });
});

describe("GET /api/v1/search", () => {
  test("searches without logging, on the search budget", async () => {
    search.mockResolvedValue({
      results: [
        { entityType: "song", entitySlug: "basis-for-a-day", displayText: "Basis for a Day" },
        { entityType: "track", entitySlug: "t", displayText: "a track" },
      ],
    });
    const { status, body } = await get(searchLoader, "/search?q=basis");
    expect(status).toBe(200);
    expect(search).toHaveBeenCalledWith("basis", { limit: 100, log: false });
    expect(consumeRateLimit).toHaveBeenCalledWith(expect.any(Request), "search", "user:u1", undefined);
    expect(body.data).toEqual([{ type: "song", slug: "basis-for-a-day", title: "Basis for a Day", date: null }]);
  });
});

describe("GET /api/v1/search limit", () => {
  // Track hits aren't exposed, so asking the search for exactly `limit` results
  // came back short whenever tracks ranked high. Fetch the most it gives, then trim.
  test("fills the page from exposed types and trims to limit", async () => {
    const hit = (entityType: string, slug: string) => ({ entityType, entitySlug: slug, displayText: slug });
    search.mockResolvedValue({
      results: [hit("track", "t1"), hit("song", "s1"), hit("track", "t2"), hit("venue", "v1"), hit("show", "x1")],
    });
    const { body } = await get(searchLoader, "/search?q=basis&limit=2");
    expect(search).toHaveBeenCalledWith("basis", { limit: 100, log: false });
    expect(body.data.map((r: { slug: string }) => r.slug)).toEqual(["s1", "v1"]);
  });
});

describe("GET /api/v1/segues", () => {
  test("requires a sequence", async () => {
    expect((await get(seguesLoader, "/segues")).status).toBe(400);
  });

  test("returns the shows where the sequence was played", async () => {
    searchSegues.mockResolvedValue([
      {
        entityType: "show",
        entitySlug: "2001-12-31",
        url: "/shows/2001-12-31",
        date: "2001-12-31",
        venueName: "Venue",
      },
    ]);
    const { body } = await get(seguesLoader, "/segues?sequence=Basis > Helicopters");
    expect(searchSegues).toHaveBeenCalledWith("Basis > Helicopters", { limit: 50, log: false });
    expect(search).not.toHaveBeenCalled();
    expect(body.data).toEqual([{ show: { slug: "2001-12-31", date: "2001-12-31" }, venueName: "Venue", set: null }]);
  });

  test("a venue slug filters the matches by that venue's id", async () => {
    venuesFindBySlug.mockResolvedValue(fillmore);
    searchSegues.mockResolvedValue([]);
    await get(seguesLoader, "/segues?sequence=Basis > Helicopters&venue=the-fillmore");
    expect(searchSegues).toHaveBeenCalledWith("Basis > Helicopters", { limit: 50, log: false, venueId: "v2" });
  });

  test("an unknown venue is a 400, not an unfiltered result", async () => {
    venuesFindBySlug.mockResolvedValue(null);
    const { status, body } = await get(seguesLoader, "/segues?sequence=Basis > Helicopters&venue=nowhere");
    expect(status).toBe(400);
    expect(body.error.message).toContain("nowhere");
    expect(searchSegues).not.toHaveBeenCalled();
  });

  test("songs the catalog doesn't know are a 400, not show-search hits", async () => {
    searchSegues.mockResolvedValue(null);
    const { status, body } = await get(seguesLoader, "/segues?sequence=Basis > Notarealsong");
    expect(status).toBe(400);
    expect(body.error.message).toMatch(/two songs/);
  });

  test("a single song isn't a segue", async () => {
    const { status } = await get(seguesLoader, "/segues?sequence=Basis");
    expect(status).toBe(400);
    expect(search).not.toHaveBeenCalled();
  });
});
