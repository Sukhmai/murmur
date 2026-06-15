<script lang="ts">
  import { onMount, tick } from "svelte";
  import type { Atom } from "$lib/gen/atom/v1/atom_pb.js";
  import { resolveAtomView, SOURCE_LABEL } from "$lib/resources/atom.js";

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

  let {
    atom,
    bindText = $bindable<string | undefined>(undefined),
  }: {
    atom: Atom;
    bindText?: string;
  } = $props();

  const view = $derived(resolveAtomView(atom));

  let playing = $state(false);
  let audio = $state<HTMLAudioElement | undefined>();
  let textareaEl = $state<HTMLTextAreaElement | undefined>();

  function resizeTextarea() {
    if (!textareaEl) return;
    textareaEl.style.height = "auto";
    textareaEl.style.height = textareaEl.scrollHeight + "px";
  }

  $effect(() => {
    bindText;
    resizeTextarea();
  });

  onMount(() => {
    if (bindText !== undefined) tick().then(() => textareaEl?.focus());
  });

  function togglePlay() {
    if (!audio) return;
    if (playing) {
      audio.pause();
    } else {
      if (audio.error || audio.readyState === 0) audio.load();
      audio.play();
    }
  }
</script>

<article class="full-view">
  {#if view?.coverUrl || (atom.resource && !atom.resource.fetched)}
    <div class="tile-thumb">
      <div class="thumbnail" class:loading={atom.resource && !atom.resource.fetched}>
        {#if view?.coverUrl}
          <img src={view.coverUrl} alt={view.title} />
        {/if}
      </div>
    </div>
    <div class="tile-footer">
      {#if view}
        <div class="meta">
          <span class="track-title">
            {#if view.source === "x"}
              {#each parseTweetSegments(view.title) as seg}
                {#if seg.url}<a class="tweet-link" href={seg.url} target="_blank" rel="noopener noreferrer">{seg.text}</a>{:else}{seg.text}{/if}
              {/each}
            {:else}
              {view.title}
            {/if}
          </span>
          <span class="track-artist">{view.subtitle}</span>

          {#if view.source === "spotify"}
            <div class="actions-row">
              <button
                class="play-btn"
                onclick={view.deezerTrackId ? togglePlay : undefined}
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
      {/if}

      {#if bindText !== undefined}
        <textarea
          class="text text-edit"
          bind:this={textareaEl}
          bind:value={bindText}
          oninput={resizeTextarea}
          placeholder="your thoughts…"
        ></textarea>
      {:else if atom.text}
        <p class="text">{atom.text}</p>
      {/if}
    </div>

  {:else if view}
    <div class="tile-footer tile-footer-only">
      <div class="meta">
        <span class="track-title">
          {#if view.source === "x"}
            {#each parseTweetSegments(view.title) as seg}
              {#if seg.url}<a class="tweet-link" href={seg.url} target="_blank" rel="noopener noreferrer">{seg.text}</a>{:else}{seg.text}{/if}
            {/each}
          {:else}
            {view.title}
          {/if}
        </span>
        <span class="track-artist">{view.subtitle}</span>
      </div>

      {#if bindText !== undefined}
        <textarea
          class="text text-edit"
          bind:this={textareaEl}
          bind:value={bindText}
          oninput={resizeTextarea}
          placeholder="your thoughts…"
        ></textarea>
      {:else if atom.text}
        <p class="text">{atom.text}</p>
      {/if}
    </div>

  {:else}
    <div class="tile-text-body">
      {#if bindText !== undefined}
        <textarea
          class="text text-edit"
          bind:this={textareaEl}
          bind:value={bindText}
          oninput={resizeTextarea}
          placeholder="your thoughts…"
        ></textarea>
      {:else if atom.text}
        <p class="text">{atom.text}</p>
      {/if}
    </div>
  {/if}

  {#if view?.externalUrl}
    <a
      class="source-link"
      href={view.externalUrl}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Open on {SOURCE_LABEL[view.source]}"
    >
      <img src="/logos/{view.source}.svg" alt={SOURCE_LABEL[view.source]} width="18" height="18" />
    </a>
  {/if}
</article>

<style>
  .full-view {
    position: relative;
    display: flex;
    flex-direction: column;
    background: var(--color-card);
    border: 1.5px solid var(--color-border);
    border-radius: var(--radius-md);
    margin: var(--space-4);
    height: calc(100% - var(--space-8));
    overflow-y: auto;
    box-sizing: border-box;
  }

  /* ── Thumb ── */
  .tile-thumb {
    overflow: hidden;
    flex-shrink: 0;
  }

  .thumbnail {
    width: 100%;
    aspect-ratio: 1;
    background: var(--color-surface);
    overflow: hidden;
  }

  .thumbnail.loading {
    animation: pulse 1.5s ease-in-out infinite;
  }

  .thumbnail img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }

  /* ── Footer ── */
  .tile-footer {
    padding: var(--space-3) var(--space-4) calc(var(--space-4) + 1.25rem);
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }

  .tile-footer-only {
    flex: 1;
    display: flex;
    flex-direction: column;
    justify-content: center;
    min-height: 6rem;
    padding-bottom: calc(var(--space-4) + 1.25rem);
  }

  .tile-text-body {
    flex: 1;
    padding: var(--space-4);
  }

  /* ── Meta ── */
  .meta {
    display: grid;
    grid-template-columns: auto auto;
    justify-content: start;
    align-items: center;
    gap: 0 var(--space-3);
  }

  .track-title,
  .track-artist {
    grid-column: 1;
  }

  .track-title {
    font-size: var(--text-xl);
    font-weight: 500;
    color: var(--color-text);
    line-height: 1.3;
    word-break: break-word;
  }

  .track-artist {
    font-size: var(--text-lg);
    color: var(--color-text-muted);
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
    grid-column: 2;
    grid-row: 1 / 3;
    align-self: center;
    display: flex;
    align-items: center;
    gap: var(--space-2);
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
    flex-shrink: 0;
  }

  .play-btn:hover {
    background: var(--color-surface);
    border-color: var(--color-border-focus);
  }

  /* ── Source link ── */
  .source-link {
    position: absolute;
    bottom: var(--space-2);
    right: var(--space-3);
    display: flex;
    align-items: center;
    text-decoration: none;
    opacity: 0.3;
    transition: opacity 0.15s;
  }

  .source-link:hover {
    opacity: 0.7;
  }

  /* ── Text ── */
  .text {
    font-size: var(--text-base);
    line-height: 1.4;
    color: var(--color-text);
    margin: 0;
    white-space: pre-wrap;
    word-break: break-word;
    width: 100%;
  }

  .text-edit {
    background: transparent;
    border: none;
    outline: none;
    resize: none;
    font-family: inherit;
    font-size: var(--text-sm);
    line-height: 1.4;
    color: var(--color-text);
    padding: 0;
    margin: 0;
    width: 100%;
    display: block;
    overflow: hidden;
    min-height: 1.4em;
  }

  @keyframes pulse {
    0%, 100% { opacity: 1; }
    50%       { opacity: 0.4; }
  }
</style>
