import { setupWithRouter } from "@test/test-utils";
import { screen } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

vi.mock("~/components/contact/contact-dialog", () => ({
  ContactDialog: ({ children }: { children: React.ReactNode }) => children,
}));

const { default: Developers } = await import("./developers");

describe("/developers", () => {
  test("states the required credit line verbatim", async () => {
    await setupWithRouter(<Developers />);
    expect(screen.getByText("Setlist data from the Biscuits Internet Project (discobiscuits.net)")).toBeInTheDocument();
  });

  test("points AI-assistant users at the MCP page", async () => {
    await setupWithRouter(<Developers />);
    const links = screen.getAllByRole("link").map((link) => link.getAttribute("href"));
    expect(links).toContain("/mcp-info");
    expect(links).toContain("/profile");
  });

  test("mounts the API reference from the OpenAPI spec", async () => {
    const { container } = await setupWithRouter(<Developers />);
    const reference = container.querySelector("#api-reference");
    expect(reference?.getAttribute("data-spec-url")).toBe("/api/v1/openapi.json");
  });

  test("quotes the default rate limit", async () => {
    await setupWithRouter(<Developers />);
    expect(screen.getAllByText(/300 requests a minute/).length).toBeGreaterThan(0);
  });
});
