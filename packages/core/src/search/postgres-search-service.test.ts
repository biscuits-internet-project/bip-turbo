import { describe, expect, test, vi } from "vitest";
import { InvalidSearchQueryError, PostgresSearchService } from "./postgres-search-service";

const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } as never;

describe("PostgresSearchService.searchByDate", () => {
  // A full-date query (e.g. "2025-10-31") matches by date alone, so the orphan
  // placeholder show that coexists with the real show on that date would come
  // back as a venueless result the user can click into a 404 (findByShowSlug
  // returns null for a venueless show). The date-search SQL must exclude stubs.
  test("excludes venueless stub shows from the date-search query", async () => {
    let capturedSql = "";
    const db = {
      $queryRawUnsafe: vi.fn((sql: string) => {
        capturedSql = sql;
        return Promise.resolve([]);
      }),
    } as never;
    const service = new PostgresSearchService(db, logger);

    await service.search("2025-10-31");

    expect(capturedSql).toContain("venue_id IS NOT NULL");
  });
});

describe("PostgresSearchService query cap", () => {
  // /mcp is unauthenticated and called these methods with no length check; each query
  // fans out into trigram/LIKE/tsquery scans of every song, venue and show. The cap lives
  // here so no entry point can skip it.
  const tooLong = "a".repeat(201);

  test.each([
    ["search", (s: PostgresSearchService) => s.search(tooLong)],
    ["searchSongs", (s: PostgresSearchService) => s.searchSongs(tooLong)],
    ["searchVenues", (s: PostgresSearchService) => s.searchVenues(tooLong)],
    ["search with a non-string", (s: PostgresSearchService) => s.search({ contains: "a" } as never)],
    ["a 9-song segue chain", (s: PostgresSearchService) => s.search("a > b > c > d > e > f > g > h > i")],
  ])("%s rejects before touching the database", async (_label, run) => {
    const db = { $queryRawUnsafe: vi.fn(), $queryRaw: vi.fn(), song: { findMany: vi.fn() } } as never;
    const service = new PostgresSearchService(db, logger);

    await expect(run(service)).rejects.toBeInstanceOf(InvalidSearchQueryError);
    expect((db as { $queryRawUnsafe: ReturnType<typeof vi.fn> }).$queryRawUnsafe).not.toHaveBeenCalled();
    expect((db as { $queryRaw: ReturnType<typeof vi.fn> }).$queryRaw).not.toHaveBeenCalled();
  });

  test("a query at the cap still runs", async () => {
    const db = { $queryRawUnsafe: vi.fn().mockResolvedValue([]), $queryRaw: vi.fn().mockResolvedValue([]) } as never;
    await expect(new PostgresSearchService(db, logger).search("a".repeat(200))).resolves.toBeDefined();
  });
});

describe("PostgresSearchService search history", () => {
  // The public API searches with log: false so machine traffic stays out of the
  // site's search analytics. The website keeps logging.
  function setup() {
    const db = { $queryRawUnsafe: vi.fn().mockResolvedValue([]), $queryRaw: vi.fn().mockResolvedValue([]) } as never;
    const history = { create: vi.fn().mockResolvedValue({ id: "h1" }) };
    return { service: new PostgresSearchService(db, logger, history as never), history };
  }

  test("logs by default", async () => {
    const { service, history } = setup();
    await service.search("basis", { limit: 10 });
    expect(history.create).toHaveBeenCalled();
  });

  test("log: false skips the history row", async () => {
    const { service, history } = setup();
    const response = await service.search("basis", { limit: 10, log: false });
    expect(history.create).not.toHaveBeenCalled();
    expect(response.searchHistoryId).toBeUndefined();
  });
});

