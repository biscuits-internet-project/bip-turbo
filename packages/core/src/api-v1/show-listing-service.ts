import type { Show, Venue } from "@bip/domain";
import type { Prisma } from "@prisma/client";
import type { DbClient } from "../_shared/database/models";
import { mapDbShowToDomainEntity } from "../_shared/show-mapper";
import { NON_STUB_SHOWS_WHERE, SHOW_ORDER_ASC, SHOW_ORDER_DESC, STATS_SHOWS_WHERE } from "../_shared/show-ordering";

export type ShowListingQuery = {
  year?: number;
  /** Inclusive YYYY-MM-DD bounds. */
  from?: string;
  to?: string;
  venueSlug?: string;
  state?: string;
  country?: string;
  /** "MM-DD": the same day in any year. */
  monthDay?: string;
  songSlug?: string;
  musicianSlug?: string;
  statsOnly: boolean;
  updatedSince?: Date;
  sort: "date" | "rating";
  order: "asc" | "desc";
  offset: number;
  /** null returns every match (callers that filter further in memory). */
  limit: number | null;
};

export type ListedShow = Show & { venue: Venue };

/**
 * The show listing behind the public API's /shows and /venues/:slug. Server-side
 * filters the website applies in the browser, so this is its own query; ordering
 * and the stats predicate still come from the shared show-ordering helpers.
 */
export class ShowListingService {
  constructor(private readonly db: DbClient) {}

  async list(query: ShowListingQuery): Promise<{ shows: ListedShow[]; hasMore: boolean }> {
    const rows = await this.db.show.findMany({
      where: { AND: buildWhere(query) },
      orderBy: buildOrder(query),
      include: { venue: true },
      skip: query.offset,
      take: query.limit === null ? undefined : query.limit + 1,
    });

    const hasMore = query.limit !== null && rows.length > query.limit;
    const page = hasMore ? rows.slice(0, query.limit ?? undefined) : rows;
    return {
      shows: page.map((row) => {
        const show = mapDbShowToDomainEntity(row);
        return { ...show, venue: mapVenue(row.venue) } as ListedShow;
      }),
      hasMore,
    };
  }
}

function buildWhere(query: ShowListingQuery): Prisma.ShowWhereInput[] {
  const where: Prisma.ShowWhereInput[] = [NON_STUB_SHOWS_WHERE];
  if (query.statsOnly) where.push(STATS_SHOWS_WHERE);
  if (query.year !== undefined) where.push({ date: { gte: `${query.year}-01-01`, lte: `${query.year}-12-31` } });
  if (query.from) where.push({ date: { gte: query.from } });
  if (query.to) where.push({ date: { lte: query.to } });
  if (query.monthDay) where.push({ date: { endsWith: `-${query.monthDay}` } });
  if (query.venueSlug) where.push({ venue: { slug: query.venueSlug } });
  if (query.state) where.push({ venue: { state: { equals: query.state, mode: "insensitive" } } });
  if (query.country) where.push({ venue: { country: { equals: query.country, mode: "insensitive" } } });
  if (query.songSlug) where.push({ tracks: { some: { song: { slug: query.songSlug } } } });
  if (query.musicianSlug) where.push({ showMusicians: { some: { musician: { slug: query.musicianSlug } } } });
  if (query.updatedSince) where.push({ contentUpdatedAt: { gte: query.updatedSince } });
  // Unrated shows store average_rating 0, which would sort them as the lowest
  // rated; a rating order lists only shows someone has rated.
  if (query.sort === "rating") where.push({ ratingsCount: { gt: 0 } });
  return where;
}

function buildOrder(query: ShowListingQuery): Prisma.ShowOrderByWithRelationInput[] {
  if (query.sort === "rating") {
    return [{ averageRating: { sort: query.order, nulls: "last" } }, ...SHOW_ORDER_DESC];
  }
  return query.order === "asc" ? SHOW_ORDER_ASC : SHOW_ORDER_DESC;
}

type DbVenueRow = NonNullable<Prisma.ShowGetPayload<{ include: { venue: true } }>["venue"]>;

function mapVenue(venue: DbVenueRow | null): Venue {
  // NON_STUB_SHOWS_WHERE guarantees a venue; the fallback only satisfies the type.
  return {
    id: venue?.id ?? "",
    name: venue?.name ?? "",
    slug: venue?.slug ?? "",
    city: venue?.city ?? "",
    state: venue?.state ?? null,
    country: venue?.country ?? "",
    createdAt: venue ? new Date(venue.createdAt) : new Date(0),
    updatedAt: venue ? new Date(venue.updatedAt) : new Date(0),
    timesPlayed: 0,
  };
}
