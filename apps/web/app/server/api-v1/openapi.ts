import {
  apiShowSchema,
  apiSongSchema,
  apiV1JsonSchema,
  apiVenueSchema,
  detailEnvelope,
  detailParams,
  errorSchema,
  listEnvelope,
  performanceListParams,
  performanceSchema,
  searchQueryParams,
  searchResultSchema,
  segueMatchSchema,
  segueParams,
  showListParams,
  showSummarySchema,
  songListParams,
  songSummarySchema,
  venueListParams,
  venueShowsParams,
} from "@bip/domain";
import { z } from "zod";
import { RATE_LIMIT_DEFAULTS } from "~/lib/rate-limit-defaults";

type Endpoint = {
  path: string;
  summary: string;
  description?: string;
  params: z.ZodType;
  response: z.ZodType;
};

const venueWithShows = detailEnvelope(z.object({ venue: apiVenueSchema, shows: z.array(showSummarySchema) })).extend({
  nextCursor: z.string().nullable().describe("Cursor for the next page of shows"),
});

/** One entry per /api/v1 route; a test checks this against routes.ts. */
export const API_V1_ENDPOINTS: Endpoint[] = [
  {
    path: "/shows",
    summary: "List shows",
    description:
      "Newest first by default. Counts only shows in statistics unless statsOnly=false, or unless updated_since is set. " +
      "updated_since returns shows whose facts, lineup or setlist changed at or after the time; rating changes and deleted shows are not reported. " +
      "Poll from a few minutes before your previous poll: an edit is stamped when it starts saving, so one that finishes during a poll can carry an earlier time. " +
      "Send UTC times ending in Z, or encode the + of an offset as %2B. " +
      "A time before the API launched (December 2026) can also return shows whose setlists didn't change. " +
      "sort=rating lists only shows with at least one rating.",
    params: showListParams,
    response: listEnvelope(showSummarySchema),
  },
  {
    path: "/shows/{slug}",
    summary: "One show with its setlist",
    params: detailParams,
    response: detailEnvelope(apiShowSchema),
  },
  {
    path: "/songs",
    summary: "The song catalog",
    description: "Every song in one response. Filters match the /songs page on the site.",
    params: songListParams,
    response: listEnvelope(songSummarySchema),
  },
  {
    path: "/songs/{slug}",
    summary: "One song with play statistics",
    params: detailParams,
    response: detailEnvelope(apiSongSchema),
  },
  {
    path: "/songs/{slug}/performances",
    summary: "Every performance of a song",
    params: performanceListParams,
    response: listEnvelope(performanceSchema),
  },
  {
    path: "/venues",
    summary: "List venues",
    params: venueListParams,
    response: listEnvelope(apiVenueSchema),
  },
  {
    path: "/venues/{slug}",
    summary: "One venue and its shows",
    params: venueShowsParams,
    response: venueWithShows,
  },
  {
    path: "/search",
    summary: "Search shows, songs and venues",
    description: `Counts against the search budget (${RATE_LIMIT_DEFAULTS.search} requests a minute).`,
    params: searchQueryParams,
    response: listEnvelope(searchResultSchema),
  },
  {
    path: "/segues",
    summary: "Find shows where songs segued in order",
    description:
      "For example sequence=Basis > Helicopters. venue takes a venue slug. " +
      "Each match is one run of the sequence, so a show where it ran in two sets appears once per set. " +
      `Counts against the search budget (${RATE_LIMIT_DEFAULTS.search} requests a minute).`,
    params: segueParams,
    response: listEnvelope(segueMatchSchema),
  },
];

const ERROR_RESPONSES = {
  "400": "A parameter is unknown or invalid",
  "401": "Missing, invalid or non-API-key credential",
  "404": "Not found",
  "429": "Over the rate limit; see Retry-After",
} as const;

function queryParameters(schema: z.ZodType) {
  const json = apiV1JsonSchema(schema, "input") as {
    properties?: Record<string, Record<string, unknown>>;
    required?: string[];
  };
  return Object.entries(json.properties ?? {}).map(([name, property]) => ({
    name,
    in: "query",
    required: json.required?.includes(name) ?? false,
    schema: property,
  }));
}

function pathParameters(path: string) {
  return [...path.matchAll(/\{(\w+)\}/g)].map(([, name]) => ({
    name,
    in: "path",
    required: true,
    schema: { type: "string" },
  }));
}

export function buildOpenApiSpec(): Record<string, unknown> {
  const errorBody = { "application/json": { schema: apiV1JsonSchema(errorSchema, "output") } };
  const rateLimitHeaders = {
    "RateLimit-Limit": { schema: { type: "integer" }, description: "Requests allowed per minute" },
    "RateLimit-Remaining": { schema: { type: "integer" }, description: "Requests left this minute" },
    "RateLimit-Reset": { schema: { type: "integer" }, description: "Seconds until the budget resets" },
  };

  const paths = Object.fromEntries(
    API_V1_ENDPOINTS.map((endpoint) => [
      endpoint.path,
      {
        get: {
          summary: endpoint.summary,
          ...(endpoint.description ? { description: endpoint.description } : {}),
          parameters: [...pathParameters(endpoint.path), ...queryParameters(endpoint.params)],
          responses: {
            "200": {
              description: "OK",
              headers: rateLimitHeaders,
              content: { "application/json": { schema: apiV1JsonSchema(endpoint.response, "output") } },
            },
            ...Object.fromEntries(
              Object.entries(ERROR_RESPONSES).map(([status, description]) => [
                status,
                { description, content: errorBody },
              ]),
            ),
          },
        },
      },
    ]),
  );

  return {
    openapi: "3.1.0",
    info: {
      title: "Biscuits Internet Project API",
      version: "1.0.0",
      description:
        `Read-only Disco Biscuits setlist data. Send a personal API key as "Authorization: Bearer <key>". ` +
        `${RATE_LIMIT_DEFAULTS.v1} requests a minute per user; search and segues ${RATE_LIMIT_DEFAULTS.search} a minute; ` +
        `filtered catalog listings also count against ${RATE_LIMIT_DEFAULTS.filteredListing} filtered listings a minute. ` +
        "Credit required: Setlist data from the Biscuits Internet Project (discobiscuits.net). See https://discobiscuits.net/developers",
    },
    servers: [{ url: "https://discobiscuits.net/api/v1" }],
    security: [{ bearerAuth: [] }],
    components: { securitySchemes: { bearerAuth: { type: "http", scheme: "bearer" } } },
    paths,
  };
}
