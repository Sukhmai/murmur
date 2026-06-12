<script lang="ts" generics="T extends { id: string }">
  import { type Snippet } from "svelte";

  let {
    items,
    hasNextPage: hasNextPageProp,
    fetchMore,
    pending,
    children,
  }: {
    items: T[];
    hasNextPage: boolean;
    fetchMore: (last: T) => Promise<{ items: T[]; hasNextPage: boolean }>;
    pending?: Map<string, T>;
    children: Snippet<[T[]]>;
  } = $props();

  let appended = $state<T[]>([]);
  // Raw server + appended items, in order. Cursor pagination reads the raw last item.
  const rawItems = $derived([...items, ...appended]);
  // Seed from the prop; the navigation-reset effect below re-syncs it.
  // svelte-ignore state_referenced_locally
  let hasNextPage = $state(hasNextPageProp);
  let loadingMore = $state(false);

  // Reset local state on navigation (when the items prop identity changes).
  $effect(() => {
    void items;
    appended = [];
    hasNextPage = hasNextPageProp;
  });

  // Overlay optimistic items (pending atoms/molecules) by id across both server
  // and paginated-in items. `pending` is a prop so its new-Map identity on each
  // store update reactively re-runs this derived.
  const display = $derived(
    pending ? rawItems.map((item) => pending.get(item.id) ?? item) : rawItems
  );

  async function loadMore() {
    if (!hasNextPage || loadingMore || rawItems.length === 0) return;
    const last = rawItems[rawItems.length - 1];
    loadingMore = true;
    try {
      const data = await fetchMore(last);
      hasNextPage = data.hasNextPage;
      appended = [...appended, ...data.items];
    } catch {
      // Leave hasNextPage untouched so the next sentinel intersection retries.
    } finally {
      loadingMore = false;
    }
  }

  let sentinelEl = $state<HTMLDivElement | undefined>();

  $effect(() => {
    const el = sentinelEl;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => { if (entry.isIntersecting) loadMore(); },
      { rootMargin: "200px" }
    );
    observer.observe(el);
    return () => observer.disconnect();
  });
</script>

{@render children(display)}

<div bind:this={sentinelEl} class="sentinel"></div>
{#if loadingMore}
  <p class="loading-more">Loading…</p>
{/if}

<style>
  .sentinel {
    height: 1px;
  }

  .loading-more {
    text-align: center;
    color: var(--color-text-faint);
    font-size: var(--text-sm);
    padding: var(--space-4) 0;
    margin: 0;
  }
</style>
