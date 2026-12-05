import type { Setlist, Song, TourDate, Venue } from "@bip/domain";
import { formatVenueLocation, venueAddressCountry } from "./format-venue";

// SEO configuration
export const SEO_CONFIG = {
  siteName: "Biscuits Internet Project",
  bandName: "The Disco Biscuits",
  description: "The ultimate resource for Disco Biscuits fans - shows, setlists, songs, venues, and more.",
  url: "https://discobiscuits.net",
  image: "https://pub-6aa5e67069a14fc286677addbdd10c65.r2.dev/public/images/bip.png", // Default Open Graph image
  twitter: "", // No Twitter handle
  keywords: [
    "Disco Biscuits",
    "The Disco Biscuits",
    "jam band",
    "setlists",
    "live music",
    "concert recordings",
    "phish",
    "grateful dead",
    "trey anastasio",
    "electronic music",
    "improvisation",
  ],
};

// Base meta tags that should be on every page
/**
 * Serialize a JSON-LD payload for embedding in a <script> block.
 *
 * `JSON.stringify` does not escape "<", so a value containing "</script>" would close the
 * block early and let the remainder parse as markup. Escaping the three characters that
 * can start a tag or comment keeps the payload valid JSON while making that impossible.
 */
function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026");
}

export function getBaseMeta() {
  return [
    { charset: "utf-8" },
    { name: "viewport", content: "width=device-width, initial-scale=1" },
    { name: "robots", content: "index, follow" },
    { name: "author", content: SEO_CONFIG.siteName },
    { name: "keywords", content: SEO_CONFIG.keywords.join(", ") },

    // Open Graph
    { property: "og:site_name", content: SEO_CONFIG.siteName },
    { property: "og:type", content: "website" },
    { property: "og:image", content: `${SEO_CONFIG.url}${SEO_CONFIG.image}` },
    { property: "og:image:width", content: "1200" },
    { property: "og:image:height", content: "630" },
    { property: "og:image:alt", content: `${SEO_CONFIG.bandName} - ${SEO_CONFIG.siteName}` },

    // Twitter Cards
    { name: "twitter:card", content: "summary_large_image" },
    { name: "twitter:image", content: `${SEO_CONFIG.url}${SEO_CONFIG.image}` },

    // Additional SEO
    { name: "theme-color", content: "#6366f1" }, // Brand primary color
    { name: "msapplication-TileColor", content: "#6366f1" },
  ];
}

// Generate meta tags for the homepage
export function getHomeMeta() {
  const title = `${SEO_CONFIG.siteName} - Disco Biscuits Shows, Setlists & More`;
  const description = `${SEO_CONFIG.description} Browse setlists, discover shows, read reviews, and connect with the community.`;
  const url = SEO_CONFIG.url;

  return [
    { title },
    { name: "description", content: description },
    { property: "og:title", content: title },
    { property: "og:description", content: description },
    { property: "og:url", content: url },
    { name: "twitter:title", content: title },
    { name: "twitter:description", content: description },
  ];
}

// Generate meta tags for a show page
export function getShowMeta(setlist: Setlist) {
  const show = setlist.show;
  // Parse date manually to avoid timezone offset issues
  const dateParts = show.date.split("T")[0].split("-");
  const date =
    dateParts.length === 3
      ? (() => {
          const [year, month, day] = dateParts;
          const monthName = new Date(Number(year), Number(month) - 1, Number(day)).toLocaleString("default", {
            month: "long",
          });
          return `${monthName} ${day}, ${year}`;
        })()
      : show.date;

  const venue = setlist.venue?.name || "Unknown Venue";
  const location = setlist.venue ? formatVenueLocation(setlist.venue) : "";

  const title = `${date} - ${venue} ${location ? `- ${location}` : ""} | ${SEO_CONFIG.siteName}`;
  const description = `View setlist, reviews, and recordings from ${SEO_CONFIG.bandName} show at ${venue}${location ? ` in ${location}` : ""} on ${date}. ${setlist.sets?.length || 0} sets.`;
  const url = `${SEO_CONFIG.url}/shows/${show.slug}`;

  // Generate keywords based on venue and location
  const songNames: string[] = [];
  const keywords = [
    ...SEO_CONFIG.keywords,
    venue,
    setlist.venue?.city || "",
    date,
    ...songNames.slice(0, 10), // Include first 10 songs as keywords
  ].filter(Boolean);

  return [
    { title },
    { name: "description", content: description },
    { name: "keywords", content: keywords.join(", ") },
    { property: "og:title", content: title },
    { property: "og:description", content: description },
    { property: "og:url", content: url },
    { property: "og:type", content: "article" },
    { name: "twitter:title", content: title },
    { name: "twitter:description", content: description },
  ];
}

