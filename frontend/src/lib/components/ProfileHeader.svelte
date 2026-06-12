<script lang="ts">
  import { goto } from "$app/navigation";
  import { paneAtom, chatPane } from "$lib/stores/pane.js";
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
    paneAtom.set(null);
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
    <p class="bio">{profile.bio || ""}</p>
    <p class="username">@{profile.username}</p>
    {#if !isActiveProfile && activeProfileId}
      <button class="message-btn" onclick={startChat}>Message</button>
    {/if}
  </div>
</header>

<style>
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
