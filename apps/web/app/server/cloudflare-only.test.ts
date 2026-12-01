import { describe, expect, test } from "vitest";
import { bypassedCloudflare } from "./cloudflare-only";

const request = (path: string, peer?: string) =>
  new Request(`http://discobiscuits.net${path}`, { headers: peer ? { "x-forwarded-for": peer } : {} });

describe("bypassedCloudflare", () => {
  test("lets through requests from a Cloudflare edge, IPv4 or IPv6", () => {
    expect(bypassedCloudflare(request("/shows", "172.70.1.1"))).toBe(false);
    expect(bypassedCloudflare(request("/shows", "2606:4700::1"))).toBe(false);
  });

  test("refuses requests sent straight to the server", () => {
    expect(bypassedCloudflare(request("/shows", "198.51.100.9"))).toBe(true);
    expect(bypassedCloudflare(request("/mcp", "2a01:4f9::1"))).toBe(true);
  });

  test("judges the connecting address, not a client-supplied cf-connecting-ip", () => {
    const spoofed = new Request("http://discobiscuits.net/shows", {
      headers: { "x-forwarded-for": "198.51.100.9", "cf-connecting-ip": "172.70.1.1" },
    });
    expect(bypassedCloudflare(spoofed)).toBe(true);
  });

  test("lets through the health check and requests from inside the host", () => {
    expect(bypassedCloudflare(request("/healthcheck", "198.51.100.9"))).toBe(false);
    expect(bypassedCloudflare(request("/shows"))).toBe(false);
  });
});
