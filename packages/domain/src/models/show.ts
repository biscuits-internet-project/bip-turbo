import { z } from "zod";
import { trackSchema } from "./track";
import { venueSchema } from "./venue";

export const showSchema = z.object({
  id: z.string().uuid(),
  slug: z.string(),
  date: z.string(),
  venueId: z.string().uuid(),
  bandId: z.string().uuid(),
  notes: z.string().nullable(),
  createdAt: z.date(),
  updatedAt: z.date(),
  /** Last change to the show's facts or setlist (ratings excluded). Optional: not every query selects it. */
  contentUpdatedAt: z.date().optional(),
  likesCount: z.number().default(0),
  relistenUrl: z.string().nullable(),
  averageRating: z.number().default(0.0).nullable(),
  ratingsCount: z.number().default(0),
  userRating: z.number().nullable().optional(),
  showPhotosCount: z.number().default(0),
  showYoutubesCount: z.number().default(0),
  reviewsCount: z.number().default(0),
  countForStats: z.boolean().default(true),
  dayOrder: z.number().nullable().optional(),
  duration: z.number().nullable().optional(),
  tracks: z.array(trackSchema).nullable().optional(),
  venue: venueSchema.optional(),
});

export const showMinimalSchema = showSchema.pick({
  id: true,
  slug: true,
  date: true,
  venueId: true,
  dayOrder: true,
  countForStats: true,
});

export interface TourDate {
  venueName: string;
  formattedStartDate: string;
  formattedEndDate: string;
  /** Start time as an ISO-8601 UTC timestamp. */
  date: string;
  /** Start and end as the venue's local calendar date, `YYYY-MM-DD`. */
  startDateLocal: string;
  endDateLocal: string;
  details: string;
  address: string;
  /** Seated's ticket link, which forwards to the ticket seller. */
  ticketUrl: string;
  isSoldOut: boolean;
}

export type Show = z.infer<typeof showSchema>;
export type ShowMinimal = z.infer<typeof showMinimalSchema>;
