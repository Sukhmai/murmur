<script lang="ts">
  import ProfileHeader from "$lib/components/ProfileHeader.svelte";
  import InfiniteMasonry from "$lib/components/InfiniteMasonry.svelte";
  import MoleculeCard from "$lib/components/MoleculeCard.svelte";
  import { composeContext } from "$lib/stores/compose.js";
  import { pendingMolecules } from "$lib/stores/pendingMolecules.js";
  import type { Molecule } from "$lib/gen/molecule/v1/molecule_pb.js";
  import type { Profile } from "$lib/gen/profile/v1/profile_pb.js";

  let {
    profile,
    molecules,
    hasNextPage,
    isActiveProfile,
    activeProfileId = null,
  }: {
    profile: Profile;
    molecules: Molecule[];
    hasNextPage: boolean;
    isActiveProfile: boolean;
    activeProfileId?: string | null;
  } = $props();

  $effect(() => {
    if (isActiveProfile) {
      composeContext.set({ type: "molecule", profileId: profile.id });
      return () => composeContext.set(null);
    }
  });

  async function fetchMore(last: Molecule) {
    const qs = new URLSearchParams({
      profileId: profile.id,
      cursorTime: last.createdAt,
      cursorId: last.id,
    });
    const res = await fetch(`/api/molecules?${qs}`);
    if (!res.ok) throw new Error("Failed to load more molecules");
    const data = await res.json();
    return { items: data.molecules as Molecule[], hasNextPage: data.hasNextPage as boolean };
  }
</script>

<main>
  <ProfileHeader {profile} {isActiveProfile} {activeProfileId} />

  <InfiniteMasonry
    items={molecules}
    {hasNextPage}
    {fetchMore}
    pending={$pendingMolecules}
    colWidth="28rem"
    card={moleculeCard}
    empty={emptyState}
  />
</main>

{#snippet moleculeCard(molecule: Molecule)}
  <MoleculeCard {molecule} />
{/snippet}

{#snippet emptyState()}
  <p class="empty">No collections yet.</p>
{/snippet}

<style>
  main {
    max-width: 62rem;
    margin: 0 auto;
    padding: var(--space-8) var(--space-6) 4rem;
  }

  .empty {
    text-align: center;
    color: var(--color-text-faint);
    font-size: var(--text-base);
    margin-top: 3rem;
  }
</style>
