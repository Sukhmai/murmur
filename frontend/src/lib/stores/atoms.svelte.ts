import { SvelteMap } from "svelte/reactivity";
import { getContext, setContext } from "svelte";
import type { Atom } from "$lib/gen/atom/v1/atom_pb.js";

// The single source of truth for atom *content*, keyed by atom id. Views
// (SlotMap cards, the detail pane) derive what they show from here and hold
// only their own concern (positions, which id is open) — no per-view copies.
//
// Scoped via Svelte context, not a module global: SvelteKit shares module-level
// state across requests on the server, which would leak one user's atoms into
// another's SSR. A context store lives on the per-request component tree, so it
// is structurally one-per-user.
export type AtomsStore = {
  get(id: string): Atom | undefined;
  has(id: string): boolean;
  upsert(a: Atom | undefined | null): void;
  upsertMany(list: (Atom | undefined | null)[]): void;
  remove(id: string): void;
};

export function createAtomsStore(): AtomsStore {
  const byId = new SvelteMap<string, Atom>();
  return {
    get: (id) => byId.get(id),
    has: (id) => byId.has(id),
    upsert: (a) => {
      if (a?.id) byId.set(a.id, a);
    },
    upsertMany: (list) => {
      for (const a of list) if (a?.id) byId.set(a.id, a);
    },
    remove: (id) => byId.delete(id),
  };
}

const KEY = Symbol("atoms");

export function setAtomsContext(store: AtomsStore): AtomsStore {
  return setContext(KEY, store);
}

export function getAtomsContext(): AtomsStore {
  return getContext(KEY) as AtomsStore;
}
