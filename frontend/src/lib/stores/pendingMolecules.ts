import { writable } from "svelte/store";
import type { Molecule } from "$lib/gen/molecule/v1/molecule_pb.js";

export const pendingMolecules = writable<Map<string, Molecule>>(new Map());

export function addPendingMolecule(molecule: Molecule) {
  pendingMolecules.update((m) => new Map(m).set(molecule.id, molecule));
}

export function removePendingMolecule(id: string) {
  pendingMolecules.update((m) => {
    const next = new Map(m);
    next.delete(id);
    return next;
  });
}
