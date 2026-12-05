import type { LoaderFunctionArgs } from "react-router-dom";
import { describe, expect, test, vi } from "vitest";

// Strip the request wrapper so the loader runs directly with fabricated args.
vi.mock("~/lib/base-loaders", () => ({
  publicLoader: <T>(fn: (args: LoaderFunctionArgs) => Promise<T>) => fn,
}));

const findBySlug = vi.fn();
const findSetlists = vi.fn();
const resolve = vi.fn();
vi.mock("~/server/services", () => ({
  services: { venues: { findBySlug }, setlists: { findMany: findSetlists }, slugRedirects: { resolve } },
}));

const { loader } = await import("./$slug");

describe("venues/$slug loader", () => {
  // Typos and stale links reach this loader with a slug that matches no venue.
  // That is a 404, not a server error, and nothing else is fetched.
  test("throws a 404 response when no venue has the slug", async () => {
    findBySlug.mockResolvedValue(null);
    resolve.mockResolvedValue(null);

    const thrown = await Promise.resolve(
      loader({
        params: { slug: "zzz-not-a-venue" },
        request: new Request("http://x/venues/zzz-not-a-venue"),
        context: {},
      } as never),
    ).catch((error: unknown) => error);

    expect(thrown).toBeInstanceOf(Response);
    expect((thrown as Response).status).toBe(404);
    expect(findSetlists).not.toHaveBeenCalled();
  });

  // Editing a venue's name or city re-slugs it; its old URL goes to the venue.
  test("redirects a renamed venue's old slug to its current page", async () => {
    findBySlug.mockResolvedValue(null);
    resolve.mockResolvedValue("palace-theater");

    const thrown = await Promise.resolve(
      loader({
        params: { slug: "the-palace-theatre" },
        request: new Request("http://x/venues/the-palace-theatre"),
        context: {},
      } as never),
    ).catch((error: unknown) => error);

    expect((thrown as Response).status).toBe(301);
    expect((thrown as Response).headers.get("Location")).toBe("/venues/palace-theater");
  });
});
