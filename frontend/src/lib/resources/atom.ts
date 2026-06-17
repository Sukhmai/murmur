// Render-time view-model for displaying a saved atom's resource.
// To add a new resource type:
//   1. Add an arm to AtomView
//   2. Add an entry to SOURCE_LABEL
//   3. Add a case to resolveAtomView

import type { Atom } from "$lib/gen/atom/v1/atom_pb.js";
import type { ResourceSource } from "$lib/resources/preview.js";

export type TitleSegment = { text: string; url?: string };

// Drives rendering in AtomCard and AtomFullView without per-source checks:
//   "media"   — cover image + title + subtitle (Spotify, movies, books, games)
//   "tweet"   — no cover, wrapping text title, author subtitle (X)
//   "article" — no cover in card, title + subtitle + excerpt; cover in full view (Substack, Wikipedia)
export type ResourceSublayout = "media" | "tweet" | "article";

export type AtomView = {
  source: ResourceSource;
  sublayout: ResourceSublayout;
  coverUrl?: string;
  coverInFull?: true; // article sublayout: suppress cover in card but show it in full view
  title: string;
  subtitle: string;
  externalUrl?: string;
  logoUrl?: string;       // generic only — fetched favicon overrides /logos/{source}.svg
  deezerTrackId?: string; // spotify only
  rating?: number;        // letterboxd only (out of 5)
  bodyText?: string;      // article sublayout — post excerpt shown below title
  titleSegments?: TitleSegment[]; // tweet sublayout — URLs rendered as links
};

const URL_RE = /https?:\/\/[^\s]+/g;
function parseTitleSegments(text: string): TitleSegment[] {
  const segments: TitleSegment[] = [];
  let last = 0, m: RegExpExecArray | null;
  URL_RE.lastIndex = 0;
  while ((m = URL_RE.exec(text)) !== null) {
    if (m.index > last) segments.push({ text: text.slice(last, m.index) });
    segments.push({ text: m[0], url: m[0] });
    last = m.index + m[0].length;
  }
  if (last < text.length) segments.push({ text: text.slice(last) });
  return segments;
}

export const SOURCE_LABEL: Record<ResourceSource, string> = {
  spotify:    "Spotify",
  letterboxd: "Letterboxd",
  goodreads:  "Goodreads",
  x:          "X",
  wikipedia:  "Wikipedia",
  steam:      "Steam",
  substack:   "Substack",
  youtube:     "YouTube",
  apple_music: "Apple Music",
  imdb:        "IMDb",
  reddit:      "Reddit",
  tiktok:      "TikTok",
  myanimelist: "MyAnimeList",
  anilist:     "AniList",
  generic:     "Link",
};

export type AtomLayout = "compact" | "stacked" | "landscape" | "tile";

// Lines of user text shown when no text-based resource is attached.
export const CLAMP: Record<AtomLayout, { text: number; resource: number }> = {
  compact:   { text: 7,  resource: 0 },
  landscape: { text: 7,  resource: 5 },
  stacked:   { text: 18, resource: 7 },
  tile:      { text: 18, resource: 9 },
};

// Total line budget shared by resource text + user text for text-based sublayouts.
const LAYOUT_BUDGET: Record<AtomLayout, number> = {
  compact: 7, landscape: 7, stacked: 15, tile: 15,
};

// Compact/stacked are the narrow 144px-wide slots; landscape/tile are wider.
const CHARS_PER_LINE: Record<AtomLayout, number> = {
  compact: 16, stacked: 16, landscape: 40, tile: 40,
};

export function estimateTextLines(text: string, layout: AtomLayout): number {
  const perLine = CHARS_PER_LINE[layout];
  return text.split("\n").reduce(
    (n, line) => n + Math.max(1, Math.ceil((line.length || 1) / perLine)),
    0
  );
}

export type TextClamps = { userClamp: number; bodyClamp: number };

// Compute how many lines to allocate to user text vs. resource body, given
// the shared line budget for the layout. For media sublayouts (or no view),
// falls back to the CLAMP table.
export function computeTextClamps(
  layout: AtomLayout,
  view: AtomView | null,
  hasResource = false
): TextClamps {
  if (view?.sublayout === "article" || view?.sublayout === "tweet") {
    const budget = LAYOUT_BUDGET[layout];
    const titleLines = estimateTextLines(view.title, layout);
    const subtitleLines = view.subtitle ? 1 : 0;
    const remaining = Math.max(2, budget - titleLines - subtitleLines);

    // The article excerpt fills the whole leftover budget; the user's note
    // takes whatever is left. userClamp can reach 0 — that means "no room for
    // the note", so AtomCard drops the inline editor and the pane is used
    // instead (mirrors compact's resource: 0). bodyClamp stays >=1 when shown:
    // line-clamp:0 disables clamping rather than hiding, so 0 would leak the
    // full excerpt.
    const bodyClamp =
      view.sublayout === "article" && view.bodyText && layout !== "compact"
        ? remaining
        : 0;
    return { userClamp: Math.max(0, remaining - bodyClamp), bodyClamp };
  }

  return {
    userClamp: CLAMP[layout][hasResource ? "resource" : "text"],
    bodyClamp: 0,
  };
}

