import { describe, expect, test } from "vitest";
import {
  getTimeRangeParam,
  songFilter,
  TOGGLE_FILTER_DEFINITIONS,
  TOGGLE_FILTER_GROUPS,
  timeRangeGroups,
} from "./song-filters";

describe("timeRangeGroups", () => {
  // The groups should be ordered: Recent, Eras, Years — matching the
  // visual layout in the Time Range dropdown.
  test("has three groups: Recent, Eras, Years", () => {
    expect(timeRangeGroups()).toHaveLength(3);
    expect(timeRangeGroups()[0].label).toBe("Recent");
    expect(timeRangeGroups()[1].label).toBe("Eras");
    expect(timeRangeGroups()[2].label).toBe("Years");
  });

  // Recent group provides quick-access presets for commonly browsed time ranges.
  test("Recent group contains Last 10 Shows and This Year", () => {
    const recent = timeRangeGroups()[0];
    expect(recent.options).toHaveLength(2);
    expect(recent.options[0]).toEqual({ value: "last10shows", label: "Last 10 Shows" });
    expect(recent.options[1]).toEqual({ value: "thisYear", label: "This Year" });
  });

  // Eras group contains all band personnel eras.
  test("Eras group contains all 4 eras", () => {
    const eras = timeRangeGroups()[1];
    expect(eras.options).toHaveLength(4);
    const eraValues = eras.options.map((o) => o.value);
    expect(eraValues).toContain("marlon");
    expect(eraValues).toContain("allen");
    expect(eraValues).toContain("sammy");
    expect(eraValues).toContain("triscuits");
  });

  // Years group should span from 1995 to the current year, newest first.
  test("Years group contains years from current year down to 1995", () => {
    const years = timeRangeGroups()[2];
    const currentYear = new Date().getFullYear();
    expect(years.options[0].value).toBe(String(currentYear));
    expect(years.options[years.options.length - 1].value).toBe("1995");
    expect(years.options).toHaveLength(currentYear - 1995 + 1);
  });
});

describe("timeRangeGroups after New Year", () => {
  // The dropdown is built at render, so a server still running on New Year's Day
  // offers the new year instead of waiting for a restart.
  test("the Years group starts at the year of `now`", () => {
    const years = timeRangeGroups(new Date(2027, 0, 1, 12))[2];
    expect(years.options[0]).toEqual({ value: "2027", label: "2027" });
  });
});

describe("songFilter", () => {
  // thisYear should resolve to the current year's date range.
  test("thisYear resolves to current year date range", () => {
    const currentYear = new Date().getFullYear();
    const thisYear = songFilter("thisYear");
    expect(thisYear?.startDate).toEqual(new Date(`${currentYear}-01-01`));
    expect(thisYear?.endDate).toEqual(new Date(`${currentYear}-12-31`));
  });

  // Existing year and era keys should still resolve correctly.
  test("existing year keys still resolve to date ranges", () => {
    expect(songFilter("2024")?.startDate).toEqual(new Date("2024-01-01"));
    expect(songFilter("2024")?.endDate).toEqual(new Date("2024-12-31"));
  });

  test("existing era keys still resolve to date ranges", () => {
    expect(songFilter("sammy")?.endDate).toEqual(new Date("2005-08-27"));
  });

  // A server started in one year keeps running into the next: the new year and
  // thisYear must follow the date of the request, not the date the module loaded.
  test("years follow the current date, not the module's load time", () => {
    const newYearsDay = new Date(2027, 0, 1, 12);
    expect(songFilter("2027", newYearsDay)?.startDate).toEqual(new Date("2027-01-01"));
    expect(songFilter("thisYear", newYearsDay)?.startDate).toEqual(new Date("2027-01-01"));
    expect(songFilter("2028", newYearsDay)).toBeUndefined();
  });

  test("unknown keys, years before the band, and prototype names resolve to nothing", () => {
    expect(songFilter("1994")).toBeUndefined();
    expect(songFilter("toString")).toBeUndefined();
    expect(songFilter("02024")).toBeUndefined();
  });
});

describe("TOGGLE_FILTER_GROUPS", () => {
  // The Split chip is a defined toggle (song played 2+ times in one show).
  test("Split is a defined toggle filter", () => {
    const split = TOGGLE_FILTER_DEFINITIONS.find((filter) => filter.key === "split");
    expect(split).toEqual({ key: "split", label: "Split" });
  });

  // Every toggle chip except `attended` must belong to exactly one group, or it
  // would be unreachable (no group) or rendered twice (two groups). `attended`
  // is the personal toggle, rendered as a standalone chip outside the groups.
  test("every toggle key except attended belongs to exactly one group", () => {
    const grouped = TOGGLE_FILTER_GROUPS.flatMap((group) => group.keys);
    const defined = TOGGLE_FILTER_DEFINITIONS.map((filter) => filter.key).filter((key) => key !== "attended");

    expect([...grouped].sort()).toEqual([...defined].sort());
    expect(grouped).toHaveLength(new Set(grouped).size);
    expect(grouped).not.toContain("attended");
  });

  // Split lives in the Attributes group (how the song was played / connects).
  test("Split is in the Attributes group", () => {
    const attributes = TOGGLE_FILTER_GROUPS.find((group) => group.label === "Attributes");
    expect(attributes?.keys).toContain("split");
  });

  // The partial-performance chips (only one section of the song was played)
  // sit alongside the other track_flags-backed attributes.
  test.each([
    ["beginningOnly", "Beginning Only"],
    ["middleOnly", "Middle Only"],
    ["endingOnly", "Ending Only"],
  ])("%s is an Attributes toggle labeled %s", (key, label) => {
    expect(TOGGLE_FILTER_DEFINITIONS.find((filter) => filter.key === key)).toEqual({ key, label });
    const attributes = TOGGLE_FILTER_GROUPS.find((group) => group.label === "Attributes");
    expect(attributes?.keys).toContain(key);
  });
});

describe("getTimeRangeParam", () => {
  // The primary param name for time-based filtering.
  test("returns timeRange param when present", () => {
    const params = new URLSearchParams("timeRange=2024");
    expect(getTimeRangeParam(params)).toBe("2024");
  });

  // Legacy year param is accepted for bookmarked URLs.
  test("falls back to year param when timeRange is absent", () => {
    const params = new URLSearchParams("year=2024");
    expect(getTimeRangeParam(params)).toBe("2024");
  });

  // Legacy era param is accepted for bookmarked URLs.
  test("falls back to era param when timeRange and year are absent", () => {
    const params = new URLSearchParams("era=sammy");
    expect(getTimeRangeParam(params)).toBe("sammy");
  });

  // timeRange takes priority over year/era if multiple are somehow present.
  test("prefers timeRange over year and era", () => {
    const params = new URLSearchParams("timeRange=last10shows&year=2024&era=sammy");
    expect(getTimeRangeParam(params)).toBe("last10shows");
  });

  // Returns null when no time-related params are set.
  test("returns null when no time params are present", () => {
    const params = new URLSearchParams("cover=original");
    expect(getTimeRangeParam(params)).toBeNull();
  });
});
