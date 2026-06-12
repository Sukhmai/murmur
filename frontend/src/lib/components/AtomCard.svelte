<script lang="ts">
  import type { Atom } from "$lib/gen/atom/v1/atom_pb.js";
  import { resolveAtomView, SOURCE_LABEL } from "$lib/resources/atom.js";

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

  const URL_RE = /https?:\/\/[^\s]+/g;
  function parseTweetSegments(text: string) {
    const segments: { text: string; url?: string }[] = [];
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
  {#if view?.coverUrl || (atom.resource && !atom.resource.fetched)}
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
  <div class="meta" class:meta-wrap={view?.source === "x"}>
    {#if view}
      <span class="track-title">
        {#if view.source === "x"}
          {#each parseTweetSegments(view.title) as seg}
            {#if seg.url}<a class="tweet-link" href={seg.url} target="_blank" rel="noopener noreferrer" onclick={(e) => e.stopPropagation()}>{seg.text}</a>{:else}{seg.text}{/if}
          {/each}
        {:else}
          {view.title}
        {/if}
      </span>
      <span class="track-artist">{view.subtitle}</span>
    {:else}
      <span class="track-title loading-text">Loading…</span>
    {/if}

    {#if view?.source === "spotify"}
      <div class="actions-row">
        <button
          class="play-btn"
          onclick={(e) => { e.stopPropagation(); if (view.deezerTrackId) togglePlay(); }}
          aria-label={playing ? "Pause" : "Play"}
          disabled={!view.deezerTrackId}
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
        </button>
        {#if view.deezerTrackId}
          <audio
            bind:this={audio}
            src={`/api/preview/${view.deezerTrackId}`}
            preload="none"
            onplay={() => (playing = true)}
            onpause={() => (playing = false)}
            onended={() => (playing = false)}
          ></audio>
        {/if}
      </div>
    {/if}
  </div>
{/snippet}

{#snippet textContent()}
  {#if bindText !== undefined}
    <textarea
      class="text text-edit"
      bind:this={textareaEl}
      bind:value={bindText}
      oninput={resizeTextarea}
      placeholder="your thoughts..."
    ></textarea>
  {:else if atom.text}
    <p class="text">{atom.text}</p>
  {/if}
{/snippet}

{#snippet cardBody()}
  {#if layout === "tile"}
    {#if view?.coverUrl || (atom.resource && !atom.resource.fetched)}
      <div class="tile-thumb">
        {@render thumbContent("xl")}
      </div>
      <div class="tile-footer">
        {@render metaContent()}
        {@render textContent()}
      </div>
    {:else if view}
      <div class="tile-footer tile-footer-only">
        {@render metaContent()}
        {@render textContent()}
      </div>
    {:else}
      <div class="tile-text-body">
        {@render textContent()}
      </div>
    {/if}
  {:else if view || (atom.resource && !atom.resource.fetched)}
    {#if layout === "landscape"}
      {@render thumbContent("large")}
      {@render metaContent()}
      {@render textContent()}
    {:else if layout === "stacked"}
      <div class="resource-row stacked">
        {@render thumbContent("xl")}
        {@render metaContent()}
      </div>
      {@render textContent()}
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
        src="/logos/{view.source}.svg"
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
    style={!atom.resource ? "--text-clamp:10" : undefined}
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
    style={!atom.resource ? "--text-clamp:10" : undefined}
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
    border-radius: var(--radius-md);
    background: var(--color-card);
    width: 24rem;
    max-width: 100%;
    box-sizing: border-box;
  }

  /* ── Grid layout (landscape) ── */
  .card-flow {
    display: grid;
    grid-template-columns: 7rem 1fr;
    grid-template-rows: auto 1fr;
    column-gap: var(--space-3);
  }

  /* Thumbnail spans both rows so meta + text stack in column 2 */
  .card-flow > .thumbnail {
    grid-column: 1;
    grid-row: 1 / 3;
    align-self: start;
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

  .card-flow > .text,
  .card-flow > .text-edit {
    grid-column: 2;
    grid-row: 2;
    align-self: start;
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

  .tweet-link {
    color: var(--color-accent, inherit);
    text-decoration: none;
    opacity: 0.7;
  }

  .tweet-link:hover {
    opacity: 1;
    text-decoration: underline;
  }

  .stacked .track-title {
    font-size: var(--text-base);
  }

  .stacked .track-artist {
    font-size: var(--text-sm);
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

  .card:not(.card-flow):not(.card-stacked) .text:not(.text-edit) {
    -webkit-line-clamp: var(--text-clamp, 6);
    line-clamp: var(--text-clamp, 6);
  }

  .card-flow .text:not(.text-edit) {
    -webkit-line-clamp: 4;
    line-clamp: 4;
  }

  .card-stacked .text:not(.text-edit) {
    -webkit-line-clamp: 8;
    line-clamp: 8;
  }

  @keyframes pulse {
    0%, 100% { opacity: 1; }
    50%       { opacity: 0.4; }
  }

  /* ── Tile layout (used inside molecule grids) ── */
  .card-tile {
    padding: 0;
    gap: 0;
    width: 100%;
    min-width: 100%;
    max-width: none;
    border: none;
    border-radius: 0;
  }

  .tile-thumb {
    overflow: hidden;
  }

  .card-tile .thumbnail {
    width: 100% !important;
    height: auto !important;
    aspect-ratio: 1;
    border-radius: 0;
  }

  .tile-footer {
    padding: var(--space-2) var(--space-3) calc(var(--space-3) + 1.25rem);
  }

  .tile-footer .meta {
    display: grid;
    grid-template-columns: auto auto;
    justify-content: start;
    align-items: center;
    gap: 0 var(--space-3);
    padding-bottom: var(--space-2);
  }

  .tile-footer .meta .track-title,
  .tile-footer .meta .track-artist {
    grid-column: 1;
  }

  .tile-footer .meta .actions-row {
    grid-column: 2;
    grid-row: 1 / 3;
    align-self: center;
    margin-top: 0;
  }

  .tile-footer-only {
    padding-bottom: var(--space-3);
    min-height: 5rem;
    display: flex;
    flex-direction: column;
    justify-content: center;
  }

  .tile-text-body {
    /* aspect-ratio: 2; */
    overflow: hidden;
    display: flex;
    align-items: flex-start;
    padding: var(--space-4);
  }

  .card-tile .text {
    -webkit-line-clamp: 6;
    line-clamp: 6;
    /* padding-top: 1rem; */
  }

  .tile-text-body .text {
    -webkit-line-clamp: 10;
    line-clamp: 10;
  }

  button.card-tile:hover {
    border-color: transparent;
    background: var(--color-surface);
  }
</style>
