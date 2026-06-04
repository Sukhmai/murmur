<script lang="ts">
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import { chatPane, paneAtom } from "$lib/stores/pane.js";

  let { activeProfileId }: { activeProfileId: string | null } = $props();

  function open() {
    if (!activeProfileId) return;
    // Clear atom pane
    paneAtom.set(null);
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
    bottom: 1.5rem;
    right: 1.5rem;
    z-index: 50;
  }

  .bubble {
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

  .bubble:hover:not(:disabled) {
    background: var(--color-ink-hover);
    box-shadow: 0 6px 20px rgba(0, 0, 0, 0.2);
  }

  .bubble:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }
</style>
