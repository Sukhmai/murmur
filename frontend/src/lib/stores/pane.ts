import { writable } from "svelte/store";

// The id of the atom open in the detail pane (or null). Content is resolved
// from the per-request atoms store; this only tracks *which* atom is open.
export const paneAtomId = writable<string | null>(null);

// null = chat pane closed; { conversationId: null } = conversation list; { conversationId: "uuid" } = thread
export const chatPane = writable<{ conversationId: string | null } | null>(null);
