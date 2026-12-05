import type { DbClient } from "../_shared/database/models";

export type SlugEntity = "SHOW" | "SONG" | "VENUE";

/**
 * Old slugs of renamed shows, songs and venues, so links and search results that
 * still carry an old URL get a 301 to the current page rather than a 404. A
 * database trigger records each rename (see the `record_slug_redirect` migration),
 * so every path that changes a slug is covered.
 */
export class SlugRedirectService {
  constructor(private readonly db: DbClient) {}

  /** The current slug an old slug now redirects to, or null when it was never renamed. */
  async resolve(entityType: SlugEntity, oldSlug: string): Promise<string | null> {
    const row = await this.db.slugRedirect.findUnique({
      where: { entityType_oldSlug: { entityType, oldSlug } },
      select: { newSlug: true },
    });
    return row?.newSlug ?? null;
  }
}
