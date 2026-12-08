import { describe, expect, test } from "vitest";
import {
  decodeCursor,
  encodeCursor,
  parseParams,
  performanceListParams,
  showListParams,
  songListParams,
} from "./params";

const url = (query: string) => new URL(`https://discobiscuits.net/api/v1/shows${query}`);

describe("parseParams", () => {
  test("rejects unknown params, naming them", () => {
    const result = parseParams(showListParams, url("?year=2001&attended=me"));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe("unknown_parameter");
    expect(result.message).toContain("attended");
  });

  test.each([
    "toString",
    "constructor",
    "hasOwnProperty",
    "__proto__",
  ])("a param named like a built-in object property (%s) is just an unknown param", (name) => {
    const result = parseParams(showListParams, url(`?${name}=1`));
    expect(result).toMatchObject({ ok: false, code: "unknown_parameter" });
  });

  // `played` filters the song catalog (songs never played). Performances are
  // plays by definition, so the filter would do nothing there.
  test("played filters songs but is unknown on performances", () => {
    expect(parseParams(songListParams, url("?played=notPlayed")).ok).toBe(true);
    expect(parseParams(performanceListParams, url("?played=notPlayed"))).toMatchObject({
      ok: false,
      code: "unknown_parameter",
    });
  });

  test.each([
    "?year=abc",
    "?limit=0",
    "?limit=501",
    "?from=2020-13-45",
    "?photos=maybe",
    "?cursor=%25%25%25",
    "?updated_since=yesterday",
    "?monthDay=1231",
  ])("rejects malformed value %s", (query) => {
    const result = parseParams(showListParams, url(query));
    expect(result).toMatchObject({ ok: false, code: "invalid_parameter" });
  });

  test("rejects toggle filters the site doesn't have", () => {
    const result = parseParams(songListParams, url("?filters=nonsense"));
    expect(result).toMatchObject({ ok: false, code: "invalid_parameter" });
  });

  test("applies defaults and leaves statsOnly for the route to resolve", () => {
    const result = parseParams(showListParams, url(""));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.limit).toBe(100);
    expect(result.value.statsOnly).toBeUndefined();
  });

  test("coerces typed values", () => {
    const result = parseParams(showListParams, url("?year=1999&statsOnly=false&photos=yes&limit=20"));
    expect(result).toMatchObject({ ok: true, value: { year: 1999, statsOnly: false, photos: true, limit: 20 } });
  });

  test("accepts the site's toggle list", () => {
    const result = parseParams(songListParams, url("?filters=encore,setOpener"));
    expect(result).toMatchObject({ ok: true, value: { filters: ["encore", "setOpener"] } });
  });

  test("rejects attended as a toggle", () => {
    const result = parseParams(songListParams, url("?filters=attended"));
    expect(result).toMatchObject({ ok: false, code: "invalid_parameter" });
  });
});

describe("cursors", () => {
  test("round-trip", () => {
    expect(decodeCursor(encodeCursor(250))).toBe(250);
  });

  test("garbage and negative offsets decode to null", () => {
    expect(decodeCursor("garbage")).toBeNull();
    expect(decodeCursor(Buffer.from("-5").toString("base64url"))).toBeNull();
  });
});