// Generate meta tags for shows listing page
export function getShowsMeta(year?: number, searchQuery?: string) {
  let title: string;
  let description: string;
  let url: string;

  if (searchQuery) {
    title = `Search Results for "${searchQuery}" | ${SEO_CONFIG.siteName}`;
    description = `Search results for ${SEO_CONFIG.bandName} shows matching "${searchQuery}". Find setlists, recordings, and reviews.`;
    url = `${SEO_CONFIG.url}/shows?q=${encodeURIComponent(searchQuery)}`;
  } else if (year) {
    title = `${year} Shows | ${SEO_CONFIG.siteName}`;
    description = `Browse all ${SEO_CONFIG.bandName} shows from ${year}. View setlists, recordings, reviews and ratings from every show.`;
    url = `${SEO_CONFIG.url}/shows/year/${year}`;
  } else {
    title = `Shows | ${SEO_CONFIG.siteName}`;
    description = `Browse and discover ${SEO_CONFIG.bandName} shows, including setlists, recordings, and ratings. Complete show database from 1995 to present.`;
    url = `${SEO_CONFIG.url}/shows`;
  }

  const keywords = [
    ...SEO_CONFIG.keywords,
    year?.toString() || "",
    "show database",
    "concert history",
    "tour dates",
  ].filter(Boolean);

  return [
    { title },
    { name: "description", content: description },
    { name: "keywords", content: keywords.join(", ") },
    { property: "og:title", content: title },
    { property: "og:description", content: description },
    { property: "og:url", content: url },
    { name: "twitter:title", content: title },
    { name: "twitter:description", content: description },
  ];
}

// Generate meta tags for songs listing page
export function getSongsMeta() {
  const title = `Songs | ${SEO_CONFIG.siteName}`;
  const description = `Explore ${SEO_CONFIG.bandName} complete song database. View play counts, debut dates, last played, trending songs, and complete performance statistics.`;
  const url = `${SEO_CONFIG.url}/songs`;

  return [
    { title },
    { name: "description", content: description },
    { property: "og:title", content: title },
    { property: "og:description", content: description },
    { property: "og:url", content: url },
    { name: "twitter:title", content: title },
    { name: "twitter:description", content: description },
  ];
}

// Generate meta tags for a song detail page
export function getSongMeta(song: Song & { timesPlayed?: number; debutDate?: string }) {
  // Covers and mashups are written by someone other than the band, so credit the
  // song's own authors. Falls back to the band for songs with none recorded.
  const byLine = song.authorName || SEO_CONFIG.bandName;
  const title = `${song.title} by ${byLine} | ${SEO_CONFIG.siteName}`;
  const debutYear = song.debutDate ? new Date(song.debutDate).getFullYear() : "";
  const description = `View performance history, lyrics, tabs, and statistics for "${song.title}" by ${byLine}.${song.timesPlayed ? ` Played ${song.timesPlayed} times` : ""}${debutYear ? ` since ${debutYear}` : ""}.`;
  const url = `${SEO_CONFIG.url}/songs/${song.slug}`;

  const keywords = [
    ...SEO_CONFIG.keywords,
    song.title,
    "lyrics",
    "tabs",
    "performance history",
    debutYear?.toString() || "",
  ].filter(Boolean);

  return [
    { title },
    { name: "description", content: description },
    { name: "keywords", content: keywords.join(", ") },
    { property: "og:title", content: title },
    { property: "og:description", content: description },
    { property: "og:url", content: url },
    { name: "twitter:title", content: title },
    { name: "twitter:description", content: description },
  ];
}

