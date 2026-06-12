<script lang="ts">
  import { goto } from "$app/navigation";
  import ProfileHeader from "$lib/components/ProfileHeader.svelte";
  import InfiniteMasonry from "$lib/components/InfiniteMasonry.svelte";
  import AtomCard from "$lib/components/AtomCard.svelte";
  import { composeContext } from "$lib/stores/compose.js";
  import { pendingAtoms } from "$lib/stores/pendingAtoms.js";
  import { paneAtom, chatPane } from "$lib/stores/pane.js";
  import type { Atom } from "$lib/gen/atom/v1/atom_pb.js";
  import type { Profile } from "$lib/gen/profile/v1/profile_pb.js";

  let {
    profile,
    atoms,
    hasNextPage,
    isActiveProfile,
    activeProfileId = null,
  }: {
    profile: Profile;
    atoms: Atom[];
    hasNextPage: boolean;
    isActiveProfile: boolean;
    activeProfileId?: string | null;
  } = $props();

  $effect(() => {
    if (isActiveProfile) {
      composeContext.set({ type: "atom", profileId: profile.id });
      return () => composeContext.set(null);
    }
  });

  function openAtomPane(atom: Atom) {
    chatPane.set(null);
    paneAtom.set(atom);
    goto(`?p=${atom.id}&pt=atom`, { noScroll: true });
  }

  async function fetchMore(last: Atom) {
    const qs = new URLSearchParams({
      profileId: profile.id,
      cursorTime: last.createdAt,
      cursorId: last.id,
    });
    const res = await fetch(`/api/atoms?${qs}`);
    if (!res.ok) throw new Error("Failed to load more atoms");
    const data = await res.json();
    return { items: data.atoms as Atom[], hasNextPage: data.hasNextPage as boolean };
  }
</script>

<main>
  <ProfileHeader {profile} {isActiveProfile} {activeProfileId} />

  <InfiniteMasonry
    items={atoms}
    {hasNextPage}
    {fetchMore}
    pending={$pendingAtoms}
    colWidth="24rem"
    card={atomCard}
    empty={emptyState}
  />
</main>

{#snippet atomCard(atom: Atom)}
  <AtomCard
    {atom}
    layout={(atom.layout || "compact") as "compact" | "stacked" | "landscape"}
    onopen={() => openAtomPane(atom)}
  />
{/snippet}

{#snippet emptyState()}
  <p class="empty">No posts yet.</p>
{/snippet}

<style>
  main {
    max-width: 52rem;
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
