import { describe, expect, test } from "vitest";
import { isFilteredPerformanceListing, isFilteredShowListing, isFilteredSongListing } from "./filtered";

describe("filtered catalog listings", () => {
  test("any song filter makes /songs a filtered listing", () => {
    expect(isFilteredSongListing({})).toBe(false);
    expect(isFilteredSongListing({ year: "1999" })).toBe(true);
    expect(isFilteredSongListing({ filters: ["encore"] })).toBe(true);
  });

  test("paging and sorting alone don't make performances a filtered listing", () => {
    expect(isFilteredPerformanceListing({ sort: "date", limit: 100 })).toBe(false);
    expect(isFilteredPerformanceListing({ sort: "rating", limit: 100, cursor: "MTAw" })).toBe(false);
    expect(isFilteredPerformanceListing({ sort: "date", limit: 100, timeRange: "1999" })).toBe(true);
  });

  test("only the media and source filters make /shows a whole-catalog listing", () => {
    expect(isFilteredShowListing({ year: 1999, limit: 100 })).toBe(false);
    expect(isFilteredShowListing({ photos: true })).toBe(true);
    expect(isFilteredShowListing({ relisten: false })).toBe(true);
  });
});
