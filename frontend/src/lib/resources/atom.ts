// Render-time view-model for displaying a saved atom's resource.
// To add a new resource type:
//   1. Add an arm to AtomView
//   2. Add an entry to SOURCE_LABEL
//   3. Add a case to resolveAtomView

import type { Atom } from "$lib/gen/atom/v1/atom_pb.js";
import type { ResourceSource } from "$lib/resources/preview.js";

export type AtomView = {
  source: ResourceSource;
  coverUrl?: string;       // absent = no thumbnail rendered
  title: string;
  subtitle: string;
  externalUrl?: string;
  deezerTrackId?: string; // spotify only
  rating?: number;        // letterboxd only (out of 5)
};

export const SOURCE_LABEL: Record<ResourceSource, string> = {
  spotify:    "Spotify",
  letterboxd: "Letterboxd",
  goodreads:  "Goodreads",
  x:          "X",
  wikipedia:  "Wikipedia",
  steam:      "Steam",
};

export type AtomLayout = "compact" | "stacked" | "landscape";

// Per-source allowed layouts. Landscape requires a cover image to look right.
export const SUPPORTED_LAYOUTS: Record<ResourceSource, AtomLayout[]> = {
  spotify:    ["compact", "stacked", "landscape"],
  letterboxd: ["compact", "stacked", "landscape"],
  goodreads:  ["compact", "stacked", "landscape"],
  x:          ["compact", "stacked"],
  wikipedia:  ["compact", "stacked", "landscape"],
  steam:      ["compact", "stacked", "landscape"],
};

export function resolveAtomView(atom: Atom): AtomView | null {
  const meta = atom.resource?.metadata;

  if (meta?.case === "spotifyTrack") {
    const t = meta.value;
    const externalUrl = t.embedUrl
      ? t.embedUrl.replace("open.spotify.com/embed/", "open.spotify.com/")
      : undefined;
    return { source: "spotify", coverUrl: t.coverUrl, title: t.title, subtitle: t.artist, externalUrl, deezerTrackId: t.deezerTrackId };
  }

  if (meta?.case === "movie") {
    const m = meta.value;
    return {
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
      source: "x",
      title: t.text,
      subtitle: `@${t.handle}`,
      externalUrl: t.tweetUrl || undefined,
    };
  }

  if (meta?.case === "wikipedia") {
    const w = meta.value;
    return {
      source: "wikipedia",
      coverUrl: w.thumbnailUrl || undefined,
      title: w.title,
      subtitle: w.description,
      externalUrl: w.wikipediaUrl || undefined,
    };
  }

  if (meta?.case === "steamGame") {
    const g = meta.value;
    return {
      source: "steam",
      coverUrl: g.coverUrl,
      title: g.title,
      subtitle: [g.releaseYear ? String(g.releaseYear) : "", g.developer].filter(Boolean).join(" · "),
      externalUrl: g.steamUrl || undefined,
    };
  }

  return null;
}
