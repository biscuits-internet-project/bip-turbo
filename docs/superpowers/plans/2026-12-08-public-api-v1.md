# Public read-only API v1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A documented, stable, read-only REST API at `/api/v1` for shows, setlists, songs, venues, search and segues, open to any personal API key and rate limited per user, with an OpenAPI spec, a `/developers` guidance page linked from the footer, and an "API use" section in `/terms`.

**Architecture:** Thin route files under `apps/web/app/routes/api/v1/` wrapped by one `apiV1Loader` that authenticates (API key or admin key only), rate limits in a new `v1` bucket, validates query params against strict Zod schemas, and serializes the `{ data, nextCursor }` envelope with rate-limit headers. Public response shapes are Zod schemas in `packages/domain/src/api-v1/`, separate from internal models; mappers in the web app translate service results into them. Existing services do the querying; one new core service handles the show listing, and a migration adds `shows.content_updated_at`, maintained by triggers, for `updated_since`.

**Tech Stack:** Bun, React Router v7, Prisma/PostgreSQL, Redis (`services.cache`), Zod 4 (`z.toJSONSchema`), Vitest, Biome, Scalar (API reference, CDN script).

**Spec:** `docs/superpowers/specs/2026-12-08-public-api-design.md`

## Global Constraints

- All endpoints `GET` under `/api/v1`, JSON only, no CORS headers.
- Lists: `{ "data": [...], "nextCursor": string | null }`. Detail: `{ "data": {...} }`. Errors: `{ "error": { "code": string, "message": string } }` with real statuses 400 / 401 / 404 / 429 / 500.
- Unknown query params → 400 `unknown_parameter`.
- Dates `YYYY-MM-DD`; timestamps ISO 8601 UTC.
- Auth: `Authorization: Bearer <key>` only. Accept `apiKey` and `admin` callers; reject `oauth` with 401 `api_key_required`. Missing/invalid → 401 `unauthorized`. 401 messages link `https://discobiscuits.net/developers`.
- Rate limit: bucket `v1`, 300/min per user (`apiCallerIdentity`), raised by the key's `apiLimitPerMinute`. `/api/v1/search` uses the `search` bucket (30/min). Admin exempt. Headers `RateLimit-Limit`, `RateLimit-Remaining`, `RateLimit-Reset` (seconds until window resets) on every 2xx and 429. 429 keeps `Retry-After` + `Cache-Control: no-store`.
- Success responses: `Cache-Control: private, max-age=60`.
- Never in any response: lyrics, `featuredLyric`, `tabs`, song `notes`, song `history`, anything about users (ids, usernames, ratings by user, attendance, reviews). `guitarTabsUrl` is included.
- Excluded params: `attended`, `excludeStart`, `excludeEnd` (they are 400 `unknown_parameter`).
- Statistics only over `count_for_stats = TRUE` shows via `statsShowsSql` / `STATS_SHOWS_WHERE`. Show ordering only via `show-ordering.ts` helpers.
- API searches never write `search_histories`.
- Pagination: opaque `cursor` (base64url of the next offset), `limit` default 100, max 500.
- Cache keys live in `packages/domain/src/cache-keys.ts` under `apiV1`, versioned `:v1`, all under the prefix `api-v1:`.
- Pages light mode only. Routes must be registered in `apps/web/app/routes.ts`.
- Biome-format touched files (`make format FILES="..."`). No DB mutation outside the migration.

## Review Focus

1. **A personal key reaching admin or user data through v1** — every v1 response passes through a mapper; no route returns a service object directly. (Task 4 test: songs mapper output never has `lyrics`/`tabs`/`notes`/`history`/`featuredLyric` keys even when the input has them.)
2. **Same-day shows out of order or paginating unstably** — two shows on one date must come out in `dayOrder` order and never repeat or vanish across pages. (Task 5 test.)
3. **A setlist edit not surfacing in `updated_since`** — deleting a track, editing an annotation, or adding a flag must move `content_updated_at`; a rating recompute must not. (Task 3 verification.)
4. **Malformed params crashing instead of 400** — `year=abc`, `limit=0`, `limit=10000`, `cursor=garbage`, `from=2020-13-45`, `filters=nonsense`. (Task 1 tests.)
5. **Stale cached responses after an admin edit** — a setlist edit must be visible through `/api/v1/shows/:slug` on the next request. (Task 6 test: `invalidateShow` and `invalidateShowListings` delete `api-v1:*`.)

