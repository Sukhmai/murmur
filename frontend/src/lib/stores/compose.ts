import { writable } from "svelte/store";

export type ComposeContext =
  | { type: "atom"; profileId: string }
  | { type: "molecule"; profileId: string };

export const composeContext = writable<ComposeContext | null>(null);
