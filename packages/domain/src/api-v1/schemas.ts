import { z } from "zod";

/**
 * Response shapes of the public API (/api/v1). These are the contract outside
 * developers build against, kept apart from the internal models on purpose: v1
 * only ever gains fields, so renaming something internally must not rename it
 * here. Nothing about users and no song text (lyrics, tabs, notes, history) ever
 * belongs in these shapes.
 */

const isoDate = z.string().describe("YYYY-MM-DD");
const timestamp = z.string().describe("ISO 8601, UTC");

export const venueSummarySchema = z.object({
  slug: z.string(),
  name: z.string(),
  city: z.string(),
  state: z.string().nullable(),
  country: z.string(),
});

export const apiVenueSchema = venueSummarySchema.extend({
  showCount: z.number().int().describe("Shows counted in statistics"),
  firstShowDate: isoDate.nullable(),
  lastShowDate: isoDate.nullable(),
});

export const showSummarySchema = z.object({
  slug: z.string(),
  date: isoDate,
  dayOrder: z.number().int().nullable().describe("Order among shows on the same date"),
  venue: venueSummarySchema.nullable(),
  countForStats: z.boolean(),
  rating: z.number().nullable(),
  ratingsCount: z.number().int(),
  updatedAt: timestamp.describe("Last change to the show's facts or setlist (ratings excluded)"),
});

export const songRefSchema = z.object({ slug: z.string(), title: z.string() });

export const apiTrackSchema = z.object({
  position: z.number().int(),
  song: songRefSchema,
  segue: z.string().nullable().describe('Segue into the next track, e.g. ">" or "->"'),
  note: z.string().nullable().describe("Curated note on a standout version"),
  footnotes: z.array(z.string()),
  flags: z.array(z.string()),
  allTimer: z.boolean(),
  jamChart: z.boolean(),
  duration: z.number().int().nullable().describe("Track length in seconds, when known"),
});

export const apiSetSchema = z.object({
  label: z.string(),
  tracks: z.array(apiTrackSchema),
});

export const apiShowSchema = showSummarySchema.extend({
  notes: z.string().nullable(),
  sets: z.array(apiSetSchema),
});

export const authorRefSchema = z.object({ slug: z.string(), name: z.string() });

export const songSummarySchema = z.object({
  slug: z.string(),
  title: z.string(),
  kind: z.enum(["original", "cover", "mashup", "improvisation"]).nullable(),
  authors: z.array(authorRefSchema),
  timesPlayed: z.number().int(),
  debutDate: isoDate.nullable(),
  lastPlayedDate: isoDate.nullable(),
  showsSinceLastPlayed: z.number().int().nullable(),
  guitarTabsUrl: z.string().nullable(),
});

export const apiSongSchema = songSummarySchema.extend({
  yearlyPlays: z.record(z.string(), z.number()),
  longestGaps: z
    .array(z.object({ shows: z.number().int(), date: isoDate, previousDate: isoDate }))
    .describe("Longest gaps between performances, longest first"),
  averageGapShows: z.number().nullable(),
  medianGapShows: z.number().nullable(),
});

export const performanceSchema = z.object({
  show: z.object({ slug: z.string(), date: isoDate }),
  venue: venueSummarySchema.nullable(),
  set: z.string().nullable(),
  position: z.number().int().nullable(),
  segueIn: z.boolean(),
  segueOut: z.boolean(),
  songBefore: songRefSchema.nullable(),
  songAfter: songRefSchema.nullable(),
  flags: z.array(z.string()),
  allTimer: z.boolean(),
  gap: z.number().int().nullable().describe("Shows since the previous performance"),
});

export const searchResultSchema = z.object({
  type: z.enum(["show", "song", "venue"]),
  slug: z.string(),
  title: z.string(),
  date: isoDate.nullable(),
});

export const segueMatchSchema = z.object({
  show: z.object({ slug: z.string(), date: isoDate }),
  venueName: z.string(),
  set: z.string().nullable(),
});

export const errorSchema = z.object({
  error: z.object({ code: z.string(), message: z.string() }),
});

export function listEnvelope<T extends z.ZodType>(item: T) {
  return z.object({ data: z.array(item), nextCursor: z.string().nullable() });
}

export function detailEnvelope<T extends z.ZodType>(item: T) {
  return z.object({ data: item });
}

export type VenueSummary = z.infer<typeof venueSummarySchema>;
export type ApiVenue = z.infer<typeof apiVenueSchema>;
export type ShowSummary = z.infer<typeof showSummarySchema>;
export type ApiTrack = z.infer<typeof apiTrackSchema>;
export type ApiSet = z.infer<typeof apiSetSchema>;
export type ApiShow = z.infer<typeof apiShowSchema>;
export type SongSummary = z.infer<typeof songSummarySchema>;
export type ApiSong = z.infer<typeof apiSongSchema>;
export type ApiPerformance = z.infer<typeof performanceSchema>;
export type SearchResultItem = z.infer<typeof searchResultSchema>;
export type SegueMatch = z.infer<typeof segueMatchSchema>;
export type ApiError = z.infer<typeof errorSchema>;
