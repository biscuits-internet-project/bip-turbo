import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { buildOpenApiSpec } from "./openapi";

type Spec = {
  openapi: string;
  paths: Record<string, { get: { parameters?: { name: string; in: string }[]; security?: unknown } }>;
  components: { securitySchemes: Record<string, unknown> };
  security: unknown[];
};

const spec = buildOpenApiSpec() as Spec;

/** The v1 routes registered in routes.ts, as OpenAPI paths: v1/shows/:slug → /shows/{slug}. */
function registeredPaths(): string[] {
  const routes = readFileSync(join(__dirname, "../../routes.ts"), "utf8");
  return [...routes.matchAll(/route\("v1\/([^"]+)"/g)]
    .map((match) => match[1])
    .filter((path) => path !== "openapi.json")
    .map((path) => `/${path.replace(/:(\w+)/g, "{$1}")}`);
}

function walk(node: unknown, visit: (key: string) => void) {
  if (!node || typeof node !== "object") return;
  for (const [key, value] of Object.entries(node)) {
    visit(key);
    walk(value, visit);
  }
}

describe("buildOpenApiSpec", () => {
  test("documents every registered v1 route", () => {
    const routes = registeredPaths();
    expect(routes.length).toBe(9);
    expect(Object.keys(spec.paths).sort()).toEqual(routes.sort());
  });

  test("is OpenAPI 3.1 with bearer auth required everywhere", () => {
    expect(spec.openapi).toBe("3.1.0");
    expect(spec.components.securitySchemes.bearerAuth).toMatchObject({ type: "http", scheme: "bearer" });
    expect(spec.security).toEqual([{ bearerAuth: [] }]);
  });

  test("documents the query params, including updated_since on /shows", () => {
    const names = spec.paths["/shows"].get.parameters?.map((p) => p.name) ?? [];
    expect(names).toEqual(expect.arrayContaining(["year", "updated_since", "photos", "limit", "cursor"]));
    const slugParam = spec.paths["/shows/{slug}"].get.parameters?.find((p) => p.name === "slug");
    expect(slugParam?.in).toBe("path");
  });

  test("no schema mentions song text", () => {
    const keys = new Set<string>();
    walk(spec, (key) => keys.add(key));
    for (const banned of ["lyrics", "tabs", "featuredLyric", "history"]) expect(keys.has(banned)).toBe(false);
  });

  test("documents the filtered-listing limit", () => {
    const info = (spec as unknown as { info: { description: string } }).info;
    expect(info.description).toMatch(/20 filtered listings a minute/);
  });
});
