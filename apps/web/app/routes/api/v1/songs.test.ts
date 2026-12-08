import { decodeCursor } from "@bip/domain";
import type { LoaderFunctionArgs } from "react-router-dom";
import { beforeEach, describe, expect, test, vi } from "vitest";

const authenticateApiCaller = vi.fn().mockResolvedValue({ kind: "admin" });
vi.mock("~/server/api-caller", () => ({
  authenticateApiCaller,
  apiCallerIdentity: vi.fn(),
  raisedLimit: vi.fn(),
}));
const consumeRateLimit = vi.fn();
vi.mock("~/server/rate-limit", () => ({ consumeRateLimit, rateLimitHeaders: () => ({}) }));
vi.mock("~/lib/logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

const authorFindBySlug = vi.fn();
const songFindBySlug = vi.fn();
const buildSongPerformances = vi.fn();
const musicianFindBySlug = vi.fn().mockResolvedValue(null);
const getOrSet = vi.fn((_key: string, fetcher: () => Promise<unknown>) => fetcher());
vi.mock("~/server/services", () => ({
  services: {
    authors: { findBySlug: authorFindBySlug },
    songs: { findBySlug: songFindBySlug },
    songPageComposer: { buildSongPerformances },
    cache: { getOrSet },
    musicians: { findBySlug: musicianFindBySlug },
  },
}));

const fetchFilteredSongs = vi.fn();
vi.mock("~/lib/song-utilities", () => ({ fetchFilteredSongs }));

const { loader: listLoader } = await import("./songs");
const { loader: detailLoader } = await import("./songs.$slug");
const { loader: performancesLoader } = await import("./songs.$slug.performances");

const song = {
  slug: "basis-for-a-day",
  title: "Basis for a Day",
  kind: "original",
  authors: [],
  timesPlayed: 400,
  dateFirstPlayed: null,
  dateLastPlayed: null,
  showsSinceLastPlayed: 0,
  guitarTabsUrl: null,
  lyrics: "words",
  yearlyPlayData: {},
  longestGapsData: {},
};

function performance(date: string, rating?: number) {
  return { show: { id: date, slug: date, date }, set: "S1", position: 1, rating, flags: [] };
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
  authorFindBySlug.mockReset();
  songFindBySlug.mockReset();
  buildSongPerformances.mockReset();
  fetchFilteredSongs.mockReset();
  fetchFilteredSongs.mockResolvedValue([song]);
});

describe("GET /api/v1/songs", () => {
  test("hands the site's filter params to the site's song listing, with the author resolved to an id", async () => {
    authorFindBySlug.mockResolvedValue({ id: "author-uuid", slug: "tom-hamilton" });
    const { status, body } = await get(
      listLoader,
      "/songs?author=tom-hamilton&filters=encore,setOpener&timeRange=1999",
    );
    expect(status).toBe(200);
    const url: URL = fetchFilteredSongs.mock.calls[0][0];
    expect(url.searchParams.get("author")).toBe("author-uuid");
    expect(url.searchParams.get("filters")).toBe("encore,setOpener");
    expect(url.searchParams.get("timeRange")).toBe("1999");
    expect(fetchFilteredSongs.mock.calls[0][1]).toEqual({});
    expect(body).toEqual({ data: [expect.objectContaining({ slug: "basis-for-a-day" })], nextCursor: null });
  });

  test("an unknown author is a 400", async () => {
    authorFindBySlug.mockResolvedValue(null);
    const { status } = await get(listLoader, "/songs?author=nobody");
    expect(status).toBe(400);
    expect(fetchFilteredSongs).not.toHaveBeenCalled();
  });

  test("an unknown time range is a 400", async () => {
    const { status } = await get(listLoader, "/songs?year=1066");
    expect(status).toBe(400);
  });

  test("more than one of timeRange, year and era is a 400, not a silently ignored filter", async () => {
    const { status, body } = await get(listLoader, "/songs?timeRange=1999&year=2005");
    expect(status).toBe(400);
    expect(body.error.message).toMatch(/one of timeRange, year or era/);
    expect(fetchFilteredSongs).not.toHaveBeenCalled();
  });

  test("an unknown musician is a 400, like an unknown author", async () => {
    musicianFindBySlug.mockResolvedValue(null);
    const { status } = await get(listLoader, "/songs?musician=nobody");
    expect(status).toBe(400);
    expect(fetchFilteredSongs).not.toHaveBeenCalled();
  });

  test("a known musician is passed through by slug", async () => {
    musicianFindBySlug.mockResolvedValue({ id: "m1", slug: "allen-aucoin" });
    fetchFilteredSongs.mockResolvedValue([]);
    await get(listLoader, "/songs?musician=allen-aucoin");
    const url = fetchFilteredSongs.mock.calls[0][0] as URL;
    expect(url.searchParams.get("musician")).toBe("allen-aucoin");
  });

  test("never includes lyrics", async () => {
    const { body } = await get(listLoader, "/songs");
    expect(body.data[0]).not.toHaveProperty("lyrics");
  });
});

