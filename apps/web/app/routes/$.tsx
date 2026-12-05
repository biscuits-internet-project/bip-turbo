import type { LoaderFunctionArgs } from "react-router";
import { logger } from "~/lib/logger";

/**
 * Pages that moved. Old links and the 2025 sitemap still send visitors and
 * crawlers to these, so they answer with a 301 rather than a 404.
 */
export const LEGACY_REDIRECTS: Record<string, string> = {
  "/tour": "/shows/tour-dates",
  "/jam-charts": "/songs/jam-charts",
  "/login": "/auth/login",
  "/resources/history": "/resources/band-history",
  "/resources/the-perfume": "/resources/perfume",
  "/resources/touchdowns-all-day": "/resources/touchdowns",
};

export async function loader({ request }: LoaderFunctionArgs) {
  const url = new URL(request.url);

  const moved = LEGACY_REDIRECTS[url.pathname.toLowerCase().replace(/\/+$/, "")];
  if (moved) throw new Response(null, { status: 301, headers: { Location: `${moved}${url.search}` } });

  // Handle known DevTools and bot requests silently
  const silentPaths = [
    "/.well-known/",
    "/robots.txt",
    "/favicon.ico",
    "/apple-touch-icon",
    "/android-chrome-",
    "/mstile-",
    "/browserconfig.xml",
    "/manifest.json",
    "/assets/",
  ];

  const shouldBeSilent = silentPaths.some((path) => url.pathname.startsWith(path));

  if (shouldBeSilent) {
    // Return 404 without logging for known system requests
    throw new Response("Not Found", { status: 404 });
  }

  // Log unexpected 404s for debugging
  logger.warn(`404: No route found for ${url.pathname}`);
  throw new Response("Not Found", { status: 404 });
}

export default function CatchAll() {
  return (
    <div className="flex h-screen flex-col items-center justify-center gap-4 p-4">
      <h1 className="text-4xl font-bold">404</h1>
      <p className="text-lg">Page not found</p>
      <a href="/" className="rounded-md px-4 py-2 transition-colors">
        Go home
      </a>
    </div>
  );
}
