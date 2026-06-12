<script lang="ts">
  import AtomCard from "$lib/components/AtomCard.svelte";
  import ComposeAtom from "$lib/components/ComposeAtom.svelte";
  import { createMoleculeDraft, slotPreviewAtom } from "$lib/compose/moleculeDraft.svelte.js";

  let { profileId }: { profileId: string } = $props();

  const draft = createMoleculeDraft(() => profileId);

  // Which slot's atom composer is currently open (null = none).
  let openSlot = $state<number | null>(null);

  // "Complete" is independent of submitting, so we can re-arm after a submit cycle.
  const complete = $derived(
    draft.title.trim() !== "" &&
      draft.slots.every((s) => s.url.trim() !== "" || s.text.trim() !== "")
  );

  // Auto-create once the draft is complete. `attempted` guards against retry loops
  // on failure; it re-arms when the draft returns to an incomplete state (after a
  // successful reset, or when the user edits a slot to fix a failure).
  let attempted = false;
  $effect(() => {
    if (complete && !attempted && !draft.submitting) {
      attempted = true;
      autoCreate();
    } else if (!complete) {
      attempted = false;
    }
  });

  async function autoCreate() {
    if (await draft.submit()) draft.reset();
    // On failure: draft.error is shown and slots persist; editing a slot re-arms.
  }
</script>

<section class="draft" aria-label="New collection">
  <div class="draft-header">
    <input
      class="title"
      type="text"
      placeholder="banger title goes here"
      bind:value={draft.title}
    />
  </div>

  <div class="slots">
    {#each draft.slots as slot, i (i)}
      {#if slot.url || slot.text.trim()}
        <div class="slot filled">
          <AtomCard atom={slotPreviewAtom(slot, profileId)} layout="tile" />
          <button class="clear" onclick={() => draft.clearSlot(i)} aria-label="Remove">
            <svg viewBox="0 0 16 16" fill="currentColor" width="10" height="10">
              <path d="M3.72 3.72a.75.75 0 0 1 1.06 0L8 6.94l3.22-3.22a.75.75 0 1 1 1.06 1.06L9.06 8l3.22 3.22a.75.75 0 1 1-1.06 1.06L8 9.06l-3.22 3.22a.75.75 0 0 1-1.06-1.06L6.94 8 3.72 4.78a.75.75 0 0 1 0-1.06z"/>
            </svg>
          </button>
        </div>
      {:else}
        <button class="slot add" onclick={() => (openSlot = i)} aria-label="Add to slot {i + 1}">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" width="28" height="28">
            <path d="M12 5v14M5 12h14" stroke-linecap="round" />
          </svg>
        </button>
      {/if}
    {/each}
  </div>

  {#if draft.error}
    <p class="error" role="alert">{draft.error}</p>
  {/if}
</section>

{#if openSlot !== null}
  {@const i = openSlot}
  <div
    class="backdrop"
    role="button"
    tabindex="-1"
    aria-label="Close"
    onclick={() => (openSlot = null)}
    onkeydown={(e) => e.key === "Escape" && (openSlot = null)}
  ></div>
  <ComposeAtom
    mode="draft"
    {profileId}
    oncommit={(d) => { draft.setSlotFromDraft(i, d); openSlot = null; }}
    onclose={() => (openSlot = null)}
  />
{/if}

<style>
  .draft {
    border: 1.5px solid var(--color-border);
    border-radius: var(--radius-md);
    background: var(--color-card);
    margin-bottom: var(--space-6);
    overflow: hidden;
    display: flex;
    flex-direction: column;
  }

  .draft-header {
    display: flex;
    align-items: center;
    justify-content: center;
    padding: var(--space-4);
  }

  .title {
    font-size: var(--text-xl);
    font-weight: 700;
    font-family: inherit;
    color: var(--color-text);
    background: transparent;
    border: none;
    outline: none;
    width: 100%;
    text-align: center;
    padding: 0;
    line-height: 1.2;
  }

  .title::placeholder {
    color: var(--color-text-faint);
    font-weight: 400;
  }

  .slots {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: var(--space-3);
    border-top: 1px solid var(--color-border);
    padding: var(--space-3);
  }

  .slot {
    position: relative;
    border-radius: var(--radius-sm);
    overflow: hidden;
    min-height: 10rem;
    box-sizing: border-box;
  }

  .slot.filled {
    border: 1.5px solid var(--color-border);
  }

  .slot.add {
    border: 1.5px dashed var(--color-border);
    background: transparent;
    color: var(--color-text-faint);
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    transition: border-color 0.15s, color 0.15s, background 0.15s;
  }

  .slot.add:hover {
    border-color: var(--color-border-focus);
    color: var(--color-text-muted);
    background: var(--color-surface);
  }

  .clear {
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

  .clear:hover {
    background: rgba(0, 0, 0, 0.65);
  }

  .error {
    font-size: var(--text-sm);
    color: #dc2626;
    margin: 0;
    padding: var(--space-3) var(--space-4);
    text-align: center;
    border-top: 1px solid var(--color-border);
  }

  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 60;
    background: rgba(0, 0, 0, 0.35);
  }
</style>
