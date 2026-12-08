# Public read-only API (v1) — design

## Intent

Outside developers keep asking for Biscuits data in a form their backends can poll: an iOS app showing live setlists (OnStage), a fan archive and prediction game (jampicks.com). Today the only supported door is MCP, which is built for AI assistants (JSON-RPC envelopes, loose shapes, errors returned as 200). The internal `/api/*` routes are public but undocumented, shaped for the web UI, and change whenever the UI does.

This adds a documented, stable, read-only REST API at `/api/v1`, open to anyone with a personal API key and rate limited per key, plus a developer guidance page linked from the footer.

## Goals

- A general public API, not a bespoke integration for any one app.
- Covers shows, setlists, songs, venues, site search and segue search, with the same filters the website offers.
- Stable contract: v1 only ever gains fields and endpoints; breaking changes go to v2 with notice.
- Every request authenticated by an API key; one rate-limit budget per user.
- Published docs: machine-readable OpenAPI spec plus a human page with guidance, linked from the footer.

## Non-goals

- Writes of any kind.
- Matching other sites' API shapes (Songfish, phish.net). Our own shapes, designed for our data.
- Anonymous access.
- Browser (CORS) access. The API is server-to-server.
- Musician/lineup endpoints, trending songs, jam charts as standalone resources (possible v1.1; `musician=` exists as a filter).

## Anti-goals (failure even if it works)

