import { SEO_CONFIG } from "./seo";

/**
 * A route's `handle` may name the page it duplicates. Without one, a page is
 * canonical at its own path.
 */
export interface CanonicalHandle {
  canonicalPath?: (params: Record<string, string | undefined>) => string;
}

interface CanonicalMatch {
  params: Record<string, string | undefined>;
  handle?: unknown;
}

/**
 * The absolute canonical URL for a page: its path with no query string, since
 * every param on this site (media filters, `view`, `tab`, tracking tags) shows a
 * different slice of the same page. A trailing slash is dropped because React
 * Router renders `/songs/` and `/songs` alike.
 */
export function canonicalUrl(pathname: string, matches: CanonicalMatch[]): string {
  const leaf = matches[matches.length - 1];
  const override = (leaf?.handle as CanonicalHandle | undefined)?.canonicalPath;
  const path = override ? override(leaf.params) : pathname.replace(/\/+$/, "");
  return `${SEO_CONFIG.url}${path === "/" ? "" : path}`;
}
