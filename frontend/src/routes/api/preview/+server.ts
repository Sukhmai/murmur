import { json, error } from "@sveltejs/kit";
import { env } from "$env/dynamic/private";
import type { RequestHandler } from "./$types";
import type { ResourceSource } from "$lib/resources/preview.js";

// Server-side preview endpoint. The client passes ?url=...&source=... so we
// route to the right handler without re-detecting the source. To add a new
// server-side source, implement a handler and add it to HANDLERS.

// Wikimedia's User-Agent policy requires an honest, identifying UA with contact
// info — anonymous or generic UAs are rejected with HTTP 403. Kept in sync with
// the backend's identifyingUA (backend/internal/resource/useragents.go).
// https://foundation.wikimedia.org/wiki/Policy:Wikimedia_Foundation_User-Agent_Policy
const WIKIPEDIA_USER_AGENT =
  "TakeBot/0.1 (https://github.com/sukhmai/take; sukhmai.kapur@gmail.com)";

type Handler = (url: string, fetch: typeof globalThis.fetch) => Promise<Response>;

const HANDLERS: Record<string, Handler> = {
  letterboxd: handleLetterboxd,
  goodreads: handleGoodreads,
  wikipedia: handleWikipedia,
  steam: handleSteam,
  substack: handleSubstack,
  generic: handleGeneric,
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
  const res = await fetch(apiUrl, {
    headers: { Accept: "application/json", "User-Agent": WIKIPEDIA_USER_AGENT },
  });
  if (!res.ok) error(502, "wikipedia API request failed");

  const data = await res.json();

  return json({
    source: "wikipedia",
    coverUrl: data.thumbnail?.source ?? "",
    title: data.title ?? "",
    description: data.description ?? "",
    extract: data.extract ?? "",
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

// handleGeneric is the catch-all preview for any URL without a dedicated source.
// It does a fast OpenGraph/meta scrape (cover + title + description + site +
// favicon + article flag) for a snappy optimistic card; the worker's
// authoritative fetch supplies the full article body later. It never errors —
// an empty or blocked fetch still yields a minimal card from the URL alone.
async function handleGeneric(
  target: string,
  fetch: typeof globalThis.fetch
): Promise<Response> {
  const UA =
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 " +
    "(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

  let html = "";
  let finalUrl = target;
  try {
    const res = await fetch(target, {
      headers: { "User-Agent": UA, Accept: "text/html,application/xhtml+xml" },
      redirect: "follow",
    });
    finalUrl = res.url || target;
    if (res.ok) html = await res.text();
  } catch {
    // fall through with empty html → minimal card from the URL
  }

  const base = safeUrl(finalUrl);
  const meta = parseMetaTags(html);
  const coverRaw = meta["og:image"] || meta["twitter:image"] || "";

  return json({
    source: "generic",
    coverUrl: coverRaw ? resolveUrl(base, coverRaw) : "",
    title: meta["og:title"] || meta["twitter:title"] || extractTitle(html) || "",
    description:
      meta["og:description"] || meta["twitter:description"] || meta["description"] || "",
    siteName: meta["og:site_name"] || (base ? prettyHost(base.hostname) : ""),
    faviconUrl: extractFavicon(html, base),
    isArticle: (meta["og:type"] || "").toLowerCase() === "article",
    url: meta["og:url"] || finalUrl,
  });
}

// prettyHost prettifies a hostname when og:site_name is absent —
// "www.jacobin.com" → "Jacobin". Strips a leading "www." and the TLD, then
// capitalises. Mirrors the backend's prettyHostName.
function prettyHost(host: string): string {
  host = host.replace(/^www\./i, "").toLowerCase();
  const labels = host.split(".");
  const name = labels.length >= 2 ? labels[labels.length - 2] : host;
  return name ? name.charAt(0).toUpperCase() + name.slice(1) : host;
}

function safeUrl(u: string): URL | null {
  try {
    return new URL(u);
  } catch {
    return null;
  }
}

function resolveUrl(base: URL | null, ref: string): string {
  try {
    return new URL(ref, base ?? undefined).toString();
  } catch {
    return ref;
  }
}

// parseMetaTags collects <meta> property/name → content pairs, keyed lowercase;
// first occurrence wins. Content values are entity-decoded.
function parseMetaTags(html: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    const key = (metaAttr(tag, "property") || metaAttr(tag, "name")).toLowerCase();
    if (!key) continue;
    const content = metaAttr(tag, "content");
    if (!content) continue;
    if (!(key in out)) out[key] = decodeEntities(content);
  }
  return out;
}

// metaAttr extracts a quoted HTML attribute value. name is always a fixed
// literal at the call sites, so building the RegExp from it is safe.
function metaAttr(tag: string, name: string): string {
  const m = tag.match(new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, "i"));
  return m ? m[2] ?? m[3] ?? "" : "";
}

function extractTitle(html: string): string {
  const m = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  return m ? decodeEntities(m[1].trim()) : "";
}

function extractFavicon(html: string, base: URL | null): string {
  for (const tag of html.match(/<link\b[^>]*>/gi) ?? []) {
    if (!/icon/i.test(metaAttr(tag, "rel"))) continue;
    const href = metaAttr(tag, "href");
    if (href) return resolveUrl(base, href);
  }
  return base ? `${base.protocol}//${base.host}/favicon.ico` : "";
}

function decodeEntities(s: string): string {
  const MAP: Record<string, string> = {
    "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&apos;": "'", "&nbsp;": " ",
  };
  return s.replace(/&(?:amp|lt|gt|quot|#39|apos|nbsp);/g, (m) => MAP[m] ?? m);
}
