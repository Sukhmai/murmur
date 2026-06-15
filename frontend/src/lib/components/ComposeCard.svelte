<script lang="ts">
  import { onMount, tick } from "svelte";
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import AtomCard from "$lib/components/AtomCard.svelte";
  import { draft, buildDraftAtom, type DraftLayout } from "$lib/compose/draft.svelte.js";
  import { extractResourceUrl, fetchPreview } from "$lib/resources/preview.js";

  // Composition is committed/aborted by the SlotMap (it owns placement + the API
  // call); this card only edits the shared draft and signals which action to take.
  let { oncommit, oncancel }: { oncommit: () => void; oncancel: () => void } = $props();

  let rootEl = $state<HTMLDivElement | undefined>();

  const previewAtom = $derived(buildDraftAtom(draft));
  const canSubmit = $derived(draft.url.trim() !== "" || draft.text.trim() !== "");

  // Focus the card's textarea as soon as the slot becomes editable.
  onMount(() => {
    tick().then(() => rootEl?.querySelector("textarea")?.focus());
  });

  // A pasted link is split out of the note into a resource + remaining text,
  // mirroring ComposeAtom.onRawInput. The draft.url guard breaks the re-run
  // loop once a resource has been extracted.
  $effect(() => {
    const text = draft.text;
    if (draft.url) return;
    const extracted = extractResourceUrl(text);
    if (extracted) {
      draft.url = extracted.url;
      draft.source = extracted.source;
      draft.text = extracted.rest;
      loadPreview(extracted.url, extracted.source);
    }
  });

  async function loadPreview(url: string, source: NonNullable<typeof draft.source>) {
    draft.preview = null;
    draft.preview = await fetchPreview(url, source);
  }

  // Conservative line estimate (matches ComposeAtom) → when the note exceeds what
  // the footprint can show, open the side pane once so it stays editable there.
  const CLAMP: Record<DraftLayout, { text: number; resource: number }> = {
    compact:   { text: 8,  resource: 0  },
    landscape: { text: 6,  resource: 4  },
    stacked:   { text: 12, resource: 8  },
    tile:      { text: 10, resource: 8  },
  };
  function estimateLines(text: string): number {
    return text.split("\n").reduce((n, line) => n + Math.max(1, Math.ceil(line.length / 44)), 0);
  }
  const hasResource = $derived(draft.url !== "");
  const overflow = $derived(
    estimateLines(draft.text) > CLAMP[draft.layout][hasResource ? "resource" : "text"]
  );

  let autoExpanded = false;
  $effect(() => {
    if (overflow && !draft.expanded && !autoExpanded) {
      autoExpanded = true;
      openPane();
    }
  });

  async function openPane() {
    draft.expanded = true;
    await goto("?p=draft&pt=atom", { noScroll: true });
    document.querySelector<HTMLTextAreaElement>(".detail-inner textarea")?.focus();
  }
  function closePaneNav() {
    if (draft.expanded) goto(page.url.pathname, { noScroll: true });
    draft.expanded = false;
  }

  function commit() {
    if (!canSubmit) return;
    closePaneNav();
    oncommit();
  }
  function cancel() {
    closePaneNav();
    oncancel();
  }

  function onKeydown(e: KeyboardEvent) {
    // When expanded, Escape is owned by the pane (collapse), not us (cancel).
    if (e.key === "Escape" && !draft.expanded) {
      e.preventDefault();
      cancel();
    } else if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      commit();
    }
  }
</script>

<svelte:window onkeydown={onKeydown} />

<div class="compose-card" bind:this={rootEl}>
  {#if draft.expanded}
    <AtomCard atom={previewAtom} layout={draft.layout} clamp={CLAMP[draft.layout][hasResource ? "resource" : "text"]} />
  {:else}
    <AtomCard atom={previewAtom} layout={draft.layout} clamp={CLAMP[draft.layout][hasResource ? "resource" : "text"]} bind:bindText={draft.text} />
  {/if}

  <div class="compose-actions">
    <button class="act-btn act-commit" onclick={commit} disabled={!canSubmit} aria-label="Add" title="Add (⌘↵)">
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.2" width="13" height="13">
        <path d="M3 8.5 6.5 12 13 4" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
    </button>
    <button class="act-btn act-cancel" onclick={cancel} aria-label="Cancel" title="Cancel (Esc)">
      <svg viewBox="0 0 16 16" fill="currentColor" width="11" height="11">
        <path d="M3.72 3.72a.75.75 0 0 1 1.06 0L8 6.94l3.22-3.22a.75.75 0 1 1 1.06 1.06L9.06 8l3.22 3.22a.75.75 0 1 1-1.06 1.06L8 9.06l-3.22 3.22a.75.75 0 0 1-1.06-1.06L6.94 8 3.72 4.78a.75.75 0 0 1 0-1.06z" />
      </svg>
    </button>
  </div>
</div>

<style>
  .compose-card {
    position: relative;
    display: inline-block;
  }

  /* Stacked ✓ / ✕ controls floating off the card's top-right corner. */
  .compose-actions {
    position: absolute;
    top: 0;
    right: 0;
    transform: translate(45%, 0);
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    z-index: 7;
  }

  .act-btn {
    width: 1.5rem;
    height: 1.5rem;
    border-radius: var(--radius-full);
    border: 1.5px solid var(--color-ink);
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    padding: 0;
    box-shadow: 0 1px 4px rgba(0, 0, 0, 0.18);
    transition: background 0.15s, opacity 0.15s;
  }

  .act-commit {
    background: var(--color-success);
    color: var(--color-success-ink);
  }

  .act-commit:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }

  .act-cancel {
    background: var(--color-card);
    color: var(--color-ink);
  }

  .act-cancel:hover {
    background: var(--color-surface);
  }
</style>
