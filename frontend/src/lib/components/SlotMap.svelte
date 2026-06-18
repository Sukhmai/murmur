<script lang="ts">
  import { onMount, onDestroy, untrack, tick } from "svelte";
  import { create } from "@bufbuild/protobuf";
  import { AtomSchema, ResourceSchema } from "$lib/gen/atom/v1/atom_pb.js";
  import { buildPreviewMetadata } from "$lib/resources/preview.js";
  import AtomCard from "$lib/components/AtomCard.svelte";
  import ComposeCard from "$lib/components/ComposeCard.svelte";
  import { createSlotMap, SHAPES, CELL, GAP, type Shape } from "$lib/compose/slotMap.svelte.js";
  import { draft, openDraft, resetDraft, type DraftLayout } from "$lib/compose/draft.svelte.js";
  import type { Atom } from "$lib/gen/atom/v1/atom_pb.js";
  import type { Ghost, MapItem } from "$lib/compose/slotMap.svelte.js";
  import type { Placement } from "$lib/gen/map/v1/map_pb.js";
  import { paneAtomId, chatPane } from "$lib/stores/pane.js";
  import { getAtomsContext } from "$lib/stores/atoms.svelte.js";
  import { goto } from "$app/navigation";
  import { page } from "$app/state";

  let {
    profileId,
    placements,
    editable,
  }: { profileId: string; placements: Placement[]; editable: boolean } = $props();

  const atoms = getAtomsContext();
  // Seed the store with the atoms embedded in the initial placements. Runs on
  // both server and client, so the cards render during SSR (the store is
  // request-scoped, so this is safe to do server-side).
  atoms.upsertMany(untrack(() => placements).map((p) => p.atom));

  // placements is the one-time seed for the controller's positional item state;
  // atom content is resolved from the store at render time.
  const map = createSlotMap(() => profileId, untrack(() => placements), atoms);

  let scrollEl = $state<HTMLDivElement | undefined>();
  $effect(() => {
    map.attachScroll(scrollEl ?? null);
  });

  onMount(async () => {
    if (editable) map.start();
    await tick();
    map.centerInitial();
    // On refresh the draft state is gone but the URL may still carry ?p=draft.
    // Clear it so the pane doesn't reopen against empty state.
    if (page.url.searchParams.get("p") === "draft") {
      goto(page.url.pathname, { noScroll: true, replaceState: true });
    }
  });
  onDestroy(() => map.stop());

  // ---- compose flow ----
  // The clicked slot's anchor + shape; ComposeCard renders here and edits the
  // shared `draft`. The layout is fixed to the slot's shape.
  let compose = $state<{ ar: number; ac: number; shape: Shape } | null>(null);

  function openFor(g: Ghost) {
    if (!editable || compose) return;
    const shape = map.requestPlace(g.sr, g.sc);
    if (!shape) return;
    compose = { ar: g.ar, ac: g.ac, shape };
    openDraft(profileId, shape.key);
    map.centerGhost(g);
  }

  // ComposeCard signals commit; we create the atom with the layout fixed to the
  // placed shape (reading the shared draft), then commit the placement.
  async function onAtomCommit() {
    const c = compose;
    if (!c) return;
    const layout = c.shape.key;
    try {
      const res = await fetch("/api/atoms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          profileId,
          url: draft.url.trim() || undefined,
          text: draft.text.trim() || undefined,
          layout,
        }),
      });
      if (!res.ok) throw new Error(await res.text());
      const { atom: created } = await res.json();

      const optimistic = create(AtomSchema, {
        id: created.id,
        profileId,
        text: draft.text,
        layout,
        resource: draft.url
          ? create(ResourceSchema, {
              id: created.resource?.id ?? "",
              url: draft.url,
              source: draft.source ?? "",
              fetched: !!draft.preview,
              metadata: draft.preview ? buildPreviewMetadata(draft.preview) : { case: undefined },
            })
          : undefined,
      });
      atoms.upsert(optimistic);
      const placed = await map.commitPlace({ refId: created.id });
      // The worker enriches resources asynchronously; poll until it lands.
      if (placed && created.resource) pollAtom(created.id);
      else if (!placed) atoms.remove(created.id);
    } catch {
      map.cancelPlace();
    } finally {
      compose = null;
      resetDraft();
    }
  }

  // Poll a just-posted atom until the worker has fetched its resource, swapping
  // the optimistic card for the enriched one each time. Capped so a resource the
  // worker never resolves doesn't poll forever.
  async function pollAtom(id: string) {
    const INTERVAL = 1500;
    const MAX_ATTEMPTS = 20;
    for (let i = 0; i < MAX_ATTEMPTS; i++) {
      await new Promise((r) => setTimeout(r, INTERVAL));
      try {
        const res = await fetch(`/api/atoms/${id}`);
        if (!res.ok) continue;
        const { atom } = await res.json();
        // Upsert into the shared store; the card and (if open) the pane both
        // derive their content from it, so this one write updates both.
        atoms.upsert(atom);
        if (!atom.resource || atom.resource.fetched) return;
      } catch {
        // transient; keep polling until the cap
      }
    }
  }

  function onAtomCancel() {
    map.cancelPlace();
    compose = null;
    resetDraft();
  }

  function openAtom(atom: Atom, item: MapItem) {
    if ($paneAtomId === atom.id && !draft.expanded) {
      goto(page.url.pathname, { noScroll: true });
      setTimeout(() => paneAtomId.set(null), 280);
    } else {
      // Collapse the draft pane so the layout's atom branch takes over.
      draft.expanded = false;
      chatPane.set(null);
      paneAtomId.set(atom.id);
      goto(`?p=${atom.id}&pt=atom`, { noScroll: true });
      map.centerItem(item);
    }
  }

  // Clicking the compose slot (card chrome, not textarea/button) toggles the
  // draft pane: first click opens it and focuses the pane textarea; second
  // click collapses it and returns focus to the card's textarea.
  async function onComposeSlotClick(e: MouseEvent) {
    if ((e.target as HTMLElement).closest("textarea, button, a")) return;
    if (!compose) return;
    if (draft.expanded) {
      draft.expanded = false;
      await goto(page.url.pathname, { noScroll: true });
      await tick();
      document.querySelector<HTMLTextAreaElement>(".compose-slot textarea")?.focus();
    } else {
      draft.expanded = true;
      map.centerAt(compose.ar, compose.ac, compose.shape.w, compose.shape.h);
      await goto("?p=draft&pt=atom", { noScroll: true });
      document.querySelector<HTMLTextAreaElement>(".detail-inner textarea")?.focus();
    }
  }

  // Pixel geometry for a footprint (matches the prototype's CELL/GAP math).
  const fpWidth = (w: number) => w * CELL + (w - 1) * GAP;
  const fpHeight = (h: number) => h * CELL + (h - 1) * GAP;

  let zoomRaf: number | null = null;
  function startZoom(fn: () => void) {
    fn();
    function loop() { fn(); zoomRaf = requestAnimationFrame(loop); }
    zoomRaf = requestAnimationFrame(loop);
  }
  function stopZoom() {
    if (zoomRaf !== null) { cancelAnimationFrame(zoomRaf); zoomRaf = null; }
  }
