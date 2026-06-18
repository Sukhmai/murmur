// Source-agnostic compose-time preview helpers. ComposeButton uses these so it
// carries no per-source logic. To add a new resource type:
//   1. Add a union arm to NormalizedPreview (ResourceSource updates automatically)
//   2. Add an entry to URL_PATTERNS (set clientFetch if the source has oembed)
//   3. Add a case to buildPreviewMetadata

import { create } from "@bufbuild/protobuf";
import {
  MusicTrackMetadataSchema,
  MovieMetadataSchema,
  BookMetadataSchema,
  TweetMetadataSchema,
  WikipediaMetadataSchema,
  SteamGameMetadataSchema,
  SubstackPostMetadataSchema,
  GenericMetadataSchema,
  YouTubeVideoMetadataSchema,
  RedditPostMetadataSchema,
  TikTokVideoMetadataSchema,
  AnimeMetadataSchema,
  BlueskyPostMetadataSchema,
  InstagramPostMetadataSchema,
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
  | { source: "youtube";    coverUrl: string; title: string; channelName: string; videoId: string; embedUrl: string }
  | { source: "generic";     coverUrl: string; title: string; description: string; siteName: string; faviconUrl: string; isArticle: boolean; url: string }
  | { source: "apple_music"; coverUrl: string; title: string; artist: string }
  | { source: "imdb";        coverUrl: string; title: string; releaseYear: number; director: string; imdbUrl: string }
  | { source: "reddit";      coverUrl: string; title: string; author: string; subreddit: string; bodyText: string; redditUrl: string }
  | { source: "tiktok";      coverUrl: string; title: string; creator: string; tiktokUrl: string; embedUrl: string }
  | { source: "myanimelist"; coverUrl: string; title: string; releaseYear: number; studio: string; episodeCount: number; sourceUrl: string }
  | { source: "anilist";     coverUrl: string; title: string; releaseYear: number; studio: string; episodeCount: number; sourceUrl: string }
  | { source: "bluesky";    postUrl: string; text: string; authorName: string; handle: string }
  | { source: "instagram";  postUrl: string; coverUrl: string; handle: string; authorName: string; isReel: boolean; embedUrl: string };

export type ResourceSource = NormalizedPreview["source"];

type SourcePattern = {
  source: ResourceSource;
  re: RegExp;
  // Present when the source supports oembed (client-side fetch). Absent sources
  // go through the server /api/preview endpoint.
  clientFetch?: (url: string) => Promise<NormalizedPreview | null>;
  // Optional canonical form of the matched URL. Defaults to stripping query
  // string and fragment. Use when the identity lives in the query string (e.g.
  // YouTube's ?v= param).
  normalizeUrl?: (matched: string) => string;
};

// Per-source URL recognizers. Mirrors the backend's DetectSource.
// Adding an entry here is the only change needed to wire up preview fetching.
const URL_PATTERNS: SourcePattern[] = [
  { source: "spotify",    re: /https?:\/\/open\.spotify\.com\/track\/[^\s]+/, clientFetch: fetchSpotifyPreview },
  { source: "letterboxd", re: /https?:\/\/(?:[\w.-]*letterboxd\.com\/film\/[^\s]+|boxd\.it\/[^\s]+)/ },
  { source: "goodreads",  re: /https?:\/\/(?:www\.)?goodreads\.com\/(?:[a-z]{2}\/)?book\/show\/[^\s]+/ },
  { source: "x",          re: /https?:\/\/(?:(?:www\.)?(?:twitter|x)\.com\/\w+\/status\/\d+[^\s]*|t\.co\/[^\s]+)/, clientFetch: fetchXPreview },
  { source: "youtube",    re: /https?:\/\/(?:(?:www\.)?youtube\.com\/(?:watch\?[^\s]*v=|shorts\/)[^\s]+|youtu\.be\/[^\s]+)/, clientFetch: fetchYouTubePreview, normalizeUrl: (m) => { const id = extractYouTubeVideoId(m); return id ? `https://www.youtube.com/watch?v=${id}` : m.split("?")[0]; } },
  { source: "wikipedia",  re: /https?:\/\/[a-z-]+\.wikipedia\.org\/wiki\/[^\s]+/ },
  { source: "steam",      re: /https?:\/\/(?:store\.steampowered\.com\/app\/\d+[^\s]*|s\.team\/[^\s]+)/ },
  { source: "substack",    re: /https?:\/\/(?:[\w-]+\.substack\.com\/p\/|open\.substack\.com\/pub\/[\w-]+\/p\/)[^\s]+/ },
  // { source: "apple_music", re: /https?:\/\/music\.apple\.com\/[^\s]*\/song\/[^\s]+/ },
  { source: "imdb",        re: /https?:\/\/(?:www\.)?imdb\.com\/title\/tt\d+[^\s]*/ },
  // { source: "reddit",      re: /https?:\/\/(?:(?:www\.)?reddit\.com\/r\/[^\s]+\/comments\/[^\s]+|redd\.it\/[^\s]+)/ },
  { source: "tiktok",      re: /https?:\/\/(?:(?:www\.)?tiktok\.com\/@[^/\s]+\/video\/[^\s]+|vm\.tiktok\.com\/[^\s]+)/, clientFetch: fetchTikTokPreview },
  { source: "myanimelist", re: /https?:\/\/(?:www\.)?myanimelist\.net\/(?:anime|manga)\/\d+[^\s]*/ },
  { source: "anilist",     re: /https?:\/\/anilist\.co\/(?:anime|manga)\/\d+[^\s]*/ },
  { source: "bluesky",    re: /https?:\/\/bsky\.app\/profile\/[^/\s]+\/post\/[^\s]+/, clientFetch: fetchBlueskyPreview },
  // { source: "instagram",  re: /https?:\/\/(?:(?:www\.)?instagram\.com\/(?:p|reel)\/[^\s/]+[^\s]*|instagr\.am\/[^\s/]+[^\s]*)/ },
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
  for (const { source, re, normalizeUrl } of URL_PATTERNS) {
    const m = text.match(re);
    if (m) {
      // normalizeUrl produces the canonical URL for storage/dedup. The default
      // strips query string + fragment to remove tracking params; sources where
      // the identity lives in the query (e.g. YouTube ?v=) supply their own.
      const url = normalizeUrl ? normalizeUrl(m[0]) : m[0].split("?")[0].split("#")[0];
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

async function fetchBlueskyPreview(url: string): Promise<NormalizedPreview | null> {
  try {
    const res = await fetch(`https://embed.bsky.app/oembed?omit_script=true&url=${encodeURIComponent(url)}`);
    if (!res.ok) return null;
    const body = await res.json();
    const handle = new URL(body.author_url ?? "https://bsky.app").pathname.replace(/^\//, "");
    const text = extractTweetText(body.html ?? "");
    return {
      source: "bluesky" as const,
      postUrl: url,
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

async function fetchYouTubePreview(url: string): Promise<NormalizedPreview | null> {
  try {
    const res = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url)}`);
    if (!res.ok) return null;
    const body = await res.json();
    const videoId = extractYouTubeVideoId(url);
    if (!videoId) return null;
    return {
      source: "youtube" as const,
      coverUrl: body.thumbnail_url ?? "",
      title: body.title ?? "",
      channelName: body.author_name ?? "",
      videoId,
      embedUrl: `https://www.youtube.com/embed/${videoId}`,
    };
  } catch {
    return null;
  }
}

function extractYouTubeVideoId(url: string): string | null {
  try {
    const u = new URL(url);
    if (u.hostname.includes("youtu.be")) return u.pathname.replace(/^\//, "").split("/")[0] || null;
    const v = u.searchParams.get("v");
    if (v) return v;
    const parts = u.pathname.replace(/^\//, "").split("/");
    if (parts[0] === "shorts" && parts[1]) return parts[1];
    return null;
  } catch {
    return null;
  }
}

async function fetchTikTokPreview(url: string): Promise<NormalizedPreview | null> {
  try {
    const res = await fetch(`https://www.tiktok.com/oembed?url=${encodeURIComponent(url)}`);
    if (!res.ok) return null;
    const body = await res.json();
    const creator = extractTikTokHandle(body.author_url ?? "");
    const videoId = extractTikTokVideoId(url);
    return {
      source: "tiktok" as const,
      coverUrl: body.thumbnail_url ?? "",
      title: body.title ?? "",
      creator,
      tiktokUrl: url,
      embedUrl: videoId ? `https://www.tiktok.com/player/v1/${videoId}?music_info=0&description=0&native_context_menu=0&rel=0` : "",
    };
  } catch {
    return null;
  }
}

function extractTikTokVideoId(url: string): string | null {
  try {
    const u = new URL(url);
    const parts = u.pathname.replace(/^\//, "").split("/");
    if (parts.length >= 3 && parts[1] === "video") return parts[2];
    return null;
  } catch {
    return null;
  }
}

function extractTikTokHandle(authorUrl: string): string {
  try {
    const u = new URL(authorUrl);
    const seg = u.pathname.split("/").find((s) => s.startsWith("@"));
    return seg ?? authorUrl;
  } catch {
    return authorUrl;
  }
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
      value: create(MusicTrackMetadataSchema, {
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
  if (p.source === "youtube") {
    return {
      case: "youtubeVideo" as const,
      value: create(YouTubeVideoMetadataSchema, {
        videoId: p.videoId,
        title: p.title,
        channelName: p.channelName,
        coverUrl: p.coverUrl,
        embedUrl: p.embedUrl,
      }),
    };
  }
  if (p.source === "apple_music") {
    return {
      case: "appleMusicTrack" as const,
      value: create(MusicTrackMetadataSchema, {
        coverUrl: p.coverUrl,
        title: p.title,
        artist: p.artist,
      }),
    };
  }
  if (p.source === "imdb") {
    return {
      case: "imdbMovie" as const,
      value: create(MovieMetadataSchema, {
        posterUrl: p.coverUrl,
        title: p.title,
        releaseYear: p.releaseYear,
        director: p.director,
        imdbUrl: p.imdbUrl,
      }),
    };
  }
  // if (p.source === "reddit") {
  //   return {
  //     case: "redditPost" as const,
  //     value: create(RedditPostMetadataSchema, {
  //       title: p.title,
  //       author: p.author,
  //       subreddit: p.subreddit,
  //       bodyText: p.bodyText,
  //       coverUrl: p.coverUrl,
  //       redditUrl: p.redditUrl,
  //     }),
  //   };
  // }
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
  if (p.source === "tiktok") {
    return {
      case: "tiktokVideo" as const,
      value: create(TikTokVideoMetadataSchema, {
        coverUrl: p.coverUrl,
        title: p.title,
        creator: p.creator,
        tiktokUrl: p.tiktokUrl,
        embedUrl: p.embedUrl,
      }),
    };
  }
  if (p.source === "myanimelist") {
    return {
      case: "malAnime" as const,
      value: create(AnimeMetadataSchema, {
        coverUrl: p.coverUrl,
        title: p.title,
        releaseYear: p.releaseYear,
        studio: p.studio,
        episodeCount: p.episodeCount,
        sourceUrl: p.sourceUrl,
      }),
    };
  }
  if (p.source === "anilist") {
    return {
      case: "anilistAnime" as const,
      value: create(AnimeMetadataSchema, {
        coverUrl: p.coverUrl,
        title: p.title,
        releaseYear: p.releaseYear,
        studio: p.studio,
        episodeCount: p.episodeCount,
        sourceUrl: p.sourceUrl,
      }),
    };
  }
  if (p.source === "bluesky") {
    return {
      case: "blueskyPost" as const,
      value: create(BlueskyPostMetadataSchema, {
        postUrl: p.postUrl,
        text: p.text,
        authorName: p.authorName,
        handle: p.handle,
      }),
    };
  }
  if (p.source === "instagram") {
    return {
      case: "instagramPost" as const,
      value: create(InstagramPostMetadataSchema, {
        postUrl: p.postUrl,
        coverUrl: p.coverUrl,
        handle: p.handle,
        authorName: p.authorName,
        isReel: p.isReel,
        embedUrl: p.embedUrl,
      }),
    };
  }
  // letterboxd is the only remaining source; explicit check helps TypeScript
  // when control-flow narrowing hits its limit across many if-chains.
  if (p.source === "letterboxd") {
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
  // p satisfies never; // disabled sources (reddit) are intentionally unhandled
  return undefined as never;
}
