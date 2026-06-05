<script lang="ts">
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

  $effect(() => {
    if (textareaEl) textareaEl.focus();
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
  {#if view}
    <div class="resource-row">
      {#if view.coverUrl || (atom.resource && !atom.resource.fetched)}
        <div class="cover" class:loading={atom.resource && !atom.resource.fetched}>
          {#if view.coverUrl}
            <img src={view.coverUrl} alt={view.title} />
          {/if}
        </div>
      {/if}

      <div class="resource-meta">
        <p class="title">
          {#if view.source === "x"}
            {#each parseTweetSegments(view.title) as seg}
              {#if seg.url}<a class="tweet-link" href={seg.url} target="_blank" rel="noopener noreferrer">{seg.text}</a>{:else}{seg.text}{/if}
            {/each}
          {:else}
            {view.title}
          {/if}
        </p>
        <p class="subtitle">{view.subtitle}</p>

        <div class="resource-footer">
          {#if view.source === "spotify"}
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
          {/if}

          {#if view.externalUrl}
            <a
              class="source-link"
              href={view.externalUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Open on {SOURCE_LABEL[view.source]}"
            >
              <img src="/logos/{view.source}.svg" alt={SOURCE_LABEL[view.source]} width="18" height="18" />
              <span>{SOURCE_LABEL[view.source]}</span>
            </a>
          {/if}
        </div>
      </div>
    </div>
  {/if}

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
</article>

<style>
  .full-view {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    padding: var(--space-6);
    height: 100%;
    overflow-y: auto;
    box-sizing: border-box;
    background: var(--color-card);
    border: 1.5px solid var(--color-border);
    border-radius: var(--radius-lg);
    /* box-shadow: 0 4px 24px 0 rgba(0,0,0,0.06); */
    margin: var(--space-4);
    height: calc(100% - var(--space-8));
  }

  /* ── Resource block — mirrors stacked card layout ── */
  .resource-row {
    display: flex;
    gap: var(--space-4);
    align-items: flex-start;
  }

  .cover {
    width: 9rem;
    height: 9rem;
    border-radius: var(--radius-sm);
    background: var(--color-surface);
    overflow: hidden;
    flex-shrink: 0;
  }

  .cover.loading {
    animation: pulse 1.5s ease-in-out infinite;
  }

  .cover img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .resource-meta {
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
    min-width: 0;
  }

  .title {
    font-size: var(--text-base);
    font-weight: 500;
    color: var(--color-text);
    margin: 0;
    line-height: 1.3;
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

  .subtitle {
    font-size: var(--text-sm);
    color: var(--color-text-muted);
    margin: 0;
  }

  .resource-footer {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    margin-top: var(--space-3);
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

  .source-link {
    display: flex;
    align-items: center;
    gap: var(--space-1);
    text-decoration: none;
    color: var(--color-text-muted);
    font-size: var(--text-xs);
    opacity: 0.5;
    transition: opacity 0.15s;
  }

  .source-link:hover {
    opacity: 0.9;
  }

  /* ── Text ── */
  .text {
    font-size: var(--text-base);
    line-height: 1.6;
    color: var(--color-text);
    margin: 0;
    white-space: pre-wrap;
    word-break: break-word;
  }

  .text-edit {
    background: transparent;
    border: none;
    outline: none;
    resize: none;
    font-family: inherit;
    font-size: var(--text-base);
    line-height: 1.6;
    color: var(--color-text);
    padding: 0;
    margin: 0;
    width: 100%;
    display: block;
    overflow: hidden;
    min-height: 1.6em;
  }


  @keyframes pulse {
    0%, 100% { opacity: 1; }
    50%       { opacity: 0.4; }
  }
</style>
