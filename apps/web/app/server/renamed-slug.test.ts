import { beforeEach, describe, expect, test, vi } from "vitest";
import { notFoundUnlessRenamed, renamedSlugLocation } from "./renamed-slug";

const resolve = vi.fn();
const findByDate = vi.fn();

vi.mock("~/server/services", () => ({
  services: {
    slugRedirects: { resolve: (...args: unknown[]) => resolve(...args) },
    shows: { findByDate: (...args: unknown[]) => findByDate(...args) },
  },
}));

const request = (path: string) => new Request(`https://discobiscuits.net${path}`);

beforeEach(() => {
  resolve.mockReset().mockResolvedValue(null);
  findByDate.mockReset().mockResolvedValue([]);
});

describe("renamedSlugLocation", () => {
  test("sends a recorded old slug to the current one", async () => {
    resolve.mockResolvedValue("palace-theater");
    expect(await renamedSlugLocation(request("/venues/the-palace-theatre"), "VENUE", "the-palace-theatre")).toBe(
      "/venues/palace-theater",
    );
    expect(resolve).toHaveBeenCalledWith("VENUE", "the-palace-theatre");
  });

  // Song tabs are their own URLs, and a renamed song's lyrics link should land on its lyrics.
  test("keeps the rest of the path and the query string", async () => {
    resolve.mockResolvedValue("triumph");
    expect(await renamedSlugLocation(request("/songs/triumph-reprise/lyrics?x=1"), "SONG", "triumph-reprise")).toBe(
      "/songs/triumph/lyrics?x=1",
    );
  });

  // Renaming a venue renames its shows; the date still identifies the show.
  test("finds an unrecorded show by its date when it's the only show that day", async () => {
    findByDate.mockResolvedValue([{ slug: "2001-12-08-9-30-club-washington-dc-new" }]);
    expect(
      await renamedSlugLocation(
        request("/shows/2001-12-08-9-30-club-washington-dc"),
        "SHOW",
        "2001-12-08-9-30-club-washington-dc",
      ),
    ).toBe("/shows/2001-12-08-9-30-club-washington-dc-new");
    expect(findByDate).toHaveBeenCalledWith("2001-12-08");
  });

  test("won't guess between two shows on the same day", async () => {
    findByDate.mockResolvedValue([{ slug: "2010-10-31-a" }, { slug: "2010-10-31-b" }]);
    expect(await renamedSlugLocation(request("/shows/2010-10-31-old"), "SHOW", "2010-10-31-old")).toBeNull();
  });

  test("only falls back to the date for shows", async () => {
    expect(await renamedSlugLocation(request("/songs/2001-12-08-jam"), "SONG", "2001-12-08-jam")).toBeNull();
    expect(findByDate).not.toHaveBeenCalled();
  });
});

describe("notFoundUnlessRenamed", () => {
  test("answers a renamed slug with a permanent redirect", async () => {
    resolve.mockResolvedValue("trocadero");
    const response = await notFoundUnlessRenamed(request("/venues/the-trocadero"), "VENUE", "the-trocadero").catch(
      (thrown: Response) => thrown,
    );
    expect(response.status).toBe(301);
    expect(response.headers.get("Location")).toBe("/venues/trocadero");
  });

  test("answers an unknown slug with a 404", async () => {
    const response = await notFoundUnlessRenamed(request("/venues/nowhere"), "VENUE", "nowhere").catch(
      (thrown: Response) => thrown,
    );
    expect(response.status).toBe(404);
  });
});
