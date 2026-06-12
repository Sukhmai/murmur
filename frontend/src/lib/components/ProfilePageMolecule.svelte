<script lang="ts">
  import { tick } from "svelte";
  import { goto } from "$app/navigation";
  import MoleculeCard from "$lib/components/MoleculeCard.svelte";
  import { composeContext } from "$lib/stores/compose.js";
  import { pendingMolecules } from "$lib/stores/pendingMolecules.js";
  import { paneAtom, chatPane } from "$lib/stores/pane.js";
  import type { Molecule } from "$lib/gen/molecule/v1/molecule_pb.js";
  import type { Profile } from "$lib/gen/profile/v1/profile_pb.js";

  async function startChat() {
    if (!activeProfileId) return;
    const res = await fetch("/api/chat/start", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ profileIds: [activeProfileId, profile.id] }),
    });
    if (!res.ok) return;
    const { conversationId } = await res.json();
    if (!conversationId) return;
    paneAtom.set(null);
    goto(window.location.pathname, { noScroll: true });
    chatPane.set({ conversationId });
  }

  let {
    profile,
    molecules: serverMolecules,
    hasNextPage: serverHasNextPage,
    isActiveProfile,
    activeProfileId = null,
  }: {
    profile: Profile;
    molecules: Molecule[];
    hasNextPage: boolean;
    isActiveProfile: boolean;
    activeProfileId?: string | null;
  } = $props();

  let appendedMolecules = $state<Molecule[]>([]);
  const molecules = $derived([...serverMolecules, ...appendedMolecules]);
  let hasNextPage = $state(serverHasNextPage);
  let loadingMore = $state(false);

  // Reset local state on navigation (when serverMolecules identity changes).
  $effect(() => {
    void serverMolecules;
    appendedMolecules = [];
    hasNextPage = serverHasNextPage;
  });

  // Overlay pending molecules (optimistic) over server molecules.
  const displayMolecules = $derived(
    molecules.map((m) => $pendingMolecules.get(m.id) ?? m)
  );

  $effect(() => {
    if (isActiveProfile) {
      composeContext.set({ type: "molecule", profileId: profile.id });
      return () => composeContext.set(null);
    }
  });

  async function loadMore() {
    if (!hasNextPage || loadingMore || molecules.length === 0) return;
    const last = molecules[molecules.length - 1];
    loadingMore = true;
    try {
      const qs = new URLSearchParams({
        profileId: profile.id,
        cursorTime: last.createdAt,
        cursorId: last.id,
      });
      const res = await fetch(`/api/molecules?${qs}`);
      if (res.ok) {
        const data = await res.json();
        hasNextPage = data.hasNextPage;
        appendedMolecules = [...appendedMolecules, ...data.molecules];
      }
    } finally {
      loadingMore = false;
    }
  }

  let sentinelEl = $state<HTMLDivElement | undefined>();

  $effect(() => {
    const el = sentinelEl;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => { if (entry.isIntersecting) loadMore(); },
      { rootMargin: "200px" }
    );
    observer.observe(el);
    return () => observer.disconnect();
  });

  // ── Masonry ─────────────────────────────────────────────────────────────────
  const COL_GAP = 12;

  let leftMolecules = $state<Molecule[]>([]);
  let rightMolecules = $state<Molecule[]>([]);
  let leftEls = $state<(HTMLElement | null)[]>([]);
  let rightEls = $state<(HTMLElement | null)[]>([]);

  $effect(() => {
    const current = displayMolecules;

    leftMolecules = current.filter((_, i) => i % 2 === 0);
    rightMolecules = current.filter((_, i) => i % 2 === 1);

    tick().then(() => {
      const heights = new Map<string, number>();
      leftMolecules.forEach((m, i) => heights.set(m.id, leftEls[i]?.offsetHeight ?? 100));
      rightMolecules.forEach((m, i) => heights.set(m.id, rightEls[i]?.offsetHeight ?? 100));

      const colH = [0, 0];
      const left: Molecule[] = [];
      const right: Molecule[] = [];

      for (const molecule of current) {
        const h = heights.get(molecule.id) ?? 100;
        if (colH[0] <= colH[1]) {
          left.push(molecule);
          colH[0] += h + COL_GAP;
        } else {
          right.push(molecule);
          colH[1] += h + COL_GAP;
        }
      }

      leftMolecules = left;
      rightMolecules = right;
    });
  });
</script>

<main>
  <header>
    <div class="avatar">
      {#if profile.avatarUrl}
        <img src={profile.avatarUrl} alt={profile.username} />
      {:else}
        <span>{profile.username.slice(0, 2).toUpperCase()}</span>
      {/if}
    </div>

    <div class="profile-info">
      <p class="bio">{profile.bio || ""}</p>
      <p class="username">@{profile.username}</p>
      {#if !isActiveProfile && activeProfileId}
        <button class="message-btn" onclick={startChat}>Message</button>
      {/if}
    </div>
  </header>

  {#if displayMolecules.length > 0}
    <div class="masonry">
      <div class="col">
        {#each leftMolecules as molecule, i (molecule.id)}
          <div bind:this={leftEls[i]}>
            <MoleculeCard {molecule} />
          </div>
        {/each}
      </div>
      <div class="col">
        {#each rightMolecules as molecule, i (molecule.id)}
          <div bind:this={rightEls[i]}>
            <MoleculeCard {molecule} />
          </div>
        {/each}
      </div>
    </div>
  {:else}
    <p class="empty">No collections yet.</p>
  {/if}

  <div bind:this={sentinelEl} class="sentinel"></div>
  {#if loadingMore}
    <p class="loading-more">Loading…</p>
  {/if}
</main>

<style>
  main {
    max-width: 62rem;
    margin: 0 auto;
    padding: var(--space-8) var(--space-6) 4rem;
  }

  header {
    display: flex;
    align-items: flex-start;
    gap: var(--space-6);
    margin-bottom: 2.5rem;
  }

  .avatar {
    width: 5rem;
    height: 5rem;
    border-radius: var(--radius-full);
    background: var(--color-border);
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: var(--text-xl);
    font-weight: 600;
    color: var(--color-ink-hover);
    overflow: hidden;
    flex-shrink: 0;
  }

  .avatar img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .profile-info {
    padding-top: var(--space-1);
  }

  .bio {
    font-size: var(--text-xl);
    line-height: 1.4;
    color: var(--color-text);
    margin: 0 0 var(--space-2);
    white-space: pre-wrap;
  }

  .username {
    font-size: var(--text-sm);
    color: var(--color-text-muted);
    margin: 0;
    letter-spacing: 0.01em;
  }

  .masonry {
    display: flex;
    gap: var(--space-3);
    align-items: flex-start;
  }

  .col {
    flex: none;
    width: 28rem;
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }

  .empty {
    text-align: center;
    color: var(--color-text-faint);
    font-size: var(--text-base);
    margin-top: 3rem;
  }

  .sentinel {
    height: 1px;
  }

  .loading-more {
    text-align: center;
    color: var(--color-text-faint);
    font-size: var(--text-sm);
    padding: var(--space-4) 0;
    margin: 0;
  }

  .message-btn {
    margin-top: var(--space-3);
    padding: 0.375rem 1rem;
    font-size: var(--text-sm);
    font-weight: 500;
    background: var(--color-ink);
    color: var(--color-bg);
    border: none;
    border-radius: var(--radius-sm);
    cursor: pointer;
    transition: background 0.15s;
  }

  .message-btn:hover {
    background: var(--color-ink-hover);
  }
</style>
