import { InvalidSearchQueryError } from "@bip/core";
import { parseParams } from "@bip/domain";
import type { LoaderFunction, Params } from "react-router-dom";
import type { z } from "zod";
import { logger } from "~/lib/logger";
import { apiCallerIdentity, authenticateApiCaller, raisedLimit } from "~/server/api-caller";
import { consumeRateLimit, type RateLimitStatus, rateLimitHeaders } from "~/server/rate-limit";

export const DEVELOPERS_URL = "https://discobiscuits.net/developers";

/**
 * Redis TTL for cached v1 responses. Edits to shows, songs and venues wipe them
 * sooner; ratings don't, so this bounds how stale a rating can be.
 */
export const API_V1_CACHE_TTL_SECONDS = 600;

export type ApiV1Result<T> = { data: T; nextCursor?: string | null } | { notFound: string } | { invalid: string };

type ApiV1Args<P> = { params: P; routeParams: Params; request: Request };

/**
 * Every /api/v1 route runs through here: API key in, rate limit counted, query
 * params checked against a strict schema, then a JSON envelope out with the
 * caller's remaining budget. Deliberately not `createLoader`: that one also
 * accepts browser sessions and charges the internal `api` budget.
 */
export function apiV1Loader<P, T>(
  options: {
    params: z.ZodType<P>;
    bucket?: "v1" | "search";
    /**
     * True when the request is a filtered catalog listing: the same uncached
     * whole-catalog render the site caps with `filteredListing`, so an API key
     * spends that budget too instead of getting 300 a minute of them.
     */
    filtered?: (params: P) => boolean;
  },
  fn: (args: ApiV1Args<P>) => Promise<ApiV1Result<T>>,
): LoaderFunction {
  const bucket = options.bucket ?? "v1";

  return async ({ request, params: routeParams }) => {
    const caller = await authenticateApiCaller(request);
    if (!caller) {
      return errorResponse(
        401,
        "unauthorized",
        `Send an API key as "Authorization: Bearer <key>". See ${DEVELOPERS_URL}`,
      );
    }
    if (caller.kind === "oauth") {
      return errorResponse(401, "api_key_required", `This API takes personal API keys only. See ${DEVELOPERS_URL}`);
    }

    let budget: RateLimitStatus | null = null;
    if (caller.kind === "apiKey") {
      try {
        const raised = bucket === "v1" ? raisedLimit(caller, "v1") : undefined;
        budget = await consumeRateLimit(request, bucket, apiCallerIdentity(caller), raised);
      } catch (thrown) {
        const limited = rateLimitedResponse(thrown);
        if (limited) return limited;
        if (thrown instanceof Response) return thrown;
        throw thrown;
      }
    }
    const headers = budget ? rateLimitHeaders(budget) : {};

    const parsed = parseParams(options.params, new URL(request.url));
    if (!parsed.ok) return errorResponse(400, parsed.code, parsed.message, headers);

    if (caller.kind === "apiKey" && options.filtered?.(parsed.value)) {
      try {
        await consumeRateLimit(request, "filteredListing", apiCallerIdentity(caller));
      } catch (thrown) {
        const limited = rateLimitedResponse(thrown, "filtered-listing limit");
        if (limited) return limited;
        throw thrown;
      }
    }

    try {
      const result = await fn({ params: parsed.value, routeParams, request });
      if ("notFound" in result) return errorResponse(404, "not_found", result.notFound, headers);
      if ("invalid" in result) return errorResponse(400, "invalid_parameter", result.invalid, headers);

      const body =
        "nextCursor" in result ? { data: result.data, nextCursor: result.nextCursor ?? null } : { data: result.data };
      return new Response(JSON.stringify(body), {
        status: 200,
        headers: { "Content-Type": "application/json", "Cache-Control": "private, max-age=60", ...headers },
      });
    } catch (error) {
      // The search service's own query checks (length, segue chain size) are client errors.
      if (error instanceof InvalidSearchQueryError) {
        return errorResponse(400, "invalid_parameter", error.message, headers);
      }
      logger.error("API v1 request failed", { error, path: new URL(request.url).pathname });
      return errorResponse(500, "internal_error", "Something went wrong on our end.", headers);
    }
  };
}

/** A rate limiter's 429, rebuilt in the documented error shape with its headers kept. */
function rateLimitedResponse(thrown: unknown, budget?: string): Response | null {
  if (!(thrown instanceof Response) || thrown.status !== 429) return null;
  const limitHeaders: Record<string, string> = {};
  for (const name of ["Retry-After", "RateLimit-Limit", "RateLimit-Remaining", "RateLimit-Reset"]) {
    const value = thrown.headers.get(name);
    if (value !== null) limitHeaders[name] = value;
  }
  const retryAfter = limitHeaders["Retry-After"];
  const reached = budget ? `Rate limit reached (${budget}).` : "Rate limit reached.";
  const message = retryAfter ? `${reached} Try again in ${retryAfter} seconds.` : `${reached} Try again shortly.`;
  return errorResponse(429, "rate_limited", message, limitHeaders);
}

function errorResponse(status: number, code: string, message: string, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify({ error: { code, message } }), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...headers },
  });
}
