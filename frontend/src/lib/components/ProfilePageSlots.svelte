<script lang="ts">
  import ProfileHeader from "$lib/components/ProfileHeader.svelte";
  import MoleculeDraft from "$lib/components/MoleculeDraft.svelte";
  import InfiniteMasonry from "$lib/components/InfiniteMasonry.svelte";
  import MoleculeCard from "$lib/components/MoleculeCard.svelte";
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

  // Creation is in-page via MoleculeDraft — this variant intentionally does NOT
  // register composeContext, so the global FAB stays hidden (no duplicate path).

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

  {#if isActiveProfile}
    <MoleculeDraft profileId={profile.id} />
  {/if}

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
