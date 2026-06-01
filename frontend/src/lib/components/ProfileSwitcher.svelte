<script lang="ts">
  import { invalidateAll } from "$app/navigation";
  import type { Profile } from "$lib/gen/profile/v1/profile_pb.js";

  let {
    profiles,
    activeProfileId,
  }: {
    profiles: Profile[];
    activeProfileId: string | null;
  } = $props();

  let open = $state(false);

  // Active profile always renders at the bottom; others above it
  const activeProfile = $derived(
    profiles.find((p) => p.id === activeProfileId) ?? profiles[0] ?? null
  );
  const otherProfiles = $derived(
    profiles.filter((p) => p.id !== activeProfile?.id)
  );

  function initials(username: string): string {
    return username.slice(0, 2).toUpperCase();
  }

  async function switchProfile(profileId: string) {
    await fetch("/api/profile/switch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ profileId }),
    });
    await invalidateAll();
    await new Promise((r) => setTimeout(r, 250));
    open = false;
  }
</script>

{#if open}
  <div
    class="backdrop"
    role="button"
    tabindex="-1"
    aria-label="Close profile switcher"
    onclick={() => (open = false)}
    onkeydown={(e) => e.key === "Escape" && (open = false)}
  ></div>
{/if}

<div class="switcher">
  <div class="card" class:open>

    <!-- Expands upward; hidden when collapsed -->
    <div class="expandable">
      <div class="inner">
        <div class="inner-content">
          <a href="/profile/create" class="create-btn" onclick={() => (open = false)}>
            <span>+</span>
          </a>
          <ul class="profile-list">
            {#each otherProfiles as profile (profile.id)}
              <li>
                <button class="profile-row" onclick={() => switchProfile(profile.id)}>
                  <div class="avatar">
                    {#if profile.avatarUrl}
                      <img src={profile.avatarUrl} alt={profile.username} />
                    {:else}
                      {initials(profile.username)}
                    {/if}
                  </div>
                  <span class="username">{profile.username}</span>
                </button>
              </li>
            {/each}
          </ul>
        </div>
      </div>
    </div>

    <!-- Active profile: always visible, clicking toggles open/closed -->
    {#if activeProfile}
      <button class="profile-row active-row" onclick={() => (open = !open)}>
        <div class="avatar">
          {#if activeProfile.avatarUrl}
            <img src={activeProfile.avatarUrl} alt={activeProfile.username} />
          {:else}
            {initials(activeProfile.username)}
          {/if}
        </div>
        <span class="username">{activeProfile.username}</span>
      </button>
    {/if}

  </div>
</div>

<style>
  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 49;
  }

  .switcher {
    position: fixed;
    bottom: 1.5rem;
    left: 1.5rem;
    z-index: 50;
  }

  .card {
    background: #fff;
    border: 2px solid #e5e7eb;
    border-radius: 1rem;
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
    display: flex;
    flex-direction: column;
    align-items: stretch;
    overflow: hidden;
    max-width: 3.75rem;
    transition:
      max-width 0.25s ease,
      border-color 0.2s,
      box-shadow 0.2s;
  }

  .card.open {
    max-width: 14rem;
    border-color: #d1d5db;
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.12);
  }

  /* Height animation via grid trick */
  .expandable {
    display: grid;
    grid-template-rows: 0fr;
    transition: grid-template-rows 0.25s ease;
  }

  .card.open .expandable {
    grid-template-rows: 1fr;
  }

  .inner {
    overflow: hidden;
  }

  .inner-content {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    padding: 0.75rem 0 0.25rem;
    gap: 0.25rem;
  }

  .create-btn {
    height: 2.5rem;
    margin: 0 0.625rem;
    border-radius: 0.5rem;
    border: 2px dashed #d1d5db;
    display: flex;
    align-items: center;
    justify-content: center;
    text-decoration: none;
    color: #6b7280;
    font-size: 1.5rem;
    line-height: 1;
    flex-shrink: 0;
    transition: border-color 0.15s, color 0.15s;
  }

  .create-btn:hover {
    border-color: #6b7280;
    color: #111827;
  }

  .profile-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 0.125rem;
  }

  .profile-row {
    display: flex;
    align-items: center;
    gap: 0.625rem;
    width: 100%;
    padding: 0.375rem 0.625rem;
    border: none;
    border-radius: 0.5rem;
    background: transparent;
    cursor: pointer;
    text-align: left;
    transition: background 0.1s;
    white-space: nowrap;
  }

  .profile-row:hover {
    background: #f3f4f6;
  }

  /* Always-visible active profile row at the bottom */
  .active-row {
    border-top: 1px solid transparent;
    transition: background 0.1s, border-color 0.2s;
  }

  .card.open .active-row {
    border-top-color: #f3f4f6;
  }

  .avatar {
    width: 2.5rem;
    height: 2.5rem;
    border-radius: 50%;
    background: #e5e7eb;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 0.8rem;
    font-weight: 600;
    color: #374151;
    overflow: hidden;
    flex-shrink: 0;
    transition: background 0.15s;
  }

  .profile-row:hover .avatar {
    background: #d1d5db;
  }

  .avatar img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .username {
    font-size: 0.875rem;
    font-weight: 500;
    color: #111827;
  }
</style>
