<script lang="ts" generics="T extends { id: string }">
  import { tick, type Snippet } from "svelte";

  let {
    items,
    card,
    colWidth = "28rem",
    empty,
  }: {
    items: T[];
    card: Snippet<[T]>;
    colWidth?: string;
    empty?: Snippet;
  } = $props();

  const COL_GAP = 12;

  let leftItems = $state<T[]>([]);
  let rightItems = $state<T[]>([]);
  let leftEls = $state<(HTMLElement | null)[]>([]);
  let rightEls = $state<(HTMLElement | null)[]>([]);

  $effect(() => {
    const current = items;

    // Seed with an alternating split so cards render immediately.
    leftItems = current.filter((_, i) => i % 2 === 0);
    rightItems = current.filter((_, i) => i % 2 === 1);

    // After the DOM settles, measure real heights and rebalance greedily.
    tick().then(() => {
      const heights = new Map<string, number>();
      leftItems.forEach((m, i) => heights.set(m.id, leftEls[i]?.offsetHeight ?? 100));
      rightItems.forEach((m, i) => heights.set(m.id, rightEls[i]?.offsetHeight ?? 100));

      const colH = [0, 0];
      const left: T[] = [];
      const right: T[] = [];

      for (const item of current) {
        const h = heights.get(item.id) ?? 100;
        if (colH[0] <= colH[1]) {
          left.push(item);
          colH[0] += h + COL_GAP;
        } else {
          right.push(item);
          colH[1] += h + COL_GAP;
        }
      }

      leftItems = left;
      rightItems = right;
    });
  });
</script>

{#if items.length > 0}
  <div class="masonry">
    <div class="col" style="width: {colWidth}">
      {#each leftItems as item, i (item.id)}
        <div bind:this={leftEls[i]}>
          {@render card(item)}
        </div>
      {/each}
    </div>
    <div class="col" style="width: {colWidth}">
      {#each rightItems as item, i (item.id)}
        <div bind:this={rightEls[i]}>
          {@render card(item)}
        </div>
      {/each}
    </div>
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
