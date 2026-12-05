import { describe, expect, test } from "vitest";
import { shouldAnimateLights } from "./concert-lights";

const media = (matching: string[]) => (query: string) => ({ matches: matching.includes(query) });

describe("shouldAnimateLights", () => {
  test("animates on a desktop with a mouse", () => {
    expect(shouldAnimateLights(media([]))).toBe(true);
  });

  // The animation is what pushed mobile tap response past Google's threshold.
  test("stays off on a touch screen", () => {
    expect(shouldAnimateLights(media(["(pointer: coarse)"]))).toBe(false);
  });

  test("stays off for anyone who asked for less motion", () => {
    expect(shouldAnimateLights(media(["(prefers-reduced-motion: reduce)"]))).toBe(false);
  });
});
