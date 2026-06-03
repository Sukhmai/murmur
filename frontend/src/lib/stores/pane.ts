import { writable } from "svelte/store";
import type { Atom } from "$lib/gen/atom/v1/atom_pb.js";

export const paneAtom = writable<Atom | null>(null);
