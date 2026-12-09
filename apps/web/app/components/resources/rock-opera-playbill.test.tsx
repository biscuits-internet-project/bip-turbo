import { setup } from "@test/test-utils";
import { screen } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import { RockOperaPlaybill } from "./rock-opera-playbill";

const pages = [1, 2, 3].map((n) => ({
  id: `page-${n}`,
  url: `https://example.test/page-${n}.jpg`,
  thumbnailUrl: `https://example.test/page-${n}-thumb.jpg`,
  label: `Playbill page ${n}`,
}));

describe("RockOperaPlaybill", () => {
  test("shows every page as a thumbnail labelled for screen readers", async () => {
    await setup(<RockOperaPlaybill pages={pages} pdfUrl="https://example.test/playbill.pdf" />);
    const thumbnails = screen.getAllByRole("img").map((img) => [img.getAttribute("alt"), img.getAttribute("src")]);
    expect(thumbnails).toEqual([
      ["Playbill page 1", "https://example.test/page-1-thumb.jpg"],
      ["Playbill page 2", "https://example.test/page-2-thumb.jpg"],
      ["Playbill page 3", "https://example.test/page-3-thumb.jpg"],
    ]);
  });

  test("links the whole program as one PDF and says how many pages it has", async () => {
    await setup(<RockOperaPlaybill pages={pages} pdfUrl="https://example.test/playbill.pdf" />);
    const link = screen.getByRole("link", { name: /download the playbill/i });
    expect(link).toHaveAttribute("href", "https://example.test/playbill.pdf");
    expect(link).toHaveTextContent("PDF, 3 pages");
  });
});
