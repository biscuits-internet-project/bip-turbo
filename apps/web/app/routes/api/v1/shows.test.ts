import { decodeCursor, encodeCursor } from "@bip/domain";
import type { LoaderFunctionArgs } from "react-router-dom";
import { beforeEach, describe, expect, test, vi } from "vitest";

vi.mock("~/server/api-caller", () => ({
  authenticateApiCaller: vi.fn().mockResolvedValue({ kind: "admin" }),
  apiCallerIdentity: vi.fn(),
  raisedLimit: vi.fn(),
}));
vi.mock("~/server/rate-limit", () => ({ consumeRateLimit: vi.fn(), rateLimitHeaders: () => ({}) }));
vi.mock("~/lib/logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

const list = vi.fn();
const findByShowSlug = vi.fn();
const findVenue = vi.fn();
const findSong = vi.fn();
const findMusician = vi.fn();
const getOrSet = vi.fn((_key: string, fetcher: () => Promise<unknown>) => fetcher());
vi.mock("~/server/services", () => ({
  services: {
    showListing: { list },
    setlists: { findByShowSlug },
    cache: { getOrSet },
    venues: { findBySlug: findVenue },
    songs: { findBySlug: findSong },
    musicians: { findBySlug: findMusician },
  },
}));

const computeShowExternalSources = vi.fn().mockResolvedValue({});
vi.mock("~/server/show-external-sources", () => ({ computeShowExternalSources }));

const { loader: listLoader } = await import("./shows");
const { loader: detailLoader } = await import("./shows.$slug");

const venue = { id: "v", slug: "venue", name: "Venue", city: "City", state: "PA", country: "USA" };
function show(slug: string, extra: Record<string, unknown> = {}) {
  return {
    id: slug,
    slug,
    date: slug.slice(0, 10),
    dayOrder: null,
    countForStats: true,
    averageRating: 0,
    ratingsCount: 0,
    showPhotosCount: 0,
    showYoutubesCount: 0,
    updatedAt: new Date("2026-01-01T00:00:00Z"),
    venue,
    ...extra,
  };
}

async function get(loader: typeof listLoader, path: string, params: Record<string, string> = {}) {
  const args = {
    request: new Request(`https://discobiscuits.net/api/v1${path}`, { headers: { Authorization: "Bearer x" } }),
    params,
    context: {},
  } as unknown as LoaderFunctionArgs;
  const response = (await loader(args)) as Response;
  return { status: response.status, body: await response.json() };
}

beforeEach(() => {
  list.mockReset();
  findByShowSlug.mockReset();
  computeShowExternalSources.mockClear();
  list.mockResolvedValue({ shows: [show("2001-12-31")], hasMore: false });
  for (const find of [findVenue, findSong, findMusician]) find.mockReset().mockResolvedValue({ id: "found" });
});

describe("GET /api/v1/shows", () => {
  test("defaults to stats shows, newest first, first page", async () => {
    await get(listLoader, "/shows?year=2001");
    expect(list).toHaveBeenCalledWith(
      expect.objectContaining({ year: 2001, statsOnly: true, sort: "date", order: "desc", offset: 0, limit: 100 }),
    );
  });

  test("a poller asking what changed sees every show, stats or not", async () => {
    await get(listLoader, "/shows?updated_since=2026-12-01T00:00:00Z");
    expect(list).toHaveBeenCalledWith(
      expect.objectContaining({ statsOnly: false, updatedSince: new Date("2026-12-01T00:00:00Z") }),
    );
  });

  test("an explicit statsOnly wins", async () => {
    await get(listLoader, "/shows?updated_since=2026-12-01T00:00:00Z&statsOnly=true");
    expect(list).toHaveBeenCalledWith(expect.objectContaining({ statsOnly: true }));
  });

  test("passes through the place, song and musician filters", async () => {
    await get(
      listLoader,
      "/shows?venue=the-trocadero&state=PA&monthDay=12-31&song=basis-for-a-day&musician=allen-aucoin",
    );
    expect(list).toHaveBeenCalledWith(
      expect.objectContaining({
        venueSlug: "the-trocadero",
        state: "PA",
        monthDay: "12-31",
        songSlug: "basis-for-a-day",
        musicianSlug: "allen-aucoin",
      }),
    );
  });

  test("a time range narrows the dates", async () => {
    await get(listLoader, "/shows?timeRange=1999");
    expect(list).toHaveBeenCalledWith(expect.objectContaining({ from: "1999-01-01", to: "1999-12-31" }));
  });

  test("an unknown time range is a 400", async () => {
    const { status, body } = await get(listLoader, "/shows?timeRange=nineteen-eighty-four");
    expect(status).toBe(400);
    expect(body.error.code).toBe("invalid_parameter");
  });

  test("pages with an opaque cursor", async () => {
    list.mockResolvedValue({ shows: [show("2001-12-31")], hasMore: true });
    const first = await get(listLoader, "/shows?limit=1");
    expect(decodeCursor(first.body.nextCursor)).toBe(1);

    list.mockResolvedValue({ shows: [show("2001-12-30")], hasMore: false });
    const second = await get(listLoader, `/shows?limit=1&cursor=${first.body.nextCursor}`);
    expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ offset: 1, limit: 1 }));
    expect(second.body.nextCursor).toBeNull();
  });

  test("keeps the service's order for same-day shows", async () => {
    list.mockResolvedValue({
      shows: [show("2001-12-31-early", { dayOrder: 1 }), show("2001-12-31-late", { dayOrder: 2 })],
      hasMore: false,
    });
    const { body } = await get(listLoader, "/shows");
    expect(body.data.map((s: { slug: string }) => s.slug)).toEqual(["2001-12-31-early", "2001-12-31-late"]);
  });

  test("photos=yes keeps only shows with photos, then pages", async () => {
    list.mockResolvedValue({
      shows: [
        show("2001-12-31", { showPhotosCount: 2 }),
        show("2001-12-30"),
        show("2001-12-29", { showPhotosCount: 1 }),
        show("2001-12-28", { showPhotosCount: 5 }),
      ],
      hasMore: false,
    });
    const { body } = await get(listLoader, "/shows?photos=yes&limit=2");
    expect(list).toHaveBeenCalledWith(expect.objectContaining({ offset: 0, limit: null }));
    expect(body.data.map((s: { slug: string }) => s.slug)).toEqual(["2001-12-31", "2001-12-29"]);
    expect(decodeCursor(body.nextCursor)).toBe(2);
    expect(computeShowExternalSources).not.toHaveBeenCalled();
  });

  test("nugs=no looks up external sources and drops shows that have them", async () => {
    list.mockResolvedValue({ shows: [show("2001-12-31"), show("2001-12-30")], hasMore: false });
    computeShowExternalSources.mockResolvedValue({ "2001-12-31": { nugsUrls: ["https://nugs"] } });
    const { body } = await get(listLoader, `/shows?nugs=no&cursor=${encodeCursor(0)}`);
    expect(body.data.map((s: { slug: string }) => s.slug)).toEqual(["2001-12-30"]);
  });

  test("a media filter computes the filtered list once and pages from the cache", async () => {
    const cache = new Map<string, unknown>();
    getOrSet.mockImplementation(async (key: string, fetcher: () => Promise<unknown>) => {
      if (!cache.has(key)) cache.set(key, await fetcher());
      return cache.get(key);
    });
    list.mockResolvedValue({
      shows: [show("2001-12-31"), show("2001-12-30"), show("2001-12-29")],
      hasMore: false,
    });
    computeShowExternalSources.mockResolvedValue({});

    const first = await get(listLoader, "/shows?nugs=no&limit=2");
    const second = await get(listLoader, `/shows?nugs=no&limit=2&cursor=${first.body.nextCursor}`);

    expect(second.body.data.map((s: { slug: string }) => s.slug)).toEqual(["2001-12-29"]);
    expect(list).toHaveBeenCalledTimes(1);
    expect(computeShowExternalSources).toHaveBeenCalledTimes(1);
    getOrSet.mockImplementation((_key: string, fetcher: () => Promise<unknown>) => fetcher());
  });

  // Every poll carries a fresh timestamp, so caching by params would write a new
  // key per request that is never read again; the updated_since query is indexed.
  test("an unfiltered poll skips the cache", async () => {
    getOrSet.mockClear();
    await get(listLoader, "/shows?updated_since=2026-12-01T00:00:00Z");
    expect(getOrSet).not.toHaveBeenCalled();
    expect(list).toHaveBeenCalledWith(expect.objectContaining({ updatedSince: new Date("2026-12-01T00:00:00Z") }));
  });

  // A media or source filter scans the whole catalog, so a filtered poll reads the
  // cached catalog (every show, since polls include non-stats shows) and applies
  // the cutoff in memory instead of rescanning on every request.
  test("a filtered poll reads the cached catalog and cuts it at updated_since", async () => {
    const cache = new Map<string, unknown>();
    getOrSet.mockImplementation(async (key: string, fetcher: () => Promise<unknown>) => {
      if (!cache.has(key)) cache.set(key, await fetcher());
      return cache.get(key);
    });
    list.mockResolvedValue({
      shows: [
        show("2001-12-31", { contentUpdatedAt: new Date("2026-12-05T00:00:00Z") }),
        show("2001-12-30", { contentUpdatedAt: new Date("2026-11-01T00:00:00Z") }),
      ],
      hasMore: false,
    });

    const first = await get(listLoader, "/shows?nugs=no&updated_since=2026-12-01T00:00:00Z");
    const second = await get(listLoader, "/shows?nugs=no&updated_since=2026-10-01T00:00:00Z");

    expect(first.body.data.map((s: { slug: string }) => s.slug)).toEqual(["2001-12-31"]);
    expect(second.body.data.map((s: { slug: string }) => s.slug)).toEqual(["2001-12-31", "2001-12-30"]);
    expect(list).toHaveBeenCalledTimes(1);
    expect(list).toHaveBeenCalledWith(expect.objectContaining({ statsOnly: false, updatedSince: undefined }));
    getOrSet.mockImplementation((_key: string, fetcher: () => Promise<unknown>) => fetcher());
  });

  // /songs and /segues reject unknown slugs; an empty list here would read as
  // "never played" when the slug is only misspelled.
  test.each([
    ["venue", findVenue],
    ["song", findSong],
    ["musician", findMusician],
  ])("an unknown %s slug is a 400", async (param, find) => {
    find.mockResolvedValue(null);
    const { status, body } = await get(listLoader, `/shows?${param}=helicoptor`);
    expect(status).toBe(400);
    expect(body.error.message).toBe(`${param}: no ${param} with slug "helicoptor"`);
    expect(list).not.toHaveBeenCalled();
  });

  test("caches the whole response by its params", async () => {
    await get(listLoader, "/shows?year=2001");
    expect(getOrSet).toHaveBeenCalledWith(expect.stringMatching(/^api-v1:shows:/), expect.any(Function), {
      ttl: 600,
    });
  });
});

describe("GET /api/v1/shows/:slug", () => {
  test("returns the setlist", async () => {
    findByShowSlug.mockResolvedValue({
      show: show("2001-12-31", { notes: null }),
      venue,
      sets: [{ label: "Set 1", sort: 1, tracks: [] }],
      annotations: [],
    });
    const { status, body } = await get(detailLoader, "/shows/2001-12-31", { slug: "2001-12-31" });
    expect(status).toBe(200);
    expect(body.data).toMatchObject({ slug: "2001-12-31", sets: [{ label: "Set 1", tracks: [] }] });
  });

  test("an unknown show is a 404", async () => {
    findByShowSlug.mockResolvedValue(null);
    const { status } = await get(detailLoader, "/shows/nope", { slug: "nope" });
    expect(status).toBe(404);
  });
});