describe("GET /api/v1/songs/:slug", () => {
  test("returns the song without its text", async () => {
    songFindBySlug.mockResolvedValue(song);
    const { status, body } = await get(detailLoader, "/songs/basis-for-a-day", { slug: "basis-for-a-day" });
    expect(status).toBe(200);
    expect(body.data.slug).toBe("basis-for-a-day");
    expect(body.data).not.toHaveProperty("lyrics");
  });

  test("an unknown song is a 404", async () => {
    songFindBySlug.mockResolvedValue(null);
    expect((await get(detailLoader, "/songs/nope", { slug: "nope" })).status).toBe(404);
  });
});

describe("GET /api/v1/songs/:slug/performances", () => {
  beforeEach(() => {
    songFindBySlug.mockResolvedValue(song);
    buildSongPerformances.mockResolvedValue({
      performances: [performance("1999-01-01", 3), performance("2001-01-01", 5), performance("2000-01-01", 4)],
    });
  });

  test("newest first, paged", async () => {
    const { body } = await get(performancesLoader, "/songs/basis-for-a-day/performances?limit=2", {
      slug: "basis-for-a-day",
    });
    expect(body.data.map((p: { show: { date: string } }) => p.show.date)).toEqual(["2001-01-01", "2000-01-01"]);
    expect(decodeCursor(body.nextCursor)).toBe(2);
    expect(buildSongPerformances).toHaveBeenCalledWith(expect.objectContaining({ songSlug: "basis-for-a-day" }));
  });

  test("sort=rating puts the best-rated first", async () => {
    const { body } = await get(performancesLoader, "/songs/basis-for-a-day/performances?sort=rating", {
      slug: "basis-for-a-day",
    });
    expect(body.data.map((p: { show: { date: string } }) => p.show.date)).toEqual([
      "2001-01-01",
      "2000-01-01",
      "1999-01-01",
    ]);
  });

  test("passes toggle filters through", async () => {
    await get(performancesLoader, "/songs/basis-for-a-day/performances?filters=encore", { slug: "basis-for-a-day" });
    expect(buildSongPerformances).toHaveBeenCalledWith(expect.objectContaining({ encore: true }));
  });

  test("an unknown song is a 404", async () => {
    songFindBySlug.mockResolvedValue(null);
    const { status } = await get(performancesLoader, "/songs/nope/performances", { slug: "nope" });
    expect(status).toBe(404);
  });
});

describe("filtered-listing budget", () => {
  test("a filtered /songs request spends the filtered-listing budget; an unfiltered one doesn't", async () => {
    authenticateApiCaller.mockResolvedValue({ kind: "apiKey", userId: "u1" });
    consumeRateLimit.mockResolvedValue({ limit: 300, remaining: 299, resetSeconds: 1 });
    fetchFilteredSongs.mockResolvedValue([]);
    const request = (path: string) =>
      listLoader({
        request: new Request(`https://discobiscuits.net/api/v1${path}`),
        params: {},
        context: {},
      } as unknown as LoaderFunctionArgs) as Promise<Response>;

    await request("/songs");
    expect(consumeRateLimit.mock.calls.map((call) => call[1])).toEqual(["v1"]);
    consumeRateLimit.mockClear();
    await request("/songs?timeRange=1999");
    expect(consumeRateLimit.mock.calls.map((call) => call[1])).toEqual(["v1", "filteredListing"]);
    authenticateApiCaller.mockResolvedValue({ kind: "admin" });
  });
});
