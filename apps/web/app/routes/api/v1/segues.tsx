import { type SegueMatch, segueParams } from "@bip/domain";
import { apiV1Loader } from "~/server/api-v1/handler";
import { services } from "~/server/services";

// GET /api/v1/segues?sequence=Basis > Helicopters — shows where songs ran into each other in that order.
export const loader = apiV1Loader({ params: segueParams, bucket: "search" }, async ({ params }) => {
  // One song isn't a segue; the search would quietly fall back to a show search.
  if (params.sequence.split(">").filter((song) => song.trim()).length < 2) {
    return { invalid: 'sequence: give at least two songs separated by ">"' };
  }

  const query = params.venue ? `${params.venue} ${params.sequence}` : params.sequence;
  const results = await services.postgresSearch.searchSegues(query, { limit: params.limit, log: false });
  // Fewer than two names matched catalog songs; the site's search would quietly
  // fall back to a show search, which isn't a segue match.
  if (!results)
    return { invalid: 'sequence: couldn\'t match two songs from the catalog; separate song names with ">"' };

  const data: SegueMatch[] = results
    .filter((result) => result.url?.startsWith("/shows/") && result.date)
    .map((result) => ({
      show: { slug: result.url.slice("/shows/".length), date: (result.date ?? "").slice(0, 10) },
      venueName: result.venueName ?? "",
      set: result.setInfo ?? null,
    }));
  return { data, nextCursor: null };
});
