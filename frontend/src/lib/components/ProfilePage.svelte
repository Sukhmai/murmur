<script lang="ts">
  import { tick, untrack } from "svelte";
  import { goto } from "$app/navigation";
  import AtomCard from "$lib/components/AtomCard.svelte";
  import { composeContext } from "$lib/stores/compose.js";
  import { pendingAtoms } from "$lib/stores/pendingAtoms.js";
  import { paneAtom, chatPane } from "$lib/stores/pane.js";
  import type { Atom } from "$lib/gen/atom/v1/atom_pb.js";
  import type { Profile } from "$lib/gen/profile/v1/profile_pb.js";

  function openAtomPane(atom: Atom) {
    chatPane.set(null);
    paneAtom.set(atom);
    goto(`?p=${atom.id}&pt=atom`, { noScroll: true });
  }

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
    atoms: serverAtoms,
    hasNextPage: serverHasNextPage,
    isActiveProfile,
    activeProfileId = null,
  }: {
    profile: Profile;
    atoms: Atom[];
    hasNextPage: boolean;
    isOwner: boolean;
    isActiveProfile: boolean;
    activeProfileId?: string | null;
  } = $props();

  // untrack: intentionally one-time snapshot; $effect below handles navigation updates.
  let atoms = $state<Atom[]>(untrack(() => serverAtoms));
  let hasNextPage = $state(untrack(() => serverHasNextPage));
  let loadingMore = $state(false);

  $effect(() => {
    atoms = serverAtoms;
    hasNextPage = serverHasNextPage;
  });

  // Overlay pending atoms (optimistic + being polled) over server atoms.
  const displayAtoms = $derived(
    atoms.map((a) => $pendingAtoms.get(a.id) ?? a)
  );

  $effect(() => {
    if (isActiveProfile) {
      composeContext.set({ type: "atom", profileId: profile.id });
      return () => composeContext.set(null);
    }
  });

  // ── Pagination ──────────────────────────────────────────────────────────────

  async function loadMore() {
    if (!hasNextPage || loadingMore || atoms.length === 0) return;
    const last = atoms[atoms.length - 1];
    loadingMore = true;
    try {
      const qs = new URLSearchParams({
        profileId: profile.id,
        cursorTime: last.createdAt,
        cursorId: last.id,
      });
      const res = await fetch(`/api/atoms?${qs}`);
      if (res.ok) {
        const data = await res.json();
        hasNextPage = data.hasNextPage;
        atoms = [...atoms, ...data.atoms];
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
  const COL_GAP = 12; // matches var(--space-3)

  let leftAtoms = $state<Atom[]>([]);
  let rightAtoms = $state<Atom[]>([]);
  let leftEls = $state<(HTMLElement | null)[]>([]);
  let rightEls = $state<(HTMLElement | null)[]>([]);

  $effect(() => {
    const current = displayAtoms;

    // Seed with alternating split so cards render immediately
    leftAtoms = current.filter((_, i) => i % 2 === 0);
    rightAtoms = current.filter((_, i) => i % 2 === 1);

    // After the DOM settles, measure actual heights and rebalance
    tick().then(() => {
      const heights = new Map<string, number>();
      leftAtoms.forEach((a, i) => heights.set(a.id, leftEls[i]?.offsetHeight ?? 100));
      rightAtoms.forEach((a, i) => heights.set(a.id, rightEls[i]?.offsetHeight ?? 100));

      const colH = [0, 0];
      const left: Atom[] = [];
      const right: Atom[] = [];

      for (const atom of current) {
        const h = heights.get(atom.id) ?? 100;
        if (colH[0] <= colH[1]) {
          left.push(atom);
          colH[0] += h + COL_GAP;
        } else {
          right.push(atom);
          colH[1] += h + COL_GAP;
        }
      }

      leftAtoms = left;
      rightAtoms = right;
    });
  });

</script>

<main>
  <!-- Profile header -->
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

  {#if displayAtoms.length > 0}
    <div class="masonry">
      <div class="col">
        {#each leftAtoms as atom, i (atom.id)}
          <div bind:this={leftEls[i]}>
            <AtomCard {atom} layout={(atom.layout || "compact") as "compact" | "stacked" | "landscape"} onopen={() => openAtomPane(atom)} />
          </div>
        {/each}
      </div>
      <div class="col">
        {#each rightAtoms as atom, i (atom.id)}
          <div bind:this={rightEls[i]}>
            <AtomCard {atom} layout={(atom.layout || "compact") as "compact" | "stacked" | "landscape"} onopen={() => openAtomPane(atom)} />
          </div>
        {/each}
      </div>
    </div>
  {:else}
    <p class="empty">No posts yet.</p>
  {/if}

  <div bind:this={sentinelEl} class="sentinel"></div>
  {#if loadingMore}
    <p class="loading-more">Loading…</p>
  {/if}
</main>

<style>
  main {
    max-width: 52rem;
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
    font-size: var(--text-lg);
    line-height: 1.5;
    color: var(--color-text);
    margin: 0 0 var(--space-2);
    white-space: pre-wrap;
  }

  .username {
    font-size: var(--text-base);
    color: var(--color-text-muted);
    margin: 0;
  }

  .masonry {
    display: flex;
    gap: var(--space-3);
    align-items: flex-start;
  }

  .col {
    flex: none;
    width: 24rem;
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
