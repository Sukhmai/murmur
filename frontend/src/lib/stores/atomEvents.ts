import { writable } from "svelte/store";
import type { Atom } from "$lib/gen/atom/v1/atom_pb.js";

export const deletedAtomId = writable<string | null>(null);
export const updatedAtom = writable<Atom | null>(null);
