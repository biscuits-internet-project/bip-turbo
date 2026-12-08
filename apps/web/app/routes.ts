import type { RouteConfig } from "@react-router/dev/routes";
import { index, layout, prefix, route } from "@react-router/dev/routes";
import { CALIBRATED_RATING_ALGORITHM_PATH } from "./lib/route-paths";

export default [
  // Root index route
  index("routes/_index.tsx"),

  // On This Day
  route("on-this-day/:monthDay?", "routes/on-this-day.$monthDay.tsx"),

  // Legal and info pages
  route("about", "routes/about.tsx"),
  route(CALIBRATED_RATING_ALGORITHM_PATH.slice(1), "routes/calibrated-rating-algorithm.tsx"),
  route("terms", "routes/terms.tsx"),
  route("privacy", "routes/privacy.tsx"),
  route("community", "routes/community.tsx"),
  route("mcp-info", "routes/mcp-info.tsx"),
  route("developers", "routes/developers.tsx"),

  // Venues routes with layout
  layout("routes/venues/_layout.tsx", [
    ...prefix("venues", [
      index("routes/venues/index.tsx"),
      route(":slug", "routes/venues/$slug.tsx"),
      route("new", "routes/venues/new.tsx"),
      route(":slug/edit", "routes/venues/$slug.edit.tsx"),
    ]),
  ]),

  // Musicians routes with layout
  layout("routes/musicians/_layout.tsx", [
    ...prefix("musicians", [index("routes/musicians/index.tsx"), route(":slug", "routes/musicians/$slug.tsx")]),
  ]),

  layout("routes/authors/_layout.tsx", [...prefix("authors", [route(":slug", "routes/authors/$slug.tsx")])]),

  // Resources routes with layout
  layout("routes/resources/_layout.tsx", [
    ...prefix("resources", [
      index("routes/resources/_index.tsx"),
      route("band-history", "routes/resources/band-history.tsx"),
      route("chemical-warfare-brigade", "routes/resources/chemical-warfare-brigade.tsx"),
      route("hot-air-balloon", "routes/resources/hot-air-balloon.tsx"),
      route("media", "routes/resources/media.tsx"),
      route("mixes", "routes/resources/mixes.tsx"),
      route("movie-scores", "routes/resources/movie-scores.tsx"),
      route("music", "routes/resources/music.tsx"),
      route("perfume", "routes/resources/perfume.tsx"),
      route("revolution-in-motion", "routes/resources/revolution-in-motion.tsx"),
      route("side-projects", "routes/resources/side-projects.tsx"),
      route("think-tank", "routes/resources/think-tank.tsx"),
      route("tractorbeam", "routes/resources/tractorbeam.tsx"),
      route("touchdowns", "routes/resources/touchdowns.tsx"),
    ]),
  ]),

  // Auth routes
  ...prefix("auth", [
    route("login", "routes/auth/login.tsx"),
    route("register", "routes/auth/register.tsx"),
    route("callback", "routes/auth/callback.tsx"),
    route("logout", "routes/auth/logout.tsx"),
    route("forgot-password", "routes/auth/forgot-password.tsx"),
    route("reset-password", "routes/auth/reset-password.tsx"),
  ]),

  // OAuth routes
  ...prefix("oauth", [route("consent", "routes/oauth/consent.tsx")]),

  // Profile routes
  ...prefix("profile", [index("routes/profile/index.tsx"), route("edit", "routes/profile/edit.tsx")]),

  // User profile routes
  ...prefix("users", [route(":username", "routes/users/$username.tsx")]),

  // Blog routes with layout
  layout("routes/blog/_layout.tsx", [
    ...prefix("blog", [
      index("routes/blog/_index.tsx"),
      route("new", "routes/blog/new.tsx"),
      route(":slug", "routes/blog/$slug.tsx"),
      route(":slug/edit", "routes/blog/$slug.edit.tsx"),
    ]),
  ]),

  // Shows routes with layout
  layout("routes/shows/_layout.tsx", [
    ...prefix("shows", [
      index("routes/shows/_index.tsx"),
      route("year/:year", "routes/shows/year/$year.tsx"),
      route(":slug", "routes/shows/$slug.tsx"),
      route("top-rated/:year?", "routes/shows/top-rated.tsx"),
      route("tour-dates", "routes/shows/tour-dates.tsx"),
      route("stats", "routes/shows/stats.tsx"),
      route("new", "routes/shows/new.tsx"),
      route(":slug/edit", "routes/shows/$slug.edit.tsx"),
    ]),
  ]),

  // Songs routes with layout
  layout("routes/songs/_layout.tsx", [
    ...prefix("songs", [
      index("routes/songs/_index.tsx"),
      route("all-timers", "routes/songs/all-timers.tsx"),
      route("jam-charts", "routes/songs/jam-charts.tsx"),
      route("histories", "routes/songs/histories.tsx"),
      route("recent", "routes/songs/recent.tsx"),
      route("this-year", "routes/songs/this-year.tsx"),
      route("new", "routes/songs/new.tsx"),
      route(":slug", "routes/songs/$slug.tsx"),
      // Same file backs `/songs/:slug/:tab` (jam-charts, all-timers,
      // stats, history, lyrics, guitar-tabs) so the in-song tabs are
      // shareable URLs. A unique `id` is required because RR v7 keys
      // routes by module path.
      route(":slug/:tab", "routes/songs/$slug.tsx", { id: "song-tab" }),
      route(":slug/edit", "routes/songs/$slug.edit.tsx"),
    ]),
  ]),

  ...prefix("api", [
    route("auth/sync", "routes/api/auth/sync.tsx"),
    route("api-keys", "routes/api/api-keys.tsx"),
    route("reviews", "routes/api/reviews.tsx"),
    route("ratings", "routes/api/ratings.tsx"),
    route("tracks/:trackId", "routes/api/tracks/$trackId.tsx"),
    route("tracks/:trackId/performers", "routes/api/tracks/$trackId.performers.tsx"),
    route("tracks/:trackId/flags", "routes/api/tracks/$trackId.flags.tsx"),
    route("tracks/:trackId/completions", "routes/api/tracks/$trackId.completions.tsx"),
    route("tracks/earlier-performances", "routes/api/tracks/earlier-performances.tsx"),
    route("attendances", "routes/api/attendances.tsx"),
    route("shows/user-data", "routes/api/shows/user-data.tsx"),
    route("shows/reorder", "routes/api/shows/reorder.tsx"),
    route("shows/:showId/lineup", "routes/api/shows/$showId.lineup.tsx"),
    route("shows/:showId", "routes/api/shows/$showId.tsx"),
    route("show-youtubes", "routes/api/show-youtubes.tsx"),
    route("authors", "routes/api/authors.tsx"),
    route("authors/:id", "routes/api/authors/$id.tsx"),
    route("instruments", "routes/api/instruments.tsx"),
    route("instruments/:id", "routes/api/instruments/$id.tsx"),
    route("musicians", "routes/api/musicians.tsx"),
    route("musicians/:id", "routes/api/musicians/$id.tsx"),
    route("venues", "routes/api/venues.tsx"),
    route("venues/:id", "routes/api/venues/$id.tsx"),
    route("songs", "routes/api/songs.tsx"),
    route("songs/performances", "routes/api/songs/performances.tsx"),
    route("songs/:id", "routes/api/songs/$id.tsx"),
    route("tracks", "routes/api/tracks.tsx"),
    route("tracks/reorder", "routes/api/tracks/reorder.tsx"),
    route("tracks/user-ratings", "routes/api/tracks/user-ratings.tsx"),
    route("search", "routes/api/search.tsx"),
    route("search/feedback", "routes/api/search/feedback.tsx"),
    route("users", "routes/api/users.tsx"),
    route("users/avatar", "routes/api/users/avatar.tsx"),
    route("users/song-history", "routes/api/users/song-history.tsx"),
    route("stats/song-play-dates", "routes/api/stats/song-play-dates.tsx"),
    route("contact", "routes/api/contact.tsx"),
    route("client-errors", "routes/api/client-errors.tsx"),
    route("cron/:action", "routes/api/cron/$action.tsx"),
    // Prod → local replication feed for the sync script. Admin-key gated; not product API.
    route("sync/:resource", "routes/api/sync/$resource.tsx"),
    route("images/upload", "routes/api/images/upload.tsx"),
    route("admin/cache", "routes/api/admin/cache.tsx"),
    route("admin/authors", "routes/api/admin/authors.tsx"),
    route("admin/instruments", "routes/api/admin/instruments.tsx"),
    route("admin/musicians", "routes/api/admin/musicians.tsx"),
    route("admin/venues", "routes/api/admin/venues.tsx"),
    // Public read-only API: API key required, documented at /developers.
    route("v1/shows", "routes/api/v1/shows.tsx"),
    route("v1/shows/:slug", "routes/api/v1/shows.$slug.tsx"),
    route("v1/songs", "routes/api/v1/songs.tsx"),
    route("v1/songs/:slug", "routes/api/v1/songs.$slug.tsx"),
    route("v1/songs/:slug/performances", "routes/api/v1/songs.$slug.performances.tsx"),
    route("v1/venues", "routes/api/v1/venues.tsx"),
    route("v1/venues/:slug", "routes/api/v1/venues.$slug.tsx"),
    route("v1/search", "routes/api/v1/search.tsx"),
    route("v1/segues", "routes/api/v1/segues.tsx"),
    route("v1/openapi.json", "routes/api/v1/openapi.json.tsx"),
  ]),

  // Admin routes
  ...prefix("admin", [
    index("routes/admin/index.tsx"),
    route("api-keys", "routes/admin/api-keys.tsx"),
    ...prefix("authors", [
      index("routes/admin/authors/index.tsx"),
      route("new", "routes/admin/authors/new.tsx"),
      route(":slug/edit", "routes/admin/authors/$slug.edit.tsx"),
    ]),
    ...prefix("instruments", [
      index("routes/admin/instruments/index.tsx"),
      route("new", "routes/admin/instruments/new.tsx"),
      route(":slug/edit", "routes/admin/instruments/$slug.edit.tsx"),
    ]),
    ...prefix("musicians", [
      route("new", "routes/admin/musicians/new.tsx"),
      route(":slug/edit", "routes/admin/musicians/$slug.edit.tsx"),
    ]),
  ]),

  // MCP JSON-RPC endpoint (all tools exposed via JSON-RPC protocol)
  route("mcp", "routes/mcp/index.tsx"),
  // The same server, always requiring sign-in; see mcpResourcePath.
  route("mcp/signin", "routes/mcp/index.tsx", { id: "mcp-signin" }),
  route(".well-known/oauth-protected-resource", "routes/well-known/oauth-protected-resource.tsx", {
    id: "oauth-protected-resource",
  }),
  route(".well-known/oauth-protected-resource/mcp", "routes/well-known/oauth-protected-resource.tsx", {
    id: "oauth-protected-resource-mcp",
  }),
  route(".well-known/oauth-protected-resource/mcp/signin", "routes/well-known/oauth-protected-resource.tsx", {
    id: "oauth-protected-resource-mcp-signin",
  }),

  // Health check route
  route("healthcheck", "routes/healthcheck.tsx"),
  route("sitemap.xml", "routes/sitemap.xml.tsx"),

  // Catch-all fallback to produce clean 404s for unmatched paths (e.g. stale asset URLs)
  route("*", "routes/$.tsx"),
] satisfies RouteConfig;