describe("PostgresSearchService.searchSegues", () => {
  // The public /segues endpoint must only ever return segue matches. When the
  // parser resolves fewer than two songs, the site's search falls back to a plain
  // show search; searchSegues reports that instead of returning look-alike hits.
  function setup(resolvedSongs: string[]) {
    const db = { $queryRawUnsafe: vi.fn().mockResolvedValue([]), $queryRaw: vi.fn().mockResolvedValue([]) };
    const history = { create: vi.fn().mockResolvedValue({ id: "h1" }) };
    const service = new PostgresSearchService(db as never, logger, history as never);
    Object.assign(service, {
      segueQueryParser: {
        parse: vi.fn().mockResolvedValue({ segueSequence: resolvedSongs, venues: [] }),
        findMatchingSegueRuns: vi.fn().mockResolvedValue([]),
      },
    });
    return { service, db, history };
  }

  test("returns null, without a show search, when fewer than two songs resolve", async () => {
    const { service, db } = setup(["song-1"]);
    await expect(service.searchSegues("Basis > Notarealsong", { limit: 10 })).resolves.toBeNull();
    expect(db.$queryRaw).not.toHaveBeenCalled();
    expect(db.$queryRawUnsafe).not.toHaveBeenCalled();
  });

  test("returns the matches, and never logs the search", async () => {
    const { service, history } = setup(["song-1", "song-2"]);
    await expect(service.searchSegues("Basis > Helicopters", { limit: 10 })).resolves.toEqual([]);
    expect(history.create).not.toHaveBeenCalled();
  });

  test("the site's search still falls back to a show search", async () => {
    const { service, db } = setup(["song-1"]);
    await service.search("Basis > Notarealsong", { limit: 10, log: false });
    expect(db.$queryRaw.mock.calls.length + db.$queryRawUnsafe.mock.calls.length).toBeGreaterThan(0);
  });
});

describe("PostgresSearchService.searchSegues venue filter", () => {
  test("a venueId keeps only runs at that venue, regardless of the query text", async () => {
    const db = {
      $queryRawUnsafe: vi.fn().mockResolvedValue([]),
      $queryRaw: vi.fn().mockResolvedValue([]),
      show: { findMany: vi.fn().mockResolvedValue([{ id: "show-at-venue" }]) },
    };
    const service = new PostgresSearchService(db as never, logger);
    Object.assign(service, {
      segueQueryParser: {
        parse: vi.fn().mockResolvedValue({ segueSequence: ["a", "b"], venues: [] }),
        findMatchingSegueRuns: vi.fn().mockResolvedValue([
          { showId: "show-at-venue", segueRunId: "run-1" },
          { showId: "show-elsewhere", segueRunId: "run-2" },
        ]),
      },
    });

    await service.searchSegues("Basis > Helicopters", { limit: 10, venueId: "venue-1" });

    expect(db.show.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ venueId: { in: ["venue-1"] } }) }),
    );
    const sqlArgs = db.$queryRaw.mock.calls[0].slice(1);
    expect(sqlArgs).toContainEqual(["run-1"]);
  });
});

describe("PostgresSearchService.searchSegues set", () => {
  // The public /segues endpoint reports which set each run was in; the run's set
  // has to come back as its own column, not only inside the match-details JSON.
  test("carries the segue run's set into setInfo", async () => {
    const row = {
      show_id: "show-1",
      show_slug: "1999-12-30-philadelphia",
      show_date: "1999-12-30",
      venue_name: "Electric Factory",
      venue_city: "Philadelphia",
      venue_state: "PA",
      venue_country: "USA",
      match_score: 70,
      match_details: "{}",
      set_info: "S2",
    };
    const db = { $queryRawUnsafe: vi.fn().mockResolvedValue([]), $queryRaw: vi.fn().mockResolvedValue([row]) };
    const service = new PostgresSearchService(db as never, logger);
    Object.assign(service, {
      segueQueryParser: {
        parse: vi.fn().mockResolvedValue({ segueSequence: ["a", "b"], venues: [] }),
        findMatchingSegueRuns: vi.fn().mockResolvedValue([{ showId: "show-1", segueRunId: "run-1" }]),
      },
    });

    const results = await service.searchSegues("Basis > Helicopters", { limit: 10 });

    expect(results?.[0]?.setInfo).toBe("S2");
    const sql = (db.$queryRaw.mock.calls[0][0] as string[]).join("?");
    expect(sql).toMatch(/sr\.set\s+as\s+set_info/i);
  });
});
