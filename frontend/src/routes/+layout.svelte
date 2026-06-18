<script lang="ts">
  import "../app.css";
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import { onMount } from "svelte";
  import favicon from "$lib/assets/favicon.svg";
  import ProfileSwitcher from "$lib/components/ProfileSwitcher.svelte";
  import AtomFullView from "$lib/components/AtomFullView.svelte";
  import ChatBubble from "$lib/components/ChatBubble.svelte";
  import ChatPane from "$lib/components/ChatPane.svelte";
  import { paneAtomId, chatPane } from "$lib/stores/pane.js";
  import { createAtomsStore, setAtomsContext } from "$lib/stores/atoms.svelte.js";
  import { draft, buildDraftAtom } from "$lib/compose/draft.svelte.js";
  import CloseButton from "$lib/components/CloseButton.svelte";

  let { children, data } = $props();

  // The single source of truth for atom content, scoped to this request's tree.
  const atoms = setAtomsContext(createAtomsStore());

  onMount(() => {
    if (data.initialPaneAtom) {
      atoms.upsert(data.initialPaneAtom);
      if (!$paneAtomId) paneAtomId.set(data.initialPaneAtom.id);
    }
  });

  // draft.expanded = an in-place SlotMap compose card whose note overflowed and
  // is being edited here in the pane (two-way bound to the same draft.text).
  const showPane = $derived(!!page.url.searchParams.get("p") || !!$chatPane || draft.expanded);
  const draftAtom = $derived(buildDraftAtom(draft));
  // Pane content is derived from the store, so a single upsert (edit, or the
  // worker-enrichment poll) updates the pane and the card together.
  const paneAtom = $derived($paneAtomId ? atoms.get($paneAtomId) : undefined);
  const paneAtomIsOwner = $derived(paneAtom?.profileId === data.activeProfileId);

  function closePane() {
    if (draft.expanded) {
      // Collapse back to the inline card; don't discard the in-progress draft.
      goto(page.url.pathname, { noScroll: true });
      draft.expanded = false;
    } else if ($chatPane) {
      chatPane.set(null);
    } else {
      // Keep the id set through the slide-out, then clear it — but only if the
      // user hasn't opened another atom meanwhile, or we'd slam that one shut.
      const closing = $paneAtomId;
      goto(page.url.pathname, { noScroll: true });
      setTimeout(() => paneAtomId.update((cur) => (cur === closing ? null : cur)), 280);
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
      {#if draft.expanded}
        <CloseButton onclick={closePane} style="position:absolute; top:var(--space-1); right:var(--space-1); z-index:1;" />
        <AtomFullView atom={draftAtom} bind:bindText={draft.text} oncommit={draft.oncommit ?? undefined} oncancel={draft.oncancel ?? undefined} />
      {:else if $chatPane !== null}
        <CloseButton onclick={closePane} style="position:absolute; top:var(--space-2); right:var(--space-2); z-index:1;" />
        {#if data.activeProfileId}
          <ChatPane activeProfileId={data.activeProfileId} />
        {/if}
      {:else if paneAtom}
        <CloseButton onclick={closePane} style="position:absolute; top:var(--space-1); right:var(--space-1); z-index:1;" />
        {#key $paneAtomId}
          <AtomFullView atom={paneAtom} isOwner={paneAtomIsOwner} ondelete={closePane} />
        {/key}
      {/if}
    </div>
  </div>
</div>

{#if data.profiles.length > 0}
  <ProfileSwitcher profiles={data.profiles} activeProfileId={data.activeProfileId} />
{:else if data.isLoggedIn}
  <a href="/profile/create" class="login-btn">Create profile</a>
{:else}
  <a href="/login" class="login-btn">Sign in</a>
{/if}

{#if $chatPane === null}
  <ChatBubble activeProfileId={data.activeProfileId} />
{/if}

<style>
  .login-btn {
    position: fixed;
    bottom: var(--space-6);
    left: var(--space-6);
    z-index: 50;
    display: flex;
    align-items: center;
    justify-content: center;
    height: 2.5rem;
    padding: 0 var(--space-4);
    background: var(--color-card);
    border: 2px solid var(--color-border);
    border-radius: var(--radius-sm);
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
    font-size: var(--text-xs);
    font-weight: 700;
    color: var(--color-ink);
    letter-spacing: 0.08em;
    text-transform: uppercase;
    text-decoration: none;
    transition: border-color 0.2s, box-shadow 0.2s;
  }

  .login-btn:hover {
    border-color: var(--color-ink);
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.12);
  }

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
    width: clamp(400px, 30vw, 750px);
    border-left-color: var(--color-border);
  }

  /* Inner wrapper: fixed width so content doesn't squish as panel opens.
     Asymmetric transitions — delay on open so content enters after panel moves;
     no delay on close so content exits immediately. */
  .detail-inner {
    min-width: clamp(400px, 30vw, 750px);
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