// Generate meta tags for venues listing page
export function getVenuesMeta() {
  const title = `Venues | ${SEO_CONFIG.siteName}`;
  const description = `Browse venues where ${SEO_CONFIG.bandName} have performed. Explore show history, locations, and performance statistics by venue.`;
  const url = `${SEO_CONFIG.url}/venues`;

  return [
    { title },
    { name: "description", content: description },
    { property: "og:title", content: title },
    { property: "og:description", content: description },
    { property: "og:url", content: url },
    { name: "twitter:title", content: title },
    { name: "twitter:description", content: description },
  ];
}

// Generate meta tags for a venue detail page
export function getVenueMeta(venue: Venue & { showCount?: number; firstShowYear?: number; lastShowYear?: number }) {
  const location = formatVenueLocation(venue);
  const title = `${venue.name} - ${location} | ${SEO_CONFIG.siteName}`;
  const showHistory =
    venue.showCount && venue.firstShowYear && venue.lastShowYear
      ? `${venue.showCount} shows from ${venue.firstShowYear} to ${venue.lastShowYear}`
      : "";
  const description = `View all ${SEO_CONFIG.bandName} shows at ${venue.name} in ${location}.${showHistory ? ` ${showHistory} with complete setlists and reviews.` : " Complete show history with setlists and reviews."}`;
  const url = `${SEO_CONFIG.url}/venues/${venue.slug}`;

  const keywords = [
    ...SEO_CONFIG.keywords,
    venue.name,
    venue.city,
    venue.state,
    "venue",
    "show history",
    venue.firstShowYear?.toString() || "",
    venue.lastShowYear?.toString() || "",
  ].filter(Boolean);

  return [
    { title },
    { name: "description", content: description },
    { name: "keywords", content: keywords.join(", ") },
    { property: "og:title", content: title },
    { property: "og:description", content: description },
    { property: "og:url", content: url },
    { name: "twitter:title", content: title },
    { name: "twitter:description", content: description },
  ];
}

// Generate meta tags for an author detail page (songs written by this author)
export function getAuthorMeta(author: { name: string; slug: string; songCount?: number }) {
  const title = `${author.name} | ${SEO_CONFIG.siteName}`;
  const songLine =
    author.songCount && author.songCount > 0 ? `${author.songCount} song${author.songCount === 1 ? "" : "s"} ` : "";
  const description =
    `Songs credited to ${author.name} in the ${SEO_CONFIG.bandName} catalog. ${songLine}with play counts and performance history.`.replace(
      /\s+/g,
      " ",
    );
  const url = `${SEO_CONFIG.url}/authors/${author.slug}`;
  const keywords = [...SEO_CONFIG.keywords, author.name, "songwriter", "author"].filter(Boolean);

  return [
    { title },
    { name: "description", content: description },
    { name: "keywords", content: keywords.join(", ") },
    { property: "og:title", content: title },
    { property: "og:description", content: description },
    { property: "og:url", content: url },
    { name: "twitter:title", content: title },
    { name: "twitter:description", content: description },
  ];
}

