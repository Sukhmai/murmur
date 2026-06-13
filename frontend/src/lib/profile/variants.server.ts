// Server-side registry: maps a variant name to its data loader + the item kind
// the variant renders. Imports server-only loaders, so this must never be pulled
// into a component or the client bundle.
import { loadProfileMolecules } from "$lib/server/molecules.js";
import { loadProfileAtoms } from "$lib/server/atoms.js";
import { loadProfileMap } from "$lib/server/map.js";
import type { VariantName } from "./variants.js";

type VariantData =
  | { kind: "molecules"; load: typeof loadProfileMolecules }
  | { kind: "atoms"; load: typeof loadProfileAtoms }
  | { kind: "map"; load: typeof loadProfileMap };

export const VARIANT_DATA: Record<VariantName, VariantData> = {
  molecule: { kind: "molecules", load: loadProfileMolecules },
  slots: { kind: "molecules", load: loadProfileMolecules },
  slotmap: { kind: "map", load: loadProfileMap },
  atoms: { kind: "atoms", load: loadProfileAtoms },
};
