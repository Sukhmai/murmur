<script lang="ts">
  import type { Atom } from "$lib/gen/atom/v1/atom_pb.js";

  let { atom }: { atom: Atom } = $props();

  const track = $derived(
    atom.resource?.metadata.case === "spotifyTrack"
      ? atom.resource.metadata.value
      : null
  );
</script>

<div class="card">
  <div class="thumbnail" class:loading={atom.resource && !atom.resource.fetched}>
    {#if track?.coverUrl}
      <img src={track.coverUrl} alt="{track.title} cover" />
    {/if}
  </div>

  <div class="body">
    {#if atom.text}
      <p class="text">{atom.text}</p>
    {/if}
    {#if track}
      <p class="track-meta">{track.title}<span class="sep">·</span>{track.artist}</p>
    {:else if atom.resource && !atom.resource.fetched}
      <p class="track-meta loading-text">Loading…</p>
    {/if}
  </div>
</div>

<style>
  .card {
    display: flex;
    align-items: flex-start;
    gap: 0.75rem;
    padding: 0.75rem;
    border: 1.5px solid #e5e7eb;
    border-radius: 0.875rem;
    background: #fff;
    min-width: 0;
  }

  .thumbnail {
    width: 3.5rem;
    height: 3.5rem;
    border-radius: 0.5rem;
    background: #f3f4f6;
    flex-shrink: 0;
    overflow: hidden;
  }

  .thumbnail.loading {
    animation: pulse 1.5s ease-in-out infinite;
  }

  .thumbnail img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .body {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    min-width: 0;
    flex: 1;
  }

  .text {
    font-size: 0.875rem;
    line-height: 1.4;
    color: #111827;
    margin: 0;
    word-break: break-word;
  }

  .track-meta {
    font-size: 0.75rem;
    color: #6b7280;
    margin: 0;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .sep {
    margin: 0 0.3em;
  }

  .loading-text {
    color: #d1d5db;
  }

  @keyframes pulse {
    0%, 100% { opacity: 1; }
    50%       { opacity: 0.4; }
  }
</style>
