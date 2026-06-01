<script lang="ts">
  import { untrack } from "svelte";
  import { create } from "@bufbuild/protobuf";
  import AtomCard from "$lib/components/AtomCard.svelte";
  import { AtomSchema, ResourceSchema } from "$lib/gen/atom/v1/atom_pb.js";
  import { SpotifyTrackMetadataSchema } from "$lib/gen/resource/v1/resource_pb.js";
  import type { Atom } from "$lib/gen/atom/v1/atom_pb.js";
  import type { Profile } from "$lib/gen/profile/v1/profile_pb.js";

  let {
    profile,
    atoms: serverAtoms,
    isActiveProfile,
  }: {
    profile: Profile;
    atoms: Atom[];
    isOwner: boolean;
    isActiveProfile: boolean;
  } = $props();

  // untrack: intentionally one-time snapshot; $effect below handles navigation updates.
  let atoms = $state<Atom[]>(untrack(() => serverAtoms));

  $effect(() => {
    atoms = serverAtoms;
  });

  // ── Compose state ──────────────────────────────────────────────────────────
  let urlInput = $state("");
  let textInput = $state("");
  let previewCoverUrl = $state("");
  let previewTitle = $state("");
  let previewArtist = $state("");
  let previewLoading = $state(false);
  let submitting = $state(false);
  let composeError = $state<string | null>(null);

  const hasPreview = $derived(!!previewCoverUrl || !!previewTitle);
  const canSubmit = $derived(
    !submitting && (urlInput.trim() !== "" || textInput.trim() !== "")
  );

  function parseSpotifyTrackId(url: string): string | null {
    try {
      const u = new URL(url.trim());
      if (!u.hostname.includes("open.spotify.com")) return null;
      const parts = u.pathname.split("/").filter(Boolean);
      if (parts[0] === "track" && parts[1]) return parts[1];
    } catch {
      // invalid URL
    }
    return null;
  }

  async function fetchPreview(url: string) {
    previewCoverUrl = "";
    previewTitle = "";
    previewArtist = "";

    const trackId = parseSpotifyTrackId(url);
    if (!trackId) return;

    previewLoading = true;
    try {
      const res = await fetch(
        `https://open.spotify.com/oembed?url=${encodeURIComponent(url)}`
      );
      if (!res.ok) return;
      const body = await res.json();
      previewCoverUrl = body.thumbnail_url ?? "";
      previewTitle = body.title ?? "";
      previewArtist = body.author_name ?? "";
    } catch {
      // Silent — no preview shown
    } finally {
      previewLoading = false;
    }
  }

  function onUrlInput() {
    fetchPreview(urlInput);
  }

  async function submit() {
    const url = urlInput.trim();
    const text = textInput.trim();
    if (!url && !text) return;

    submitting = true;
    composeError = null;

    const tempId = crypto.randomUUID();
    const trackId = parseSpotifyTrackId(url);

    let optimisticResource = undefined;
    if (url && trackId) {
      optimisticResource = create(ResourceSchema, {
        id: crypto.randomUUID(),
        url,
        source: "spotify",
        fetched: hasPreview,
        metadata: hasPreview
          ? {
              case: "spotifyTrack" as const,
              value: create(SpotifyTrackMetadataSchema, {
                embedUrl: `https://open.spotify.com/embed/track/${trackId}`,
                title: previewTitle,
                artist: previewArtist,
                coverUrl: previewCoverUrl,
              }),
            }
          : { case: undefined },
      });
    }

    const optimistic = create(AtomSchema, {
      id: tempId,
      profileId: profile.id,
      text,
      resource: optimisticResource,
      createdAt: new Date().toISOString(),
    });

    atoms = [optimistic, ...atoms];
    urlInput = "";
    textInput = "";
    previewCoverUrl = "";
    previewTitle = "";
    previewArtist = "";

    try {
      const res = await fetch("/api/atoms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profileId: profile.id, url, text }),
      });
      if (!res.ok) throw new Error(await res.text());
      const { atom } = (await res.json()) as { atom: Atom };
      atoms = atoms.map((a) => (a.id === tempId ? atom : a));
    } catch (e) {
      atoms = atoms.filter((a) => a.id !== tempId);
      composeError = e instanceof Error ? e.message : "Failed to post";
    } finally {
      submitting = false;
    }
  }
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
    </div>
  </header>

  <!-- Compose (active profile only) -->
  {#if isActiveProfile}
    <section class="compose">
      <div class="compose-fields">
        <div class="url-row">
          <input
            type="url"
            bind:value={urlInput}
            oninput={onUrlInput}
            placeholder="Paste a Spotify track URL…"
            disabled={submitting}
          />
          {#if previewLoading}
            <span class="preview-spinner" aria-label="Loading preview"></span>
          {/if}
        </div>

        {#if hasPreview}
          <div class="compose-preview">
            {#if previewCoverUrl}
              <img src={previewCoverUrl} alt="{previewTitle} cover" />
            {/if}
            <div class="compose-preview-meta">
              <span class="preview-title">{previewTitle}</span>
              {#if previewArtist}
                <span class="preview-artist">{previewArtist}</span>
              {/if}
            </div>
          </div>
        {/if}

        <textarea
          bind:value={textInput}
          placeholder="Add a note…"
          rows="2"
          disabled={submitting}
        ></textarea>
      </div>

      <div class="compose-footer">
        {#if composeError}
          <p class="compose-error" role="alert">{composeError}</p>
        {/if}
        <button onclick={submit} disabled={!canSubmit}>
          {submitting ? "Posting…" : "Post"}
        </button>
      </div>
    </section>
  {/if}

  <!-- Atom grid -->
  {#if atoms.length > 0}
    <div class="grid">
      {#each atoms as atom (atom.id)}
        <AtomCard {atom} />
      {/each}
    </div>
  {:else}
    <p class="empty">No posts yet.</p>
  {/if}
</main>

<style>
  main {
    max-width: 52rem;
    margin: 0 auto;
    padding: 2rem 1.5rem 4rem;
  }

  header {
    display: flex;
    align-items: flex-start;
    gap: 1.5rem;
    margin-bottom: 2.5rem;
  }

  .avatar {
    width: 5rem;
    height: 5rem;
    border-radius: 50%;
    background: #e5e7eb;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 1.25rem;
    font-weight: 600;
    color: #374151;
    overflow: hidden;
    flex-shrink: 0;
  }

  .avatar img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .profile-info {
    padding-top: 0.25rem;
  }

  .bio {
    font-size: 1.1rem;
    line-height: 1.5;
    color: #111827;
    margin: 0 0 0.5rem;
    white-space: pre-wrap;
  }

  .username {
    font-size: 0.875rem;
    color: #6b7280;
    margin: 0;
  }

  .compose {
    background: #fff;
    border: 1.5px solid #e5e7eb;
    border-radius: 1rem;
    padding: 1rem;
    margin-bottom: 2rem;
  }

  .compose-fields {
    display: flex;
    flex-direction: column;
    gap: 0.625rem;
  }

  .url-row {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }

  .url-row input {
    flex: 1;
  }

  .preview-spinner {
    width: 1rem;
    height: 1rem;
    border: 2px solid #e5e7eb;
    border-top-color: #6b7280;
    border-radius: 50%;
    animation: spin 0.7s linear infinite;
    flex-shrink: 0;
  }

  .compose-preview {
    display: flex;
    align-items: center;
    gap: 0.625rem;
    padding: 0.5rem 0.625rem;
    background: #f9fafb;
    border-radius: 0.5rem;
    border: 1px solid #e5e7eb;
  }

  .compose-preview img {
    width: 2.5rem;
    height: 2.5rem;
    border-radius: 0.25rem;
    object-fit: cover;
    flex-shrink: 0;
  }

  .compose-preview-meta {
    display: flex;
    flex-direction: column;
    gap: 0.1rem;
    min-width: 0;
  }

  .preview-title {
    font-size: 0.8125rem;
    font-weight: 500;
    color: #111827;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .preview-artist {
    font-size: 0.75rem;
    color: #6b7280;
  }

  input[type="url"],
  textarea {
    width: 100%;
    padding: 0.5rem 0.75rem;
    font-size: 0.9375rem;
    border: 1.5px solid #e5e7eb;
    border-radius: 0.5rem;
    font-family: inherit;
    box-sizing: border-box;
    background: #fff;
    transition: border-color 0.15s;
    resize: none;
  }

  input[type="url"]:focus,
  textarea:focus {
    outline: none;
    border-color: #9ca3af;
  }

  .compose-footer {
    display: flex;
    justify-content: flex-end;
    align-items: center;
    gap: 1rem;
    margin-top: 0.625rem;
  }

  .compose-error {
    font-size: 0.8125rem;
    color: #dc2626;
    margin: 0;
  }

  button {
    padding: 0.4375rem 1.125rem;
    font-size: 0.875rem;
    font-weight: 500;
    background: #111827;
    color: #fff;
    border: none;
    border-radius: 0.5rem;
    cursor: pointer;
    transition: background 0.15s;
  }

  button:hover:not(:disabled) {
    background: #374151;
  }

  button:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }

  .grid {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 0.75rem;
  }

  .empty {
    text-align: center;
    color: #9ca3af;
    font-size: 0.9375rem;
    margin-top: 3rem;
  }

  @keyframes spin {
    to { transform: rotate(360deg); }
  }
</style>
