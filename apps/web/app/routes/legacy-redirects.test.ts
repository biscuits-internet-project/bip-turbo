import { describe, expect, test, vi } from "vitest";

vi.mock("~/lib/logger", () => ({ logger: { warn: vi.fn() } }));

import { loader } from "./$";

async function responseFor(path: string): Promise<Response> {
  return loader({ request: new Request(`https://discobiscuits.net${path}`) } as never).catch(
    (thrown: Response) => thrown,
  ) as Promise<Response>;
}

describe("catch-all route", () => {
  test.each([
    ["/tour", "/shows/tour-dates"],
    ["/jam-charts", "/songs/jam-charts"],
    ["/login", "/auth/login"],
    ["/resources/history", "/resources/band-history"],
    ["/resources/the-perfume", "/resources/perfume"],
    ["/resources/touchdowns-all-day", "/resources/touchdowns"],
  ])("sends %s to %s with a permanent redirect", async (from, to) => {
    const response = await responseFor(from);
    expect(response.status).toBe(301);
    expect(response.headers.get("Location")).toBe(to);
  });

  test("matches a moved page however it's spelled", async () => {
    const response = await responseFor("/Tour/");
    expect(response.headers.get("Location")).toBe("/shows/tour-dates");
  });

  test("still 404s a page that never existed", async () => {
    expect((await responseFor("/nope")).status).toBe(404);
  });
});
