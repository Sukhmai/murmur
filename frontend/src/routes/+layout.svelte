<script lang="ts">
  import "../app.css";
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import favicon from "$lib/assets/favicon.svg";
  import ProfileSwitcher from "$lib/components/ProfileSwitcher.svelte";
  import ComposeButton from "$lib/components/ComposeButton.svelte";
  import AtomFullView from "$lib/components/AtomFullView.svelte";
  import { paneAtom } from "$lib/stores/pane.js";

  let { children, data } = $props();

  const showPane = $derived(!!page.url.searchParams.get("p"));

  function closePane() {
    goto(page.url.pathname, { noScroll: true });
    setTimeout(() => paneAtom.set(null), 280);
  }
</script>

<svelte:head>
  <link rel="icon" href={favicon} />
</svelte:head>

<svelte:window onkeydown={(e) => { if (e.key === "Escape" && showPane) closePane(); }} />

<div class="shell" class:split={showPane}>
  <div class="primary">
    {@render children()}
  </div>

  <div class="detail">
    <div class="detail-inner">
      {#if $paneAtom}
        <button class="close-btn" onclick={closePane} aria-label="Close pane">
          <svg viewBox="0 0 16 16" fill="currentColor" width="12" height="12">
            <path d="M3.293 3.293a1 1 0 011.414 0L8 6.586l3.293-3.293a1 1 0 111.414 1.414L9.414 8l3.293 3.293a1 1 0 01-1.414 1.414L8 9.414l-3.293 3.293a1 1 0 01-1.414-1.414L6.586 8 3.293 4.707a1 1 0 010-1.414z"/>
          </svg>
        </button>
        <AtomFullView atom={$paneAtom} />
      {/if}
    </div>
  </div>
</div>

{#if data.profiles.length > 0}
  <ProfileSwitcher profiles={data.profiles} activeProfileId={data.activeProfileId} />
{/if}

<ComposeButton />

<style>
  .shell {
    display: flex;
    min-height: 100vh;
    align-items: stretch;
  }

  .primary {
    flex: 1;
    min-width: 0;
  }

  /* Panel: transitions width from 0 so the primary pane compresses in sync */
  .detail {
    width: 0;
    overflow: hidden;
    flex-shrink: 0;
    border-left: 1px solid transparent;
    position: sticky;
    top: 0;
    height: 100vh;
    background: var(--color-bg);
    transition: width 280ms cubic-bezier(0.4, 0, 0.2, 1),
                border-color 280ms ease;
  }

  .shell.split .detail {
    width: clamp(400px, 40vw, 1024px);
    border-left-color: var(--color-border);
  }

  /* Inner wrapper: fixed width so content doesn't squish as panel opens.
     Asymmetric transitions — delay on open so content enters after panel moves;
     no delay on close so content exits immediately. */
  .detail-inner {
    min-width: clamp(400px, 40vw, 1024px);
    height: 100%;
    overflow-y: auto;
    position: relative;
    opacity: 0;
    transform: translateX(16px);
    transition: opacity 180ms ease,
                transform 280ms cubic-bezier(0.4, 0, 0.2, 1);
  }

  .shell.split .detail-inner {
    opacity: 1;
    transform: translateX(0);
    transition: opacity 200ms ease 100ms,
                transform 280ms cubic-bezier(0.4, 0, 0.2, 1);
  }

  .close-btn {
    position: absolute;
    top: var(--space-4);
    right: var(--space-4);
    width: 1.75rem;
    height: 1.75rem;
    border-radius: var(--radius-full);
    border: 1.5px solid var(--color-border);
    background: var(--color-bg);
    color: var(--color-ink);
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    transition: background 0.15s, border-color 0.15s;
    padding: 0;
    z-index: 1;
  }

  .close-btn:hover {
    background: var(--color-surface);
    border-color: var(--color-border-focus);
  }
</style>