---

### Task 1: Public schemas and param parsing

**Files:**
- Create: `packages/domain/src/api-v1/schemas.ts`, `packages/domain/src/api-v1/params.ts`, `packages/domain/src/api-v1/index.ts`
- Modify: `packages/domain/src/index.ts` (export `./api-v1`)
- Test: `packages/domain/src/api-v1/params.test.ts`

**Interfaces:**
- Produces response schemas (Zod, exported with inferred types of the same name minus `Schema`):
  - `venueSummarySchema`: `slug, name, city, state|null, country`
  - `venueSchema`: summary + `showCount` (stats-only), `firstShowDate|null`, `lastShowDate|null`
  - `showSummarySchema`: `slug, date, dayOrder|null, venue: venueSummary, countForStats, rating|null, ratingsCount, updatedAt` (= `content_updated_at`)
  - `trackSchema`: `position, song: { slug, title }, segue: ">" | "->" | null` (pass the stored value through), `footnotes: string[]`, `flags: string[]` (lower-camel of `TrackFlag`), `allTimer, jamChart`
  - `setSchema`: `label, tracks: track[]`; `showSchema`: showSummary + `notes|null`, `sets: set[]`
  - `songSummarySchema`: `slug, title, kind|null, authors: {slug,name}[], timesPlayed, debutDate|null, lastPlayedDate|null, showsSinceLastPlayed|null, guitarTabsUrl|null`
  - `songSchema`: summary + `yearlyPlays: Record<string, number>`, `longestGaps: unknown[]` (pass the stored shape), `averageGapShows|null`, `medianGapShows|null`
  - `performanceSchema`: `show: { slug, date }, venue: venueSummary|null, set, position, segueIn: boolean, segueOut: boolean, songBefore: {slug,title}|null, songAfter: {slug,title}|null, flags: string[], allTimer, gap|null`
  - `searchResultSchema`: `type: "show"|"song"|"venue", slug, title, date|null`
  - `segueMatchSchema`: `show: { slug, date }, venueName, set|null`
  - `listEnvelope(itemSchema)`, `detailEnvelope(itemSchema)`, `errorSchema`
- Produces param schemas (all `z.strictObject`, string inputs coerced): `showListParams`, `songListParams`, `performanceListParams`, `venueListParams`, `venueShowsParams`, `searchParams` (`q` 2–200 chars), `segueParams` (`sequence` required, `venue` optional), each including `limit` (int 1–500, default 100) and `cursor` where listed in the spec. Toggle filters use the site's single param `filters=setOpener,encore`, validated against `TOGGLE_FILTER_KEYS` (the 15 keys from `apps/web/app/lib/song-filters.ts` minus `attended`), copied into `params.ts` as a const. `songListParams` and `performanceListParams` accept exactly the keys `normalizeFilterKeyParts` and `getTimeRangeParam` read (`timeRange`, `year`, `era`, `played`, `author`, `kind`, `musician`, `filters`, `monthDay`), plus `sort`/`limit`/`cursor` for performances; `timeRange`/`year`/`era` values are validated against `SONG_FILTERS` keys and `last10shows`. `author` is a slug. Media flags are `"yes"|"no"`. `updated_since` is an ISO timestamp. `statsOnly` is `"true"|"false"`.
- Produces `parseParams<T>(schema, url: URL): { ok: true; value: T } | { ok: false; code: "unknown_parameter" | "invalid_parameter"; message: string }` and `encodeCursor(offset: number): string`, `decodeCursor(cursor: string): number | null`.

