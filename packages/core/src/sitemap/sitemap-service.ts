import type { DbClient } from "../_shared/database/models";

export interface SitemapUrl {
  path: string;
  /** Last edit as `YYYY-MM-DD`, when the record tracks one. */
  lastmod?: string;
}

/**
 * Pages that don't come from a table. Edit pages, auth, profiles and the API stay
 * out: they're behind sign-in or have nothing to index.
 */
const STATIC_PATHS = [
  "/",
  "/shows",
  "/shows/tour-dates",
  "/shows/top-rated",
  "/shows/stats",
  "/songs",
  "/songs/all-timers",
  "/songs/jam-charts",
  "/songs/histories",
  "/songs/recent",
  "/songs/this-year",
  "/venues",
  "/musicians",
  "/blog",
  "/about",
  "/community",
  "/resources",
  "/resources/band-history",
  "/resources/chemical-warfare-brigade",
  "/resources/hot-air-balloon",
  "/resources/media",
  "/resources/mixes",
  "/resources/movie-scores",
  "/resources/music",
  "/resources/perfume",
  "/resources/revolution-in-motion",
  "/resources/side-projects",
  "/resources/think-tank",
  "/resources/tractorbeam",
  "/resources/touchdowns",
];

interface Row {
  path: string;
  lastmod: Date | null;
}

/**
 * Every public page worth a crawler's visit, read from the database so the
 * sitemap can't fall behind new shows or renamed slugs. Records with nothing to
 * show (a song never played, a venue with no shows, an author with no songs)
 * are left out.
 */
export class SitemapService {
  constructor(private readonly db: DbClient) {}

  async urls(): Promise<SitemapUrl[]> {
    const rows = await this.db.$queryRaw<Row[]>`
      SELECT '/shows/' || slug AS path, updated_at AS lastmod FROM shows WHERE slug IS NOT NULL
      UNION ALL
      SELECT DISTINCT '/shows/year/' || substr(date, 1, 4), NULL::timestamp FROM shows
      UNION ALL
      SELECT DISTINCT '/on-this-day/' || substr(date, 6, 5), NULL::timestamp FROM shows
      UNION ALL
      SELECT '/songs/' || s.slug, s.updated_at FROM songs s
        WHERE EXISTS (SELECT 1 FROM tracks t WHERE t.song_id = s.id)
      UNION ALL
      SELECT '/venues/' || v.slug, v.updated_at FROM venues v
        WHERE EXISTS (SELECT 1 FROM shows sh WHERE sh.venue_id = v.id)
      UNION ALL
      SELECT '/musicians/' || slug, updated_at FROM musicians
      UNION ALL
      SELECT '/authors/' || a.slug, a.updated_at FROM authors a
        WHERE EXISTS (SELECT 1 FROM song_authors sa WHERE sa.author_id = a.id)
      UNION ALL
      SELECT '/blog/' || slug, updated_at FROM blog_posts WHERE state = 'published'
    `;

    return [
      ...STATIC_PATHS.map((path) => ({ path })),
      ...rows
        .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
        .map((row) =>
          row.lastmod ? { path: row.path, lastmod: row.lastmod.toISOString().slice(0, 10) } : { path: row.path },
        ),
    ];
  }
}