- **Exposing anything about users**: no users, ratings by user, attendance, reviews, usernames, or any filter that resolves a username (the website's `attended=<username>` is excluded for this reason). The old MCP sync tools leaked exactly this; it must not recur.
- **Lyrics**: excluded from every response. A keyed bulk API makes wholesale copying trivial; the songwriters own them.
- **Contract drift**: a refactor of internal models silently changing a public field.
- **Stats drift**: an API number disagreeing with the same number on the site.
- **A new way to melt the box**: catalog-wide aggregates computed per request without caching.

## Constraints (from the repo; see CLAUDE.md)

- Show ordering only via `show-ordering.ts` helpers (`SHOW_ORDER_ASC/DESC`, `showOrderBySql`, `compareByShowDate`); same-day shows use `dayOrder`.
- Every statistic filters to `count_for_stats = TRUE` via `statsShowsSql` / `STATS_SHOWS_WHERE`, using the same exported SQL builder as the site's equivalent number.
- Whole-table aggregates on public routes read through `services.cache.getOrSet` with keys the relevant edits invalidate; cache keys live in `packages/domain/src/cache-keys.ts` and are versioned.
- Schema changes only through Prisma migrations.
- Biome formatting; colocated `*.test.ts`; tests cover behavior, not type-covered shapes.

## Approaches considered

- **A. New `/api/v1` routes with their own public Zod schemas** — thin route files that authenticate, parse filters with the existing helpers, call existing services, and map to public response shapes defined separately from internal models. OpenAPI generated from those schemas. Most code, all of it boring; the mapping layer is what keeps the contract stable. **Chosen.**
- **B. Extract the MCP tool handlers into a shared core used by both MCP and REST** — one implementation per query, but MCP's shapes are loose (`location: "City, ST"` strings, errors as 200s). Sharing them means a sloppy REST contract or breaking existing AI clients, and couples the two contracts forever. Rejected.
- **C. Separate service/container** — operational cost with no benefit over routes in the existing monolith. Rejected.

## Decisions

### Endpoints

All `GET`, all under `/api/v1`, all JSON.

| Endpoint | Filters / params |
|---|---|
| `/shows` | `year`, `from`, `to`, `timeRange` (site presets incl. `last10shows`), `venue` (slug), `state`, `country`, `monthDay`, `song` (slug: shows where played), `musician` (slug), `statsOnly` (default on, as `/shows/stats`), media tri-state `photos`/`youtube`/`nugs`/`archive`/`relisten` (yes/no), `updated_since`, `sort` (`date`\|`rating`), `order`, `limit`, `cursor` |
| `/shows/:slug` | — Show, venue, full setlist: sets in order, tracks in order, segues, footnotes/annotations, all-timer and jam-chart flags, show rating. |
| `/songs` | Everything `/songs` supports: `timeRange`, `year`, `era`, `played`, `author`, `cover`/`kind`, `musician`, and the toggles `setOpener`, `setCloser`, `encore`, `segueIn`, `segueOut`, `standalone`, `split`, `inverted`, `dyslexic`, `unfinished`, `beginningOnly`, `middleOnly`, `endingOnly`, `jamChart`, `allTimer`. Whole catalog in one response (no pagination). |
| `/songs/:slug` | — Metadata (no lyrics) plus stats: times played, debut, last played, current gap, plays per year, longest gaps. |
| `/songs/:slug/performances` | Same date/toggle filters as `/songs` (via `parsePerformanceFilters`), `sort` (`date`\|`rating`), `limit`, `cursor`. Each row: show, set, position, segue in/out, flags. |
| `/venues` | `q` (name/city), `state`, `country`. Name, slug, city, state, country, show count. |
| `/venues/:slug` | — Venue plus its shows (paginated with `limit`, `cursor`). |
| `/search` | `q`. The site's search (`PostgresSearchService.search`): songs, venues, shows, dates, segues. |
| `/segues` | `sequence` (`A>B>C`), optional `venue`. |
| `/openapi.json` | The spec (no key required). |

Parameter names match the website's so the two filter identically and share parsing code. Excluded on purpose: `attended`, `excludeStart`/`excludeEnd` (gap-chart UI plumbing).

### Response conventions

- Lists: `{ "data": [...], "nextCursor": string | null }`. Detail: `{ "data": {...} }`.
- Errors: `{ "error": { "code": string, "message": string } }` with a real HTTP status (400 bad param, 401, 404, 429, 500). Unknown query params are a 400, not ignored, so typos surface.
- Dates as `YYYY-MM-DD`; timestamps ISO 8601 UTC.
- Public shapes are Zod schemas in `packages/domain/src/api-v1/`, separate from internal models. Routes map service results into them; tests validate real responses against the schemas.

### Authentication

- Existing personal API keys (profile page, `MAX_ACTIVE_API_KEYS`, SHA-256 hashed, revocable, `lastUsedAt`). Same key as MCP.
- `Authorization: Bearer <key>` only; keys in query strings are not accepted.
- Missing or invalid key → 401 JSON with a link to `/developers`. Repeated bad keys from an IP are throttled by the existing `hasTooManyFailedSignIns` / `recordFailedSignIn` guard.
- Only personal API keys and the admin ops key are accepted. OAuth/session tokens (MCP apps, website sessions), which `authenticateApiCaller` also recognizes, get a 401 explaining that v1 needs an API key. *(Builder-check call: the user asked for key-based limits, and OAuth callers can't get raised limits.)*
- Admin ops key works and is exempt from limits, as elsewhere.
- No CORS headers.

### Rate limiting

- `/api/v1/*` must be charged to exactly one bucket: today `limitRequest` in `base-loaders.ts` charges every `/api/*` path to `api`, so v1 needs carving out of that or it double-counts.
- New `v1` bucket in `RATE_LIMITS`, default 300 requests/minute, per user (all of a user's keys share it, via `apiCallerIdentity`). Per-key raise via the existing `apiLimitPerMinute` column; no migration.
- `/api/v1/search` uses the existing `search` bucket (30/min). API searches do not write `search_histories` rows, so machine traffic stays out of the site's search analytics. *(Builder-check call.)*
- Every response carries `RateLimit-Limit`, `RateLimit-Remaining`, `RateLimit-Reset`. 429s keep the existing `Retry-After` and `Cache-Control: no-store`.
- Limiter keeps failing open on Redis trouble.
- Cloudflare: no change. `ops/cloudflare/rate-limit-rules.json` and `waf-custom-rules.json` already exempt `/api/`, so the app's per-key limit is the real one.

### Caching

- Responses cached in Redis keyed by endpoint + normalized query (never by API key or user), so many pollers share one computation. Keys versioned in `cache-keys.ts` and invalidated by the same edits that invalidate the site's caches for that data.
- `Cache-Control: private, max-age=60`. (Cloudflare does not cache requests with `Authorization`.)

### `updated_since`

For pollers: returns shows whose show facts or setlist changed at or after the given timestamp.

- **Counts:** edits to the show row (date, venue, notes, `count_for_stats`, media links) and any setlist edit — track added, removed, reordered or edited, annotation or flag change.
- **Doesn't count:** rating recomputes (every vote triggers one, so counting them would flood the feed), and edits to songs or venues (those catalogs are small; pollers refetch them). Docs say so plainly: refetch a show if you need its current rating. *(My call, proposed to the user.)*
- Today `shows.updated_at` is not bumped by track edits and *is* bumped by rating recomputes, so it is not a usable signal as is.
- When `updated_since` is set, `statsOnly` defaults to off, and every show carries `countForStats`, so a show that leaves the stats set still appears in the feed.
- **Deleted shows are not reported.** Show deletion is very rare; a poller may keep a deleted show. Accepted by the user; the docs mention it.

### Docs and guidance

- `/api/v1/openapi.json`: OpenAPI 3.1, schemas generated from the Zod v4 response/param schemas (`z.toJSONSchema`), paths listed by hand.
- `/developers` page (light mode only), linked as **Developers** in the footer next to MCP. Sections: REST vs MCP (links `/mcp-info`); getting a key (link to profile, `curl` and Node `fetch` examples); limits, headers, 429 handling; etiquette (cache, use `updated_since`, send a `User-Agent` with contact info); required attribution — "Setlist data from the Biscuits Internet Project (discobiscuits.net)" with a link; non-commercial use, ask first for commercial use or higher limits (existing contact dialog); what's not in the API and why; versioning promise and changelog; embedded reference.
- Reference rendered with Scalar from the spec, forced to light theme.
- `/terms`: new "API use" section — attribution required, non-commercial, no reselling or redistributing the data as a dataset, keys may be revoked.

## Left to the builder

- Exact field lists of each public schema, within the decisions above. Song text: `lyrics`, `featuredLyric` and `tabs` are excluded (songwriter copyright); `notes` and `history` are excluded from v1 (contributor prose; adding later is non-breaking, removing isn't); `guitarTabsUrl` is included. *(My call, proposed to the user.)*
- The `/shows` filters beyond `timeRange`, `statsOnly` and the media tri-states are new server-side filters: the site's show filters (`readShowStatsFilters`) run in the browser and cover only those. Design them on the show service.
- Cursor encoding (the `/api/sync` `(updatedAt, id)` base64 cursor is a fine precedent) and default/max `limit`.
- How `updated_since` is implemented (e.g. a new `setlist_updated_at` column bumped by track/annotation writes via migration, or a computed max over tracks), and how removed tracks are caught.
- Whether `/shows` with no `statsOnly` override and `/songs` counts reuse an existing exported SQL builder or need one extracted so the site and API share it.
- Scalar delivery (CDN script vs package) and any CSP change it needs.
- Test split between route tests and service tests.
