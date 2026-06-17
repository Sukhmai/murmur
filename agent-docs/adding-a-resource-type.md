# Runbook: Adding a new atom resource type

This guide describes how to add a new "resource" type — a pasted link that
renders as a rich card on an atom (like Spotify tracks, Letterboxd movies, and
Goodreads books). Follow the steps in order. **Stop at every 🛑 ASK THE USER
marker** and get the answer before writing code that depends on it.

> **Pacing (project rule):** implement one function, type, or component at a
> time. Before each, state what you're writing and why, plus one alternative.

---

## 0. Background you need

- A resource is fetched **once, asynchronously, by the background worker**
  (`backend/cmd/worker`), then cached forever in the `resources.metadata` JSONB
  column. Resources are deduped by URL (`UpsertResource`), so upstream call
  volume is ~one per unique link — rate limits are rarely a concern.
- The card is shown **optimistically at compose time** via a separate preview
  path, then upgraded when the worker's authoritative fetch lands (the frontend
  polls). Preview is split: sources with an **oembed** endpoint set a
  `clientFetch` function in `URL_PATTERNS` (lowest latency); everything else
  goes through the server endpoint `/api/preview`.
- Reference implementations: **Spotify** (oembed, `clientFetch` in
  `URL_PATTERNS`), **Letterboxd/movies** (server-side preview, scrape +
  third-party API), **Goodreads/books** (server-side preview, best-effort
  scrape for ISBN + Open Library backbone, no API key).

### 🛑 ASK THE USER (before starting)

Gather these up front — they drive almost every step:

