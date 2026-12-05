import { describe, expect, test } from "vitest";
import { renderSitemap } from "./sitemap";

describe("renderSitemap", () => {
  test("writes absolute URLs, with lastmod where the record has one", () => {
    const xml = renderSitemap([{ path: "/" }, { path: "/shows/2026-10-31-palladium", lastmod: "2026-11-01" }]);
    expect(xml).toContain("<url><loc>https://discobiscuits.net/</loc></url>");
    expect(xml).toContain(
      "<url><loc>https://discobiscuits.net/shows/2026-10-31-palladium</loc><lastmod>2026-11-01</lastmod></url>",
    );
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
  });

  // An unescaped & makes the whole file invalid XML, and Search Console rejects all of it.
  test("escapes characters XML reserves", () => {
    expect(renderSitemap([{ path: "/songs/r&b" }])).toContain("<loc>https://discobiscuits.net/songs/r&amp;b</loc>");
  });
});
