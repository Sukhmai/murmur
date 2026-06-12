<script lang="ts">
  import { composeContext } from "$lib/stores/compose.js";
  import ComposeAtom from "$lib/components/ComposeAtom.svelte";
  import ComposeMolecule from "$lib/components/ComposeMolecule.svelte";

  let open = $state(false);

  function close() {
    open = false;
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
    onclick={close}
    onkeydown={(e) => e.key === "Escape" && close()}
  ></div>
  <ComposeMolecule onclose={close} />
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
  <ComposeAtom mode="post" profileId={$composeContext.profileId} onclose={close} />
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
</style>
