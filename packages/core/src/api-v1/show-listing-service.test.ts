import { describe, expect, test, vi } from "vitest";
import type { DbClient } from "../_shared/database/models";
import { NON_STUB_SHOWS_WHERE, SHOW_ORDER_ASC, SHOW_ORDER_DESC, STATS_SHOWS_WHERE } from "../_shared/show-ordering";
import { type ShowListingQuery, ShowListingService } from "./show-listing-service";

function row(id: string) {
  return {
    id,
    slug: id,
    date: "2001-12-31",
    venueId: "v",
    bandId: "b",
    notes: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    contentUpdatedAt: new Date(),
    likesCount: 0,
    relistenUrl: null,
    averageRating: 0,
    ratingsCount: 0,
    showPhotosCount: 0,
    showYoutubesCount: 0,
    reviewsCount: 0,
    countForStats: true,
    dayOrder: null,
    duration: null,
    venue: {
      id: "v",
      name: "Venue",
      slug: "venue",
      city: "City",
      state: "PA",
      country: "USA",
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  };
}

function setup(rows = [row("a")]) {
  const findMany = vi.fn().mockResolvedValue(rows);
  const service = new ShowListingService({ show: { findMany } } as unknown as DbClient);
  return { service, findMany };
}

const base: ShowListingQuery = { statsOnly: false, sort: "date", order: "desc", offset: 0, limit: 100 };

describe("ShowListingService.list", () => {
  test("statsOnly limits to the shows counted in statistics", async () => {
    const { service, findMany } = setup();
    await service.list({ ...base, statsOnly: true });
    expect(findMany.mock.calls[0][0].where.AND).toContainEqual(STATS_SHOWS_WHERE);
  });

  test("never lists venueless placeholder shows", async () => {
    const { service, findMany } = setup();
    await service.list(base);
    expect(findMany.mock.calls[0][0].where.AND).toContainEqual(NON_STUB_SHOWS_WHERE);
  });

  test("orders with the shared show-ordering helpers", async () => {
    const { service, findMany } = setup();
    await service.list({ ...base, order: "asc" });
    expect(findMany.mock.calls[0][0].orderBy).toEqual(SHOW_ORDER_ASC);
    await service.list(base);
    expect(findMany.mock.calls[1][0].orderBy).toEqual(SHOW_ORDER_DESC);
  });

  test("rating order breaks ties by show order", async () => {
    const { service, findMany } = setup();
    await service.list({ ...base, sort: "rating" });
    expect(findMany.mock.calls[0][0].orderBy).toEqual([
      { averageRating: { sort: "desc", nulls: "last" } },
      ...SHOW_ORDER_DESC,
    ]);
  });

  // Unrated shows store average_rating 0, so in an ascending rating sort they
  // would outrank every real low rating. A rating order lists rated shows only.
  test("a rating sort leaves out unrated shows", async () => {
    const { service, findMany } = setup();
    await service.list({ ...base, sort: "rating", order: "asc" });
    expect(findMany.mock.calls[0][0].where.AND).toContainEqual({ ratingsCount: { gt: 0 } });
    await service.list(base);
    expect(findMany.mock.calls[1][0].where.AND).not.toContainEqual({ ratingsCount: { gt: 0 } });
  });

  test("monthDay matches the date's month and day in any year", async () => {
    const { service, findMany } = setup();
    await service.list({ ...base, monthDay: "12-31" });
    expect(findMany.mock.calls[0][0].where.AND).toContainEqual({ date: { endsWith: "-12-31" } });
  });

  test("year, from and to bound the date", async () => {
    const { service, findMany } = setup();
    await service.list({ ...base, year: 2001, from: "2001-06-01", to: "2001-06-30" });
    const and = findMany.mock.calls[0][0].where.AND;
    expect(and).toContainEqual({ date: { gte: "2001-01-01", lte: "2001-12-31" } });
    expect(and).toContainEqual({ date: { gte: "2001-06-01" } });
    expect(and).toContainEqual({ date: { lte: "2001-06-30" } });
  });

  test("filters by venue, place, song, musician and change time", async () => {
    const { service, findMany } = setup();
    const since = new Date("2026-12-01T00:00:00Z");
    await service.list({
      ...base,
      venueSlug: "the-trocadero",
      state: "PA",
      country: "USA",
      songSlug: "basis-for-a-day",
      musicianSlug: "marc-brownstein",
      updatedSince: since,
    });
    const and = findMany.mock.calls[0][0].where.AND;
    expect(and).toContainEqual({ venue: { slug: "the-trocadero" } });
    expect(and).toContainEqual({ venue: { state: { equals: "PA", mode: "insensitive" } } });
    expect(and).toContainEqual({ venue: { country: { equals: "USA", mode: "insensitive" } } });
    expect(and).toContainEqual({ tracks: { some: { song: { slug: "basis-for-a-day" } } } });
    expect(and).toContainEqual({ showMusicians: { some: { musician: { slug: "marc-brownstein" } } } });
    expect(and).toContainEqual({ contentUpdatedAt: { gte: since } });
  });

  test("asks for one extra row to know whether there's another page", async () => {
    const { service, findMany } = setup([row("a"), row("b"), row("c")]);
    const result = await service.list({ ...base, offset: 4, limit: 2 });
    expect(findMany.mock.calls[0][0]).toMatchObject({ skip: 4, take: 3 });
    expect(result.hasMore).toBe(true);
    expect(result.shows.map((s) => s.slug)).toEqual(["a", "b"]);
    expect(result.shows[0].venue?.slug).toBe("venue");
  });

  test("no limit returns every match", async () => {
    const { service, findMany } = setup([row("a"), row("b")]);
    const result = await service.list({ ...base, limit: null });
    expect(findMany.mock.calls[0][0].take).toBeUndefined();
    expect(result).toMatchObject({ hasMore: false });
    expect(result.shows).toHaveLength(2);
  });
});
