// Shared compose-draft state for in-place atom composition on the SlotMap.
//
// The editable card lives deep inside SlotMap, but its overflow "full view" is
// rendered up in +layout.svelte's side pane. Both edit the SAME draft text, so
// the draft is a module-level rune singleton: a $state object whose fields are
// mutated (never reassigned), which lets either site do bind:bindText={draft.text}.

import { create } from "@bufbuild/protobuf";
import { AtomSchema, ResourceSchema } from "$lib/gen/atom/v1/atom_pb.js";
import { buildPreviewMetadata } from "$lib/resources/preview.js";
import type { ResourceSource, NormalizedPreview } from "$lib/resources/preview.js";

// Atom card layouts; mirrors the SlotMap shape keys.
export type DraftLayout = "compact" | "stacked" | "landscape" | "tile";

export type ComposeDraft = {
  active: boolean;   // a slot is currently being composed
  expanded: boolean; // the side pane (full view) is open for this draft
  profileId: string;
  layout: DraftLayout;
  text: string;
  url: string;
  source: ResourceSource | null;
  preview: NormalizedPreview | null;
  oncommit: (() => void) | null;
  oncancel: (() => void) | null;
};

export const draft: ComposeDraft = $state({
  active: false,
  expanded: false,
  profileId: "",
  layout: "compact",
  text: "",
  url: "",
  source: null,
  preview: null,
  oncommit: null,
  oncancel: null,
});

export function openDraft(profileId: string, layout: DraftLayout) {
  draft.active = true;
  draft.expanded = false;
  draft.profileId = profileId;
  draft.layout = layout;
  draft.text = "";
  draft.url = "";
  draft.source = null;
  draft.preview = null;
}

export function resetDraft() {
  draft.active = false;
  draft.expanded = false;
  draft.profileId = "";
  draft.layout = "compact";
  draft.text = "";
  draft.url = "";
  draft.source = null;
  draft.preview = null;
  draft.oncommit = null;
  draft.oncancel = null;
}

// Optimistic preview atom for the current draft — used both by the inline card
// and the pane's full view. Mirrors the construction in SlotMap.onAtomCommit so
// the in-progress card renders identically to the committed one.
export function buildDraftAtom(d: ComposeDraft) {
  return create(AtomSchema, {
    id: "draft",
    profileId: d.profileId,
    text: d.text,
    layout: d.layout,
    resource: d.url
      ? create(ResourceSchema, {
          id: "draft",
          url: d.url,
          source: d.source ?? "",
          fetched: !!d.preview,
          metadata: d.preview ? buildPreviewMetadata(d.preview) : { case: undefined },
        })
      : undefined,
  });
}
