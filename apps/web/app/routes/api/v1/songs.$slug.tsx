import { detailParams } from "@bip/domain";
import { apiV1Loader } from "~/server/api-v1/handler";
import { toApiSong } from "~/server/api-v1/mappers";
import { services } from "~/server/services";

// GET /api/v1/songs/:slug — one song with its play statistics. Never its text.
export const loader = apiV1Loader({ params: detailParams }, async ({ routeParams }) => {
  const song = await services.songs.findBySlug(routeParams.slug ?? "");
  return song ? { data: toApiSong(song) } : { notFound: "Song not found" };
});
