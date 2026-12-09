import { searchQueryParams } from "@bip/domain";
import { apiV1Loader } from "~/server/api-v1/handler";
import { toSearchResult } from "~/server/api-v1/mappers";
import { services } from "~/server/services";

// GET /api/v1/search?q= — the site's search: shows, songs, venues, dates.
// On the search budget, and never written to the site's search history.
// Track hits aren't exposed, so the search is asked for the most it returns and
// the exposed results are trimmed to the caller's limit.
const SEARCH_FETCH_LIMIT = 100;

export const loader = apiV1Loader({ params: searchQueryParams, bucket: "search" }, async ({ params }) => {
  const { results } = await services.postgresSearch.search(params.q, { limit: SEARCH_FETCH_LIMIT, log: false });
  const data = results
    .map(toSearchResult)
    .filter((result) => result !== null)
    .slice(0, params.limit);
  return { data, nextCursor: null };
});
