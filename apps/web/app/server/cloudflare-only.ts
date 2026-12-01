import { isCloudflareEdge } from "~/server/cloudflare-edges";

/**
 * The server's address is public, so anyone can send `discobiscuits.net` requests
 * straight to it and skip every Cloudflare rule: the challenges, the rate limit and
 * the cache. A host firewall can't close that, because other sites on the same box
 * aren't behind Cloudflare, so the app refuses them itself.
 *
 * kamal-proxy sets X-Forwarded-For to the connecting address, so a request from the
 * internet always carries it. One without it came from inside the host (kamal-proxy's
 * own health probe, or a local dev server) and is let through, as is /healthcheck.
 */
export function bypassedCloudflare(request: Request): boolean {
  const peer = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (!peer) return false;
  if (new URL(request.url).pathname === "/healthcheck") return false;
  return !isCloudflareEdge(peer);
}

export function directOriginRefused(): Response {
  return new Response("Requests must go through https://discobiscuits.net.\n", {
    status: 403,
    headers: { "Content-Type": "text/plain", "Cache-Control": "no-store" },
  });
}
