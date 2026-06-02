<script lang="ts">
  import { invalidateAll } from "$app/navigation";
  import { create } from "@bufbuild/protobuf";
  import { composeContext } from "$lib/stores/compose.js";
  import { addPendingAtom, removePendingAtom, updatePendingAtom } from "$lib/stores/pendingAtoms.js";
  import AtomCard from "$lib/components/AtomCard.svelte";
  import { AtomSchema, ResourceSchema } from "$lib/gen/atom/v1/atom_pb.js";
  import { SpotifyTrackMetadataSchema } from "$lib/gen/resource/v1/resource_pb.js";

  let open = $state(false);
  let rawInput = $state("");
  let textInput = $state("");
  let urlInput = $state("");
  let selectedLayout = $state<"compact" | "stacked" | "landscape">("compact");
  let previewCoverUrl = $state("");
  let previewTitle = $state("");
  let previewArtist = $state("");
  let previewLoading = $state(false);
  let submitting = $state(false);
  let error = $state<string | null>(null);

  const hasPreview = $derived(!!previewCoverUrl || !!previewTitle);
  const inPreviewMode = $derived(!!urlInput);
  const canSubmit = $derived(
    !submitting && (urlInput.trim() !== "" || textInput.trim() !== "")
  );

  const previewAtom = $derived(
    create(AtomSchema, {
      id: "preview",
      profileId: $composeContext?.profileId ?? "",
      text: textInput,
      resource: inPreviewMode
        ? create(ResourceSchema, {
            id: "preview",
            url: urlInput,
            source: "spotify",
            fetched: hasPreview,
            metadata: hasPreview
              ? {
                  case: "spotifyTrack" as const,
                  value: create(SpotifyTrackMetadataSchema, {
                    title: previewTitle,
                    artist: previewArtist,
                    coverUrl: previewCoverUrl,
                  }),
                }
              : { case: undefined },
          })
        : undefined,
    })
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

  function extractSpotifyUrl(text: string): { url: string; rest: string } | null {
    const match = text.match(/https?:\/\/open\.spotify\.com\/track\/[^\s]+/);
    if (!match) return null;
    return { url: match[0], rest: text.replace(match[0], "").trim() };
  }

  async function fetchPreview(url: string) {
    previewCoverUrl = "";
    previewTitle = "";
    previewArtist = "";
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
      // silent
    } finally {
      previewLoading = false;
    }
  }

  function onRawInput() {
    const extracted = extractSpotifyUrl(rawInput);
    if (extracted) {
      urlInput = extracted.url;
      textInput = extracted.rest;
      rawInput = "";
      fetchPreview(extracted.url);
    } else {
      textInput = rawInput;
    }
  }

  function clearUrl() {
    rawInput = textInput;
    urlInput = "";
    previewCoverUrl = "";
    previewTitle = "";
    previewArtist = "";
  }

  function close() {
    open = false;
    rawInput = "";
    textInput = "";
    urlInput = "";
    previewCoverUrl = "";
    previewTitle = "";
    previewArtist = "";
    selectedLayout = "compact";
    error = null;
  }

  async function submit() {
    const ctx = $composeContext;
    if (!ctx) return;

    // Capture reactive values before any state mutation that could trigger re-renders.
    const layout = selectedLayout;
    const url = urlInput.trim();
    const text = textInput.trim();

    submitting = true;
    error = null;
    try {
      if (ctx.type === "atom") {
        const res = await fetch("/api/atoms", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            profileId: ctx.profileId,
            url,
            text,
            layout,
          }),
        });
        if (!res.ok) throw new Error(await res.text());

        const { atom: created } = await res.json();

        // Optimistically show the atom with oembed metadata we already fetched.
        const optimistic = create(AtomSchema, {
          id: created.id,
          profileId: created.profileId,
          text: textInput,
          layout,
          resource: urlInput
            ? create(ResourceSchema, {
                id: created.resource?.id ?? "",
                url: urlInput,
                source: "spotify",
                fetched: true,
                metadata: previewTitle
                  ? {
                      case: "spotifyTrack" as const,
                      value: create(SpotifyTrackMetadataSchema, {
                        title: previewTitle,
                        artist: previewArtist,
                        coverUrl: previewCoverUrl,
                      }),
                    }
                  : { case: undefined },
              })
            : undefined,
        });
        addPendingAtom(optimistic);
        pollUntilFetched(created.id);
      }
      await invalidateAll();
      close();
    } catch (e) {
      error = e instanceof Error ? e.message : "Failed to post";
    } finally {
      submitting = false;
    }
  }

  function pollUntilFetched(atomId: string) {
    let attempts = 0;
    const MAX = 15;

    const interval = setInterval(async () => {
      attempts++;
      try {
        const res = await fetch(`/api/atoms/${atomId}`);
        if (!res.ok) return;
        const { atom } = await res.json();
        if (atom.resource?.fetched) {
          clearInterval(interval);
          updatePendingAtom(atom);
          await invalidateAll();
          removePendingAtom(atomId);
        }
      } catch {
        // silent — keep polling
      }
      if (attempts >= MAX) {
        clearInterval(interval);
        removePendingAtom(atomId);
      }
    }, 2000);
  }
