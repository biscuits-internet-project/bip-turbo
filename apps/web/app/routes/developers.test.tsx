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

  test("links to the OpenAPI document instead of embedding a third-party reference", async () => {
    const { container } = await setupWithRouter(<Developers />);
    const links = screen.getAllByRole("link").map((link) => link.getAttribute("href"));
    expect(links).toContain("/api/v1/openapi.json");
    expect(container.querySelector("#api-reference")).toBeNull();
    expect(container.querySelector("script")).toBeNull();
  });

  test("commercial use needs our OK in writing, matching the terms", async () => {
    await setupWithRouter(<Developers />);
    expect(screen.getByText(/get our OK in writing/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "ask us" })).toBeInTheDocument();
    expect(screen.getAllByRole("link").map((link) => link.getAttribute("href"))).toContain("/terms");
  });

  test("quotes the default rate limit and the filtered-listing limit", async () => {
    await setupWithRouter(<Developers />);
    expect(screen.getAllByText(/300 requests a minute/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/20 filtered listings a minute/).length).toBeGreaterThan(0);
  });
});
