import { FilterNav } from "~/components/filter-nav";
import { yearOptions } from "~/lib/song-filters";

interface YearFilterNavProps {
  currentYear?: number | null;
  basePath: string;
  showAllButton?: boolean;
  additionalText?: string;
  parameters?: string[];
  currentURLParameters?: URLSearchParams;
  /** Optional per-year show counts (year → count). Rendered beside each year. */
  counts?: Record<number, number>;
  /**
   * Explicit count for the "All" button. Defaults to the sum of `counts`
   * (correct when the All view is uncapped). Callers that cap their All
   * view (e.g. top-rated's 100-row limit) pass the capped total here.
   */
  allCount?: number;
}

export function YearFilterNav({
  currentYear,
  basePath,
  showAllButton,
  additionalText,
  parameters,
  currentURLParameters,
  counts,
  allCount,
}: YearFilterNavProps) {
  // Oldest first, worked out at render so a long-running server picks up a new year.
  const years = yearOptions()
    .reverse()
    .map((o) => o.value);
  const filterCounts: Record<string, number> | undefined = counts
    ? Object.fromEntries(years.map((y) => [String(y), counts[Number(y)] ?? 0]))
    : undefined;
  const resolvedAllCount = allCount ?? (counts ? Object.values(counts).reduce((sum, n) => sum + n, 0) : undefined);

  return (
    <FilterNav
      title="Filter by Year"
      filters={years.map(String)}
      currentFilter={currentYear ? String(currentYear) : null}
      basePath={basePath}
      showAllButton={showAllButton}
      subtitle={`${years.length} years`}
      additionalText={additionalText}
      parameters={parameters}
      currentURLParameters={currentURLParameters}
      filterCounts={filterCounts}
      allCount={resolvedAllCount}
    />
  );
}