</script>

{#if $composeContext}
  <div class="fab-wrap">
    <button class="fab" onclick={() => (open = true)} aria-label="Compose">
      <svg viewBox="0 0 20 20" fill="currentColor" width="22" height="22">
        <path d="M10 3a1 1 0 0 1 1 1v5h5a1 1 0 1 1 0 2h-5v5a1 1 0 1 1-2 0v-5H4a1 1 0 1 1 0-2h5V4a1 1 0 0 1 1-1z"/>
      </svg>
    </button>
  </div>
{/if}

{#if open}
  <div
    class="backdrop"
    role="button"
    tabindex="-1"
    aria-label="Close"
    onclick={close}
    onkeydown={(e) => e.key === "Escape" && close()}
  ></div>

  <div class="modal" role="dialog" aria-modal="true">
    {#if !inPreviewMode}
    <button class="modal-close" onclick={close} aria-label="Close">
      <svg viewBox="0 0 16 16" fill="currentColor" width="14" height="14">
        <path d="M3.72 3.72a.75.75 0 0 1 1.06 0L8 6.94l3.22-3.22a.75.75 0 1 1 1.06 1.06L9.06 8l3.22 3.22a.75.75 0 1 1-1.06 1.06L8 9.06l-3.22 3.22a.75.75 0 0 1-1.06-1.06L6.94 8 3.72 4.78a.75.75 0 0 1 0-1.06z"/>
      </svg>
    </button>
    {/if}

    <div class="modal-body">
      {#if inPreviewMode}
        <div class="preview-wrap">
          <div class="preview-card">
            <AtomCard atom={previewAtom} layout={selectedLayout} bind:bindText={textInput} />
            <button class="clear-url" onclick={clearUrl} aria-label="Remove link">
              <svg viewBox="0 0 16 16" fill="currentColor" width="12" height="12">
                <path d="M3.72 3.72a.75.75 0 0 1 1.06 0L8 6.94l3.22-3.22a.75.75 0 1 1 1.06 1.06L9.06 8l3.22 3.22a.75.75 0 1 1-1.06 1.06L8 9.06l-3.22 3.22a.75.75 0 0 1-1.06-1.06L6.94 8 3.72 4.78a.75.75 0 0 1 0-1.06z"/>
              </svg>
            </button>
          </div>

          <div class="layout-picker">
            <button
              class="layout-btn"
              class:active={selectedLayout === "compact"}
              onclick={() => (selectedLayout = "compact")}
              aria-label="Compact layout"
              title="Compact"
            >
              <svg viewBox="0 0 20 16" fill="currentColor" width="20" height="16">
                <rect x="1" y="2" width="5" height="12" rx="1"/>
                <rect x="8" y="2" width="4" height="4" rx="0.5"/>
                <rect x="8" y="7.5" width="4" height="2.5" rx="0.5"/>
                <rect x="14" y="2" width="5" height="12" rx="1"/>
              </svg>
            </button>
            <button
              class="layout-btn"
              class:active={selectedLayout === "stacked"}
              onclick={() => (selectedLayout = "stacked")}
              aria-label="Stacked layout"
              title="Stacked"
            >
              <svg viewBox="0 0 20 16" fill="currentColor" width="20" height="16">
                <rect x="1" y="1" width="5" height="7" rx="1"/>
                <rect x="8" y="1" width="5" height="3" rx="0.5"/>
                <rect x="8" y="5" width="3" height="3" rx="0.5"/>
                <rect x="1" y="10" width="18" height="5" rx="1"/>
              </svg>
            </button>
            <button
              class="layout-btn"
              class:active={selectedLayout === "landscape"}
              onclick={() => (selectedLayout = "landscape")}
              aria-label="Landscape layout"
              title="Landscape"
            >
              <svg viewBox="0 0 20 16" fill="currentColor" width="20" height="16">
                <rect x="1" y="1" width="8" height="14" rx="1"/>
                <rect x="11" y="1" width="8" height="3" rx="0.5"/>
                <rect x="11" y="6" width="8" height="2.5" rx="0.5"/>
                <rect x="11" y="10" width="8" height="5" rx="0.5"/>
              </svg>
            </button>
          </div>
        </div>
      {:else}
        <textarea
          bind:value={rawInput}
          oninput={onRawInput}
          placeholder="Type a note or paste a Spotify link…"
          rows="3"
          disabled={submitting}
          autofocus
        ></textarea>
      {/if}
    </div>

    <div class="modal-footer">
      {#if error}
        <p class="error" role="alert">{error}</p>
      {/if}
      <button class="post-btn" onclick={submit} disabled={!canSubmit}>
        {submitting ? "Posting…" : "Post"}
      </button>
    </div>
  </div>
{/if}

<style>
  .fab-wrap {
    position: fixed;
    bottom: 1.5rem;
    left: 50%;
    transform: translateX(-50%);
    z-index: 50;
  }

  .fab {
    width: 3.25rem;
    height: 3.25rem;
    border-radius: var(--radius-full);
    background: var(--color-ink);
    color: var(--color-bg);
    border: none;
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    box-shadow: 0 4px 16px rgba(0, 0, 0, 0.15);
    transition: background 0.15s, box-shadow 0.15s;
  }

  .fab:hover {
    background: var(--color-ink-hover);
    box-shadow: 0 6px 20px rgba(0, 0, 0, 0.2);
  }

  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 60;
    background: rgba(0, 0, 0, 0.35);
  }

  .modal {
    position: fixed;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    z-index: 61;
    width: min(28rem, calc(100vw - 2rem));
    background: var(--color-bg);
    border: 1.5px solid var(--color-border);
    border-radius: var(--radius-lg);
    box-shadow: 0 16px 48px rgba(0, 0, 0, 0.16);
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    padding: var(--space-4);
  }

  .modal-close {
    position: absolute;
    top: var(--space-3);
    right: var(--space-3);
    width: 1.75rem;
    height: 1.75rem;
    border-radius: var(--radius-full);
    border: 1.5px solid var(--color-border);
    background: var(--color-bg);
    color: var(--color-text-muted);
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    padding: 0;
    transition: background 0.15s;
  }

  .modal-close:hover {
    background: var(--color-surface);
  }

  .modal-body {
    margin-top: var(--space-2);
  }

  .modal-body textarea {
    width: 100%;
    padding: var(--space-2) var(--space-3);
    font-size: var(--text-base);
    font-family: inherit;
    border: 1.5px solid var(--color-border);
    border-radius: var(--radius-sm);
    background: var(--color-bg);
    color: var(--color-text);
    resize: none;
    box-sizing: border-box;
    transition: border-color 0.15s;
  }

  .modal-body textarea:focus {
    outline: none;
    border-color: var(--color-border-focus);
  }

  .preview-wrap {
    display: flex;
    align-items: flex-start;
    gap: var(--space-2);
  }

  .preview-card {
    flex: 1;
    min-width: 0;
    position: relative;
  }

  .layout-picker {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    flex-shrink: 0;
  }

  .layout-btn {
    width: 2rem;
    height: 2rem;
    border-radius: var(--radius-sm);
    border: 1.5px solid var(--color-border);
    background: var(--color-bg);
    color: var(--color-text-faint);
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    padding: 0;
    transition: background 0.15s, border-color 0.15s, color 0.15s;
  }

  .layout-btn:hover {
    background: var(--color-surface);
    color: var(--color-text-muted);
  }

  .layout-btn.active {
    border-color: var(--color-border-focus);
    color: var(--color-ink);
    background: var(--color-surface);
  }

  .clear-url {
    position: absolute;
    top: -0.5rem;
    right: -0.5rem;
    width: 1.375rem;
    height: 1.375rem;
    border-radius: var(--radius-full);
    background: #dc2626;
    color: #fff;
    border: none;
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    padding: 0;
    transition: background 0.15s;
  }

  .clear-url:hover {
    background: #b91c1c;
  }

  .modal-footer {
    display: flex;
    justify-content: flex-end;
    align-items: center;
    gap: var(--space-4);
  }

  .error {
    font-size: var(--text-sm);
    color: #dc2626;
    margin: 0;
  }

  .post-btn {
    padding: 0.4375rem 1.125rem;
    font-size: var(--text-base);
    font-weight: 500;
    background: var(--color-ink);
    color: var(--color-bg);
    border: none;
    border-radius: var(--radius-sm);
    cursor: pointer;
    transition: background 0.15s;
  }

  .post-btn:hover:not(:disabled) {
    background: var(--color-ink-hover);
  }

  .post-btn:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
</style>
