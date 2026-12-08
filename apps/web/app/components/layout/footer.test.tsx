import { setupWithRouter } from "@test/test-utils";
import { screen } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

vi.mock("~/hooks/use-feature-flags", () => ({ useFeatureFlags: () => ({ explainerNavLink: false }) }));
vi.mock("~/components/contact/contact-dialog", () => ({
  ContactDialog: ({ children }: { children: React.ReactNode }) => children,
}));

const { Footer } = await import("./footer");

describe("Footer", () => {
  test("links to the developer docs", async () => {
    await setupWithRouter(<Footer />);
    expect(screen.getByRole("link", { name: /developers/i })).toHaveAttribute("href", "/developers");
  });
});
