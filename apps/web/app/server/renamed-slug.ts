import type { SlugEntity } from "@bip/core";
import { notFound } from "~/lib/errors";
import { services } from "~/server/services";

const SHOW_DATE_PREFIX = /^(\d{4}-\d{2}-\d{2})-/;

/**
 * The URL to send an old slug to, keeping the rest of the path (a song tab) and the
 * query string. Null when the slug was never renamed.
 */
export async function renamedSlugLocation(request: Request, entity: SlugEntity, slug: string): Promise<string | null> {
  let target = await services.slugRedirects.resolve(entity, slug);

  // A show's slug is its date plus its venue, so renaming or merging a venue
  // renames every show there. When that wasn't recorded, the date still names the
  // show, as long as only one show was played that day.
  if (!target && entity === "SHOW") {
    const date = slug.match(SHOW_DATE_PREFIX)?.[1];
    if (date) {
      const shows = await services.shows.findByDate(date);
      if (shows.length === 1 && shows[0].slug !== slug) target = shows[0].slug;
    }
  }

  if (!target) return null;
  const url = new URL(request.url);
  return `${url.pathname.replace(`/${slug}`, `/${target}`)}${url.search}`;
}

/** Throws a 301 to the renamed page, or a 404 when the slug was never in use. */
export async function notFoundUnlessRenamed(request: Request, entity: SlugEntity, slug: string): Promise<never> {
  const location = await renamedSlugLocation(request, entity, slug);
  if (location) throw new Response(null, { status: 301, headers: { Location: location } });
  throw notFound();
}
