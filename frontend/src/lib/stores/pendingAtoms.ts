import { writable } from "svelte/store";
import type { Atom } from "$lib/gen/atom/v1/atom_pb.js";

export const pendingAtoms = writable<Map<string, Atom>>(new Map());

export function addPendingAtom(atom: Atom) {
  pendingAtoms.update((m) => new Map(m).set(atom.id, atom));
}

export function updatePendingAtom(atom: Atom) {
  pendingAtoms.update((m) => new Map(m).set(atom.id, atom));
}

export function removePendingAtom(id: string) {
  pendingAtoms.update((m) => {
    const next = new Map(m);
    next.delete(id);
    return next;
  });
}
