import { json, error } from "@sveltejs/kit";
import { env } from "$env/dynamic/private";
import type { RequestHandler } from "./$types";
import type { ResourceSource } from "$lib/resources/preview.js";

// Server-side preview endpoint. The client passes ?url=...&source=... so we
// route to the right handler without re-detecting the source. To add a new
// server-side source, implement a handler and add it to HANDLERS.

type Handler = (url: string, fetch: typeof globalThis.fetch) => Promise<Response>;

const HANDLERS: Record<string, Handler> = {
  letterboxd: handleLetterboxd,
  goodreads: handleGoodreads,
  wikipedia: handleWikipedia,
  steam: handleSteam,
  substack: handleSubstack,
};

export const GET: RequestHandler = async ({ url, fetch }) => {
  const target = url.searchParams.get("url");
  const source = url.searchParams.get("source") as ResourceSource | null;
  if (!target) error(400, "url is required");
  if (!source || !HANDLERS[source]) error(400, "unsupported source");
  return HANDLERS[source](target, fetch);
};

async function handleLetterboxd(
  target: string,
  fetch: typeof globalThis.fetch
): Promise<Response> {
  const TMDB = "https://api.themoviedb.org/3";
  const IMG = "https://image.tmdb.org/t/p/w500";

  const token = env.TMDB_ACCESS_TOKEN;
  if (!token) error(500, "TMDB not configured");
  const auth = {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
  };

  // Resolve boxd.it short links to the canonical /film/ URL, then parse the slug.
  const filmUrl = await resolveFilmUrl(target, fetch);
  const { title: query, year } = parseFilmSlug(filmUrl);
  if (!query) error(422, "could not parse film from url");

  const searchUrl =
    `${TMDB}/search/movie?query=${encodeURIComponent(query)}` +
    (year ? `&year=${year}` : "");
  const sres = await fetch(searchUrl, auth);
  if (!sres.ok) error(502, "tmdb search failed");
  const hit = (await sres.json())?.results?.[0];
  if (!hit) error(404, "movie not found");

  const dres = await fetch(`${TMDB}/movie/${hit.id}?append_to_response=credits`, auth);
  const movie = dres.ok ? await dres.json() : hit;

  const director =
    movie.credits?.crew?.find((c: { job: string }) => c.job === "Director")?.name ?? "";
  const releaseYear = Number((movie.release_date ?? "").slice(0, 4)) || 0;

  return json({
    source: "letterboxd",
    coverUrl: movie.poster_path ? IMG + movie.poster_path : "",
    title: movie.title ?? "",
    releaseYear,
    director,
    letterboxdUrl: filmUrl,
  });
}

// resolveFilmUrl follows a boxd.it short link to its canonical letterboxd.com
// /film/ URL. The final page may be Cloudflare-blocked, but res.url still
// reflects the resolved location.
async function resolveFilmUrl(
  target: string,
  fetch: typeof globalThis.fetch
): Promise<string> {
  if (target.includes("/film/")) return target;
  try {
    const res = await fetch(target, { redirect: "follow" });
    return res.url || target;
  } catch {
    return target;
  }
}

// parseFilmSlug extracts a searchable title and year from a Letterboxd film URL.
// e.g. https://letterboxd.com/film/backrooms-2026/ → { title: "backrooms", year: "2026" }
function parseFilmSlug(filmUrl: string): { title: string; year: string } {
  const i = filmUrl.indexOf("/film/");
  if (i === -1) return { title: "", year: "" };
  const slug = filmUrl.slice(i + "/film/".length).split("/")[0];
  if (!slug) return { title: "", year: "" };

  const parts = slug.split("-");
  let year = "";
  if (parts.length > 1 && /^\d{4}$/.test(parts[parts.length - 1])) {
    year = parts.pop()!;
  }
  return { title: parts.join(" "), year };
}

