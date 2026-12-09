import { z } from "zod";

/**
 * Query parameters for the public API (/api/v1). Every schema is strict, so a
 * misspelled or unsupported parameter is a 400 instead of being silently ignored.
 * Names match the website's own filter params so the two filter the same way.
 */

/** The site's position/attribute toggles (song-filters.ts), minus the personal `attended`. */
export const TOGGLE_FILTER_KEYS = [
  "setOpener",
  "setCloser",
  "encore",
  "segueIn",
  "segueOut",
  "standalone",
  "split",
  "inverted",
  "dyslexic",
  "unfinished",
  "beginningOnly",
  "middleOnly",
  "endingOnly",
  "jamChart",
  "allTimer",
] as const;

export type ToggleFilterKey = (typeof TOGGLE_FILTER_KEYS)[number];

export const DEFAULT_LIMIT = 100;
export const MAX_LIMIT = 500;

const isoDate = z.iso.date();
const slug = z.string().regex(/^[\w-]+$/, "must be a slug");
const yesNo = z.enum(["yes", "no"]).transform((value) => value === "yes");
const trueFalse = z.enum(["true", "false"]).transform((value) => value === "true");
const limit = z.coerce.number().int().min(1).max(MAX_LIMIT).default(DEFAULT_LIMIT);
const cursor = z.string().refine((value) => decodeCursor(value) !== null, "is not a valid cursor");
/** A site time-range key (a year, an era, `thisYear`, `last10shows`); the route checks it exists. */
const timeRange = z.string().regex(/^[\w-]+$/, "must be a time range key");
const toggleFilters = z
  .string()
  .transform((value) => value.split(",").filter(Boolean))
  .pipe(z.array(z.enum(TOGGLE_FILTER_KEYS)).min(1));
const order = z.enum(["asc", "desc"]);
const sort = z.enum(["date", "rating"]);

export const showListParams = z.strictObject({
  year: z.coerce.number().int().min(1990).max(2100).optional(),
  from: isoDate.optional(),
  to: isoDate.optional(),
  timeRange: timeRange.optional(),
  venue: slug.optional(),
  state: z.string().min(1).max(100).optional(),
  country: z.string().min(1).max(100).optional(),
  monthDay: z
    .string()
    .regex(/^\d{2}-\d{2}$/, "must be MM-DD")
    .optional(),
  song: slug.optional(),
  musician: slug.optional(),
  statsOnly: trueFalse.optional(),
  photos: yesNo.optional(),
  youtube: yesNo.optional(),
  nugs: yesNo.optional(),
  archive: yesNo.optional(),
  relisten: yesNo.optional(),
  updated_since: z.iso.datetime({ offset: true }).optional(),
  sort: sort.default("date"),
  order: order.default("desc"),
  limit,
  cursor: cursor.optional(),
});

const songFilterShape = {
  timeRange: timeRange.optional(),
  year: timeRange.optional(),
  era: timeRange.optional(),
  played: z.enum(["all", "notPlayed"]).optional(),
  author: slug.optional(),
  kind: z.enum(["original", "cover", "mashup", "improvisation"]).optional(),
  musician: slug.optional(),
  filters: toggleFilters.optional(),
  monthDay: z
    .string()
    .regex(/^\d{2}-\d{2}$/, "must be MM-DD")
    .optional(),
};

export const songListParams = z.strictObject(songFilterShape);

// `played` picks songs by whether they were ever played; every performance was.
const { played: _played, ...performanceFilterShape } = songFilterShape;

export const performanceListParams = z.strictObject({
  ...performanceFilterShape,
  sort: sort.default("date"),
  limit,
  cursor: cursor.optional(),
});

export const venueListParams = z.strictObject({
  q: z.string().min(1).max(200).optional(),
  state: z.string().min(1).max(100).optional(),
  country: z.string().min(1).max(100).optional(),
});

export const venueShowsParams = z.strictObject({
  limit,
  cursor: cursor.optional(),
});

export const detailParams = z.strictObject({});

export const searchQueryParams = z.strictObject({
  q: z.string().trim().min(2).max(200),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});

export const segueParams = z.strictObject({
  // 200 is the search service's query cap.
  sequence: z.string().trim().min(3).max(200),
  venue: slug.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export type ShowListParams = z.infer<typeof showListParams>;
export type SongListParams = z.infer<typeof songListParams>;
export type PerformanceListParams = z.infer<typeof performanceListParams>;
export type VenueListParams = z.infer<typeof venueListParams>;
export type VenueShowsParams = z.infer<typeof venueShowsParams>;
export type SearchQueryParams = z.infer<typeof searchQueryParams>;
export type SegueParams = z.infer<typeof segueParams>;

export type ParamErrorCode = "unknown_parameter" | "invalid_parameter";

export type ParseParamsResult<T> = { ok: true; value: T } | { ok: false; code: ParamErrorCode; message: string };

export function parseParams<T>(schema: z.ZodType<T>, url: URL): ParseParamsResult<T> {
  // No prototype, so a param named `toString` or `__proto__` is an ordinary key.
  const raw: Record<string, string> = Object.create(null);
  for (const [key, value] of url.searchParams) {
    if (Object.hasOwn(raw, key))
      return { ok: false, code: "invalid_parameter", message: `${key} may only be given once` };
    raw[key] = value;
  }

  const result = schema.safeParse(raw);
  if (result.success) return { ok: true, value: result.data };

  const unknown = result.error.issues.find((issue) => issue.code === "unrecognized_keys");
  if (unknown && unknown.code === "unrecognized_keys") {
    return { ok: false, code: "unknown_parameter", message: `Unknown parameter: ${unknown.keys.join(", ")}` };
  }
  const issue = result.error.issues[0];
  const name = issue?.path.join(".") || "query";
  return { ok: false, code: "invalid_parameter", message: `${name}: ${issue?.message ?? "invalid"}` };
}

/** Opaque to clients; an offset underneath. */
export function encodeCursor(offset: number): string {
  return Buffer.from(String(offset), "utf8").toString("base64url");
}

export function decodeCursor(cursor: string): number | null {
  if (!/^[A-Za-z0-9_-]+$/.test(cursor)) return null;
  const decoded = Buffer.from(cursor, "base64url").toString("utf8");
  if (!/^\d+$/.test(decoded)) return null;
  const offset = Number(decoded);
  return Number.isSafeInteger(offset) ? offset : null;
}