- [ ] **Step 1: Write failing tests** in `params.test.ts`:
  - `rejects unknown params`: `parseParams(showListParams, url("?year=2001&attended=me"))` → `{ ok: false, code: "unknown_parameter" }`, message names `attended`.
  - `rejects malformed values`: each of `year=abc`, `limit=0`, `limit=501`, `from=2020-13-45`, `filters=nonsense`, `photos=maybe`, `cursor=%%%` → `invalid_parameter`.
  - `applies defaults`: `?` → `limit: 100`, `statsOnly` undefined (the route resolves the default).
  - `round-trips cursors`: `decodeCursor(encodeCursor(250)) === 250`; `decodeCursor("garbage") === null`; negative offsets decode to `null`.
  - `accepts the site's toggle list`: `filters=encore,setOpener` → `["encore","setOpener"]`.
- [ ] **Step 2: Run** `cd packages/domain && bun run vitest run src/api-v1` — FAIL (module missing).
- [ ] **Step 3: Implement** the schemas and helpers above.
- [ ] **Step 4: Run** the same command — PASS.
- [ ] **Step 5: Commit** `git commit -m "API v1: public schemas and param parsing"`

### Task 2: Rate limiting with remaining-budget headers

**Files:**
- Modify: `apps/web/app/server/rate-limit.ts`, `apps/web/app/lib/rate-limit-defaults.ts`, `apps/web/app/server/api-caller.ts:raisedLimit`
- Test: `apps/web/app/server/rate-limit.test.ts`

**Interfaces:**
- `RATE_LIMIT_DEFAULTS` gains `v1: 300`; `RATE_LIMITS` gains `v1: { limit: RATE_LIMIT_DEFAULTS.v1, windowSeconds: 60 }`.
- `raisedLimit(caller, bucket: "api" | "mcp" | "v1")` — `v1` reads `apiLimitPerMinute`.
- New `export async function consumeRateLimit(request: Request, bucket: RateLimitBucket, identity: string, raisedLimit?: number): Promise<RateLimitStatus>` where `RateLimitStatus = { limit: number; remaining: number; resetSeconds: number }`. Throws the existing 429 `Response`, now also carrying the three `RateLimit-*` headers. On Redis failure (fail-open) returns `{ limit, remaining: limit, resetSeconds }`.
- `export function rateLimitHeaders(status: RateLimitStatus): Record<string, string>`.
- `enforce` becomes a wrapper over `consumeRateLimit` that discards the status, so existing callers are unchanged.

- [ ] **Step 1: Failing tests:** `consumeRateLimit` returns `remaining: 299` on the first call in a window for bucket `v1`; returns `remaining: 0` on the 300th; the 301st throws a 429 whose headers include `RateLimit-Remaining: 0` and `Retry-After`; a raised limit of 1000 yields `limit: 1000`; when the Redis mock rejects, it returns `remaining === limit` and does not throw. Use the file's existing Redis mock pattern.
- [ ] **Step 2: Run** `cd apps/web && bun run vitest run app/server/rate-limit.test.ts` — FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — PASS, including the existing tests in the file.
- [ ] **Step 5: Commit** `git commit -m "Rate limiter reports remaining budget; add v1 bucket"`

### Task 3: `content_updated_at` migration

**Files:**
- Modify: `packages/core/src/_shared/prisma/schema.prisma` (`Show.contentUpdatedAt DateTime @default(now()) @map("content_updated_at") @db.Timestamp(6)` plus `@@index([contentUpdatedAt])`)
- Create: migration via `make migrate-create` named `show_content_updated_at`; its timestamp must sort after `20261205150000_record_slug_redirect`
- Modify: `packages/domain/src/models/show.ts` (`contentUpdatedAt: z.date()`), plus whichever show mapper in core populates domain `Show` (find it by grepping `countForStats:` in `packages/core/src/shows`)

**Interfaces:**
- Produces column `shows.content_updated_at`, exposed as `Show.contentUpdatedAt`.

