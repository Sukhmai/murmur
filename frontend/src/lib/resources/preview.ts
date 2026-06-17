// Source-agnostic compose-time preview helpers. ComposeButton uses these so it
// carries no per-source logic. To add a new resource type:
//   1. Add a union arm to NormalizedPreview (ResourceSource updates automatically)
//   2. Add an entry to URL_PATTERNS (set clientFetch if the source has oembed)
//   3. Add a case to buildPreviewMetadata

import { create } from "@bufbuild/protobuf";
import {
  SpotifyTrackMetadataSchema,
  MovieMetadataSchema,
  BookMetadataSchema,
  TweetMetadataSchema,
  WikipediaMetadataSchema,
  SteamGameMetadataSchema,
  SubstackPostMetadataSchema,
  GenericMetadataSchema,
} from "$lib/gen/resource/v1/resource_pb.js";

// Each arm carries exactly the fields its source needs — no optional bleed-over
// between sources. ResourceSource is derived so adding a union arm is the only
// place the type needs to change.
export type NormalizedPreview =
  | { source: "spotify";    coverUrl: string; title: string; embedUrl: string }
  | { source: "letterboxd"; coverUrl: string; title: string; releaseYear: number; director: string, letterboxdUrl: string }
  | { source: "goodreads";  coverUrl: string; title: string; author: string; publicationYear: number, goodreadsUrl: string }
  | { source: "x";          tweetUrl: string; text: string; authorName: string; handle: string }
  | { source: "wikipedia";  coverUrl: string; title: string; description: string; extract: string; wikipediaUrl: string }
  | { source: "steam";      coverUrl: string; title: string; developer: string; releaseYear: number; steamUrl: string }
  | { source: "substack";   coverUrl: string; title: string; authorName: string; publicationName: string; canonicalUrl: string; bodyText: string }
  | { source: "generic";    coverUrl: string; title: string; description: string; siteName: string; faviconUrl: string; isArticle: boolean; url: string };

export type ResourceSource = NormalizedPreview["source"];

type SourcePattern = {
  source: ResourceSource;
  re: RegExp;
  // Present when the source supports oembed (client-side fetch). Absent sources
  // go through the server /api/preview endpoint.
  clientFetch?: (url: string) => Promise<NormalizedPreview | null>;
};

// Per-source URL recognizers. Mirrors the backend's DetectSource.
// Adding an entry here is the only change needed to wire up preview fetching.
const URL_PATTERNS: SourcePattern[] = [
  { source: "spotify",    re: /https?:\/\/open\.spotify\.com\/track\/[^\s]+/, clientFetch: fetchSpotifyPreview },
  { source: "letterboxd", re: /https?:\/\/(?:[\w.-]*letterboxd\.com\/film\/[^\s]+|boxd\.it\/[^\s]+)/ },
  { source: "goodreads",  re: /https?:\/\/(?:www\.)?goodreads\.com\/(?:[a-z]{2}\/)?book\/show\/[^\s]+/ },
  { source: "x",          re: /https?:\/\/(?:(?:www\.)?(?:twitter|x)\.com\/\w+\/status\/\d+[^\s]*|t\.co\/[^\s]+)/, clientFetch: fetchXPreview },
  { source: "wikipedia",  re: /https?:\/\/[a-z-]+\.wikipedia\.org\/wiki\/[^\s]+/ },
  { source: "steam",      re: /https?:\/\/(?:store\.steampowered\.com\/app\/\d+[^\s]*|s\.team\/[^\s]+)/ },
  { source: "substack",   re: /https?:\/\/(?:[\w-]+\.substack\.com\/p\/|open\.substack\.com\/pub\/[\w-]+\/p\/)[^\s]+/ },
  // Catch-all: any URL not matched above becomes a generic resource. MUST stay
  // last so the specific patterns win.
  { source: "generic",    re: /https?:\/\/[^\s]+/ },
];

export function detectSource(url: string): ResourceSource | null {
  return URL_PATTERNS.find((p) => p.re.test(url))?.source ?? null;
}

// extractResourceUrl pulls the first recognized resource URL out of free text,
// returning it, the remaining text, and its source.
export function extractResourceUrl(
  text: string
): { url: string; rest: string; source: ResourceSource } | null {
  for (const { source, re } of URL_PATTERNS) {
    const m = text.match(re);
    if (m) {
      // Strip query string and fragment so dedup is on the canonical URL,
      // but use the full match to remove tracking params from the remaining text.
      const url = m[0].split("?")[0].split("#")[0];
      return { url, rest: text.replace(m[0], "").trim(), source };
    }
  }
  return null;
}

// fetchPreview returns a normalized preview, or null on failure. Sources with
// a clientFetch are fetched in the browser (lowest latency); others go through
// the server endpoint (CORS / scraping / API keys).
export async function fetchPreview(
  url: string,
  source: ResourceSource
): Promise<NormalizedPreview | null> {
  const pattern = URL_PATTERNS.find((p) => p.source === source);
  if (!pattern) return null;
  if (pattern.clientFetch) return pattern.clientFetch(url);
  return fetchServerPreview(url, source);
}

