<script lang="ts" module>
  import type { Atom } from "$lib/gen/atom/v1/atom_pb.js";
  export { CLAMP } from "$lib/resources/atom.js";
</script>

<script lang="ts">
  import { resolveAtomView, computeTextClamps, CLAMP, SOURCE_LABEL, SOURCE_SUBLAYOUT } from "$lib/resources/atom.js";
  import type { ResourceSource } from "$lib/resources/preview.js";

  let {
    atom,
    layout = "compact",
    bindText = $bindable<string | undefined>(undefined),
    onopen,
  }: {
    atom: Atom;
    layout?: "compact" | "stacked" | "landscape" | "tile";
    bindText?: string;
    onopen?: () => void;
  } = $props();

  const view = $derived(resolveAtomView(atom));
  const { userClamp, bodyClamp } = $derived(
    computeTextClamps(layout, view, !!atom.resource)
  );

  // True when a cover image (or loading placeholder) should appear in the card.
  // Checked from source string while loading because view is null then.
  const hasThumbInCard = $derived(
    view
      ? view.sublayout === "media" && !!view.coverUrl
      : !!(atom.resource && !atom.resource.fetched && SOURCE_SUBLAYOUT[atom.resource.source as ResourceSource] === "media")
  );

  // True when a video embed (iframe) should appear in the card.
  const hasVideoInCard = $derived(view?.sublayout === "video" && !!view.embedUrl);

  let playing = $state(false);
  let audio = $state<HTMLAudioElement | undefined>();
  let textareaEl = $state<HTMLTextAreaElement | undefined>();

  function togglePlay() {
    if (!audio) return;
    if (playing) {
      audio.pause();
    } else {
      if (audio.error || audio.readyState === 0) audio.load();
      audio.play();
    }
  }

  function resizeTextarea() {
    if (!textareaEl) return;
    textareaEl.style.height = "auto";
    textareaEl.style.height = textareaEl.scrollHeight + "px";
  }

  $effect(() => {
    bindText;
    resizeTextarea();
  });
</script>