// Generate meta tags for a musician detail page
export function getMusicianMeta(musician: {
  name: string;
  slug: string;
  knownFrom?: string | null;
  defaultInstrumentName?: string | null;
  showCount?: number;
}) {
  const title = `${musician.name} | ${SEO_CONFIG.siteName}`;
  const instrument = musician.defaultInstrumentName ? ` (${musician.defaultInstrumentName})` : "";
  const knownFrom = musician.knownFrom ? `, of ${musician.knownFrom},` : "";
  const showLine =
    musician.showCount && musician.showCount > 0
      ? `${musician.showCount} appearance${musician.showCount === 1 ? "" : "s"} `
      : "";
  const description =
    `${musician.name}${instrument}${knownFrom} with ${SEO_CONFIG.bandName}. ${showLine}plus the songs they played and wrote, with performance history.`.replace(
      /\s+/g,
      " ",
    );
  const url = `${SEO_CONFIG.url}/musicians/${musician.slug}`;
  const keywords = [
    ...SEO_CONFIG.keywords,
    musician.name,
    "musician",
    "guest",
    "sit-in",
    musician.knownFrom || "",
  ].filter(Boolean);

  return [
    { title },
    { name: "description", content: description },
    { name: "keywords", content: keywords.join(", ") },
    { property: "og:title", content: title },
    { property: "og:description", content: description },
    { property: "og:url", content: url },
    { name: "twitter:title", content: title },
    { name: "twitter:description", content: description },
  ];
}

// Generate meta tags for blog listing page
export function getBlogsMeta() {
  const title = `Blog | ${SEO_CONFIG.siteName}`;
  const description = `Read the latest news, stories, reviews, and updates from the Disco Biscuits community. Stay connected with band news and fan insights.`;
  const url = `${SEO_CONFIG.url}/blog`;

  return [
    { title },
    { name: "description", content: description },
    { property: "og:title", content: title },
    { property: "og:description", content: description },
    { property: "og:url", content: url },
    { name: "twitter:title", content: title },
    { name: "twitter:description", content: description },
  ];
}

// Generate meta tags for a blog post page
export function getBlogMeta(blogPost: { title: string; blurb?: string; slug: string; publishedAt?: string }) {
  const title = `${blogPost.title} | ${SEO_CONFIG.siteName}`;
  const description = blogPost.blurb || `Read ${blogPost.title} on ${SEO_CONFIG.siteName}`;
  const url = `${SEO_CONFIG.url}/blog/${blogPost.slug}`;

  const keywords = [
    ...SEO_CONFIG.keywords,
    "blog",
    "news",
    "community",
    blogPost.publishedAt ? new Date(blogPost.publishedAt).getFullYear().toString() : "",
  ].filter(Boolean);

  return [
    { title },
    { name: "description", content: description },
    { name: "keywords", content: keywords.join(", ") },
    { property: "og:title", content: title },
    { property: "og:description", content: description },
    { property: "og:url", content: url },
    { property: "og:type", content: "article" },
    { name: "twitter:title", content: title },
    { name: "twitter:description", content: description },
  ];
}

/** The band books its own shows, so it is every event's organizer. */
const BAND_ORGANIZER = { "@type": "MusicGroup", name: SEO_CONFIG.bandName } as const;

// Generate JSON-LD structured data for a show
export function getShowStructuredData(setlist: Setlist) {
  const show = setlist.show;
  const venue = setlist.venue;

  const musicEvent = {
    "@context": "https://schema.org",
    "@type": "MusicEvent",
    name: `${SEO_CONFIG.bandName} Live at ${venue?.name || "Unknown Venue"}`,
    startDate: show.date,
    performer: {
      "@type": "MusicGroup",
      name: SEO_CONFIG.bandName,
      genre: ["Jam Band", "Electronic", "Rock", "Improvisation"],
    },
    location: venue
      ? {
          "@type": "Place",
          name: venue.name,
          address: {
            "@type": "PostalAddress",
            addressLocality: venue.city,
            addressRegion: venue.state,
            addressCountry: venueAddressCountry(venue.country),
          },
        }
      : undefined,
    url: `${SEO_CONFIG.url}/shows/${show.slug}`,
    description: `Live performance by ${SEO_CONFIG.bandName}${venue ? ` at ${venue.name}` : ""} on ${new Date(show.date).toLocaleDateString()}`,
    // A show is one night, so it ends the day it starts.
    endDate: show.date,
    eventStatus: "https://schema.org/EventScheduled",
    eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
    image: SEO_CONFIG.image,
    organizer: BAND_ORGANIZER,
    // No `offers`: tickets for a past show can't be bought, and an invented
    // sold-out $0 offer is worse than none.
  };

  return serializeJsonLd(musicEvent);
}

