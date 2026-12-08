/**
 * Which v1 requests are filtered whole-catalog listings, charged against the
 * site's `filteredListing` budget as well as `v1`. Each filter combination is
 * its own cache entry, so walking the combinations recomputes the catalog.
 */

const PAGING_KEYS = new Set(["sort", "order", "limit", "cursor"]);
const SHOW_MEDIA_KEYS = ["photos", "youtube", "nugs", "archive", "relisten"] as const;

function hasFilter(params: Record<string, unknown>, ignore: Set<string> = new Set()): boolean {
  return Object.entries(params).some(([key, value]) => value !== undefined && !ignore.has(key));
}

export function isFilteredSongListing(params: Record<string, unknown>): boolean {
  return hasFilter(params);
}

export function isFilteredPerformanceListing(params: Record<string, unknown>): boolean {
  return hasFilter(params, PAGING_KEYS);
}

export function isFilteredShowListing(params: Record<string, unknown>): boolean {
  return SHOW_MEDIA_KEYS.some((key) => params[key] !== undefined);
}
