<script lang="ts">
  import { tick } from "svelte";
  import { invalidateAll } from "$app/navigation";
  import { create } from "@bufbuild/protobuf";
  import { composeContext } from "$lib/stores/compose.js";
  import { addPendingMolecule, removePendingMolecule } from "$lib/stores/pendingMolecules.js";
  import AtomCard from "$lib/components/AtomCard.svelte";
  import AtomFullView from "$lib/components/AtomFullView.svelte";
  import MoleculeCard from "$lib/components/MoleculeCard.svelte";
  import CloseButton from "$lib/components/CloseButton.svelte";
  import { AtomSchema, ResourceSchema } from "$lib/gen/atom/v1/atom_pb.js";
  import { MoleculeSchema } from "$lib/gen/molecule/v1/molecule_pb.js";
  import {
    extractResourceUrl,
    fetchPreview,
    buildPreviewMetadata,
    type ResourceSource,
    type NormalizedPreview,
  } from "$lib/resources/preview.js";

  let { onclose }: { onclose: () => void } = $props();

  const TILE_CLAMP_URL = 6;
  const TILE_CLAMP_TEXT = 10;

  function estimateLines(text: string): number {
    return text.split("\n").reduce(
      (n, line) => n + Math.max(1, Math.ceil(line.length / 44)),
      0
    );
  }

  type SlotState = {
    text: string;
    url: string;
    source: ResourceSource | null;
    preview: NormalizedPreview | null;
    loading: boolean;
  };

  function emptySlot(): SlotState {
    return { text: "", url: "", source: null, preview: null, loading: false };
  }

  let slots = $state<SlotState[]>([emptySlot(), emptySlot(), emptySlot(), emptySlot()]);
  let slotEls = $state<(HTMLDivElement | undefined)[]>([undefined, undefined, undefined, undefined]);
  let slotTextareaEls = $state<(HTMLTextAreaElement | undefined)[]>([undefined, undefined, undefined, undefined]);

  function resizeSlotTextarea(i: number) {
    const el = slotTextareaEls[i];
    if (!el) return;
    el.style.height = "auto";
    el.style.height = el.scrollHeight + "px";
  }

  let title = $state("");
  let submitting = $state(false);
  let error = $state<string | null>(null);
  let focusedSlot = $state<number | null>(null);

  const slotShowFull = $derived(
    slots.map(s =>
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
        if (!slots[prev].url) resizeSlotTextarea(prev);
        // Only restore focus when text shrank in the same slot (not a click-away).
        if (current === null && focusedSlot === prev) {
          if (slots[prev].url) {
            slotEls[prev]?.querySelector<HTMLTextAreaElement>(".text-edit")?.focus();
          } else {
            slotTextareaEls[prev]?.focus();
          }
        }
      });
    }
    prevActiveFullSlot = current;
  });

  const allSlotsFilled = $derived(slots.every((s) => s.url.trim() !== "" || s.text.trim() !== ""));
  const canSubmit = $derived(!submitting && title.trim() !== "" && allSlotsFilled);

  function previewAtom(slot: SlotState, profileId: string) {
    return create(AtomSchema, {
      id: "preview",
      profileId,
      text: slot.text,
      resource: slot.url
        ? create(ResourceSchema, {
            id: "preview",
            url: slot.url,
            source: slot.source ?? "",
            fetched: !!slot.preview,
            metadata: slot.preview ? buildPreviewMetadata(slot.preview) : { case: undefined },
          })
        : undefined,
    });
  }

  async function onSlotInput(i: number) {
    focusedSlot = i;
    const slot = slots[i];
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
    const s = slots[i];
    s.url = "";
    s.source = null;
    s.preview = null;
    tick().then(() => slotEls[i]?.querySelector("textarea")?.focus());
  }

  async function submit() {
    const ctx = $composeContext;
    if (!ctx) return;

    submitting = true;
    error = null;
    try {
      const createdAtoms = await Promise.all(
        slots.map((slot) =>
          fetch("/api/atoms", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              profileId: ctx.profileId,
              url: slot.url.trim() || undefined,
              text: slot.text.trim() || undefined,
            }),
          })
            .then((r) => r.json())
            .then((d) => d.atom as { id: string; profileId: string; resource?: { id: string } })
        )
      );

      const atomIds = createdAtoms.map((a) => a.id);

      const res = await fetch("/api/molecules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profileId: ctx.profileId, title: title.trim(), atomIds }),
      });
      if (!res.ok) throw new Error(await res.text());

      const { molecule: created } = await res.json();

      // Optimistically show molecule with preview metadata we already fetched.
      const optimisticAtoms = slots.map((slot, i) =>
        create(AtomSchema, {
          id: createdAtoms[i].id,
          profileId: ctx.profileId,
          text: slot.text,
          resource: slot.url
            ? create(ResourceSchema, {
                id: createdAtoms[i].resource?.id ?? "",
                url: slot.url,
                source: slot.source ?? "",
                fetched: true,
                metadata: slot.preview ? buildPreviewMetadata(slot.preview) : { case: undefined },
              })
            : undefined,
        })
      );

      addPendingMolecule(
        create(MoleculeSchema, {
          id: created.id,
          profileId: ctx.profileId,
          title: title.trim(),
          atoms: optimisticAtoms,
          createdAt: created.createdAt,
        })
      );

      pollUntilFetched(created.id, atomIds);

      await invalidateAll();
      onclose();
    } catch (e) {
      error = e instanceof Error ? e.message : "Failed to post";
    } finally {
      submitting = false;
    }
  }

  function pollUntilFetched(moleculeId: string, atomIds: string[]) {
    let attempts = 0;
    const MAX = 15;

    const interval = setInterval(async () => {
      attempts++;
      try {
        const results = await Promise.all(
          atomIds.map((id) => fetch(`/api/atoms/${id}`).then((r) => r.ok ? r.json() : null))
        );
        const allFetched = results.every((d) => d?.atom?.resource?.fetched);
        if (allFetched) {
          clearInterval(interval);
          await invalidateAll();
          removePendingMolecule(moleculeId);
        }
      } catch {
        // silent — keep polling
      }
      if (attempts >= MAX) {
        clearInterval(interval);
        removePendingMolecule(moleculeId);
      }
    }, 2000);
  }