export function resolveAtomView(atom: Atom): AtomView | null {
  const meta = atom.resource?.metadata;

  if (meta?.case === "spotifyTrack") {
    const t = meta.value;
    const externalUrl = t.embedUrl
      ? t.embedUrl.replace("open.spotify.com/embed/", "open.spotify.com/")
      : undefined;
    return { sublayout: "media", source: "spotify", coverUrl: t.coverUrl, title: t.title, subtitle: t.artist, externalUrl, deezerTrackId: t.deezerTrackId };
  }

  if (meta?.case === "movie") {
    const m = meta.value;
    return {
      sublayout: "media",
      source: "letterboxd",
      coverUrl: m.posterUrl,
      title: m.title,
      subtitle: [m.releaseYear ? String(m.releaseYear) : "", m.director].filter(Boolean).join(" · "),
      externalUrl: m.letterboxdUrl || undefined,
      rating: m.letterboxdRating,
    };
  }

  if (meta?.case === "book") {
    const b = meta.value;
    return {
      sublayout: "media",
      source: "goodreads",
      coverUrl: b.coverUrl,
      title: b.title,
      subtitle: [b.publicationYear ? String(b.publicationYear) : "", b.author].filter(Boolean).join(" · "),
      externalUrl: b.goodreadsUrl || undefined,
    };
  }

  if (meta?.case === "tweet") {
    const t = meta.value;
    return {
      sublayout: "tweet",
      source: "x",
      title: t.text,
      subtitle: `@${t.handle}`,
      externalUrl: t.tweetUrl || undefined,
      titleSegments: parseTitleSegments(t.text),
    };
  }

  if (meta?.case === "wikipedia") {
    const w = meta.value;
    return {
      sublayout: "article",
      coverInFull: true,
      source: "wikipedia",
      coverUrl: w.thumbnailUrl || undefined,
      title: w.title,
      subtitle: w.description,
      bodyText: w.extract || undefined,
      externalUrl: w.wikipediaUrl || undefined,
    };
  }

  if (meta?.case === "steamGame") {
    const g = meta.value;
    return {
      sublayout: "media",
      source: "steam",
      coverUrl: g.coverUrl,
      title: g.title,
      subtitle: [g.releaseYear ? String(g.releaseYear) : "", g.developer].filter(Boolean).join(" · "),
      externalUrl: g.steamUrl || undefined,
    };
  }

  if (meta?.case === "substackPost") {
    const s = meta.value;
    return {
      sublayout: "article",
      coverInFull: true,
      source: "substack",
      coverUrl: s.coverUrl || undefined,
      title: s.title,
      subtitle: s.authorName,
      bodyText: s.bodyText || undefined,
      externalUrl: s.canonicalUrl || undefined,
    };
  }

  if (meta?.case === "youtubeVideo") {
    const y = meta.value;
    return {
      sublayout: "media",
      source: "youtube",
      coverUrl: y.coverUrl,
      title: y.title,
      subtitle: y.channelName,
      externalUrl: y.videoId ? `https://www.youtube.com/watch?v=${y.videoId}` : undefined,
    };
  }

  // if (meta?.case === "appleMusicTrack") {
  //   const a = meta.value;
  //   return {
  //     sublayout: "media",
  //     source: "apple_music",
  //     coverUrl: a.coverUrl,
  //     title: a.title,
  //     subtitle: a.artist,
  //     externalUrl: atom.resource?.url || undefined,
  //     deezerTrackId: a.deezerTrackId,
  //   };
  // }

  if (meta?.case === "imdbMovie") {
    const m = meta.value;
    return {
      sublayout: "media",
      source: "imdb",
      coverUrl: m.posterUrl,
      title: m.title,
      subtitle: [m.releaseYear ? String(m.releaseYear) : "", m.director].filter(Boolean).join(" · "),
      externalUrl: m.imdbUrl || undefined,
    };
  }

  if (meta?.case === "redditPost") {
    const r = meta.value;
    return {
      sublayout: "article",
      coverInFull: true,
      source: "reddit",
      coverUrl: r.coverUrl || undefined,
      title: r.title,
      subtitle: `u/${r.author} · r/${r.subreddit}`,
      bodyText: r.bodyText || undefined,
      externalUrl: r.redditUrl || undefined,
    };
  }

  if (meta?.case === "tiktokVideo") {
    const t = meta.value;
    return {
      sublayout: "media",
      source: "tiktok",
      coverUrl: t.coverUrl,
      title: t.title,
      subtitle: t.creator,
      externalUrl: t.tiktokUrl || undefined,
    };
  }

  if (meta?.case === "malAnime" || meta?.case === "anilistAnime") {
    const a = meta.value;
    const source = meta.case === "malAnime" ? "myanimelist" : "anilist";
    const parts = [
      a.releaseYear ? String(a.releaseYear) : "",
      a.studio,
      a.episodeCount ? `${a.episodeCount} eps` : "",
    ].filter(Boolean);
    return {
      sublayout: "media",
      source,
      coverUrl: a.coverUrl,
      title: a.title,
      subtitle: parts.join(" · "),
      externalUrl: a.sourceUrl || undefined,
    };
  }

  if (meta?.case === "generic") {
    const g = meta.value;
    return {
      sublayout: g.isArticle ? "article" : "media",
      coverInFull: g.isArticle ? true : undefined,
      source: "generic",
      // Favicon falls back as a media thumbnail, but never as an article hero
      // (a blown-up favicon looks bad full-width); the corner mark uses it instead.
      coverUrl: g.isArticle ? (g.imageUrl || undefined) : (g.imageUrl || g.faviconUrl || undefined),
      title: g.title || g.siteName,
      subtitle: g.isArticle ? (g.author || g.siteName) : g.siteName,
      bodyText: g.bodyText || g.description || undefined,
      logoUrl: g.faviconUrl || undefined,
      externalUrl: g.url || undefined,
    };
  }

  return null;
}