1. **Which service + URL forms?** Canonical URL pattern(s) and any short-link
   domain (e.g. Letterboxd's `letterboxd.com/film/...` + `boxd.it/...`).
2. **Where does the metadata come from?** Official API, oembed, or scraping?
   - If an **API**: which one, and **what credential does it need?** The user
     must supply the key/token value and the **env var name**. Note any auth
     scheme (e.g. Bearer token vs query-param key).
   - If **scraping**: flag any **ToS / legality / bot-protection** concerns and
     confirm the approach with the user (e.g. we use TMDB as the backbone for
     movies and only scrape Letterboxd best-effort for its rating; we scrape
     Goodreads best-effort for the ISBN and fall back to a title search).
3. **Does the source have an oembed endpoint?** (Decides `clientFetch` vs
   server-side preview.)
4. **What does the card show?** Cover image + title are standard. What is the
   **subtitle** line (Spotify = artist; movies = "Year · Director"; books =
   "Year · Author")? Any extra UI (a play button, a rating, etc.)?
5. **Which sublayout?** The three values are defined in `ResourceSublayout`
   (`frontend/src/lib/resources/atom.ts`):
   - `"media"` — cover image on the left/top, title + subtitle. Used by
     Spotify, movies, books, Steam, YouTube. Use this when the source has a
     strong thumbnail or cover image.
   - `"tweet"` — no cover; full text wraps as the title, @handle as subtitle.
     Use only for short-text embeds (tweets).
   - `"article"` — no cover in the card (cover shown in full view only via
     `coverInFull: true`), title + subtitle + excerpt body. Use for long-form
     content (Wikipedia, Substack).

   🛑 ASK THE USER which sublayout this resource should use before writing the
   card rendering code.
6. **The logo asset** — the user must provide a brand SVG (see Step 11).

---

## Backend (Go)

### 1. Proto: metadata message
File: `proto/resource/v1/resource.proto`

Add a `<Type>Metadata` message with the fields the card needs and the API
returns. Mirror `SpotifyTrackMetadata` / `MovieMetadata` / `BookMetadata`.
- 🛑 ASK THE USER if unclear which fields to store (driven by Q4 above).

### 2. Proto: oneof case
File: `proto/atom/v1/atom.proto`

Add a case to the `Resource.metadata` oneof:
`resource.v1.<Type>Metadata <field> = <N>;`
- Use the **next free field number** in `Resource` (currently `8` — tags 1–7
  and `fetched=5` are taken: `spotify_track=4`, `movie=6`, `book=7`).

### 3. Regenerate
Run at repo root: `buf generate`

This regenerates both `backend/internal/gen/...` and `frontend/src/lib/gen/...`.

### 4. Source detection
File: `backend/internal/resource/source.go`

- Add a `Source<Name>` constant.
- Add it to `knownSources` (the slice immediately below the constants) — this
  is what makes `parseSource` accept it. **Do not edit `parseSource` itself.**
- Add a host match in `DetectSource` (include any short-link domain).
- 🛑 ASK THE USER for the exact hostnames if not already known (Q1).

### 5. The fetcher
File: `backend/internal/resource/<name>_fetcher.go` (new)

Implement the `Fetcher` interface (`Fetch(ctx, url) (json.RawMessage, error)`).
Model it on `spotify_fetcher.go` (API + token) or `letterboxd_fetcher.go`
(redirect resolution + best-effort scrape + third-party API + fallback) or
`goodreads_fetcher.go` (best-effort scrape for ISBN → Open Library lookup,
title-slug fallback, no API key).
- Marshal the result with `protojson.Marshal(meta)` where `meta` is your new
  `<Type>Metadata`.
- 🛑 ASK THE USER for the API/credentials and confirm the data-source strategy
  (Q2). The user supplies the secret; you only reference the env var.

### 6. Wire the fetcher into the worker
File: `backend/cmd/worker/main.go`

- Read any new credential from env (fail fast if required, matching the
  existing Spotify/TMDB guards). Sources with no credential (like Goodreads /
  Open Library) need no guard.
- Chain `.WithFetcher(resource.Source<Name>, resource.New<Name>Fetcher(...))`.
- 🛑 ASK THE USER to add the credential to their `.env` (worker process).

### 7. Decode metadata on the way out
File: `backend/internal/api/atom.go` → `resourceToProto`

Add `case resource.Source<Name>:` that `protojson.Unmarshal`s the stored JSON
into your `<Type>Metadata` and sets `r.Metadata = &atomv1.Resource_<Field>{...}`.

---

## Frontend (SvelteKit)

### 8. Preview seam
File: `frontend/src/lib/resources/preview.ts`

Three additions, all in one file:

1. **Add a union arm to `NormalizedPreview`** with exactly the fields the card
   subtitle derives from (keep them split, not pre-joined). `ResourceSource`
   updates automatically — do not edit it directly.

   ```ts
   | { source: "yourSource"; coverUrl: string; title: string; fieldA: string; fieldB: number }
   ```

2. **Add an entry to `URL_PATTERNS`**. Set `clientFetch` if the source has
   oembed; omit it for server-side sources (they route via `fetchServerPreview`
   automatically):

   ```ts
   { source: "yourSource", re: /pattern/, clientFetch: fetchYourOembedFn }
   // or, for server-side:
   { source: "yourSource", re: /pattern/ }
   ```

3. **Add a case to `buildPreviewMetadata`** mapping the narrowed preview to the
   proto oneof (`create(<Type>MetadataSchema, {...})`). Because `NormalizedPreview`
   is a discriminated union, all fields are required — no `?? ""` fallbacks needed.

- 🛑 ASK THE USER from Q3 whether this is oembed (client) or server-side.

### 9. Server preview (only if not oembed)
File: `frontend/src/routes/api/preview/+server.ts`

1. Write a `handle<Name>(url, fetch)` function that fetches just enough for a
   fast preview (cover + title + subtitle fields) and returns
   `json({ source, coverUrl, title, ... })`.
2. Register it in the `HANDLERS` map at the top of the file:
   ```ts
   const HANDLERS: Record<string, Handler> = {
     letterboxd: handleLetterboxd,
     goodreads:  handleGoodreads,
     yourSource: handleYourSource, // ← add here
   };
   ```
   The client already sends `?source=` so no URL re-detection is needed.
- 🛑 ASK THE USER: if this uses the same API as the fetcher, the **frontend
  process also needs the credential** in its env (`$env/dynamic/private`).

### 10. Card rendering
File: `frontend/src/lib/resources/atom.ts`

Two additions:

1. **Add a case to `resolveAtomView`** mapping `meta.case` (the proto oneof
   field name in camelCase) to an `AtomView` — set `sublayout` (from Q5),
   `coverUrl`, `title`, `subtitle`, and `externalUrl`. Add source-specific
   fields to `AtomView` only if they drive unique UI (e.g. `rating` for
   Letterboxd, `deezerTrackId` for Spotify).

2. **Add an entry to `SOURCE_LABEL`** so the source link gets a proper
   aria-label and alt text. TypeScript will error if you forget this.

   ```ts
   export const SOURCE_LABEL: Record<ResourceSource, string> = {
     spotify:    "Spotify",
     letterboxd: "Letterboxd",
     goodreads:  "Goodreads",
     yourSource: "Your Service", // ← add here
   };
   ```

- 🛑 ASK THE USER from Q4 for the subtitle format and from Q5 for the sublayout.

### 11. Logo asset  ⬅ easy to forget
File: `frontend/static/logos/<source>.svg`

`AtomCard` renders the brand logo as `src="/logos/{view.source}.svg"`, so the
**filename must exactly match the backend `Source` string** (e.g.
`spotify.svg`, `letterboxd.svg`, `goodreads.svg`).
- 🛑 ASK THE USER to **supply the brand SVG** for the new source and drop it in
  `frontend/static/logos/`. (The agent generally cannot create an on-brand logo
  itself — request the official asset.)

---

## Verification

1. `buf generate` (no errors).
2. Backend: `cd backend && go build ./... && go vet ./...` (no output = clean).
3. Frontend: `cd frontend && npm run check` (0 errors).
4. **Live end-to-end** (needs the credential(s) in `.env` and the stack running
   — Postgres, Redis, worker, API, frontend):
   - Paste a link of the new type in compose → cover + title preview appears.
   - Post → the polled card upgrades to the full metadata (subtitle, extras).
   - The brand logo shows on the card.
   - Re-paste the same link → no duplicate upstream fetch (dedup via
     `UpsertResource`).

---

## Quick checklist

- [ ] `resource.proto` — new `<Type>Metadata` message
- [ ] `atom.proto` — oneof case at next free tag (currently `8`)
- [ ] `buf generate`
- [ ] `source.go` — `Source<Name>` constant + add to `knownSources` + `DetectSource` case
- [ ] `<name>_fetcher.go` — implements `Fetcher`
- [ ] `worker/main.go` — env guard (if credential needed) + `.WithFetcher`
- [ ] `atom.go` — `resourceToProto` case
- [ ] `preview.ts` — union arm in `NormalizedPreview` + `URL_PATTERNS` entry (with `clientFetch` if oembed) + `buildPreviewMetadata` case
- [ ] `api/preview/+server.ts` — handler function + entry in `HANDLERS` (if not oembed)
- [ ] `AtomCard.svelte` — view-model case + `SOURCE_LABEL` entry
- [ ] `static/logos/<source>.svg` (user-supplied)
- [ ] env credentials in worker **and** frontend (if server preview uses them)
- [ ] verification green
