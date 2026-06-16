// Server-side registry: maps a variant name to its data loader. Imports
// server-only loaders, so this must never be pulled into a component or the
// client bundle.
import { loadProfileAtoms } from "$lib/server/atoms.js";
import { loadProfileMap } from "$lib/server/map.js";
import type { VariantName } from "./variants.js";

type VariantData =
  | { kind: "atoms"; load: typeof loadProfileAtoms }
  | { kind: "map"; load: typeof loadProfileMap };

export const VARIANT_DATA: Record<VariantName, VariantData> = {
  slotmap: { kind: "map", load: loadProfileMap },
  atoms: { kind: "atoms", load: loadProfileAtoms },
};
