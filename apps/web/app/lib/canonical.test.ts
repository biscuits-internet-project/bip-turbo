import { describe, expect, it } from "vitest";
import { canonicalUrl } from "./canonical";

const page = (params: Record<string, string> = {}, handle?: unknown) => [{ params: {} }, { params, handle }];

describe("canonicalUrl", () => {
  it("uses the page's own path", () => {
    expect(canonicalUrl("/shows/stats", page())).toBe("https://discobiscuits.net/shows/stats");
  });

  it("gives the home page the bare origin", () => {
    expect(canonicalUrl("/", page())).toBe("https://discobiscuits.net");
  });

  it("drops a trailing slash so both spellings name one page", () => {
    expect(canonicalUrl("/on-this-day/11-25/", page())).toBe("https://discobiscuits.net/on-this-day/11-25");
  });

  it("lets a route point at the page it duplicates", () => {
    const handle = { canonicalPath: (p: Record<string, string | undefined>) => `/songs/${p.slug}` };
    expect(canonicalUrl("/songs/42/lyrics", page({ slug: "42", tab: "lyrics" }, handle))).toBe(
      "https://discobiscuits.net/songs/42",
    );
  });
});
