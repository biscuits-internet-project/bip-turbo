import type { SitemapUrl } from "@bip/core";
import { SEO_CONFIG } from "./seo";

function escapeXml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** The sitemap protocol's XML for a list of site paths. */
export function renderSitemap(urls: SitemapUrl[]): string {
  const entries = urls.map(({ path, lastmod }) => {
    const loc = `<loc>${escapeXml(`${SEO_CONFIG.url}${path}`)}</loc>`;
    return `<url>${loc}${lastmod ? `<lastmod>${lastmod}</lastmod>` : ""}</url>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries.join("\n")}\n</urlset>\n`;
}