The SQL, following the trigger precedent in `20261205150000_record_slug_redirect`:
- Add the column `NOT NULL DEFAULT now()`, then backfill `content_updated_at = GREATEST(shows.updated_at, (SELECT MAX(updated_at) FROM tracks WHERE show_id = shows.id))` (use `COALESCE` so shows without tracks keep `updated_at`).
- `BEFORE UPDATE OF slug, date, venue_id, notes, relisten_url, count_for_stats, day_order ON shows` → set `NEW.content_updated_at = now()` when any of those columns `IS DISTINCT FROM` the old value. Rating columns are deliberately not listed.
- `AFTER INSERT OR UPDATE OR DELETE ON tracks` → bump the show(s) for `NEW.show_id` and `OLD.show_id` (both, when a track moves).
- `AFTER INSERT OR UPDATE OR DELETE` on `annotations` and `track_flags` → bump via `track_id → tracks.show_id`.
- Each trigger body has a one-line comment saying why it exists (as in the precedent).

- [ ] **Step 1: Edit `schema.prisma`, run `make migrate-create`, write the SQL above into the generated file.**
- [ ] **Step 2: Run** `make migrate`. Expected: applies cleanly, no drift prompt. If it reports drift, stop and rebuild with `make db-restore` (ask Don first, it resets the local DB).
- [ ] **Step 3: Verify read-only:** `make db-query SQL="SELECT tgname FROM pg_trigger WHERE tgname LIKE '%content_updated%' ORDER BY 1"` lists 4 triggers; `make db-query SQL="SELECT count(*) FROM shows WHERE content_updated_at IS NULL"` → 0.
- [ ] **Step 4: Behavior check (needs Don's OK, since it writes inside a rolled-back transaction):** in one `BEGIN … ROLLBACK` against the local DB, delete one track of a known show and confirm its `content_updated_at` moved; update that show's `average_rating` and confirm it did not. If Don declines, note it as unverified in the hand-off.
- [ ] **Step 5: Run** `make db-generate && make tc`. Expected: clean.
- [ ] **Step 6: Commit** `git commit -m "Track when a show's setlist or facts last changed"`

### Task 4: Mappers

**Files:**
- Create: `apps/web/app/server/api-v1/mappers.ts`
- Test: `apps/web/app/server/api-v1/mappers.test.ts`

**Interfaces:**
- Consumes: Task 1 schemas/types; domain `Show`, `Venue`, `Setlist`, `Song`, `SongPagePerformance`, `SearchResult`.
- Produces: `toVenueSummary(v: Venue | VenueMinimal): VenueSummary`, `toShowSummary(s: Show & { venue: Venue }): ShowSummary`, `toShow(setlist: Setlist): Show` (public type, imported under an alias), `toSongSummary(s: Song): SongSummary`, `toSong(s: Song): ApiSong`, `toPerformance(p: SongPagePerformance): Performance`, `toSearchResult(r: SearchResult): SearchResultItem | null` (null for entity types we don't expose).
- `rating` on show summaries is `averageRating` when `ratingsCount > 0`, else `null`. Footnotes come from `setlist.annotations` grouped by `trackId`, in order.

- [ ] **Step 1: Failing tests:**
  - `toSong never exposes song text`: input with `lyrics`, `tabs`, `notes`, `history`, `featuredLyric` all set → output has none of those keys; `guitarTabsUrl` kept.
  - `toShow groups annotations onto their tracks and keeps set order` (two sets, an annotation on track 2 → that track's `footnotes` is `[desc]`, others `[]`).
  - `toShowSummary nulls the rating when unrated` (`ratingsCount: 0` → `rating: null`).
  - Every mapper's output passes `schema.parse` (parse with the Task 1 schema inside each test).
- [ ] **Step 2: Run** `cd apps/web && bun run vitest run app/server/api-v1/mappers.test.ts` — FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — PASS.
- [ ] **Step 5: Commit** `git commit -m "API v1: map services to public shapes"`

### Task 5: `apiV1Loader` and the shows listing service

**Files:**
- Create: `apps/web/app/server/api-v1/handler.ts`, `packages/core/src/api-v1/show-listing-service.ts`
- Modify: `packages/core/src/_shared/services.ts` (register `showListing`), `packages/core/src/index.ts` (export)
- Test: `apps/web/app/server/api-v1/handler.test.ts`, `packages/core/src/api-v1/show-listing-service.test.ts`

**Interfaces:**
- Consumes: `authenticateApiCaller`, `apiCallerIdentity`, `raisedLimit` (api-caller.ts); `consumeRateLimit`, `rateLimitHeaders` (Task 2); `parseParams` (Task 1).
- Produces `apiV1Loader<P, T>(options: { params: ZodType<P>; bucket?: "v1" | "search" }, fn: (args: { params: P; routeParams: Params; request: Request }) => Promise<ApiV1Result<T>>): LoaderFunction`, where `ApiV1Result<T> = { data: T; nextCursor?: string | null } | { notFound: string }`. It authenticates, rate limits, parses params, runs `fn`, and returns the JSON `Response` with headers. It catches thrown errors → 500 `internal_error` (logged with `logger.error`, message generic). It does **not** use `createLoader`, so v1 is never charged to the `api` bucket.
- Produces `ShowListingService.list(query: ShowListingQuery): Promise<{ shows: (Show & { venue: Venue })[]; hasMore: boolean }>` with `ShowListingQuery = { year?, from?, to?, timeRange?: { startDate?: Date; endDate?: Date }, venueSlug?, state?, country?, monthDay?: "MM-DD", songSlug?, musicianSlug?, statsOnly: boolean, updatedSince?: Date, sort: "date" | "rating", order: "asc" | "desc", offset: number, limit: number }`. Prisma `where`: date range on the string `date`; `monthDay` as `date endsWith "-MM-DD"`; venue relation for slug/state/country; `tracks: { some: { song: { slug } } }`; the show-musicians relation for `musicianSlug` (check the relation name in `schema.prisma`); `...STATS_SHOWS_WHERE` when `statsOnly`; `contentUpdatedAt gte`. Order with `SHOW_ORDER_ASC/DESC`, or `averageRating` then `SHOW_ORDER_DESC` for rating. Fetch `limit + 1` to compute `hasMore`.

- [ ] **Step 1: Failing handler tests** (mock `~/server/services`, `~/server/api-caller`, `~/server/rate-limit` as in `routes/api/musicians.test.ts`):
  - no `Authorization` → 401 `unauthorized`, body links `/developers`
  - oauth caller → 401 `api_key_required`
  - `?api_key=...` with no header → 401 (query keys ignored)
  - api key → 200 with `RateLimit-Limit/Remaining/Reset` and `Cache-Control: private, max-age=60`, no `Access-Control-Allow-Origin`
  - admin caller → 200 and `consumeRateLimit` not called
  - unknown param → 400 `unknown_parameter`
  - `{ notFound }` → 404 `not_found`
  - `fn` throws → 500 `internal_error`, and the error text isn't echoed
  - `bucket: "search"` charges `search`, not `v1`
- [ ] **Step 2: Failing service tests** (mock `db.show.findMany`, assert on the call):
  - `statsOnly: true` spreads `STATS_SHOWS_WHERE` into `where`
  - `order: "asc"` passes `SHOW_ORDER_ASC`
  - `monthDay: "12-31"` → `date: { endsWith: "-12-31" }`
  - `limit: 2` requests `take: 3` and returns `hasMore: true` when 3 rows come back
- [ ] **Step 3: Run** `cd apps/web && bun run vitest run app/server/api-v1/handler.test.ts` and `cd packages/core && bun run vitest run src/api-v1` — FAIL.
- [ ] **Step 4: Implement both.**
- [ ] **Step 5: Run** — PASS.
- [ ] **Step 6: Commit** `git commit -m "API v1: request handler and show listing query"`

### Task 6: Shows endpoints and API caching

**Files:**
- Create: `apps/web/app/routes/api/v1/shows.tsx`, `apps/web/app/routes/api/v1/shows.$slug.tsx`
- Modify: `apps/web/app/routes.ts`, `packages/domain/src/cache-keys.ts`, `packages/core/src/_shared/cache/cache-invalidation-service.ts`
- Test: `apps/web/app/routes/api/v1/shows.test.ts`, `packages/core/src/_shared/cache/cache-invalidation-service.test.ts` (extend the existing file if there is one)

**Interfaces:**
- `CacheKeys.apiV1 = { response: (endpoint: string, params: CacheFilters) => string /* "api-v1:<endpoint>:<hash>:v1" */, all: () => "api-v1:*" }`, reusing the file's `hashFilters`.
- `invalidateShow`, `invalidateShowListings`, `invalidateSongCaches` and `invalidateVenue` each also run `cache.delPattern(CacheKeys.apiV1.all())`.
- `/shows` resolves `statsOnly` as: explicit value if given; else `false` when `updated_since` is set; else `true`. `timeRange` resolves through `SONG_FILTERS` / `resolveLast10ShowsDateRange` (`apps/web/app/lib/performance-filter-params.ts`). Media flags filter the page's candidate rows with `matchesMediaCounts` / `matchesExternalSources` from `apps/web/app/lib/show-source-filters.ts`, using `computeShowExternalSources`. When any media flag is set, query without offset/limit, filter, then slice by cursor. The whole response is cached through `services.cache.getOrSet(CacheKeys.apiV1.response("shows", params), …)`.
- `/shows/:slug` uses `services.setlists.findByShowSlug` → `toShow`, cached under `apiV1.response("show", { slug })`; a missing slug → `{ notFound: "Show not found" }`. Slug redirects are not followed in v1.
- Register `route("v1/shows", …)` and `route("v1/shows/:slug", …)` in the existing `prefix("api", …)` block.

- [ ] **Step 1: Failing route tests:**
  - `/shows?year=2001` passes `{ year: 2001, statsOnly: true, order: "desc", offset: 0, limit: 100 }` to `showListing.list`
  - `/shows?updated_since=…` passes `statsOnly: false`
  - `hasMore: true` → `nextCursor` decodes to `offset + limit`; `hasMore: false` → `nextCursor: null`
  - `photos=yes` drops rows whose photo count is 0
  - two same-date shows come back in the order the service returned them (the handler must not re-sort)
  - `/shows/nope` → 404
- [ ] **Step 2: Failing invalidation test:** `invalidateShow("2001-12-31")` calls `delPattern("api-v1:*")`, and so do `invalidateShowListings([2001])`, `invalidateSongCaches()` and `invalidateVenue("x")`.
- [ ] **Step 3: Run both** — FAIL.
- [ ] **Step 4: Implement.**
- [ ] **Step 5: Run both** — PASS.
- [ ] **Step 6: Commit** `git commit -m "API v1: shows and setlists"`

### Task 7: Songs and performances endpoints

**Files:**
- Create: `apps/web/app/routes/api/v1/songs.tsx`, `songs.$slug.tsx`, `songs.$slug.performances.tsx` (all under `apps/web/app/routes/api/v1/`)
- Modify: `apps/web/app/routes.ts`
- Test: `apps/web/app/routes/api/v1/songs.test.ts`

**Interfaces:**
- `/songs` builds a site-shaped `URL` from the validated params (author slug → id via `services.authors.findBySlug`, unknown author → 400 `invalid_parameter`), then calls `fetchFilteredSongs(url, {})` (`apps/web/app/lib/song-utilities.ts`), which already caches and invalidates. Maps with `toSongSummary`. One response, `nextCursor: null`.
- `/songs/:slug` → `services.songs.findBySlug` → `toSong`.
- `/songs/:slug/performances` → `parsePerformanceFilters(siteUrl, {})` with `songSlug`, then `services.songPageComposer.buildSongPerformances(filters)`. Sort by date desc using `compareByShowDate` (or by `rating` desc when `sort=rating`), slice by cursor, map with `toPerformance`. Cache the full list under `apiV1.response("performances", params)`.

- [ ] **Step 1: Failing tests:**
  - `/songs?author=tom-hamilton&filters=encore` calls `fetchFilteredSongs` with a URL whose `author` is the resolved id and whose `filters=encore`
  - `/songs?author=nobody` → 400
  - `/songs/basis-for-a-day` response has no `lyrics` key
  - `/songs/x/performances?limit=2` on 3 performances → 2 items and a `nextCursor`
  - `sort=rating` orders by rating desc
- [ ] **Step 2: Run** `cd apps/web && bun run vitest run app/routes/api/v1/songs.test.ts` — FAIL.
- [ ] **Step 3: Implement and register routes.**
- [ ] **Step 4: Run** — PASS.
- [ ] **Step 5: Commit** `git commit -m "API v1: songs and performances"`

### Task 8: Venues, search and segues endpoints

**Files:**
- Create: `apps/web/app/routes/api/v1/venues.tsx`, `venues.$slug.tsx`, `search.tsx`, `segues.tsx`
- Modify: `apps/web/app/routes.ts`, `packages/core/src/venues/venue-service.ts:getShowAggregates`, `packages/core/src/search/postgres-search-service.ts` (`SearchOptions.log?: boolean`, default `true`; `logSearch` skipped when `false`)
- Test: `apps/web/app/routes/api/v1/venues.test.ts`, `search.test.ts`, `packages/core/src/search/postgres-search-service.test.ts` (extend)

**Interfaces:**
- `getShowAggregates` adds `AND ${statsShowsSql("shows")}` so venue show counts are stats-only, matching the spec. This also changes the counts on the site's `/venues` page, which is intended: the shared builder is the single definition.
- `/venues`: `services.venues.findMany()` joined in memory with `getShowAggregates()`, filtered by `q` (`venueMatchesSearch` from `apps/web/app/lib/venue-filters.ts`), `state`, `country`; cached under `apiV1.response("venues", params)`.
- `/venues/:slug`: venue plus its shows via `showListing.list({ venueSlug, statsOnly: false, … })`, paginated.
- `/search`: `apiV1Loader({ bucket: "search" })`, `services.postgresSearch.search(q, { limit, log: false })` → `toSearchResult`, dropping nulls.
- `/segues`: `services.postgresSearch.search(venue ? \`${venue} ${sequence}\` : sequence, { limit, log: false })`, keep only results with `setInfo`, map to `segueMatch`.

- [ ] **Step 1: Failing tests:** `search({ log: false })` never calls `searchHistoryService.create`; `/search` uses the `search` bucket; `/venues?state=PA` filters; `/venues/nope` → 404; `/segues` without `sequence` → 400.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement and register routes.**
- [ ] **Step 4: Run** — PASS. Also run `cd packages/core && bun run vitest run src/venues`, since the aggregate changed.
- [ ] **Step 5: Commit** `git commit -m "API v1: venues, search and segues; venue counts are stats-only"`

### Task 9: OpenAPI spec

**Files:**
- Create: `apps/web/app/server/api-v1/openapi.ts`, `apps/web/app/routes/api/v1/openapi.json.tsx`
- Modify: `apps/web/app/routes.ts` (`route("v1/openapi.json", …)`; no key required, plain `loader`, `Cache-Control: public, max-age=3600`)
- Test: `apps/web/app/server/api-v1/openapi.test.ts`

**Interfaces:**
- `buildOpenApiSpec(): object`: OpenAPI 3.1 with `info.version: "1.0.0"`, a `bearerAuth` security scheme applied globally, `servers: [{ url: "https://discobiscuits.net/api/v1" }]`, one path entry per endpoint with query params from the Task 1 param schemas and the 200 response from the response schemas via `z.toJSONSchema`, plus 400/401/404/429 using `errorSchema`.
- The list of paths is a const array in `openapi.ts`, which the test checks against `routes.ts`.

- [ ] **Step 1: Failing tests:** every `v1/...` route registered in `routes.ts`, except `openapi.json`, appears in `paths` (read the file as text and regex the `route("v1/…"` entries); the `/shows` GET documents `updated_since`; no schema in the spec contains a `lyrics` property (walk the JSON).
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — PASS.
- [ ] **Step 5: Commit** `git commit -m "API v1: OpenAPI spec"`

### Task 10: `/developers` page, footer link and terms

**Files:**
- Create: `apps/web/app/routes/developers.tsx`
- Modify: `apps/web/app/routes.ts` (`route("developers", …)` next to `mcp-info`), `apps/web/app/components/layout/footer.tsx` (a **Developers** link before MCP, same classes), `apps/web/app/routes/terms.tsx` (new "API use" section), `apps/web/app/routes/mcp-info.tsx` (one line linking `/developers` for REST)
- Test: `apps/web/app/routes/developers.test.tsx`, `apps/web/app/components/layout/footer.test.tsx` (create if absent)

**Content** (follow `mcp-info.tsx`'s Card/CodeBlock layout; light mode only; use `<Card variant>` and existing components per `apps/web/CLAUDE.md`). Sections in this order:
1. REST vs MCP: REST for apps and services, MCP for AI assistants (link `/mcp-info`).
2. Getting a key: link to `/profile`; `curl` and Node `fetch` examples against `/api/v1/shows?year=1999`.
3. Limits: 300/min per user shared across keys, search 30/min, the three headers, honor `Retry-After`. Higher limits via the existing `ContactDialog`, showing `RATE_LIMIT_DEFAULTS.v1`.
4. Etiquette: cache responses, poll with `updated_since`, send a `User-Agent` with contact info.
5. Attribution, required, verbatim: **"Setlist data from the Biscuits Internet Project (discobiscuits.net)"**, linked.
6. Non-commercial: ask first for anything commercial.
7. Not in the API: user data, lyrics and other song text; deleted shows are not reported by `updated_since`; ratings change without moving `updated_since`, so refetch a show for a current rating.
8. Versioning: v1 only gains fields and endpoints; breaking changes ship as v2 with notice. Changelog: "2026-12 — v1 released."
9. Reference: Scalar via `<script id="api-reference" data-url="/api/v1/openapi.json">` plus the `@scalar/api-reference` CDN script, configured light-only (`data-configuration='{"theme":"default","darkMode":false,"hideDarkModeToggle":true}'`). Rendered client-side only.

Terms "API use" section: attribution required; non-commercial without written permission; no reselling or redistributing the data as a dataset; keys are personal and may be revoked; no attempts to access user data.

- [ ] **Step 1: Failing tests:** the developers page renders the exact attribution string and a link to `/mcp-info`; the footer renders a link to `/developers`; the page renders the `api-reference` element pointing at `/api/v1/openapi.json`.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — PASS. `bun run vitest run app/lib/server-import-leak.test.ts app/lib/surface-system.test.ts` — PASS.
- [ ] **Step 5: Commit** `git commit -m "Developers page, footer link and API terms"`

### Task 11: Full checks and end-to-end smoke test

- [ ] **Step 1:** `make format FILES="<every touched file>"` then `bun run format:check` — clean.
- [ ] **Step 2:** `make tc` (background) — clean. `make lint` — clean.
- [ ] **Step 3:** `make test` (background, output to a file, then grep for failures) — all pass.
- [ ] **Step 4: Smoke test** against `make web` with a key created on the local profile page: `curl -i` each endpoint with and without the key; check 401, 200 plus the three `RateLimit-*` headers, a 404 for a bad slug, a 400 for `?attended=x`, that `/shows/1999-12-31` has sets and footnotes, that `/songs/basis-for-a-day` has no lyrics, `/api/v1/openapi.json` without a key, and that `/developers` renders the reference in the browser. Report what was run and what came back.
- [ ] **Step 5: Commit** any fixes.
