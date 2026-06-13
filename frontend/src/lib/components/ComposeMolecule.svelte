<script lang="ts">
  import { tick } from "svelte";
  import { composeContext } from "$lib/stores/compose.js";
  import AtomCard from "$lib/components/AtomCard.svelte";
  import AtomFullView from "$lib/components/AtomFullView.svelte";
  import MoleculeCard from "$lib/components/MoleculeCard.svelte";
  import CloseButton from "$lib/components/CloseButton.svelte";
  import { extractResourceUrl, fetchPreview } from "$lib/resources/preview.js";
  import { createMoleculeDraft, slotPreviewAtom } from "$lib/compose/moleculeDraft.svelte.js";
  import type { Molecule } from "$lib/gen/molecule/v1/molecule_pb.js";

  let {
    onclose,
    profileId: profileIdProp,
    oncreated,
  }: {
    onclose: () => void;
    profileId?: string;
    oncreated?: (molecule: Molecule) => void;
  } = $props();

  // profileId comes from an explicit prop (slot map) or the global compose context.
  const profileId = $derived(profileIdProp ?? $composeContext?.profileId ?? "");

  // Slot state model + submit pipeline live in the shared controller; this
  // component owns only the inline-textarea slot UI bound to draft.slots.
  const draft = createMoleculeDraft(() => profileId, { oncreated: (m) => oncreated?.(m) });

  const TILE_CLAMP_URL = 6;
  const TILE_CLAMP_TEXT = 10;

  function estimateLines(text: string): number {
    return text.split("\n").reduce(
      (n, line) => n + Math.max(1, Math.ceil(line.length / 44)),
      0
    );
  }

  let slotEls = $state<(HTMLDivElement | undefined)[]>([undefined, undefined, undefined, undefined]);
  let slotTextareaEls = $state<(HTMLTextAreaElement | undefined)[]>([undefined, undefined, undefined, undefined]);

  function resizeSlotTextarea(i: number) {
    const el = slotTextareaEls[i];
    if (!el) return;
    el.style.height = "auto";
    el.style.height = el.scrollHeight + "px";
  }

  let focusedSlot = $state<number | null>(null);

  const slotShowFull = $derived(
    draft.slots.map(s =>
      s.url
        ? estimateLines(s.text) > TILE_CLAMP_URL
        : estimateLines(s.text) > TILE_CLAMP_TEXT
    )
  );

  // Full panel shows only for the focused slot when its text exceeds the threshold.
  // Clicking a different slot updates focusedSlot, which naturally switches or dismisses the panel.
  const activeFullSlot = $derived(
    focusedSlot !== null && slotShowFull[focusedSlot] ? focusedSlot : null
  );

  // When the full panel closes because text shrank (same focused slot), restore focus to the
  // slot's own textarea. Don't steal focus if the user clicked a different slot.
  let prevActiveFullSlot: number | null = null;
  $effect(() => {
    const current = activeFullSlot;
    if (prevActiveFullSlot !== null && current !== prevActiveFullSlot) {
      const prev = prevActiveFullSlot;
      tick().then(() => {
        // Resize the textarea that just re-appeared after being in static mode.
        if (!draft.slots[prev].url) resizeSlotTextarea(prev);
        // Only restore focus when text shrank in the same slot (not a click-away).
        if (current === null && focusedSlot === prev) {
          if (draft.slots[prev].url) {
            slotEls[prev]?.querySelector<HTMLTextAreaElement>(".text-edit")?.focus();
          } else {
            slotTextareaEls[prev]?.focus();
          }
        }
      });
    }
    prevActiveFullSlot = current;
  });

  async function onSlotInput(i: number) {
    focusedSlot = i;
    const slot = draft.slots[i];
    const extracted = extractResourceUrl(slot.text);
    if (extracted) {
      slot.url = extracted.url;
      slot.text = extracted.rest;
      slot.source = extracted.source;
      tick().then(() => {
        slotEls[i]?.querySelector<HTMLTextAreaElement>(".text-edit")?.focus();
      });
      slot.loading = true;
      slot.preview = await fetchPreview(extracted.url, extracted.source);
      slot.loading = false;
    }
  }

  function clearSlot(i: number) {
    focusedSlot = i;
    const s = draft.slots[i];
    s.url = "";
    s.source = null;
    s.preview = null;
    tick().then(() => slotEls[i]?.querySelector("textarea")?.focus());
  }

  async function submit() {
    if (await draft.submit()) onclose();
  }
</script>

