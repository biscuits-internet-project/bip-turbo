import { beforeEach, describe, expect, test, vi } from "vitest";

const incrWithExpiry = vi.fn();
const redisGet = vi.fn();
vi.mock("~/server/services", () => ({ services: { redis: { incrWithExpiry, get: redisGet } } }));
vi.mock("~/lib/logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

const {
  clientIp,
  consumeRateLimit,
  enforceRateLimit,
  enforceSiteWideRateLimit,
  hasTooManyFailedSignIns,
  isFilteredListingRequest,
  rateLimitAddress,
  rateLimitHeaders,
  rateLimitIdentity,
  RATE_LIMITS,
  recordFailedSignIn,
} = await import("~/server/rate-limit");

function request(headers: Record<string, string> = {}) {
  return new Request("https://discobiscuits.net/api/ratings", { headers });
}

async function thrownBy(promise: Promise<unknown>): Promise<Response | null> {
  try {
    await promise;
    return null;
  } catch (thrown) {
    return thrown as Response;
  }
}

beforeEach(() => {
  incrWithExpiry.mockReset();
  redisGet.mockReset();
});

describe("enforceRateLimit", () => {
  test("allows a caller at the limit", async () => {
    incrWithExpiry.mockResolvedValue(RATE_LIMITS.api.limit);
    expect(await thrownBy(enforceRateLimit(request(), "api"))).toBeNull();
  });

  test("rejects the first request over the limit with an uncacheable 429 and Retry-After", async () => {
    incrWithExpiry.mockResolvedValue(RATE_LIMITS.mcp.limit + 1);
    const thrown = await thrownBy(enforceRateLimit(request(), "mcp"));

    expect(thrown?.status).toBe(429);
    expect(thrown?.headers.get("Cache-Control")).toBe("no-store");
    const retryAfter = Number(thrown?.headers.get("Retry-After"));
    expect(retryAfter).toBeGreaterThanOrEqual(1);
    expect(retryAfter).toBeLessThanOrEqual(RATE_LIMITS.mcp.windowSeconds);
  });

  test("counts each bucket separately, with the bucket's window as the TTL", async () => {
    incrWithExpiry.mockResolvedValue(1);
    await enforceRateLimit(request(), "search", "u1");

    const [key, ttl] = incrWithExpiry.mock.calls[0];
    expect(key).toMatch(/^ratelimit:search:user:u1:\d+$/);
    expect(ttl).toBe(RATE_LIMITS.search.windowSeconds);
  });

  test("counts the site-wide budget under one shared key", async () => {
    incrWithExpiry.mockResolvedValue(1);
    await enforceSiteWideRateLimit(request({ "x-forwarded-for": "198.51.100.9" }), "filteredListingSiteWide");
    await enforceSiteWideRateLimit(request({ "x-forwarded-for": "198.51.100.10" }), "filteredListingSiteWide");

    const [first, second] = incrWithExpiry.mock.calls.map((call) => call[0]);
    expect(first).toMatch(/^ratelimit:filteredListingSiteWide:all:\d+$/);
    expect(second).toBe(first);
  });

  test("logs a caller's first rejection in a window, not every one", async () => {
    const { logger } = await import("~/lib/logger");
    vi.mocked(logger.info).mockClear();
    for (const count of [61, 62, 63]) {
      incrWithExpiry.mockResolvedValueOnce(count);
      await thrownBy(enforceRateLimit(request(), "mcp"));
    }

    expect(logger.info).toHaveBeenCalledTimes(1);
  });

  test("lets the request through when Redis doesn't answer in time", async () => {
    vi.useFakeTimers();
    incrWithExpiry.mockReturnValue(new Promise(() => {}));
    const pending = thrownBy(enforceRateLimit(request(), "api"));
    await vi.advanceTimersByTimeAsync(300);

    expect(await pending).toBeNull();
    vi.useRealTimers();
  });

  test("lets the request through when Redis is unavailable", async () => {
    incrWithExpiry.mockRejectedValue(new Error("ECONNREFUSED"));
    expect(await thrownBy(enforceRateLimit(request(), "api"))).toBeNull();
  });
});

describe("clientIp", () => {
  const CF_EDGE = "172.70.1.1";

  test("uses Cloudflare's client header when the request came from a Cloudflare edge", () => {
    expect(clientIp(request({ "x-forwarded-for": CF_EDGE, "cf-connecting-ip": "203.0.113.7" }))).toBe("203.0.113.7");
  });

  test("ignores a client header sent by anyone who isn't Cloudflare", () => {
    expect(clientIp(request({ "x-forwarded-for": "198.51.100.9", "cf-connecting-ip": "203.0.113.7" }))).toBe(
      "198.51.100.9",
    );
  });

  test("recognizes Cloudflare's IPv6 edges", () => {
    expect(clientIp(request({ "x-forwarded-for": "2606:4700::1", "cf-connecting-ip": "203.0.113.7" }))).toBe(
      "203.0.113.7",
    );
  });
});

describe("rateLimitIdentity", () => {
  test("keys a logged-in caller by user id, whatever their IP", () => {
    expect(rateLimitIdentity(request({ "x-forwarded-for": "198.51.100.9" }), "u1")).toBe("user:u1");
  });

  test("keys anonymous callers by IP, without storing the raw address", () => {
    const a = rateLimitIdentity(request({ "x-forwarded-for": "198.51.100.9" }));
    const b = rateLimitIdentity(request({ "x-forwarded-for": "198.51.100.10" }));

    expect(a).not.toBe(b);
    expect(a).not.toContain("198.51.100.9");
  });
});

describe("isFilteredListingRequest", () => {
  const check = (path: string) => isFilteredListingRequest(new URL(`https://discobiscuits.net${path}`));

  test("matches the year and stats listings only when they carry filters", () => {
    expect(check("/shows/year/2005?nugs=yes")).toBe(true);
    expect(check("/shows/stats?youtube=true&archive=no")).toBe(true);
    expect(check("/shows/year/2005")).toBe(false);
    expect(check("/shows/stats")).toBe(false);
  });

  test("ignores other pages with query strings", () => {
    expect(check("/shows/2005-12-30-the-electric-factory-philadelphia-pa?x=1")).toBe(false);
    expect(check("/songs?sort=plays")).toBe(false);
  });
});

describe("filtered listings, as the router sees them", () => {
  const check = (path: string) => isFilteredListingRequest(new URL(`https://discobiscuits.net${path}`));

  test("counts other spellings of the same page: case and a trailing slash", () => {
    expect(check("/SHOWS/STATS?nugs=yes")).toBe(true);
    expect(check("/shows/stats/?nugs=yes")).toBe(true);
    expect(check("/Shows/Year/2005/?youtube=true")).toBe(true);
  });

  test("counts any param that busts the cache, junk included, but not a tracking-only link", () => {
    expect(check("/shows/year/2005?zzz=1")).toBe(true);
    expect(check("/shows/year/2005?q=tractorbeam")).toBe(true);
    expect(check("/shows/year/2005?utm_source=newsletter&utm_medium=email")).toBe(false);
    expect(check("/shows/stats?fbclid=abc")).toBe(false);
    expect(check("/shows/stats?utm_source=x&nugs=yes")).toBe(true);
  });
});

describe("rateLimitAddress", () => {
  test("counts an IPv6 caller by its /64, so rotating within it doesn't help", () => {
    expect(rateLimitAddress("2001:db8:1:2::1")).toBe("2001:db8:1:2::/64");
    expect(rateLimitAddress("2001:db8:1:2:ffff:ffff:ffff:ffff")).toBe("2001:db8:1:2::/64");
    expect(rateLimitAddress("2001:db8::1")).toBe("2001:db8:0:0::/64");
  });

  test("leaves IPv4 alone, including IPv4 written as IPv6", () => {
    expect(rateLimitAddress("198.51.100.9")).toBe("198.51.100.9");
    expect(rateLimitAddress("::ffff:198.51.100.9")).toBe("198.51.100.9");
  });
});

describe("failed sign-ins", () => {
  test("are counted per IP, and past the limit the IP's credentials go unchecked", async () => {
    incrWithExpiry.mockResolvedValue(1);
    await recordFailedSignIn(request({ "x-forwarded-for": "198.51.100.9" }));
    expect(incrWithExpiry.mock.calls[0][0]).toMatch(/^ratelimit:failedSignIn:ip:/);

    redisGet.mockResolvedValue(RATE_LIMITS.failedSignIn.limit - 1);
    expect(await hasTooManyFailedSignIns(request({ "x-forwarded-for": "198.51.100.9" }))).toBe(false);
    redisGet.mockResolvedValue(RATE_LIMITS.failedSignIn.limit);
    expect(await hasTooManyFailedSignIns(request({ "x-forwarded-for": "198.51.100.9" }))).toBe(true);
  });

  test("don't block anyone when Redis is unavailable", async () => {
    redisGet.mockRejectedValue(new Error("ECONNREFUSED"));
    expect(await hasTooManyFailedSignIns(request())).toBe(false);
  });
});

describe("consumeRateLimit", () => {
  const identity = "user:abc";

  test("reports the budget left in the window", async () => {
    incrWithExpiry.mockResolvedValue(1);
    const status = await consumeRateLimit(request(), "v1", identity);
    expect(status).toMatchObject({ limit: 300, remaining: 299 });
    expect(status.resetSeconds).toBeGreaterThan(0);
    expect(status.resetSeconds).toBeLessThanOrEqual(60);
  });

  test("reports zero left on the last allowed request", async () => {
    incrWithExpiry.mockResolvedValue(300);
    expect(await consumeRateLimit(request(), "v1", identity)).toMatchObject({ remaining: 0 });
  });

  test("rejects past the limit with the budget headers as well as Retry-After", async () => {
    incrWithExpiry.mockResolvedValue(301);
    const response = await thrownBy(consumeRateLimit(request(), "v1", identity));
    expect(response?.status).toBe(429);
    expect(response?.headers.get("RateLimit-Limit")).toBe("300");
    expect(response?.headers.get("RateLimit-Remaining")).toBe("0");
    expect(response?.headers.get("RateLimit-Reset")).toBeTruthy();
    expect(response?.headers.get("Retry-After")).toBeTruthy();
  });

  test("uses a raised limit", async () => {
    incrWithExpiry.mockResolvedValue(1);
    expect(await consumeRateLimit(request(), "v1", identity, 1000)).toMatchObject({ limit: 1000, remaining: 999 });
  });

  test("lets the request through with a full budget when Redis is unavailable", async () => {
    incrWithExpiry.mockRejectedValue(new Error("down"));
    expect(await consumeRateLimit(request(), "v1", identity)).toMatchObject({ limit: 300, remaining: 300 });
  });

  test("rateLimitHeaders renders the three headers", () => {
    expect(rateLimitHeaders({ limit: 300, remaining: 12, resetSeconds: 40 })).toEqual({
      "RateLimit-Limit": "300",
      "RateLimit-Remaining": "12",
      "RateLimit-Reset": "40",
    });
  });
});
