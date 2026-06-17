<script lang="ts">
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import { chatPane, paneAtomId } from "$lib/stores/pane.js";

  let { activeProfileId }: { activeProfileId: string | null } = $props();

  function open() {
    if (!activeProfileId) return;
    // Clear atom pane
    paneAtomId.set(null);
    goto(page.url.pathname, { noScroll: true });
    chatPane.set({ conversationId: null });
  }
</script>

<div class="bubble-wrap">
  <button class="bubble" onclick={open} aria-label="Messages" disabled={!activeProfileId}>
    <svg viewBox="0 0 20 20" fill="currentColor" width="20" height="20">
      <path fill-rule="evenodd" d="M2 5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H6l-4 3V5z" clip-rule="evenodd"/>
    </svg>
  </button>
</div>

<style>
  .bubble-wrap {
    position: fixed;
    bottom: var(--space-6);
    right: var(--space-6);
    z-index: 50;
  }

  .bubble {
    width: 3.25rem;
    height: 3.25rem;
    border-radius: var(--radius-sm);
    background: var(--color-card);
    color: var(--color-ink);
    border: 2px solid var(--color-ink);
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
    transition: background 0.15s, box-shadow 0.15s;
  }

  .bubble:hover:not(:disabled) {
    background: var(--color-surface-warm);
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.12);
  }

  .bubble:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }
</style>
