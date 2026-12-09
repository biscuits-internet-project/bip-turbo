import { z } from "zod";

/**
 * JSON Schema for a public API schema, for the OpenAPI document. `input` describes
 * what a client sends (query params before coercion), `output` what it receives.
 */
export function apiV1JsonSchema(schema: z.ZodType, io: "input" | "output"): Record<string, unknown> {
  const { $schema: _dialect, ...rest } = z.toJSONSchema(schema, { io, unrepresentable: "any" }) as Record<
    string,
    unknown
  >;
  return rest;
}
