<script lang="ts" generics="T extends { id: string }">
  import { tick, type Snippet } from "svelte";

  let {
    items,
    card,
    colWidth = "28rem",
    cols = 2,
    empty,
  }: {
    items: T[];
    card: Snippet<[T]>;
    colWidth?: string;
    cols?: number;
    empty?: Snippet;
  } = $props();

  const COL_GAP = 12;

  let columns = $state<T[][]>([]);
  let colEls = $state<(HTMLElement | null)[][]>([]);

  $effect(() => {
    const current = items;
    const n = cols;

    // Seed with round-robin split so cards render immediately.
    const seeded: T[][] = Array.from({ length: n }, () => []);
    current.forEach((item, i) => seeded[i % n].push(item));
    columns = seeded;
    colEls = seeded.map((col) => col.map(() => null));

    tick().then(() => {
      const heights = new Map<string, number>();
      columns.forEach((col, ci) =>
        col.forEach((item, ri) => heights.set(item.id, colEls[ci]?.[ri]?.offsetHeight ?? 100))
      );

      const colH = Array<number>(n).fill(0);
      const result: T[][] = Array.from({ length: n }, () => []);

      for (const item of current) {
        const shortest = colH.indexOf(Math.min(...colH));
        result[shortest].push(item);
        colH[shortest] += (heights.get(item.id) ?? 100) + COL_GAP;
      }

      columns = result;
    });
  });
</script>

{#if items.length > 0}
  <div class="masonry">
    {#each columns as col, ci}
      <div class="col" style="width: {colWidth}">
        {#each col as item, ri (item.id)}
          <div bind:this={colEls[ci][ri]}>
            {@render card(item)}
          </div>
        {/each}
      </div>
    {/each}
  </div>
{:else if empty}
  {@render empty()}
{/if}

<style>
  .masonry {
    display: flex;
    gap: var(--space-3);
    align-items: flex-start;
  }

  .col {
    flex: none;
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }
</style>