{#snippet thumbContent(size: "default" | "large" | "xl")}
  {#if hasThumbInCard}
    <div
      class="thumbnail"
      class:thumb-large={size === "large"}
      class:thumb-xl={size === "xl"}
      class:loading={atom.resource && !atom.resource.fetched}
    >
      {#if view?.coverUrl}
        <img src={view.coverUrl} alt={view.title} />
      {/if}
    </div>
  {/if}
{/snippet}

{#snippet metaContent()}
  <div class="meta" class:meta-wrap={view?.sublayout === "tweet" || view?.sublayout === "article"}>
    {#if view}
      <span class="track-title">{view.title}</span>
      <span class="track-artist">{view.subtitle}</span>
    {:else}
      <span class="track-title loading-text">Loading…</span>
    {/if}

    {#if (view?.sublayout === "tweet" || (view?.sublayout === "article" && layout !== "compact")) && view?.bodyText}
      <span class="body-text">
        {#if view.bodySegments}
          {#each view.bodySegments as seg}
            {#if seg.url}<a class="tweet-link" href={seg.url} target="_blank" rel="noopener noreferrer" onclick={(e) => e.stopPropagation()}>{seg.text}</a>{:else}{seg.text}{/if}
          {/each}
        {:else}
          {view.bodyText}
        {/if}
      </span>
    {/if}

    {#if view?.deezerTrackId}
      <div class="actions-row">
        <div
          class="play-btn"
          role="button"
          tabindex="0"
          aria-label={playing ? "Pause" : "Play"}
          onclick={(e) => { e.stopPropagation(); togglePlay(); }}
          onkeydown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); togglePlay(); } }}
        >
          {#if playing}
            <svg viewBox="0 0 16 16" fill="currentColor" width="14" height="14">
              <rect x="3" y="2" width="3.5" height="12" rx="1"/>
              <rect x="9.5" y="2" width="3.5" height="12" rx="1"/>
            </svg>
          {:else}
            <svg viewBox="0 0 16 16" fill="currentColor" width="14" height="14">
              <path d="M3 2.5a.5.5 0 0 1 .765-.424l10 5.5a.5.5 0 0 1 0 .848l-10 5.5A.5.5 0 0 1 3 13.5v-11z"/>
            </svg>
          {/if}
        </div>
        <audio
            bind:this={audio}
            src={`/api/preview/${view.deezerTrackId}`}
            preload="none"
            onplay={() => (playing = true)}
            onpause={() => (playing = false)}
            onended={() => (playing = false)}
          ></audio>
      </div>
    {/if}
  </div>
{/snippet}

{#snippet textContent()}
  {#if userClamp <= 0}
    <!-- No line budget left (article excerpt filled the card): drop the inline
         editor/note. ComposeCard's overflow effect auto-opens the pane to edit. -->
  {:else if bindText !== undefined}
    <textarea
      class="text text-edit"
      bind:this={textareaEl}
      bind:value={bindText}
      oninput={resizeTextarea}
      placeholder={view ? "add your thoughts..." : "paste a url or add your thoughts..."}
    ></textarea>
  {:else if atom.text}
    <p class="text">{atom.text}</p>
  {/if}
{/snippet}

{#snippet videoContent(fullBleed: boolean)}
  {#if hasVideoInCard}
    <iframe
      class="video-embed"
      class:video-full={fullBleed}
      src={view?.embedUrl}
      title={view?.title}
      allow="autoplay; encrypted-media; picture-in-picture"
      allowfullscreen
      loading="lazy"
    ></iframe>
  {/if}
{/snippet}

{#snippet cardBody()}
  {#if layout === "tile"}
    <!-- Video tile: iframe fills the full 300×300 area (like compact/thumbnail). -->
    {#if hasVideoInCard}
      {@render videoContent(true)}
    {:else}
      <!-- Thumbnail (compact size) top-left, meta top-right; text fills below. -->
      {#if view || (atom.resource && !atom.resource.fetched)}
        <div class="tile-top">
          {@render thumbContent("default")}
          {@render metaContent()}
        </div>
      {/if}
      {@render textContent()}
    {/if}
  {:else if view || hasThumbInCard}
    {#if layout === "landscape"}
      {#if hasVideoInCard}
        {@render videoContent(false)}
      {:else}
        {@render thumbContent("large")}
      {/if}
      {@render metaContent()}
      {@render textContent()}
    {:else if layout === "stacked"}
      {#if hasVideoInCard}
        {@render videoContent(false)}
      {:else}
        {@render thumbContent("xl")}
      {/if}
      {@render metaContent()}
      {@render textContent()}
    {:else if layout === "compact"}
      <!-- Compact shows video/thumbnail for media+video, tweet text for tweets, user text otherwise. -->
      {#if hasVideoInCard}
        {@render videoContent(true)}
      {:else if hasThumbInCard}
        {@render thumbContent("default")}
      {:else if view?.sublayout === "tweet" || view?.sublayout === "article"}
        {@render metaContent()}
      {:else}
        {@render textContent()}
      {/if}
    {:else}
      <div class="resource-row">
        {@render thumbContent("default")}
        {@render metaContent()}
        {@render textContent()}
      </div>
    {/if}
  {:else}
    {@render textContent()}
  {/if}

  {#if view?.externalUrl}
    <a
      class="source-link"
      href={view.externalUrl}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Open on {SOURCE_LABEL[view.source]}"
      onclick={(e) => e.stopPropagation()}
    >
      <img
        src={view.logoUrl ?? `/logos/${view.source}.svg`}
        class:favicon={!!view.logoUrl}
        alt={SOURCE_LABEL[view.source]}
        width="20"
        height="20"
      />
    </a>
  {/if}
{/snippet}

<!--
  Landscape uses a two-column grid: thumbnail in col 1 spanning all rows,
  meta + text stacked in col 2. Grid works identically for <p> and <textarea>.
  Stacked uses flex-column with a resource-row for the thumbnail+meta pair.
-->
{#if onopen}
  <button
    class="card"
    class:card-flow={layout === "landscape"}
    class:card-stacked={layout === "stacked"}
    class:card-tile={layout === "tile"}
    class:card-compact={layout === "compact"}
    style="--text-clamp:{userClamp};--body-clamp:{bodyClamp}"
    onclick={onopen}
  >
    {@render cardBody()}
  </button>
{:else}
  <div
    class="card"
    class:card-flow={layout === "landscape"}
    class:card-stacked={layout === "stacked"}
    class:card-tile={layout === "tile"}
    class:card-compact={layout === "compact"}
    style="--text-clamp:{userClamp};--body-clamp:{bodyClamp}"
  >
    {@render cardBody()}
  </div>
{/if}

<style>
  .card {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    padding: var(--space-3);
    border: 1.5px solid var(--color-border);
    border: 2px solid var(--color-ink);
    border-radius: var(--radius-md);
    background: var(--color-card);
    width: 24rem;
    max-width: 100%;
    box-sizing: border-box;
  }

  /* ── Grid layout (landscape) ──
     Landscape slot is 2×1 → 300×144px (CELL 144, GAP 12). */
  .card-flow {
    width: 300px;
    height: 144px;
    padding: 12px;
    display: grid;
    grid-template-columns: 120px 1fr;
    grid-template-rows: auto 1fr;
    column-gap: 12px;
    row-gap: var(--space-2);
  }

  /* Thumbnail spans both rows so meta + text stack in column 2 */
  .card-flow > .thumbnail {
    grid-column: 1;
    grid-row: 1 / 3;
    align-self: start;
  }

  /* Beats .thumbnail.thumb-large (same specificity, defined later). */
  .card-flow > .thumbnail.thumb-large {
    width: 120px;
    height: 120px;
  }

  .card-flow > .meta {
    grid-column: 2;
    grid-row: 1;
    align-self: start;
    display: grid;
    grid-template-columns: auto auto;
    justify-content: start;
    align-items: center;
    gap: 0 var(--space-3);
  }

  .card-flow > .meta .track-title,
  .card-flow > .meta .track-artist {
    grid-column: 1;
  }

  .card-flow > .meta .actions-row {
    grid-column: 2;
    grid-row: 1 / 3;
    align-self: center;
    margin-top: 0;
  }

  /* Tweet/article meta is single-column wrapping text; the two-column inner
     grid above is only needed for the Spotify play button. Override to a flex
     column so the title fills the full card width instead of an auto track. */
  .card-flow > .meta.meta-wrap {
    display: flex;
    align-items: flex-start;
    grid-column: 1 / -1;
  }

  .card-flow > .text,
  .card-flow > .text-edit {
    grid-column: 2;
    grid-row: 2;
    align-self: start;
  }

  /* No resource: text is the only grid child, span the full width. */
  .card-flow > .text:only-child,
  .card-flow > .text-edit:only-child {
    grid-column: 1 / -1;
    grid-row: 1;
  }

  /* No thumbnail (tweet/article sublayout): meta and text span both columns. */
  .card-flow > .meta:first-child {
    grid-column: 1 / -1;
  }
  .card-flow > .meta:first-child ~ .text,
  .card-flow > .meta:first-child ~ .text-edit {
    grid-column: 1 / -1;
  }

  /* ── Stacked layout ── */
  .resource-row {
    display: flex;
    align-items: flex-start;
    gap: var(--space-3);
  }

  /* In stacked, .text is a direct column-flex child of .card.
     flex: 1 sets flex-basis: 0 on the height axis, overriding resizeTextarea.
     flex: none restores content-based sizing. */
  .card:not(.card-flow) > .text {
    flex: none;
    width: 100%;
  }

  /* Stacked slot is 1×2 → 144×300px. Thumbnail, meta, then text in a column. */
  .card-stacked {
    width: 144px;
    height: 300px;
    padding: 12px;
  }

  /* Beats .thumbnail.thumb-xl (same specificity, defined later). */
  .card-stacked > .thumbnail.thumb-xl {
    width: 120px;
    height: 120px;
  }

  /* Compact slot is 1×1 → 144×144px: just the thumbnail, full-bleed.
     Padding is kept only for the text-only fallback (no thumbnail). */
  .card-compact {
    width: 144px;
    height: 144px;
    padding: 12px;
    overflow: hidden;
  }
  
  .card-compact > .thumbnail {
    width: 100%;
    height: 100%;
  }

  /* ── Video embed ── */
  .video-embed {
    border: none;
    border-radius: var(--radius-sm);
    background: var(--color-surface);
    flex-shrink: 0;
    width: 120px;
    height: 120px;
  }

  /* Full-bleed: compact and tile video layouts — iframe fills the card. */
  .video-full {
    width: 100%;
    height: 100%;
    border-radius: 0;
  }

  .card-compact > .video-embed,
  .card-tile > .video-embed {
    width: 100%;
    height: 100%;
  }

  /* Landscape: match thumb-large dimensions so it sits in the grid slot. */
  .card-flow > .video-embed {
    width: 120px;
    height: 120px;
    grid-column: 1;
    grid-row: 1 / 3;
    align-self: start;
  }

  /* Stacked: match thumb-xl dimensions. */
  .card-stacked > .video-embed {
    width: 120px;
    height: 120px;
  }

  /* ── Thumbnail ── */
  .thumbnail {
    width: 6rem;
    height: 6rem;
    border-radius: var(--radius-sm);
    background: var(--color-surface);
    flex-shrink: 0;
    overflow: hidden;
  }

  .thumbnail.thumb-large {
    width: 7rem;
    height: 7rem;
  }

  .thumbnail.thumb-xl {
    width: 9rem;
    height: 9rem;
  }

  .thumbnail.loading {
    animation: pulse 1.5s ease-in-out infinite;
  }

  .thumbnail img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  /* ── Meta ── */
  .meta {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 0.15rem;
    min-width: 0;
  }

  .track-title {
    font-size: var(--text-sm);
    font-weight: 500;
    color: var(--color-text);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .track-artist {
    font-size: var(--text-xs);
    color: var(--color-text-muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .meta-wrap .track-title {
    white-space: normal;
    overflow: visible;
    text-overflow: unset;
    word-break: break-word;
  }

  .body-text {
    font-size: var(--text-sm);
    color: var(--color-text);
    line-height: 1.4;
    white-space: normal;
    word-break: break-word;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: var(--body-clamp);
    line-clamp: var(--body-clamp);
    overflow: hidden;
    grid-column: 1 / -1;
  }

  .tweet-link {
    color: var(--color-accent, inherit);
    text-decoration: none;
    opacity: 0.7;
  }

  .tweet-link:hover {
    opacity: 1;
    text-decoration: underline;
  }

  .actions-row {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    margin-top: var(--space-2);
  }

  .play-btn {
    width: 2rem;
    height: 2rem;
    border-radius: var(--radius-full);
    border: 1.5px solid var(--color-border);
    background: var(--color-bg);
    color: var(--color-ink);
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    transition: background 0.15s, border-color 0.15s;
    padding: 0;
    user-select: none;
  }

  .play-btn:hover {
    background: var(--color-surface);
    border-color: var(--color-border-focus);
  }

  .source-link {
    position: absolute;
    bottom: var(--space-2);
    right: var(--space-2);
    display: flex;
    align-items: center;
    text-decoration: none;
    opacity: 0.3;
    transition: opacity 0.15s;
  }

  .source-link:hover {
    opacity: 0.6;
  }

  .source-link img {
    display: block;
  }

  /* Fetched favicons are colored raster; desaturate so they read mono like the
     brand logos. */
  .source-link img.favicon {
    filter: grayscale(1);
  }

  /* ── Text ── */
  .text {
    font-size: var(--text-sm);
    line-height: 1.2;
    color: var(--color-text);
    margin: 0;
    white-space: pre-wrap;
    word-break: break-word;
    flex: 1;
    min-width: 0;
  }

  .text-edit {
    background: transparent;
    border: none;
    outline: none;
    resize: none;
    font-family: inherit;
    color: inherit;
    padding: 0;
    margin: 0;
    width: 100%;
    display: block;
    overflow: hidden;
    min-height: 1.2em;
  }

  .loading-text {
    color: var(--color-text-faint);
  }

  button.card {
    font: inherit;
    text-align: left;
    cursor: pointer;
  }

  button.card:hover {
    border-color: var(--color-border-focus);
  }

  .card .text:not(.text-edit) {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  .card:not(.card-flow):not(.card-stacked):not(.card-tile) .text:not(.text-edit) {
    -webkit-line-clamp: var(--text-clamp, 6);
    line-clamp: var(--text-clamp, 6);
  }

  .card-flow .text:not(.text-edit) {
    -webkit-line-clamp: var(--text-clamp, 4);
    line-clamp: var(--text-clamp, 4);
  }

  .card-stacked .text:not(.text-edit) {
    -webkit-line-clamp: var(--text-clamp, 8);
    line-clamp: var(--text-clamp, 8);
  }

  @keyframes pulse {
    0%, 100% { opacity: 1; }
    50%       { opacity: 0.4; }
  }

  /* ── Tile layout ── Tile slot is 2×2 → 300×300px.
     Thumbnail (compact size) top-left, meta top-right, text fills the bottom. */
  .card-tile {
    width: 300px;
    height: 300px;
    padding: 12px;
    gap: 12px;
  }

  .tile-top {
    display: flex;
    align-items: flex-start;
    gap: 12px;
  }

  .card-tile .thumbnail {
    width: 120px;
    height: 120px;
    flex-shrink: 0;
  }

  .tile-top .meta {
    flex: 1;
    min-width: 0;
  }

  .card-stacked .track-title,
  .card-stacked .track-artist,
  .card-tile .track-title,
  .card-tile .track-artist {
    max-width: 100%;
  }

  .card-tile .text:not(.text-edit) {
    -webkit-line-clamp: var(--text-clamp, 8);
    line-clamp: var(--text-clamp, 8);
  }
</style>
