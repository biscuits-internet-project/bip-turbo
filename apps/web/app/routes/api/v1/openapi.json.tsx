import { buildOpenApiSpec } from "~/server/api-v1/openapi";

const spec = JSON.stringify(buildOpenApiSpec());

// GET /api/v1/openapi.json — the machine-readable API reference. Public: no key needed to read the docs.
export function loader() {
  return new Response(spec, {
    headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=3600" },
  });
}
