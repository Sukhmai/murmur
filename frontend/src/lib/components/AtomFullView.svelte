<script lang="ts">
  import { onMount, tick } from "svelte";
  import type { Atom } from "$lib/gen/atom/v1/atom_pb.js";
  import { resolveAtomView, SOURCE_LABEL, SOURCE_SUBLAYOUT } from "$lib/resources/atom.js";
  import type { ResourceSource } from "$lib/resources/preview.js";
  import { getAtomsContext } from "$lib/stores/atoms.svelte.js";

  const atoms = getAtomsContext();

  let {
    atom,
    isOwner = false,
    ondelete,
    oncommit,
    oncancel,
    bindText = $bindable<string | undefined>(undefined),
  }: {
    atom: Atom;
    isOwner?: boolean;
    ondelete?: () => void;
    oncommit?: () => void;
    oncancel?: () => void;
    bindText?: string;
  } = $props();

  const view = $derived(resolveAtomView(atom));

  const hasVideoInFull = $derived(view?.sublayout === "video" && !!view.embedUrl);

  // True when a cover image (or loading placeholder) should appear in the full view.
  const hasThumbInFull = $derived(
    view
      ? (view.sublayout === "media" || view.sublayout === "article") && !!view.coverUrl
      : !!(atom.resource && !atom.resource.fetched && (SOURCE_SUBLAYOUT[atom.resource.source as ResourceSource] === "media" || SOURCE_SUBLAYOUT[atom.resource.source as ResourceSource] === "article"))
  );

  let playing = $state(false);
  let audio = $state<HTMLAudioElement | undefined>();
  let textareaEl = $state<HTMLTextAreaElement | undefined>();

  let isEditing = $state(false);
  let editText = $state("");
  let saving = $state(false);
  let deleting = $state(false);

  function resizeTextarea() {
    if (!textareaEl) return;
    textareaEl.style.height = "auto";
    textareaEl.style.height = textareaEl.scrollHeight + "px";
  }

  $effect(() => {
    bindText;
    editText;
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

  function startEdit() {
    editText = atom.text ?? "";
    isEditing = true;
    tick().then(() => textareaEl?.focus());
  }

  function cancelEdit() {
    isEditing = false;
    editText = "";
  }

  async function saveEdit() {
    if (saving) return;
    saving = true;
    try {
      const res = await fetch(`/api/atoms/${atom.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profileId: atom.profileId, text: editText }),
      });
      if (!res.ok) throw new Error(await res.text());
      const { atom: updated } = await res.json();
      // Single source of truth: the card and this pane both derive from the store.
      atoms.upsert(updated);
      isEditing = false;
      editText = "";
    } catch {
      // leave edit mode open so user can retry
    } finally {
      saving = false;
    }
  }

  async function deleteAtom() {
    if (deleting) return;
    deleting = true;
    try {
      const res = await fetch(`/api/atoms/${atom.id}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profileId: atom.profileId }),
      });
      if (!res.ok) throw new Error(await res.text());
      // Removing from the store drops the card and (via the layout) closes the pane.
      atoms.remove(atom.id);
      ondelete?.();
    } catch {
      deleting = false;
    }
  }

  const showActionBar = $derived(isOwner && bindText === undefined);
  const showComposeBar = $derived(bindText !== undefined && (!!oncommit || !!oncancel));
</script>

<div class="full-view-root">

