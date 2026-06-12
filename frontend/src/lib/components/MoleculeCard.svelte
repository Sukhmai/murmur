<script lang="ts">
  import type { Snippet } from "svelte";
  import AtomCard from "$lib/components/AtomCard.svelte";
  import { paneAtom, chatPane } from "$lib/stores/pane.js";
  import { goto } from "$app/navigation";
  import type { Molecule } from "$lib/gen/molecule/v1/molecule_pb.js";
  import type { Atom } from "$lib/gen/atom/v1/atom_pb.js";

  let {
    molecule,
    bindTitle = $bindable<string | undefined>(undefined),
    columns = 2,
    children,
  }: {
    molecule?: Molecule;
    bindTitle?: string;
    columns?: number;
    children?: Snippet;
  } = $props();

  const atomCount = $derived(molecule?.atoms.length ?? 0);

  function openAtom(atom: Atom) {
    chatPane.set(null);
    paneAtom.set(atom);
    goto(`?p=${atom.id}&pt=atom`, { noScroll: true });
  }
</script>

<article class="molecule">
  <header class="mol-header">
    {#if bindTitle !== undefined}
      <input
        class="title-edit"
        type="text"
        placeholder="banger title goes here"
        bind:value={bindTitle}
      />
    {:else}
      <h2 class="title">{molecule?.title ?? ""}</h2>
    {/if}
  </header>

  {#if children}
    <div class="grid" style="grid-template-columns: repeat({columns}, 1fr)">
      {@render children()}
    </div>
  {:else if molecule && atomCount > 0}
    <div class="grid" style="grid-template-columns: repeat({columns}, 1fr)">
      {#each molecule.atoms as atom (atom.id)}
        <AtomCard
          {atom}
          layout="tile"
          onopen={() => openAtom(atom)}
        />
      {/each}
    </div>
  {/if}
</article>

<style>
  .molecule {
    border: 1.5px solid var(--color-border);
    border-radius: var(--radius-md);
    overflow: hidden;
    background: var(--color-card);
    width: 100%;
  }

  .mol-header {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--space-1);
    padding: 1rem;
    text-align: center;
  }

  .title {
    font-size: var(--text-xl);
    font-weight: 700;
    color: var(--color-text);
    margin: 0;
    line-height: 1.2;
  }

  .title-edit {
    font-size: var(--text-xl);
    font-weight: 700;
    font-family: inherit;
    color: var(--color-text);
    background: transparent;
    border: none;
    outline: none;
    width: 100%;
    text-align: center;
    padding: 0;
    line-height: 1.2;
  }

  .title-edit::placeholder {
    color: var(--color-text-faint);
    font-weight: 400;
  }

  .grid {
    display: grid;
    gap: 1px;
    background: var(--color-border);
    border-top: 1px solid var(--color-border);
  }

</style>
