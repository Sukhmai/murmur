<script lang="ts">
  import { goto } from "$app/navigation";
  import { paneAtomId, chatPane } from "$lib/stores/pane.js";
  import type { Profile } from "$lib/gen/profile/v1/profile_pb.js";

  let {
    profile,
    isActiveProfile,
    activeProfileId = null,
  }: {
    profile: Profile;
    isActiveProfile: boolean;
    activeProfileId?: string | null;
  } = $props();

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
    paneAtomId.set(null);
    goto(window.location.pathname, { noScroll: true });
    chatPane.set({ conversationId });
  }
</script>

<header>
  <div class="avatar">
    {#if profile.avatarUrl}
      <img src={profile.avatarUrl} alt={profile.username} />
    {:else}
      <span>{profile.username.slice(0, 2).toUpperCase()}</span>
    {/if}
  </div>

  <div class="profile-info">
    <p class="username">@{profile.username}</p>
    {#if !isActiveProfile && activeProfileId}
      <button class="message-btn" onclick={startChat}>Message</button>
    {/if}
  </div>

  <p class="bio">{profile.bio || ""}</p>

  <a href="/" class="home-btn" aria-label="Home">
    <svg viewBox="0 0 20 20" fill="currentColor" width="16" height="16">
      <path d="M10.707 2.293a1 1 0 0 0-1.414 0l-7 7A1 1 0 0 0 3 11h1v6a1 1 0 0 0 1 1h4v-4h2v4h4a1 1 0 0 0 1-1v-6h1a1 1 0 0 0 .707-1.707l-7-7z"/>
    </svg>
  </a>
</header>

<style>
  header {
    display: flex;
    align-items: flex-start;
    gap: var(--space-6);
    margin-bottom: 1rem;
  }

  .bio {
    flex: 1;
    font-size: var(--text-lg);
    line-height: 1.4;
    color: var(--color-ink);
    margin: 0;
    padding-top: var(--space-1);
  }

  .avatar {
    width: 5rem;
    height: 5rem;
    border-radius: var(--radius-sm);
    background: var(--color-card);
    border: 2px solid var(--color-ink);
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: var(--text-xl);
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

  .profile-info {
    padding-top: var(--space-1);
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }

  .username {
    font-size: var(--text-xs);
    font-weight: 700;
    color: var(--color-text-muted);
    margin: 0;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }

  .message-btn {
    margin-top: var(--space-3);
    padding: 0.375rem 1rem;
    font-size: var(--text-sm);
    font-weight: 600;
    background: var(--color-ink);
    color: var(--color-bg);
    border: 1.5px solid var(--color-ink);
    border-radius: var(--radius-sm);
    cursor: pointer;
    font-family: inherit;
    transition: opacity 0.15s;
  }

  .message-btn:hover {
    opacity: 0.8;
  }

  .home-btn {
    flex-shrink: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 3.25rem;
    height: 3.25rem;
    border: 2px solid var(--color-ink);
    border-radius: var(--radius-sm);
    background: var(--color-card);
    color: var(--color-ink);
    text-decoration: none;
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
    transition: background 0.15s, box-shadow 0.15s;
  }

  .home-btn:hover {
    background: var(--color-surface-warm);
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.12);
  }
</style>
