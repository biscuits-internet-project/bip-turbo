import type { SongListParams } from "@bip/domain";
import { services } from "~/server/services";
import { resolveTimeRange } from "./time-range";

/**
 * The public API's song filters as the URL the site's own song listing reads, so
 * /api/v1/songs and /songs filter (and cache) identically. The site takes an
 * author id; the API takes the slug, resolved here. Unknown time ranges and
 * authors are reported rather than silently dropped, as the site would.
 */
export async function toSiteSongFilterUrl(params: SongListParams): Promise<{ url: URL } | { invalid: string }> {
  const url = new URL("https://discobiscuits.net/songs");

  for (const key of ["timeRange", "year", "era"] as const) {
    const value = params[key];
    if (value === undefined) continue;
    if (!(await resolveTimeRange(value))) return { invalid: `${key}: unknown time range "${value}"` };
    url.searchParams.set(key, value);
  }

  if (params.author) {
    const author = await services.authors.findBySlug(params.author);
    if (!author) return { invalid: `author: no author with slug "${params.author}"` };
    url.searchParams.set("author", author.id);
  }

  if (params.played) url.searchParams.set("played", params.played);
  if (params.kind) url.searchParams.set("kind", params.kind);
  if (params.musician) url.searchParams.set("musician", params.musician);
  if (params.filters) url.searchParams.set("filters", params.filters.join(","));
  if (params.monthDay) url.searchParams.set("monthDay", params.monthDay);
  return { url };
}
