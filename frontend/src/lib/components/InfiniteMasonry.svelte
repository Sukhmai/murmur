<script lang="ts" generics="T extends { id: string }">
  import { type Snippet } from "svelte";
  import InfiniteFeed from "$lib/components/InfiniteFeed.svelte";
  import Masonry from "$lib/components/Masonry.svelte";

  let {
    items,
    hasNextPage,
    fetchMore,
    card,
    pending,
    colWidth = "28rem",
    cols = 2,
    empty,
  }: {
    items: T[];
    hasNextPage: boolean;
    fetchMore: (last: T) => Promise<{ items: T[]; hasNextPage: boolean }>;
    card: Snippet<[T]>;
    pending?: Map<string, T>;
    colWidth?: string;
    cols?: number;
    empty?: Snippet;
  } = $props();
</script>

<InfiniteFeed {items} {hasNextPage} {fetchMore} {pending}>
  {#snippet children(display: T[])}
    <Masonry items={display} {card} {colWidth} {cols} {empty} />
  {/snippet}
</InfiniteFeed>
