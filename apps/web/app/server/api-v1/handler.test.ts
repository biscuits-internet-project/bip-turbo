import { showListParams } from "@bip/domain";
import type { LoaderFunctionArgs } from "react-router-dom";
import { beforeEach, describe, expect, test, vi } from "vitest";

const authenticateApiCaller = vi.fn();
vi.mock("~/server/api-caller", () => ({
  authenticateApiCaller,
  apiCallerIdentity: (caller: { userId: string }) => `user:${caller.userId}`,
  raisedLimit: (caller: { apiLimitPerMinute?: number | null }) => caller.apiLimitPerMinute ?? undefined,
}));

const consumeRateLimit = vi.fn();
vi.mock("~/server/rate-limit", () => ({
  consumeRateLimit,
  rateLimitHeaders: (s: { limit: number; remaining: number; resetSeconds: number }) => ({
    "RateLimit-Limit": String(s.limit),
    "RateLimit-Remaining": String(s.remaining),
    "RateLimit-Reset": String(s.resetSeconds),
  }),
}));

const logError = vi.fn();
vi.mock("~/lib/logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: logError } }));

const { apiV1Loader } = await import("./handler");

const apiKeyCaller = { kind: "apiKey", userId: "u1", apiKeyId: "k1", apiLimitPerMinute: null };

function call(loader: ReturnType<typeof apiV1Loader>, url: string, headers: Record<string, string> = {}) {
  const args = { request: new Request(url, { headers }), params: {}, context: {} } as unknown as LoaderFunctionArgs;
  return loader(args) as Promise<Response>;
}

const okLoader = apiV1Loader({ params: showListParams }, async ({ params }) => ({
  data: [{ limit: params.limit }],
  nextCursor: null,
}));

const URL_BASE = "https://discobiscuits.net/api/v1/shows";
const AUTH = { Authorization: "Bearer bip_test" };

beforeEach(() => {
  authenticateApiCaller.mockReset();
  consumeRateLimit.mockReset();
  logError.mockReset();
  consumeRateLimit.mockResolvedValue({ limit: 300, remaining: 299, resetSeconds: 42 });
});

describe("apiV1Loader", () => {
  test("refuses a request with no key, pointing at the docs", async () => {
    authenticateApiCaller.mockResolvedValue(null);
    const response = await call(okLoader, URL_BASE);
    expect(response.status).toBe(401);
    const body = await response.json();
    expect(body.error.code).toBe("unauthorized");
    expect(body.error.message).toContain("/developers");
  });

  test("refuses an OAuth or session token: v1 takes API keys", async () => {
    authenticateApiCaller.mockResolvedValue({ kind: "oauth", userId: "u1", clientId: null });
    const response = await call(okLoader, URL_BASE, AUTH);
    expect(response.status).toBe(401);
    expect((await response.json()).error.code).toBe("api_key_required");
  });

  test("ignores a key in the query string", async () => {
    authenticateApiCaller.mockResolvedValue(null);
    const response = await call(okLoader, `${URL_BASE}?api_key=bip_test`);
    expect(response.status).toBe(401);
  });

  test("serves an API key with budget headers, private caching and no CORS", async () => {
    authenticateApiCaller.mockResolvedValue(apiKeyCaller);
    const response = await call(okLoader, `${URL_BASE}?limit=5`, AUTH);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ data: [{ limit: 5 }], nextCursor: null });
    expect(response.headers.get("RateLimit-Limit")).toBe("300");
    expect(response.headers.get("RateLimit-Remaining")).toBe("299");
    expect(response.headers.get("RateLimit-Reset")).toBe("42");
    expect(response.headers.get("Cache-Control")).toBe("private, max-age=60");
    expect(response.headers.get("Content-Type")).toContain("application/json");
    expect(response.headers.get("Access-Control-Allow-Origin")).toBeNull();
    expect(consumeRateLimit).toHaveBeenCalledWith(expect.any(Request), "v1", "user:u1", undefined);
  });

  test("applies a key's raised limit", async () => {
    authenticateApiCaller.mockResolvedValue({ ...apiKeyCaller, apiLimitPerMinute: 1000 });
    await call(okLoader, URL_BASE, AUTH);
    expect(consumeRateLimit).toHaveBeenCalledWith(expect.any(Request), "v1", "user:u1", 1000);
  });

  test("lets the admin key through without counting it", async () => {
    authenticateApiCaller.mockResolvedValue({ kind: "admin" });
    const response = await call(okLoader, URL_BASE, AUTH);
    expect(response.status).toBe(200);
    expect(consumeRateLimit).not.toHaveBeenCalled();
  });

  test("a 429 uses the documented error body and keeps the rate-limit headers", async () => {
    authenticateApiCaller.mockResolvedValue(apiKeyCaller);
    consumeRateLimit.mockRejectedValue(
      new Response(JSON.stringify({ error: "Too many requests. Try again shortly." }), {
        status: 429,
        headers: { "Retry-After": "12", "RateLimit-Limit": "300", "RateLimit-Remaining": "0", "RateLimit-Reset": "12" },
      }),
    );
    const response = await call(okLoader, URL_BASE, AUTH);
    expect(response.status).toBe(429);
    const { error } = await response.json();
    expect(error.code).toBe("rate_limited");
    expect(error.message).toMatch(/^Rate limit reached/);
    expect(response.headers.get("Retry-After")).toBe("12");
    expect(response.headers.get("RateLimit-Remaining")).toBe("0");
  });

  describe("filtered catalog listings", () => {
    const filteredLoader = apiV1Loader(
      { params: showListParams, filtered: (params) => params.year !== undefined },
      async () => ({ data: [], nextCursor: null }),
    );

    test("a filtered request also spends the site's filtered-listing budget", async () => {
      authenticateApiCaller.mockResolvedValue(apiKeyCaller);
      const response = await call(filteredLoader, `${URL_BASE}?year=1999`, AUTH);
      expect(response.status).toBe(200);
      expect(consumeRateLimit).toHaveBeenCalledWith(expect.any(Request), "v1", "user:u1", undefined);
      expect(consumeRateLimit).toHaveBeenCalledWith(expect.any(Request), "filteredListing", "user:u1");
    });

    test("an unfiltered request spends only the v1 budget", async () => {
      authenticateApiCaller.mockResolvedValue(apiKeyCaller);
      await call(filteredLoader, URL_BASE, AUTH);
      expect(consumeRateLimit).toHaveBeenCalledTimes(1);
    });

    test("running out of the filtered-listing budget is a documented 429", async () => {
      authenticateApiCaller.mockResolvedValue(apiKeyCaller);
      consumeRateLimit
        .mockResolvedValueOnce({ limit: 300, remaining: 299, resetSeconds: 42 })
        .mockRejectedValueOnce(new Response("{}", { status: 429, headers: { "Retry-After": "30" } }));
      const response = await call(filteredLoader, `${URL_BASE}?year=1999`, AUTH);
      expect(response.status).toBe(429);
      const { error } = await response.json();
      expect(error.code).toBe("rate_limited");
      expect(error.message).toMatch(/filtered-listing limit/);
      expect(response.headers.get("Retry-After")).toBe("30");
    });
  });

  test("a query the search service rejects as malformed is a 400, not a 500", async () => {
    const { InvalidSearchQueryError } = await import("@bip/core");
    authenticateApiCaller.mockResolvedValue(apiKeyCaller);
    const loader = apiV1Loader({ params: showListParams }, async () => {
      throw new InvalidSearchQueryError("Query must be at most 200 characters");
    });
    const response = await call(loader, URL_BASE, AUTH);
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: { code: "invalid_parameter", message: "Query must be at most 200 characters" },
    });
    expect(logError).not.toHaveBeenCalled();
  });

  test("rejects an unknown parameter", async () => {
    authenticateApiCaller.mockResolvedValue(apiKeyCaller);
    const response = await call(okLoader, `${URL_BASE}?attended=me`, AUTH);
    expect(response.status).toBe(400);
    expect((await response.json()).error.code).toBe("unknown_parameter");
  });

  test("turns notFound into a 404", async () => {
    authenticateApiCaller.mockResolvedValue(apiKeyCaller);
    const loader = apiV1Loader({ params: showListParams }, async () => ({ notFound: "Show not found" }));
    const response = await call(loader, URL_BASE, AUTH);
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: { code: "not_found", message: "Show not found" } });
  });

  test("lets a handler reject a parameter value it checks itself", async () => {
    authenticateApiCaller.mockResolvedValue(apiKeyCaller);
    const loader = apiV1Loader({ params: showListParams }, async () => ({ invalid: "timeRange: unknown" }));
    const response = await call(loader, URL_BASE, AUTH);
    expect(response.status).toBe(400);
    expect((await response.json()).error.code).toBe("invalid_parameter");
  });

  test("hides internal errors behind a generic 500 and logs them", async () => {
    authenticateApiCaller.mockResolvedValue(apiKeyCaller);
    const loader = apiV1Loader({ params: showListParams }, async () => {
      throw new Error("relation shows does not exist");
    });
    const response = await call(loader, URL_BASE, AUTH);
    expect(response.status).toBe(500);
    const body = await response.json();
    expect(body.error.code).toBe("internal_error");
    expect(JSON.stringify(body)).not.toContain("relation");
    expect(logError).toHaveBeenCalled();
  });

  test("search charges the search budget", async () => {
    authenticateApiCaller.mockResolvedValue(apiKeyCaller);
    const loader = apiV1Loader({ params: showListParams, bucket: "search" }, async () => ({ data: [] }));
    await call(loader, URL_BASE, AUTH);
    expect(consumeRateLimit).toHaveBeenCalledWith(expect.any(Request), "search", "user:u1", undefined);
  });
});