<div class="compose-shell">
<div class="modal" role="dialog" aria-modal="true" aria-label="Create molecule">
  <CloseButton onclick={onclose} style="position:absolute; top:var(--space-2); right:var(--space-2); z-index:1;" />

  <MoleculeCard bind:bindTitle={draft.title}>
    {#each draft.slots as slot, i}
      <div
        class="slot"
        bind:this={slotEls[i]}
        onfocusin={() => (focusedSlot = i)}
      >
        {#if slot.url}
          <div class="slot-preview">
            {#if activeFullSlot === i}
              <AtomCard atom={slotPreviewAtom(slot, profileId)} layout="tile" />
            {:else}
              <AtomCard atom={slotPreviewAtom(slot, profileId)} layout="tile" bind:bindText={slot.text} />
            {/if}
            <button class="clear-slot" onclick={() => clearSlot(i)} aria-label="Remove">
              <svg viewBox="0 0 16 16" fill="currentColor" width="10" height="10">
                <path d="M3.72 3.72a.75.75 0 0 1 1.06 0L8 6.94l3.22-3.22a.75.75 0 1 1 1.06 1.06L9.06 8l3.22 3.22a.75.75 0 1 1-1.06 1.06L8 9.06l-3.22 3.22a.75.75 0 0 1-1.06-1.06L6.94 8 3.72 4.78a.75.75 0 0 1 0-1.06z"/>
              </svg>
            </button>
          </div>
        {:else if activeFullSlot === i}
          <div class="slot-text-static"><p class="slot-text-clamp">{slot.text}</p></div>
        {:else}
          <textarea
            bind:this={slotTextareaEls[i]}
            bind:value={slot.text}
            oninput={() => { onSlotInput(i); resizeSlotTextarea(i); }}
            placeholder="paste a link or type thoughts"
            disabled={draft.submitting}
            style="background: var(--color-card)"
          ></textarea>
        {/if}
      </div>
    {/each}
  </MoleculeCard>

  <div class="footer">
    {#if draft.error}
      <p class="error" role="alert">{draft.error}</p>
    {/if}
    <button class="post-btn" onclick={submit} disabled={!draft.canSubmit}>
      {draft.submitting ? "Creating…" : "Create"}
    </button>
  </div>
</div>

{#if activeFullSlot !== null}
  <div class="full-panel">
    <p class="full-panel-label">Full view</p>
    <AtomFullView
      atom={slotPreviewAtom(draft.slots[activeFullSlot], profileId)}
      bind:bindText={draft.slots[activeFullSlot].text}
    />
  </div>
{/if}

</div><!-- compose-shell -->

<style>
  .compose-shell {
    position: fixed;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    z-index: 61;
    display: flex;
    align-items: flex-start;
    gap: var(--space-3);
    max-width: calc(100vw - 2rem);
  }

  .modal {
    position: static;
    width: min(30rem, calc(100vw - 2rem));
    max-height: 90vh;
    overflow-y: auto;
    flex-shrink: 0;
    background: var(--color-bg);
    border-radius: var(--radius-lg);
    box-shadow: 0 20px 60px rgba(0, 0, 0, 0.18);
    padding: var(--space-4);
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }

  .full-panel {
    width: min(28.625rem, calc(100vw - 35rem));
    max-height: 85vh;
    overflow-y: auto;
    background: var(--color-bg);
    border: 1.5px solid var(--color-border);
    border-radius: var(--radius-lg);
    box-shadow: 0 16px 48px rgba(0, 0, 0, 0.16);
    padding: var(--space-4);
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }

  .full-panel-label {
    font-size: var(--text-xs);
    color: var(--color-text-faint);
    margin: 0;
    text-transform: uppercase;
    letter-spacing: 0.05em;
  }

  .slot-text-static {
    padding: var(--space-4);
    min-height: 9rem;
    box-sizing: border-box;
  }

  .slot-text-clamp {
    font-size: var(--text-sm);
    line-height: 1.2;
    color: var(--color-text);
    margin: 0;
    white-space: pre-wrap;
    word-break: break-word;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 10;
    line-clamp: 10;
    overflow: hidden;
  }

  /* Each slot is a grid cell inside MoleculeCard's grid */
  .slot {
    background: var(--color-bg);
  }

  .slot textarea {
    width: 100%;
    min-height: 9rem;
    padding: var(--space-4);
    font-size: var(--text-sm);
    font-family: inherit;
    border: none;
    background: transparent;
    color: var(--color-text);
    resize: none;
    box-sizing: border-box;
    display: block;
  }

  .slot textarea:focus {
    outline: none;
    background: var(--color-surface);
  }

  .slot textarea::placeholder {
    color: var(--color-text-faint);
  }

  .slot-preview {
    position: relative;
  }

  .clear-slot {
    position: absolute;
    top: var(--space-2);
    right: var(--space-2);
    width: 1.5rem;
    height: 1.5rem;
    border-radius: var(--radius-full);
    background: rgba(0, 0, 0, 0.45);
    backdrop-filter: blur(4px);
    color: #fff;
    border: none;
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    padding: 0;
    z-index: 1;
  }

  .clear-slot:hover {
    background: rgba(0, 0, 0, 0.65);
  }

  .footer {
    display: flex;
    justify-content: flex-end;
    align-items: center;
    gap: var(--space-4);
  }

  .error {
    font-size: var(--text-sm);
    color: #dc2626;
    margin: 0;
  }

  .post-btn {
    padding: 0.4375rem 1.125rem;
    font-size: var(--text-base);
    font-weight: 500;
    background: var(--color-ink);
    color: var(--color-bg);
    border: none;
    border-radius: var(--radius-sm);
    cursor: pointer;
    transition: background 0.15s;
  }

  .post-btn:hover:not(:disabled) {
    background: var(--color-ink-hover);
  }

  .post-btn:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
</style>