/**
 * Title and description for an /on-this-day page. The 366 pages share a layout, so
 * each snippet leads with what is specific to its date (how many shows, which
 * years) to keep them from reading as duplicates. A date with no shows and no
 * jam-chart entries has nothing to index and is marked noindex.
 */
export function getOnThisDayMeta(page: {
  displayLabel: string;
  /** Years of the shows that count for stats; the description quotes their number. */
  showYears: number[];
  /** Every show the page lists, soundchecks included. */
  listedShowCount: number;
  jamChartCount: number;
}) {
  const { displayLabel, showYears, listedShowCount, jamChartCount } = page;
  const title = `On This Day: ${displayLabel} – ${SEO_CONFIG.bandName} Shows & Setlists | ${SEO_CONFIG.siteName}`;
  const years = [...showYears].sort((a, b) => a - b);
  const showCount = years.length;
  const span =
    showCount === 0
      ? ""
      : years[0] === years[showCount - 1]
        ? ` in ${years[0]}`
        : ` from ${years[0]} to ${years[showCount - 1]}`;
  const shows =
    showCount === 0
      ? `${SEO_CONFIG.bandName} have never played a show on ${displayLabel}.`
      : `${SEO_CONFIG.bandName} have played ${showCount} ${showCount === 1 ? "show" : "shows"} on ${displayLabel}${span}, with full setlists.`;
  const jams =
    jamChartCount === 0
      ? ""
      : ` Plus ${jamChartCount} jam-chart ${jamChartCount === 1 ? "performance" : "performances"} from this date.`;
  const description = `${shows}${jams}`;

  return [
    { title },
    { name: "description", content: description },
    { property: "og:title", content: title },
    { property: "og:description", content: description },
    ...(listedShowCount === 0 && jamChartCount === 0 ? [{ name: "robots", content: "noindex,follow" }] : []),
  ];
}

/**
 * Title and description for /shows/tour-dates. People search "disco biscuits tour"
 * and see this page high in results, so the snippet names the years and the next
 * show rather than a generic line.
 */
export function getTourDatesMeta(tourDates: TourDate[]) {
  const years = [...new Set(tourDates.map((td) => td.startDateLocal.slice(0, 4)))].sort();
  const yearSpan = years.length === 0 ? "" : ` ${years[0]}${years.length > 1 ? `–${years[years.length - 1]}` : ""}`;
  const title = `${SEO_CONFIG.bandName} Tour Dates${yearSpan} | ${SEO_CONFIG.siteName}`;
  const next = tourDates[0];
  const description = next
    ? `Upcoming Disco Biscuits tour dates and tickets. Next show: ${next.formattedStartDate} at ${next.venueName}, ${next.address}. ${tourDates.length} ${tourDates.length === 1 ? "date" : "dates"} announced.`
    : `Upcoming Disco Biscuits tour dates and tickets. No new dates are announced right now; browse every past show and setlist instead.`;

  return [
    { title },
    { name: "description", content: description },
    { property: "og:title", content: title },
    { property: "og:description", content: description },
    { property: "og:url", content: `${SEO_CONFIG.url}/shows/tour-dates` },
    { name: "twitter:title", content: title },
    { name: "twitter:description", content: description },
  ];
}

/**
 * JSON-LD for the upcoming tour: one MusicEvent per date, with its ticket link.
 * Upcoming events are what Google lists in event search results, so these carry
 * every field it asks for that the tour feed can supply.
 */