</script>

<div class="slotmap">
  <!-- CONTROL BAR -->
  <div class="controls">
    {#if editable}
      <div class="now">
        <span class="mono-label">now</span>
        <div class="now-chip" class:inactive={!map.active}>
          {#if map.active}
            <span class="now-label">{map.currentShape.label}</span>
            <span class="now-ratio">{map.currentShape.ratio}</span>
          {:else}
            <span class="now-label">None</span>
          {/if}
        </div>
      </div>
      <div class="divider"></div>
      <div class="shape-picker">
        {#each SHAPES as s, i (s.key)}
          {@const fits = map.pendingFits}
          {@const shapePossible = !fits || fits[i]}
          <button
            class="shape-btn"
            class:shape-impossible={!shapePossible}
            disabled={!shapePossible}
            onclick={() => {
              if (compose) {
                const anchor = map.reshapePlace(SHAPES[i]);
                if (anchor) {
                  compose = { ar: anchor.ar, ac: anchor.ac, shape: SHAPES[i] };
                  draft.layout = SHAPES[i].key as DraftLayout;
                }
              }
              map.setShape(i);
            }}>
            <span class="shape-label">{s.label}</span>
            <span class="shape-ratio">{s.ratio}</span>
            {#if i === map.shapeIdx && map.active}
              <div class="shape-active"></div>
            {/if}
          </button>
        {/each}
      </div>
      <div class="divider"></div>
      <button class="rotate-btn" onclick={() => map.toggleRotate()}>
        {map.autoRotate ? "⏸ Rotating" : "▶ Auto-rotate"}
      </button>
      <div class="divider"></div>
    {/if}
    <div class="zoom">
      <button class="zoom-sq"
        onpointerdown={() => startZoom(() => map.zoomOutStep())}
        onpointerup={stopZoom}
        onpointerleave={stopZoom}>−</button>
      <button class="zoom-pct" onclick={() => map.zoomReset()}>{map.zoomPct}</button>
      <button class="zoom-sq"
        onpointerdown={() => startZoom(() => map.zoomInStep())}
        onpointerup={stopZoom}
        onpointerleave={stopZoom}>+</button>
      <button class="zoom-fit" onclick={() => map.zoomFit()}>Fit</button>
    </div>
    <div class="placed"><span class="placed-n">{map.placedCount}</span> {map.placedCount == 1 ? 'block' : 'blocks'}</div>
  </div>

  <!-- THE MAP -->
  <div class="mapscroll" bind:this={scrollEl}>
    <div
      class="spacer"
      style="width:{Math.max(map.model.W * map.zoom, 1)}px; height:{Math.max(map.model.H * map.zoom, 1)}px;"
    >
      <div
        class="canvas"
        style="width:{map.model.W}px; height:{map.model.H}px; transform:scale({map.zoom}); background-size:{CELL + GAP}px {CELL + GAP}px; background-position:{CELL / 2}px {CELL / 2}px;"
      >
        {#each map.visibleItems as it (it.id)}
          {@const atom = atoms.get(it.atomId)}
          <div
            class="card-slot"
            style="left:{map.px(it.c)}px; top:{map.py(it.r)}px; width:{fpWidth(it.w)}px; height:{fpHeight(it.h)}px;"
          >
            {#if atom}
              <AtomCard {atom} layout={it.key} onopen={() => openAtom(atom, it)} />
            {/if}
          </div>
        {/each}

        {#if editable && map.active && !compose}
          {#each map.model.ghosts as g (g.key)}
            <div
              class="ghost"
              class:pulse={g.fit && !g.hovered}
              style="left:{map.px(g.ac)}px; top:{map.py(g.ar)}px; width:{fpWidth(map.currentShape.w)}px; height:{fpHeight(map.currentShape.h)}px; opacity:{g.fit ? (g.hovered ? 1 : 0.5) : 0}; pointer-events:{g.fit ? 'auto' : 'none'}; z-index:{g.hovered ? 6 : g.fit ? 1 : 0}; background:{g.hovered ? 'color-mix(in srgb, var(--color-accent) 16%, transparent)' : 'color-mix(in srgb, var(--color-accent) 6%, transparent)'};"
              role="button"
              tabindex={g.fit ? 0 : -1}
              onmouseenter={() => g.fit && map.setHover(g.key)}
              onmouseleave={() => map.setHover(null)}
              onclick={() => g.fit && openFor(g)}
              onkeydown={(e) => {
                if (g.fit && (e.key === "Enter" || e.key === " ")) {
                  e.preventDefault();
                  openFor(g);
                }
              }}
            >
              <div class="ghost-inner">
                <div class="ghost-plus">+</div>
                {#if g.hovered}
                  <div class="ghost-label">{map.currentShape.label}</div>
                {/if}
              </div>
            </div>
          {/each}
        {/if}

        {#if compose}
          <div
            class="compose-slot"
            style="left:{map.px(compose.ac)}px; top:{map.py(compose.ar)}px; width:{fpWidth(compose.shape.w)}px; height:{fpHeight(compose.shape.h)}px;"
            role="button"
            tabindex="-1"
            onclick={onComposeSlotClick}
            onkeydown={(e) => { if (e.key === "Enter") onComposeSlotClick(e as unknown as MouseEvent); }}
          >
            <ComposeCard oncommit={onAtomCommit} oncancel={onAtomCancel} />
          </div>
        {/if}
      </div>
    </div>
  </div>
</div>

<style>
  .slotmap {
    font-family: var(--font-sans);
    color: var(--color-text);
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    flex: 1;
    min-height: 0;
  }

  /* control bar */
  .controls {
    display: flex;
    gap: var(--space-3);
    align-items: center;
    flex-wrap: wrap;
    background: var(--color-surface-warm);
    border: 2px solid var(--color-ink);
    border-radius: var(--radius-md);
    padding: var(--space-3) var(--space-4);
  }
  .now {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }
  .mono-label {
    font-size: var(--text-xs);
    letter-spacing: 1px;
    text-transform: uppercase;
    color: var(--color-text-muted);
  }
  .now-chip {
    display: flex;
    align-items: baseline;
    gap: var(--space-2);
    background: var(--color-accent-bg);
    border: 1.5px solid var(--color-accent);
    border-radius: var(--radius-sm);
    padding: 5px 11px;
  }
  .now-chip.inactive {
    background: var(--color-surface);
    border-color: var(--color-border);
  }
  .now-label {
    font-size: var(--text-base);
    font-weight: 700;
    color: var(--color-accent-ink);
  }
  .now-chip.inactive .now-label {
    color: var(--color-text-muted);
  }
  .now-ratio {
    font-size: var(--text-xs);
    color: var(--color-accent);
  }
  .divider {
    width: 1px;
    height: 30px;
    background: var(--color-border);
  }
  .shape-picker {
    display: flex;
    gap: var(--space-2);
    align-items: center;
    flex-wrap: wrap;
  }
  .shape-btn {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
    cursor: pointer;
    font-family: inherit;
    background: var(--color-card);
    border: 1.5px solid var(--color-ink);
    border-radius: var(--radius-sm);
    padding: 6px 10px 7px;
    min-width: 62px;
  }
  .shape-label {
    font-size: var(--text-xs);
    font-weight: 600;
    color: var(--color-ink);
  }
  .shape-ratio {
    font-size: 9px;
    color: var(--color-text-muted);
  }
  .shape-btn:disabled,
  .shape-btn.shape-impossible {
    opacity: 0.35;
    cursor: not-allowed;
  }

  .shape-active {
    position: absolute;
    left: 6px;
    right: 6px;
    bottom: -1px;
    height: 3px;
    background: var(--color-accent);
    border-radius: 3px;
  }
  .rotate-btn {
    cursor: pointer;
    font-family: inherit;
    font-size: var(--text-sm);
    background: var(--color-ink);
    color: var(--color-surface);
    border: none;
    border-radius: var(--radius-sm);
    padding: 9px 13px;
  }
  .zoom {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .zoom-sq {
    cursor: pointer;
    width: 32px;
    height: 32px;
    font-size: 18px;
    line-height: 1;
    background: var(--color-card);
    color: var(--color-ink);
    border: 1.5px solid var(--color-ink);
    border-radius: var(--radius-sm);
  }
  .zoom-pct {
    cursor: pointer;
    min-width: 54px;
    font-family: inherit;
    font-size: var(--text-sm);
    background: var(--color-card);
    color: var(--color-ink);
    border: 1.5px solid var(--color-ink);
    border-radius: var(--radius-sm);
    padding: 8px;
  }
  .zoom-fit {
    cursor: pointer;
    font-family: inherit;
    font-size: var(--text-sm);
    background: var(--color-card);
    color: var(--color-ink);
    border: 1.5px solid var(--color-ink);
    border-radius: var(--radius-sm);
    padding: 8px 11px;
  }
  .placed {
    margin-left: auto;
    display: flex;
    align-items: center;
    gap: var(--space-2);
    font-size: var(--text-sm);
    color: var(--color-text-muted);
  }
  .placed-n {
    font-size: var(--text-lg);
    font-weight: 700;
    color: var(--color-ink);
  }

  /* map */
  .mapscroll {
    position: relative;
    flex: 1;
    min-height: 0;
    overflow: auto;
    background: var(--color-surface-warm);
    border: 2px solid var(--color-ink);
    border-radius: var(--radius-md);
    /* Scrollable, but scrollbars hidden visually (Firefox/IE). */
    scrollbar-width: none;
    -ms-overflow-style: none;
  }
  /* Hide scrollbars visually (Chrome/Safari). */
  .mapscroll::-webkit-scrollbar {
    display: none;
  }
  .spacer {
    position: relative;
    min-width: 100%;
    min-height: 100%;
  }
  .canvas {
    position: absolute;
    left: 0;
    top: 0;
    transform-origin: 0 0;
  }

  /* Bare positioning box — each card controls its own styling. */
  .card-slot {
    position: absolute;
    box-sizing: border-box;
    overflow: hidden;
    z-index: 2;
  }

  .ghost {
    position: absolute;
    box-sizing: border-box;
    border: 1.5px dashed var(--color-accent);
    border-radius: var(--radius-sm);
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    color: var(--color-accent);
    transition: left 0.34s ease, top 0.34s ease, width 0.34s ease, height 0.34s ease,
      opacity 0.25s ease, background 0.2s;
  }
  .ghost.pulse {
    animation: slotPulse 1.6s ease-in-out infinite;
  }
  .ghost-inner {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 3px;
    pointer-events: none;
  }
  .ghost-plus {
    font-size: 22px;
    font-weight: 700;
    line-height: 1;
  }
  .ghost-label {
    font-family: inherit;
    font-size: 9.5px;
    font-weight: 700;
  }
  @keyframes slotPulse {
    0%,
    100% {
      box-shadow: 0 0 0 0 color-mix(in srgb, var(--color-accent) 0%, transparent);
    }
    50% {
      box-shadow: 0 0 0 5px color-mix(in srgb, var(--color-accent) 10%, transparent);
    }
  }

  /* Positioning box for the in-place compose card; overflow visible so the
     floating ✓/✕ controls can sit outside the card's corner. */
  .compose-slot {
    position: absolute;
    box-sizing: border-box;
    z-index: 8;
  }
</style>
