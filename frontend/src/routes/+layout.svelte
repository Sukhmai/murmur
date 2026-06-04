<script lang="ts">
  import "../app.css";
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import favicon from "$lib/assets/favicon.svg";
  import ProfileSwitcher from "$lib/components/ProfileSwitcher.svelte";
  import ComposeButton from "$lib/components/ComposeButton.svelte";
  import AtomFullView from "$lib/components/AtomFullView.svelte";
  import ChatBubble from "$lib/components/ChatBubble.svelte";
  import ChatPane from "$lib/components/ChatPane.svelte";
  import { paneAtom, chatPane } from "$lib/stores/pane.js";
  import CloseButton from "$lib/components/CloseButton.svelte";

  let { children, data } = $props();

  const showPane = $derived(!!page.url.searchParams.get("p") || !!$chatPane);

  function closePane() {
    if ($chatPane) {
      chatPane.set(null);
    } else {
      goto(page.url.pathname, { noScroll: true });
      setTimeout(() => paneAtom.set(null), 280);
    }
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
      {#if $chatPane !== null}
        <CloseButton onclick={closePane} style="position:absolute; top:var(--space-2); right:var(--space-2); z-index:1;" />
        {#if data.activeProfileId}
          <ChatPane activeProfileId={data.activeProfileId} />
        {/if}
      {:else if $paneAtom}
        <CloseButton onclick={closePane} style="position:absolute; top:var(--space-1); right:var(--space-1); z-index:1;" />
        <AtomFullView atom={$paneAtom} />
      {/if}
    </div>
  </div>
</div>

{#if data.profiles.length > 0}
  <ProfileSwitcher profiles={data.profiles} activeProfileId={data.activeProfileId} />
{/if}

<ComposeButton />
{#if $chatPane === null}
  <ChatBubble activeProfileId={data.activeProfileId} />
{/if}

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

</style>