export function getTourDatesStructuredData(tourDates: TourDate[]) {
  const events = tourDates.map((td) => ({
    "@context": "https://schema.org",
    "@type": "MusicEvent",
    name: `${SEO_CONFIG.bandName} at ${td.venueName}`,
    // Local calendar dates: the feed's timestamp is UTC with no venue time zone,
    // so an evening show would otherwise start the day after it ends.
    startDate: td.startDateLocal,
    endDate: td.endDateLocal,
    eventStatus: "https://schema.org/EventScheduled",
    eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
    location: { "@type": "Place", name: td.venueName, address: td.address },
    image: SEO_CONFIG.image,
    description: `${SEO_CONFIG.bandName} live at ${td.venueName} in ${td.address}.`,
    performer: { "@type": "MusicGroup", name: SEO_CONFIG.bandName },
    organizer: BAND_ORGANIZER,
    offers: {
      "@type": "Offer",
      url: td.ticketUrl,
      availability: td.isSoldOut ? "https://schema.org/SoldOut" : "https://schema.org/InStock",
    },
  }));
  return serializeJsonLd(events);
}

// Generate JSON-LD structured data for venue
export function getVenueStructuredData(venue: Venue) {
  const venueData = {
    "@context": "https://schema.org",
    "@type": "MusicVenue",
    name: venue.name,
    address: {
      "@type": "PostalAddress",
      addressLocality: venue.city,
      addressRegion: venue.state,
      addressCountry: venueAddressCountry(venue.country),
    },
    url: `${SEO_CONFIG.url}/venues/${venue.slug}`,
    description: `${venue.name} - Music venue in ${formatVenueLocation(venue)}`,
  };

  return serializeJsonLd(venueData);
}

// Generate JSON-LD structured data for song
export function getSongStructuredData(song: Song & { timesPlayed?: number }) {
  const songData = {
    "@context": "https://schema.org",
    "@type": "MusicRecording",
    name: song.title,
    byArtist: {
      "@type": "MusicGroup",
      name: SEO_CONFIG.bandName,
    },
    genre: ["Jam Band", "Electronic", "Rock"],
    url: `${SEO_CONFIG.url}/songs/${song.slug}`,
    description: `${song.title} by ${SEO_CONFIG.bandName}${song.timesPlayed ? ` - Played ${song.timesPlayed} times` : ""}`,
  };

  return serializeJsonLd(songData);
}

// Generate JSON-LD structured data for blog post
export function getBlogStructuredData(blogPost: {
  title: string;
  blurb?: string;
  slug: string;
  publishedAt?: string;
  authorName?: string;
}) {
  const blogData = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: blogPost.title,
    description: blogPost.blurb || `${blogPost.title} on ${SEO_CONFIG.siteName}`,
    url: `${SEO_CONFIG.url}/blog/${blogPost.slug}`,
    datePublished: blogPost.publishedAt,
    author: {
      "@type": "Organization",
      name: SEO_CONFIG.siteName,
    },
    publisher: {
      "@type": "Organization",
      name: SEO_CONFIG.siteName,
    },
    mainEntityOfPage: {
      "@type": "WebPage",
      "@id": `${SEO_CONFIG.url}/blog/${blogPost.slug}`,
    },
  };

  return serializeJsonLd(blogData);
}

// Generate JSON-LD breadcrumb structured data
export function getBreadcrumbStructuredData(items: Array<{ name: string; url: string }>) {
  const breadcrumbData = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: item.url,
    })),
  };

  return serializeJsonLd(breadcrumbData);
}

// Generate canonical URL
export function getCanonicalUrl(path: string) {
  return `${SEO_CONFIG.url}${path}`;
}

// Generate sitemap entry for a page
export interface SitemapEntry {
  url: string;
  lastmod?: string;
  changefreq?: "always" | "hourly" | "daily" | "weekly" | "monthly" | "yearly" | "never";
  priority?: number;
}

export function generateSitemapEntry(
  path: string,
  options: {
    lastmod?: Date;
    changefreq?: SitemapEntry["changefreq"];
    priority?: number;
  } = {},
): SitemapEntry {
  return {
    url: getCanonicalUrl(path),
    lastmod: options.lastmod?.toISOString(),
    changefreq: options.changefreq || "weekly",
    priority: options.priority || 0.5,
  };
}
