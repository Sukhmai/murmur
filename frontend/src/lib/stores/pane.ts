import { writable } from "svelte/store";
import type { Atom } from "$lib/gen/atom/v1/atom_pb.js";

export const paneAtom = writable<Atom | null>(null);

// null = chat pane closed; { conversationId: null } = conversation list; { conversationId: "uuid" } = thread
export const chatPane = writable<{ conversationId: string | null } | null>(null);