</script>

<div class="compose-shell">
<div class="modal" role="dialog" aria-modal="true" aria-label="Create molecule">
  <CloseButton onclick={onclose} style="position:absolute; top:var(--space-2); right:var(--space-2); z-index:1;" />

  <MoleculeCard bind:bindTitle={title}>
    {#each slots as slot, i}
      {@const profileId = $composeContext?.profileId ?? ""}
      <div
        class="slot"
        bind:this={slotEls[i]}
        onfocusin={() => (focusedSlot = i)}
      >
        {#if slot.url}
          <div class="slot-preview">
            {#if activeFullSlot === i}
              <AtomCard atom={previewAtom(slot, profileId)} layout="tile" />
            {:else}
              <AtomCard atom={previewAtom(slot, profileId)} layout="tile" bind:bindText={slot.text} />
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
            disabled={submitting}
            style="background: var(--color-card)"
          ></textarea>
        {/if}
      </div>
    {/each}
  </MoleculeCard>

  <div class="footer">
    {#if error}
      <p class="error" role="alert">{error}</p>
    {/if}
    <button class="post-btn" onclick={submit} disabled={!canSubmit}>
      {submitting ? "Creating…" : "Create"}
    </button>
  </div>
</div>

{#if activeFullSlot !== null}
  {@const profileId = $composeContext?.profileId ?? ""}
  <div class="full-panel">
    <p class="full-panel-label">Full view</p>
    <AtomFullView
      atom={previewAtom(slots[activeFullSlot], profileId)}
      bind:bindText={slots[activeFullSlot].text}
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
