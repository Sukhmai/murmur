import type { RequestHandler } from "./$types";
import { error } from "@sveltejs/kit";

export const GET: RequestHandler = async ({ params, fetch }) => {
  const { trackId } = params;
  if (!/^\d+$/.test(trackId)) error(400, "Invalid track ID");

  const meta = await fetch(`https://api.deezer.com/track/${trackId}`);
  if (!meta.ok) error(502, "Deezer metadata fetch failed");

  const { preview } = (await meta.json()) as { preview?: string };
  if (!preview) error(404, "No preview available for this track");

  const audio = await fetch(preview);
  if (!audio.ok) error(502, "Deezer audio fetch failed");

  return new Response(audio.body, {
    headers: {
      "Content-Type": audio.headers.get("Content-Type") ?? "audio/mpeg",
      "Cache-Control": "public, max-age=1800",
    },
  });
};
