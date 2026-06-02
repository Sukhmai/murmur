<script lang="ts">
  import type { Atom } from "$lib/gen/atom/v1/atom_pb.js";

  let {
    atom,
    layout = "compact",
    bindText = $bindable<string | undefined>(undefined),
  }: {
    atom: Atom;
    layout?: "compact" | "stacked" | "landscape";
    bindText?: string;
  } = $props();

  const track = $derived(
    atom.resource?.metadata.case === "spotifyTrack"
      ? atom.resource.metadata.value
      : null
  );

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
  <div
    class="thumbnail"
    class:thumb-large={size === "large"}
    class:thumb-xl={size === "xl"}
    class:loading={atom.resource && !atom.resource.fetched}
  >
    {#if track?.coverUrl}
      <img src={track.coverUrl} alt="{track.title} cover" />
    {/if}
  </div>
{/snippet}

{#snippet metaContent()}
  <div class="meta">
    {#if track}
      <span class="track-title">{track.title}</span>
      <span class="track-artist">{track.artist}</span>
    {:else}
      <span class="track-title loading-text">Loading…</span>
    {/if}

    {#if track}
      <button
        class="play-btn"
        onclick={track.deezerTrackId ? togglePlay : undefined}
        aria-label={playing ? "Pause" : "Play"}
        disabled={!track.deezerTrackId}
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
      {#if track.deezerTrackId}
        <audio
          bind:this={audio}
          src={`/api/preview/${track.deezerTrackId}`}
          preload="none"
          onplay={() => (playing = true)}
          onpause={() => (playing = false)}
          onended={() => (playing = false)}
        ></audio>
      {/if}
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
      placeholder="Add a note…"
    ></textarea>
  {:else if atom.text}
    <p class="text">{atom.text}</p>
  {/if}
{/snippet}

<!--
  Compact + landscape use float-based layout so text wraps around the
  thumbnail like a figure in a paper — flowing beside it while the float
  is taller, then continuing at full width below.
  Stacked keeps flex-column since it doesn't need that wrapping behaviour.
-->
<div class="card" class:card-flow={layout === "landscape"}>
  {#if track || (atom.resource && !atom.resource.fetched)}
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
</div>

<style>
  .card {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    padding: var(--space-3);
    border: 1.5px solid var(--color-border);
    border-radius: var(--radius-md);
    background: var(--color-bg);
    min-width: 0;
  }

  /* ── Float layout (landscape) ── */
  .card-flow {
    display: block;
  }

  .card-flow::after {
    content: '';
    display: table;
    clear: both;
  }

  /* Thumbnail floats left; meta + text follow in normal flow */
  .card-flow > .thumbnail {
    float: left;
    margin-right: var(--space-3);
    margin-bottom: var(--space-1);
  }

  /* Meta is already a BFC (flex container) so it sits beside the float */
  .card-flow > .meta {
    margin-bottom: var(--space-1);
  }

  /* <p>: normal block (no BFC) — line boxes are shortened beside the float
     and automatically return to full width once past the thumbnail bottom */

  /* <textarea>: replaced element, can't reflow line boxes. BFC + auto width
     keeps it beside the float without overlapping it. */
  .card-flow > .text-edit {
    overflow: hidden;
    width: auto;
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

  .stacked .track-title {
    font-size: var(--text-base);
  }

  .stacked .track-artist {
    font-size: var(--text-sm);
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
    margin-top: var(--space-2);
    transition: background 0.15s, border-color 0.15s;
    padding: 0;
  }

  .play-btn:hover {
    background: var(--color-surface);
    border-color: var(--color-border-focus);
  }

  /* ── Text ── */
  .text {
    font-size: var(--text-sm);
    line-height: 1.2;
    color: var(--color-text);
    margin: 0;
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
    font-size: inherit;
    line-height: inherit;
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

  @keyframes pulse {
    0%, 100% { opacity: 1; }
    50%       { opacity: 0.4; }
  }
</style>
