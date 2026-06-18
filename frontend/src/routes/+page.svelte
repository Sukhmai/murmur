<script lang="ts">
  import InfiniteMasonry from "$lib/components/InfiniteMasonry.svelte";
  import favicon from "$lib/assets/favicon.svg";

  type ProfileRow = { id: string; username: string; bio: string; avatarUrl: string; createdAt: string };

  let { data } = $props();

  const profiles = $derived(data.profiles as ProfileRow[]);
  const hasNextPage = $derived(data.hasNextPage as boolean);

  async function fetchMore(last: ProfileRow) {
    const qs = new URLSearchParams({ cursorTime: last.createdAt, cursorId: last.id });
    const res = await fetch(`/api/profiles?${qs}`);
    if (!res.ok) throw new Error("Failed to load profiles");
    const json = await res.json();
    return { items: json.profiles as ProfileRow[], hasNextPage: json.hasNextPage as boolean };
  }

  function initials(username: string) {
    return username.slice(0, 2).toUpperCase();
  }
</script>

<div class="page">
  <header class="page-header">
    <img src={favicon} alt="logo" class="page-logo" />
    <span class="page-label">Profiles</span>
  </header>

  <InfiniteMasonry items={profiles} {hasNextPage} {fetchMore} colWidth="14rem" cols={3}>
    {#snippet card(profile: ProfileRow)}
      <a href="/profile/@{profile.username}" class="profile-card">
        <div class="avatar">
          {#if profile.avatarUrl}
            <img src={profile.avatarUrl} alt={profile.username} />
          {:else}
            {initials(profile.username)}
          {/if}
        </div>
        <span class="username">@{profile.username}</span>
        {#if profile.bio}
          <p class="bio">{profile.bio}</p>
        {/if}
      </a>
    {/snippet}
    {#snippet empty()}
      <p class="empty">No profiles yet.</p>
    {/snippet}
  </InfiniteMasonry>
</div>

<style>
  .page {
    max-width: 48rem;
    margin: 0 auto;
    padding: var(--space-8) var(--space-6);
  }

  .page-header {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: var(--space-2);
    margin-bottom: var(--space-6);
    padding-bottom: var(--space-3);
    border-bottom: 2px solid var(--color-ink);
  }

  .page-logo {
    width: 1.5rem;
    height: 1.5rem;
  }

  .page-label {
    font-size: var(--text-md);
    font-weight: 700;
    color: var(--color-ink);
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }

  .profile-card {
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: left;
    gap: var(--space-2);
    padding: var(--space-3);
    background: var(--color-card);
    border: 2px solid var(--color-ink);
    border-radius: var(--radius-sm);
    text-decoration: none;
    transition: background 0.15s;
  }

  .profile-card:hover {
    background: var(--color-surface-warm);
  }

  .avatar {
    width: 4rem;
    height: 4rem;
    border-radius: var(--radius-sm);
    background: var(--color-card);
    border: 1.5px solid var(--color-ink);
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: var(--text-sm);
    font-weight: 700;
    color: var(--color-ink);
    overflow: hidden;
    flex-shrink: 0;
  }

  .avatar img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .bio {
    font-size: var(--text-sm);
    font-weight: 500;
    color: var(--color-ink);
    margin: 0;
    line-height: 1.4;
    word-break: break-word;
  }

  .username {
    font-size: var(--text-xs);
    font-weight: 700;
    color: var(--color-text-muted);
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }

  .empty {
    font-size: var(--text-sm);
    color: var(--color-text-muted);
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }
</style>
