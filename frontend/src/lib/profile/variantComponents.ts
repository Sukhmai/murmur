// Client-side registry: maps a variant name to its profile-page component.
// Imports .svelte components only — never server modules.
import type { Component } from "svelte";
import ProfilePageMolecule from "$lib/components/ProfilePageMolecule.svelte";
import ProfilePageSlots from "$lib/components/ProfilePageSlots.svelte";
import ProfilePageSlotMap from "$lib/components/ProfilePageSlotMap.svelte";
import ProfilePage from "$lib/components/ProfilePage.svelte";
import type { VariantName } from "./variants.js";

export const VARIANT_COMPONENTS: Record<VariantName, Component<any>> = {
  molecule: ProfilePageMolecule,
  slots: ProfilePageSlots,
  slotmap: ProfilePageSlotMap,
  atoms: ProfilePage,
};
