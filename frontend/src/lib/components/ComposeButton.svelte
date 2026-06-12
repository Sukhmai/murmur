<script lang="ts">
  import { tick } from "svelte";
  import { invalidateAll } from "$app/navigation";
  import { create } from "@bufbuild/protobuf";
  import { composeContext } from "$lib/stores/compose.js";
  import { addPendingAtom, removePendingAtom, updatePendingAtom } from "$lib/stores/pendingAtoms.js";
  import AtomCard from "$lib/components/AtomCard.svelte";
  import AtomFullView from "$lib/components/AtomFullView.svelte";
  import { AtomSchema, ResourceSchema } from "$lib/gen/atom/v1/atom_pb.js";
  import {
    extractResourceUrl,
    fetchPreview,
    buildPreviewMetadata,
    type ResourceSource,
    type NormalizedPreview,
  } from "$lib/resources/preview.js";
  import { SUPPORTED_LAYOUTS, type AtomLayout } from "$lib/resources/atom.js";
  import CloseButton from "$lib/components/CloseButton.svelte";
  import ComposeMolecule from "$lib/components/ComposeMolecule.svelte";

  let open = $state(false);
  let rawInput = $state("");
  let textInput = $state("");
  let urlInput = $state("");
  let selectedLayout = $state<AtomLayout>("compact");
  let previewSource = $state<ResourceSource | null>(null);
  let preview = $state<NormalizedPreview | null>(null);
  let previewLoading = $state(false);
  let submitting = $state(false);
  let error = $state<string | null>(null);

  const hasPreview = $derived(!!preview);
  const inPreviewMode = $derived(!!urlInput);
  const allowedLayouts = $derived<AtomLayout[]>(
    previewSource ? SUPPORTED_LAYOUTS[previewSource] : ["compact", "stacked", "landscape"]
  );

  // Reset layout if the pasted source doesn't support the current selection.
  $effect(() => {
    if (!allowedLayouts.includes(selectedLayout)) selectedLayout = "compact";
  });
  const canSubmit = $derived(
    !submitting && (urlInput.trim() !== "" || textInput.trim() !== "")
  );

  // Matches the -webkit-line-clamp values in AtomCard.svelte
  const CLAMP_LINES: Record<"compact" | "stacked" | "landscape", number> = {
    compact: 6,
    landscape: 4,
    stacked: 8,
  };
  const TEXT_CLAMP = 10;

  // Conservative estimate — erring early is better than showing the preview too late
  function estimateLines(text: string): number {
    return text.split("\n").reduce(
      (n, line) => n + Math.max(1, Math.ceil(line.length / 44)),
      0
    );
  }

  const showFullPreview = $derived(
    inPreviewMode
      ? estimateLines(textInput) > CLAMP_LINES[selectedLayout]
      : estimateLines(textInput) > TEXT_CLAMP
  );

  let previewCardEl = $state<HTMLDivElement | undefined>();
  let rawTextareaEl = $state<HTMLTextAreaElement | undefined>();

  function resizeRawTextarea() {
    if (!rawTextareaEl) return;
    rawTextareaEl.style.height = "auto";
    rawTextareaEl.style.height = rawTextareaEl.scrollHeight + "px";
  }

  $effect(() => {
    if (!showFullPreview) {
      if (inPreviewMode) {
        tick().then(() => previewCardEl?.querySelector("textarea")?.focus());
      } else {
        rawInput = textInput;
        tick().then(() => { rawTextareaEl?.focus(); resizeRawTextarea(); });
      }
    }
  });

  const previewAtom = $derived(
    create(AtomSchema, {
      id: "preview",
      profileId: $composeContext?.profileId ?? "",
      text: textInput,
      resource: inPreviewMode
        ? create(ResourceSchema, {
            id: "preview",
            url: urlInput,
            source: previewSource ?? "",
            fetched: hasPreview,
            metadata: preview ? buildPreviewMetadata(preview) : { case: undefined },
          })
        : undefined,
    })
  );

  async function loadPreview(url: string, source: ResourceSource) {
    preview = null;
    previewLoading = true;
    preview = await fetchPreview(url, source);
    previewLoading = false;
  }

  function onRawInput() {
    const extracted = extractResourceUrl(rawInput);
    if (extracted) {
      urlInput = extracted.url;
      textInput = extracted.rest;
      previewSource = extracted.source;
      rawInput = "";
      loadPreview(extracted.url, extracted.source);
    } else {
      textInput = rawInput;
      resizeRawTextarea();
    }
  }

  function clearUrl() {
    rawInput = textInput;
    urlInput = "";
    previewSource = null;
    preview = null;
  }

  function close() {
    open = false;
    rawInput = "";
    textInput = "";
    urlInput = "";
    previewSource = null;
    preview = null;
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
                source: previewSource ?? "",
                fetched: true,
                metadata: preview ? buildPreviewMetadata(preview) : { case: undefined },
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

{#if open && $composeContext?.type === "molecule"}
  <div
    class="backdrop"
    role="button"
    tabindex="-1"
    aria-label="Close"
    onclick={() => (open = false)}
    onkeydown={(e) => e.key === "Escape" && (open = false)}
  ></div>
  <ComposeMolecule onclose={() => (open = false)} />
{/if}

{#if open && $composeContext?.type === "atom"}
  <div
    class="backdrop"
    role="button"
    tabindex="-1"
    aria-label="Close"
    onclick={close}
    onkeydown={(e) => e.key === "Escape" && close()}
  ></div>

  <div class="compose-shell">
  {#if !inPreviewMode}
    <CloseButton onclick={close} style="position:absolute; top:calc(-1 * var(--space-4)); right:calc(-1 * var(--space-4)); z-index:62;" />
  {/if}
  <div class="modal" role="dialog" aria-modal="true">
    <div class="modal-body">
      {#if inPreviewMode}
        <div class="preview-wrap">
          <div class="preview-card" bind:this={previewCardEl}>
            {#if showFullPreview}
              <AtomCard atom={previewAtom} layout={selectedLayout} />
            {:else}
              <AtomCard atom={previewAtom} layout={selectedLayout} bind:bindText={textInput} />
            {/if}
            <button class="clear-url" onclick={clearUrl} aria-label="Remove link">
              <svg viewBox="0 0 16 16" fill="currentColor" width="12" height="12">
                <path d="M3.72 3.72a.75.75 0 0 1 1.06 0L8 6.94l3.22-3.22a.75.75 0 1 1 1.06 1.06L9.06 8l3.22 3.22a.75.75 0 1 1-1.06 1.06L8 9.06l-3.22 3.22a.75.75 0 0 1-1.06-1.06L6.94 8 3.72 4.78a.75.75 0 0 1 0-1.06z"/>
              </svg>
            </button>
          </div>
        </div>
      {:else if showFullPreview}
        <AtomCard atom={previewAtom} layout="compact" />
      {:else}
        <textarea
          bind:this={rawTextareaEl}
          bind:value={rawInput}
          oninput={onRawInput}
          placeholder="Type a note or paste a link…"
          rows="3"
          disabled={submitting}
        ></textarea>
      {/if}
    </div>

    <div class="modal-footer">
      {#if inPreviewMode}
        <div class="layout-picker">
          {#if allowedLayouts.includes("compact")}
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
          {/if}
          {#if allowedLayouts.includes("stacked")}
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
          {/if}
          {#if allowedLayouts.includes("landscape")}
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
          {/if}
        </div>
      {/if}
      {#if error}
        <p class="error" role="alert">{error}</p>
      {/if}
      <button class="post-btn" onclick={submit} disabled={!canSubmit}>
        {submitting ? "Posting…" : "Post"}
      </button>
    </div>
  </div>

  {#if showFullPreview}
    <div class="full-panel" role="dialog" aria-modal="true">
      <p class="full-panel-label">Full view</p>
      <AtomFullView atom={previewAtom} bind:bindText={textInput} />
    </div>
  {/if}

  </div><!-- compose-shell -->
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
    width: min(26rem, calc(100vw - 2rem));
    background: var(--color-bg);
    border: 1.5px solid var(--color-border);
    border-radius: var(--radius-lg);
    box-shadow: 0 16px 48px rgba(0, 0, 0, 0.16);
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    padding: var(--space-4);
  }

  .modal-body textarea {
    width: 24rem;
    max-width: 100%;
    padding: var(--space-3);
    font-size: var(--text-base);
    font-family: inherit;
    border: 1.5px solid var(--color-border);
    border-radius: var(--radius-md);
    background: var(--color-card);
    color: var(--color-text);
    resize: none;
    overflow: hidden;
    box-sizing: border-box;
    transition: border-color 0.15s;
  }

  .modal-body textarea:focus {
    outline: none;
    border-color: var(--color-border-focus);
  }

  .preview-wrap {
    display: flex;
  }

  .preview-card {
    position: relative;
  }

  .layout-picker {
    display: flex;
    flex-direction: row;
    gap: var(--space-1);
    margin-right: auto;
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

  /* ── Two-panel compose shell ── */
  .compose-shell {
    position: fixed;
    top: 33%;
    left: 50%;
    transform: translate(-50%, -50%);
    z-index: 61;
    display: flex;
    align-items: flex-start;
    gap: var(--space-3);
    max-width: calc(100vw - 2rem);
  }

  /* Override modal's own fixed positioning — shell owns the position now */
  .compose-shell .modal {
    position: static;
    top: unset;
    left: unset;
    transform: none;
    flex-shrink: 0;
  }

  .full-panel {
    width: min(28.625rem, calc(100vw - 35rem));
    max-height: 85vh;
    overflow-y: auto;
    background: var(--color-bg);
    border: 1.5px solid var(--color-border);
    border-radius: var(--radius-lg);
    box-shadow: 0 16px 48px rgba(0, 0, 0, 0.16);
    padding: var(--space-4);
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }

  .full-panel-label {
    font-size: var(--text-xs);
    color: var(--color-text-faint);
    margin: 0;
    text-transform: uppercase;
    letter-spacing: 0.05em;
  }

</style>