async function fetchSpotifyPreview(url: string): Promise<NormalizedPreview | null> {
  try {
    const res = await fetch(`https://open.spotify.com/oembed?url=${encodeURIComponent(url)}`);
    if (!res.ok) return null;
    const body = await res.json();
    return {
      source: "spotify" as const,
      coverUrl: body.thumbnail_url ?? "",
      title: body.title ?? "",
      embedUrl: url,
    };
  } catch {
    return null;
  }
}

async function fetchXPreview(url: string): Promise<NormalizedPreview | null> {
  try {
    const res = await fetch(`https://publish.x.com/oembed?omit_script=true&url=${encodeURIComponent(url)}`);
    if (!res.ok) return null;
    const body = await res.json();
    const handle = new URL(body.author_url ?? "https://x.com").pathname.replace(/^\//, "");
    const text = extractTweetText(body.html ?? "");
    return {
      source: "x" as const,
      tweetUrl: url,
      text,
      authorName: body.author_name ?? "",
      handle,
    };
  } catch {
    return null;
  }
}

// extractTweetText pulls the tweet body out of the oEmbed HTML blob.
// <a> tags are replaced with their href so URLs remain in the text as
// plain strings (the card renders them as clickable links).
function extractTweetText(html: string): string {
  const m = html.match(/<p[^>]*>([\s\S]*?)<\/p>/i);
  if (!m) return "";
  return m[1]
    .replace(/<a\s[^>]*href="([^"]*)"[^>]*>[\s\S]*?<\/a>/gi, "$1")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

async function fetchServerPreview(url: string, source: ResourceSource): Promise<NormalizedPreview | null> {
  try {
    const res = await fetch(`/api/preview?url=${encodeURIComponent(url)}&source=${source}`);
    if (!res.ok) return null;
    return (await res.json()) as NormalizedPreview;
  } catch {
    return null;
  }
}

// buildPreviewMetadata maps a normalized preview to the Resource.metadata oneof
// so the optimistic atom renders identically to the posted one.
export function buildPreviewMetadata(p: NormalizedPreview) {
  if (p.source === "spotify") {
    return {
      case: "spotifyTrack" as const,
      value: create(SpotifyTrackMetadataSchema, {
        title: p.title,
        artist: "Artist Name",
        coverUrl: p.coverUrl,
        embedUrl: p.embedUrl,
      }),
    };
  }
  if (p.source === "goodreads") {
    return {
      case: "book" as const,
      value: create(BookMetadataSchema, {
        title: p.title,
        coverUrl: p.coverUrl,
        author: p.author,
        publicationYear: p.publicationYear,
        goodreadsUrl: p.goodreadsUrl,
      }),
    };
  }
  if (p.source === "x") {
    return {
      case: "tweet" as const,
      value: create(TweetMetadataSchema, {
        tweetUrl: p.tweetUrl,
        text: p.text,
        authorName: p.authorName,
        handle: p.handle,
      }),
    };
  }
  if (p.source === "wikipedia") {
    return {
      case: "wikipedia" as const,
      value: create(WikipediaMetadataSchema, {
        thumbnailUrl: p.coverUrl,
        title: p.title,
        description: p.description,
        extract: p.extract,
        wikipediaUrl: p.wikipediaUrl,
      }),
    };
  }
  if (p.source === "steam") {
    return {
      case: "steamGame" as const,
      value: create(SteamGameMetadataSchema, {
        coverUrl: p.coverUrl,
        title: p.title,
        developer: p.developer,
        releaseYear: p.releaseYear,
        steamUrl: p.steamUrl,
      }),
    };
  }
  if (p.source === "substack") {
    return {
      case: "substackPost" as const,
      value: create(SubstackPostMetadataSchema, {
        title: p.title,
        authorName: p.authorName,
        publicationName: p.publicationName,
        coverUrl: p.coverUrl,
        canonicalUrl: p.canonicalUrl,
        bodyText: p.bodyText,
      }),
    };
  }
  if (p.source === "generic") {
    return {
      case: "generic" as const,
      value: create(GenericMetadataSchema, {
        url: p.url,
        title: p.title,
        description: p.description,
        imageUrl: p.coverUrl,
        faviconUrl: p.faviconUrl,
        siteName: p.siteName,
        isArticle: p.isArticle,
        // author/bodyText are filled by the worker's authoritative fetch.
      }),
    };
  }
  return {
    case: "movie" as const,
    value: create(MovieMetadataSchema, {
      title: p.title,
      posterUrl: p.coverUrl,
      releaseYear: p.releaseYear,
      director: p.director,
      letterboxdUrl: p.letterboxdUrl,
    }),
  };
}
