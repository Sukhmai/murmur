import { invalidateAll } from "$app/navigation";
import { create } from "@bufbuild/protobuf";
import { AtomSchema, ResourceSchema } from "$lib/gen/atom/v1/atom_pb.js";
import { MoleculeSchema } from "$lib/gen/molecule/v1/molecule_pb.js";
import {
  buildPreviewMetadata,
  type ResourceSource,
  type NormalizedPreview,
} from "$lib/resources/preview.js";
import { addPendingMolecule, removePendingMolecule } from "$lib/stores/pendingMolecules.js";
import type { Atom } from "$lib/gen/atom/v1/atom_pb.js";
import type { AtomDraft } from "$lib/components/ComposeAtom.svelte";

export type SlotState = {
  text: string;
  url: string;
  source: ResourceSource | null;
  preview: NormalizedPreview | null;
  loading: boolean;
};

export function emptySlot(): SlotState {
  return { text: "", url: "", source: null, preview: null, loading: false };
}

/** Build an in-memory Atom from slot state for previewing inside a tile/full view. */
export function slotPreviewAtom(slot: SlotState, profileId: string): Atom {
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

/**
 * Reactive controller for composing a 4-atom molecule. Owns the slot state model
 * and the create-4-atoms → create-molecule → optimistic → poll submit pipeline.
 * The slot *input UI* lives in the consuming component (an inline-textarea modal,
 * or in-page slots that delegate to the atom composer); both share this model.
 */
export function createMoleculeDraft(
  getProfileId: () => string,
  opts: { oncreated?: (molecule: ReturnType<typeof create<typeof MoleculeSchema>>) => void } = {}
) {
  let slots = $state<SlotState[]>([emptySlot(), emptySlot(), emptySlot(), emptySlot()]);
  let title = $state("");
  let submitting = $state(false);
  let error = $state<string | null>(null);

  const allSlotsFilled = $derived(slots.every((s) => s.url.trim() !== "" || s.text.trim() !== ""));
  const canSubmit = $derived(!submitting && title.trim() !== "" && allSlotsFilled);

  function setSlotFromDraft(i: number, d: AtomDraft) {
    slots[i] = { text: d.text, url: d.url, source: d.source, preview: d.preview, loading: false };
  }

  function clearSlot(i: number) {
    slots[i] = emptySlot();
  }

  function reset() {
    slots = [emptySlot(), emptySlot(), emptySlot(), emptySlot()];
    title = "";
    error = null;
  }

  async function submit(): Promise<boolean> {
    if (submitting) return false;
    const profileId = getProfileId();
    if (!profileId) return false;

    submitting = true;
    error = null;
    try {
      const createdAtoms = await Promise.all(
        slots.map((slot) =>
          fetch("/api/atoms", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              profileId,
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
        body: JSON.stringify({ profileId, title: title.trim(), atomIds }),
      });
      if (!res.ok) throw new Error(await res.text());

      const { molecule: created } = await res.json();

      // Optimistically show molecule with preview metadata we already fetched.
      const optimisticAtoms = slots.map((slot, i) =>
        create(AtomSchema, {
          id: createdAtoms[i].id,
          profileId,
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

      const optimisticMolecule = create(MoleculeSchema, {
        id: created.id,
        profileId,
        title: title.trim(),
        atoms: optimisticAtoms,
        createdAt: created.createdAt,
      });
      addPendingMolecule(optimisticMolecule);
      opts.oncreated?.(optimisticMolecule);

      pollUntilFetched(created.id, atomIds);

      await invalidateAll();
      return true;
    } catch (e) {
      error = e instanceof Error ? e.message : "Failed to post";
      return false;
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
          atomIds.map((id) => fetch(`/api/atoms/${id}`).then((r) => (r.ok ? r.json() : null)))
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

  return {
    get slots() {
      return slots;
    },
    get title() {
      return title;
    },
    set title(v: string) {
      title = v;
    },
    get submitting() {
      return submitting;
    },
    get error() {
      return error;
    },
    get canSubmit() {
      return canSubmit;
    },
    setSlotFromDraft,
    clearSlot,
    reset,
    submit,
  };
}

export type MoleculeDraftController = ReturnType<typeof createMoleculeDraft>;
