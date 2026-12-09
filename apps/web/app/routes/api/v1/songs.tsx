import { songListParams } from "@bip/domain";
import { fetchFilteredSongs } from "~/lib/song-utilities";
import { isFilteredSongListing } from "~/server/api-v1/filtered";
import { apiV1Loader } from "~/server/api-v1/handler";
import { toSongSummary } from "~/server/api-v1/mappers";
import { toSiteSongFilterUrl } from "~/server/api-v1/song-filters";

// GET /api/v1/songs — the whole catalog in one response, with the site's filters.
export const loader = apiV1Loader({ params: songListParams, filtered: isFilteredSongListing }, async ({ params }) => {
  const filter = await toSiteSongFilterUrl(params);
  if ("invalid" in filter) return filter;
  // fetchFilteredSongs caches by the same normalized key the site uses, and song
  // edits already invalidate it. An empty context: v1 has no "attended" filter.
  const songs = await fetchFilteredSongs(filter.url, {});
  return { data: songs.map(toSongSummary), nextCursor: null };
});