{#snippet textBlock()}
  {#if bindText !== undefined}
    <textarea
      class="text text-edit"
      bind:this={textareaEl}
      bind:value={bindText}
      oninput={resizeTextarea}
      placeholder="your thoughts…"
    ></textarea>
  {:else if isEditing}
    <textarea
      class="text text-edit"
      bind:this={textareaEl}
      bind:value={editText}
      oninput={resizeTextarea}
      placeholder="your thoughts…"
    ></textarea>
  {:else if atom.text}
    <p class="text">{atom.text}</p>
  {/if}
{/snippet}

<article class="full-view">
  {#if hasVideoInFull}
    <div class="video-thumb">
      <iframe
        class="video-embed"
        src={view?.embedUrl}
        title={view?.title}
        allow="autoplay; encrypted-media; picture-in-picture"
        allowfullscreen
        loading="lazy"
      ></iframe>
    </div>
    <div class="tile-footer">
      {#if view}
        <div class="meta">
          <span class="track-title">{view.title}</span>
          <span class="track-artist">{view.subtitle}</span>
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
      {/if}
      {@render textBlock()}
    </div>
  {:else if hasThumbInFull}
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
          <span class="track-title">{view.title}</span>
          <span class="track-artist">{view.subtitle}</span>

          {#if view.deezerTrackId}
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
          {#if view.externalUrl}
            <a
              class="source-link"
              href={view.externalUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Open on {SOURCE_LABEL[view.source]}"
            >
              <img src={view.logoUrl ?? `/logos/${view.source}.svg`} class:favicon={!!view.logoUrl} alt={SOURCE_LABEL[view.source]} width="18" height="18" />
              <span>{SOURCE_LABEL[view.source]}</span>
            </a>
          {/if}
        </div>
      {/if}

      {#if view?.bodyText}
        <div class="body-text">
          {#each view.bodyText.split('\n').filter(Boolean) as para}
            <p>{para}</p>
          {/each}
        </div>
      {/if}

      {@render textBlock()}
    </div>

  {:else if view}
    <div class="tile-footer tile-footer-only">
      <div class="meta">
        <span class="track-title">{view.title}</span>
        <span class="track-artist">{view.subtitle}</span>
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

      {#if view.bodyText}
        <p class="body-text">
          {#if view.bodySegments}
            {#each view.bodySegments as seg}
              {#if seg.url}<a class="tweet-link" href={seg.url} target="_blank" rel="noopener noreferrer">{seg.text}</a>{:else}{seg.text}{/if}
            {/each}
          {:else}
            {view.bodyText}
          {/if}
        </p>
      {/if}

      {@render textBlock()}
    </div>

  {:else}
    <div class="tile-text-body">
      {@render textBlock()}
    </div>
  {/if}
</article>

<div class="action-bar">
  {#if showActionBar}
    {#if isEditing}
      <button class="action-btn action-save" onclick={saveEdit} disabled={saving}>
        {saving ? "Saving…" : "Save"}
      </button>
      <button class="action-btn action-cancel" onclick={cancelEdit} disabled={saving}>
        Cancel
      </button>
    {:else}
      <button class="action-btn action-edit" onclick={startEdit}>Edit</button>
      <button class="action-btn action-delete" onclick={deleteAtom} disabled={deleting}>
        {deleting ? "Deleting…" : "Delete"}
      </button>
    {/if}
  {:else if showComposeBar}
    {#if oncommit}
      <button class="action-btn action-save" onclick={oncommit}>Add</button>
    {/if}
    {#if oncancel}
      <button class="action-btn action-cancel" onclick={oncancel}>Cancel</button>
    {/if}
  {/if}
</div>

</div>

<style>
  .full-view-root {
    display: flex;
    flex-direction: column;
    height: 100%;
    padding: var(--space-4) var(--space-4) 3rem;
    gap: var(--space-3);
    box-sizing: border-box;
    background: var(--color-surface-warm)
  }

  .full-view {
    display: flex;
    flex-direction: column;
    background: var(--color-card);
    border: 2px solid var(--color-border);
    border-radius: var(--radius-md);
    overflow-y: auto;
    scrollbar-width: none;
    box-sizing: border-box;
    flex: 1;
    min-height: 0;
  }

  .full-view::-webkit-scrollbar { display: none; }

  /* ── Video embed ── */
  .video-thumb {
    overflow: hidden;
    flex-shrink: 0;
  }

  .video-embed {
    display: block;
    width: 100%;
    aspect-ratio: 16 / 9;
    border: none;
    background: var(--color-surface);
  }

  /* ── Thumb ── */
  .tile-thumb {
    overflow: hidden;
    flex-shrink: 0;
  }

  .thumbnail {
    width: 100%;
    max-height: 60vh;
    background: var(--color-surface);
    overflow: hidden;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .thumbnail.loading {
    aspect-ratio: 1;
    animation: pulse 1.5s ease-in-out infinite;
  }

  .thumbnail img {
    width: 100%;
    height: auto;
    max-height: 60vh;
    object-fit: contain;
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
    justify-content: flex-start;
    min-height: 6rem;
    padding: var(--space-3) var(--space-4) calc(var(--space-4) + 1.25rem);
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
    grid-column: 1;
    display: flex;
    align-items: center;
    gap: var(--space-1);
    text-decoration: none;
    color: var(--color-text-muted);
    font-size: var(--text-lg);
    opacity: 0.6;
    transition: opacity 0.15s;
    margin-top: var(--space-1);
  }

  .source-link:hover {
    opacity: 1;
  }

  /* Fetched favicons are colored raster; desaturate so they read mono like the
     brand logos. */
  .source-link img.favicon {
    filter: grayscale(1);
  }

  /* ── Body text (article sublayout) ── */
  .body-text {
    display: flex;
    flex-direction: column;
    gap: 0.75em;
  }

  .body-text p {
    font-size: var(--text-md);
    color: var(--color-text);
    line-height: 1.5;
    word-break: break-word;
    margin: 0;
  }

  /* ── Text ── */
  .tile-footer .text,
  .tile-footer .text-edit {
    border-top: 1px solid var(--color-border);
    padding-top: var(--space-3);
    padding-left: var(--space-4);
    padding-right: var(--space-4);
    margin-top: var(--space-1);
    margin-left: calc(-1 * var(--space-4));
    width: calc(100% + 2 * var(--space-4));
    box-sizing: border-box;
  }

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
    font-size: var(--text-base);
    line-height: 1.4;
    color: var(--color-text);
    padding: 0;
    margin: 0;
    width: 100%;
    display: block;
    overflow: hidden;
    min-height: 1.4em;
  }

  /* ── Action bar ── */
  .action-bar {
    display: flex;
    gap: var(--space-2);
    flex-shrink: 0;
    min-height: 2rem;
    align-items: center;
  }

  .action-btn {
    font-family: inherit;
    font-size: var(--text-sm);
    font-weight: 500;
    border-radius: var(--radius-sm);
    padding: 6px 14px;
    cursor: pointer;
    border: 1.5px solid var(--color-border);
    background: var(--color-card);
    color: var(--color-text);
    transition: background 0.12s, border-color 0.12s;
  }

  .action-btn:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .action-edit:hover {
    background: var(--color-surface);
    border-color: var(--color-border-focus);
  }

  .action-save {
    background: var(--color-ink);
    color: var(--color-surface);
    border-color: var(--color-ink);
  }

  .action-save:hover:not(:disabled) {
    opacity: 0.85;
  }

  .action-cancel:hover {
    background: var(--color-surface);
  }

  .action-delete {
    color: var(--color-error, #c0392b);
    border-color: var(--color-error, #c0392b);
  }

  .action-delete:hover:not(:disabled) {
    background: color-mix(in srgb, var(--color-error, #c0392b) 8%, transparent);
  }

  @keyframes pulse {
    0%, 100% { opacity: 1; }
    50%       { opacity: 0.4; }
  }
</style>
