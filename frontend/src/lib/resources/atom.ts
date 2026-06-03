// Render-time view-model for displaying a saved atom's resource.
// To add a new resource type:
//   1. Add an arm to AtomView
//   2. Add an entry to SOURCE_LABEL
//   3. Add a case to resolveAtomView

import type { Atom } from "$lib/gen/atom/v1/atom_pb.js";
import type { ResourceSource } from "$lib/resources/preview.js";

export type AtomView = {
  source: ResourceSource;
  coverUrl: string;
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

  return null;
}
