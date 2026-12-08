import { resolveLast10ShowsDateRange } from "~/lib/performance-filter-params";
import { SONG_FILTERS } from "~/lib/song-filters";

export type DateRange = { from?: string; to?: string };

const day = (date: Date) => date.toISOString().slice(0, 10);

/**
 * A site time-range key (a year, an era, `thisYear`, `last10shows`) as inclusive
 * YYYY-MM-DD bounds, or null when the key doesn't exist.
 */
export async function resolveTimeRange(key: string): Promise<DateRange | null> {
  if (key === "last10shows") {
    const range = await resolveLast10ShowsDateRange();
    return range ? { from: day(range.startDate) } : {};
  }
  const filter = Object.hasOwn(SONG_FILTERS, key) ? SONG_FILTERS[key] : undefined;
  if (!filter) return null;
  return {
    from: filter.startDate ? day(filter.startDate) : undefined,
    to: filter.endDate ? day(filter.endDate) : undefined,
  };
}

/** The tighter of two inclusive date bounds. */
export function laterOf(a?: string, b?: string): string | undefined {
  if (!a) return b;
  if (!b) return a;
  return a > b ? a : b;
}

export function earlierOf(a?: string, b?: string): string | undefined {
  if (!a) return b;
  if (!b) return a;
  return a < b ? a : b;
}