// handleGoodreads fetches a fast book preview from Open Library (no API key needed).
async function handleGoodreads(
  target: string,
  fetch: typeof globalThis.fetch
): Promise<Response> {
  const m = target.match(/\/book\/show\/\d+-([^/?#]+)/);
  if (!m) error(422, "could not parse book title from url");
  const title = m[1].replace(/-/g, " ");

  const olUrl =
    `https://openlibrary.org/search.json?title=${encodeURIComponent(title)}` +
    `&fields=title,author_name,first_publish_year,cover_i&limit=1`;

  const res = await fetch(olUrl, { headers: { Accept: "application/json" } });
  if (!res.ok) error(502, "open library request failed");

  const data = await res.json();
  const doc = data?.docs?.[0];
  if (!doc) error(404, "book not found");

  const coverUrl = doc.cover_i
    ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-L.jpg`
    : "";

  return json({
    source: "goodreads",
    coverUrl,
    title: doc.title ?? "",
    author: doc.author_name?.[0] ?? "",
    publicationYear: doc.first_publish_year ?? 0,
    goodreadsUrl: target,
  });
}

// handleWikipedia fetches a fast article preview from the Wikipedia REST API
// (no API key required). Supports all language editions via the subdomain.
async function handleWikipedia(
  target: string,
  fetch: typeof globalThis.fetch
): Promise<Response> {
  const { lang, title } = parseWikipediaUrl(target);
  if (!lang || !title) error(422, "could not parse wikipedia url");

  const apiUrl = `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`;
  const res = await fetch(apiUrl, { headers: { Accept: "application/json" } });
  if (!res.ok) error(502, "wikipedia API request failed");

  const data = await res.json();

  return json({
    source: "wikipedia",
    coverUrl: data.thumbnail?.source ?? "",
    title: data.title ?? "",
    description: data.description ?? "",
    wikipediaUrl: data.content_urls?.desktop?.page ?? target,
  });
}

function parseWikipediaUrl(target: string): { lang: string; title: string } {
  try {
    const u = new URL(target);
    const lang = u.hostname.split(".")[0];
    const after = u.pathname.replace(/^\/wiki\//, "");
    const title = after.split("/")[0];
    return { lang, title };
  } catch {
    return { lang: "", title: "" };
  }
}

// handleSteam fetches a fast game preview from the Steam Store API (no API key).
// s.team short links are followed before extracting the app ID.
async function handleSteam(
  target: string,
  fetch: typeof globalThis.fetch
): Promise<Response> {
  const storeUrl = await resolveSteamUrl(target, fetch);
  const m = storeUrl.match(/\/app\/(\d+)/);
  if (!m) error(422, "could not parse Steam app ID from url");
  const appId = m[1];

  const apiUrl = `https://store.steampowered.com/api/appdetails?appids=${appId}&cc=us&l=en`;
  const res = await fetch(apiUrl, { headers: { Accept: "application/json" } });
  if (!res.ok) error(502, "Steam API request failed");

  const raw = await res.json();
  const entry = raw?.[appId];
  if (!entry?.success) error(404, "Steam game not found");

  const data = entry.data;
  const developer: string = data.developers?.[0] ?? "";
  const releaseYear = parseSteamYear(data.release_date?.date ?? "");
  const steamUrl = `https://store.steampowered.com/app/${appId}/`;

  return json({
    source: "steam",
    coverUrl: data.header_image ?? "",
    title: data.name ?? "",
    developer,
    releaseYear,
    steamUrl,
  });
}

async function resolveSteamUrl(
  target: string,
  fetch: typeof globalThis.fetch
): Promise<string> {
  if (target.includes("store.steampowered.com")) return target;
  try {
    const res = await fetch(target, { redirect: "follow" });
    return res.url || target;
  } catch {
    return target;
  }
}

function parseSteamYear(date: string): number {
  const parts = date.split(/\s+/);
  for (let i = parts.length - 1; i >= 0; i--) {
    const y = parseInt(parts[i], 10);
    if (!isNaN(y) && y > 1970 && y < 2100) return y;
  }
  return 0;
}

// handleSubstack fetches a fast post preview from the public Substack API (no
// API key required). cover_url is empty when the post has no cover image.
async function handleSubstack(
  target: string,
  fetch: typeof globalThis.fetch
): Promise<Response> {
  const { subdomain, slug } = parseSubstackUrl(target);
  if (!subdomain || !slug) error(422, "could not parse Substack post from url");

  const apiUrl = `https://${subdomain}.substack.com/api/v1/posts/${slug}`;
  const res = await fetch(apiUrl, { headers: { Accept: "application/json" } });
  if (!res.ok) error(502, "Substack API request failed");

  const data = await res.json();
  const authorName = data.publishedBylines?.[0]?.name ?? "";
  const publicationName = subdomain
    .split("-")
    .map((w: string) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");

  return json({
    source: "substack",
    title: data.title ?? "",
    authorName,
    publicationName,
    coverUrl: data.cover_image ?? "",
    canonicalUrl: data.canonical_url ?? target,
    bodyText: stripHtml(data.body_html ?? ""),
  });
}

function stripHtml(html: string): string {
  const BLOCK_TAGS = new Set(["p", "div", "li", "br", "h1", "h2", "h3", "h4", "h5", "h6"]);
  let out = "";
  let i = 0;
  let pendingNewline = false;

  while (i < html.length) {
    if (html[i] === "<") {
      const close = html.indexOf(">", i);
      if (close === -1) break;
      const inner = html.slice(i + 1, close).trimStart().replace(/^\//, "").split(/[\s>]/)[0].toLowerCase();
      if (BLOCK_TAGS.has(inner)) pendingNewline = true;
      i = close + 1;
    } else if (html[i] === "&") {
      const semi = html.indexOf(";", i);
      if (semi !== -1 && semi - i <= 10) {
        if (pendingNewline) { out += "\n"; pendingNewline = false; }
        const entity = html.slice(i, semi + 1);
        const MAP: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&apos;": "'", "&nbsp;": " " };
        out += MAP[entity] ?? entity;
        i = semi + 1;
      } else {
        if (pendingNewline) { out += "\n"; pendingNewline = false; }
        out += html[i++];
      }
    } else {
      if (pendingNewline) { out += "\n"; pendingNewline = false; }
      out += html[i++];
    }
  }

  return out.replace(/\n{2,}/g, "\n").trim();
}

function parseSubstackUrl(target: string): { subdomain: string; slug: string } {
  try {
    const u = new URL(target);
    // open.substack.com/pub/{publication}/p/{slug}
    const openMatch = u.pathname.match(/^\/pub\/([\w-]+)\/p\/([\w-]+)/);
    if (openMatch) return { subdomain: openMatch[1], slug: openMatch[2] };
    // {publication}.substack.com/p/{slug}
    const subdomain = u.hostname.split(".")[0];
    const after = u.pathname.replace(/^\/p\//, "");
    const slug = after.split("/")[0].split("?")[0];
    return { subdomain, slug };
  } catch {
    return { subdomain: "", slug: "" };
  }
}
