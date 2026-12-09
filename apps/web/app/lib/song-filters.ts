import { DRUMMER_ERA_INFO, eraDateWindow, START_YEAR } from "@bip/domain";

export interface SongFilterConfig {
  label: string;
  startDate?: Date;
  endDate?: Date;
}

function yearFilter(year: number): SongFilterConfig {
  return {
    label: String(year),
    startDate: new Date(`${year}-01-01`),
    endDate: new Date(`${year}-12-31`),
  };
}

// Drummer-era options derived from DRUMMER_ERA_INFO so the boundary dates live in
// one place; `triscuits` is a special short window, not a drummer era.
const drummerEraFilters: Record<string, SongFilterConfig> = Object.fromEntries(
  DRUMMER_ERA_INFO.map((info) => [info.filterKey, { label: info.filterLabel, ...eraDateWindow(info) }]),
);

const eraFilters: Record<string, SongFilterConfig> = {
  ...drummerEraFilters,
  triscuits: { label: "Triscuits", startDate: new Date("2000-03-11"), endDate: new Date("2000-07-12") },
};

/**
 * The date window for a time-range key: a year from START_YEAR through the
 * current year, an era, or `thisYear`. Years are worked out from `now` on every
 * call, so a server that keeps running past New Year's picks up the new year.
 * Returns undefined for anything else (`last10shows` is resolved by a query).
 */
export function songFilter(key: string, now: Date = new Date()): SongFilterConfig | undefined {
  const currentYear = now.getFullYear();
  if (key === "thisYear") return yearFilter(currentYear);
  if (/^\d{4}$/.test(key)) {
    const year = Number(key);
    return year >= START_YEAR && year <= currentYear ? yearFilter(year) : undefined;
  }
  return Object.hasOwn(eraFilters, key) ? eraFilters[key] : undefined;
}

/** Years from the current one back to START_YEAR, worked out from `now` on every call. */
export function yearOptions(now: Date = new Date()): { value: string; label: string }[] {
  return Array.from({ length: now.getFullYear() - START_YEAR + 1 }, (_, i) => {
    const year = String(now.getFullYear() - i);
    return { value: year, label: year };
  });
}

export const ERA_OPTIONS = Object.entries(eraFilters).map(([value, config]) => ({
  value,
  label: config.label,
}));

/** The Time Range dropdown's groups. A function so the Years group includes the current year. */
export function timeRangeGroups(now: Date = new Date()) {
  return [
    {
      label: "Recent",
      options: [
        { value: "last10shows", label: "Last 10 Shows" },
        { value: "thisYear", label: "This Year" },
      ],
    },
    {
      label: "Eras",
      options: ERA_OPTIONS,
    },
    {
      label: "Years",
      options: yearOptions(now),
    },
  ];
}

/**
 * Extract the timeRange value from URL search params, accepting year/era as fallbacks
 * for bookmarked URLs.
 */
export function getTimeRangeParam(params: URLSearchParams): string | null {
  return params.get("timeRange") || params.get("year") || params.get("era") || null;
}

/**
 * Tag filters shared between /songs, /songs/all-timers, and /songs/$slug.
 * Used by PerformanceFilterControls for the toggle chip UI and by the
 * server-side API endpoints for filtering.
 */
export const TOGGLE_FILTER_DEFINITIONS = [
  { key: "setOpener", label: "Set Opener" },
  { key: "setCloser", label: "Set Closer" },
  { key: "encore", label: "Encore" },
  { key: "segueIn", label: "Segue In" },
  { key: "segueOut", label: "Segue Out" },
  { key: "standalone", label: "Standalone" },
  { key: "split", label: "Split" },
  { key: "inverted", label: "Inverted" },
  { key: "dyslexic", label: "Dyslexic" },
  { key: "unfinished", label: "Unfinished" },
  { key: "beginningOnly", label: "Beginning Only" },
  { key: "middleOnly", label: "Middle Only" },
  { key: "endingOnly", label: "Ending Only" },
  { key: "jamChart", label: "Jam Chart" },
  { key: "allTimer", label: "All-Timer" },
  { key: "attended", label: "Attended" },
] as const;

/**
 * Groups the toggle chips into labeled popovers so the filter row stays a
 * single compact strip of buttons as filters accumulate. Each group renders as
 * one popover button (with an active-count badge) holding its chips; labels
 * come from TOGGLE_FILTER_DEFINITIONS (the canonical key→label source). Every
 * toggle key except `attended` belongs to exactly one group — `attended` is a
 * personal on/off, so it renders as a standalone chip rather than in a group.
 */
export const TOGGLE_FILTER_GROUPS = [
  { label: "Quality", keys: ["jamChart", "allTimer"] },
  { label: "Position", keys: ["setOpener", "setCloser", "encore"] },
  {
    label: "Attributes",
    keys: [
      "split",
      "standalone",
      "segueIn",
      "segueOut",
      "inverted",
      "dyslexic",
      "unfinished",
      "beginningOnly",
      "middleOnly",
      "endingOnly",
    ],
  },
] as const;

/** The personal toggle rendered on its own (not in a group popover). */
export const STANDALONE_TOGGLE_KEY = "attended";
