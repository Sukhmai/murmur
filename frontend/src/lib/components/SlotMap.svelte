<script lang="ts">
  import { onMount, onDestroy, untrack } from "svelte";
  import { create } from "@bufbuild/protobuf";
  import { AtomSchema, ResourceSchema } from "$lib/gen/atom/v1/atom_pb.js";
  import { buildPreviewMetadata } from "$lib/resources/preview.js";
  import AtomCard from "$lib/components/AtomCard.svelte";
  import MoleculeCard from "$lib/components/MoleculeCard.svelte";
  import ComposeAtom from "$lib/components/ComposeAtom.svelte";
  import ComposeMolecule from "$lib/components/ComposeMolecule.svelte";
  import { createSlotMap, SHAPES, CELL, GAP, type Shape, type MapItem } from "$lib/compose/slotMap.svelte.js";
  import type { AtomDraft } from "$lib/components/ComposeAtom.svelte";
  import type { Molecule } from "$lib/gen/molecule/v1/molecule_pb.js";
  import type { Atom } from "$lib/gen/atom/v1/atom_pb.js";
  import type { Placement } from "$lib/gen/map/v1/map_pb.js";
  import { paneAtom, chatPane } from "$lib/stores/pane.js";
  import { goto } from "$app/navigation";

  let {
    profileId,
    placements,
    editable,
  }: { profileId: string; placements: Placement[]; editable: boolean } = $props();

  // placements is the one-time seed for the controller's own item state.
  const map = createSlotMap(() => profileId, untrack(() => placements));

  let scrollEl = $state<HTMLDivElement | undefined>();
  $effect(() => {
    map.attachScroll(scrollEl ?? null);
  });

  onMount(() => {
    if (editable) map.start();
  });
  onDestroy(() => map.stop());

  // ---- compose flow ----
  let composeMode = $state<null | "atom" | "molecule">(null);
  let pendingShape: Shape | null = null;
  let committed = false;

  function openFor(sr: number, sc: number) {
    if (!editable) return;
    const shape = map.requestPlace(sr, sc);
    if (!shape) return;
    pendingShape = shape;
    committed = false;
    composeMode = shape.kind === "molecule" ? "molecule" : "atom";
  }

  function closeCompose() {
    composeMode = null;
    if (!committed) map.cancelPlace();
    pendingShape = null;
  }

  // ComposeAtom (draft mode) hands back the composed draft without creating it.
  // We create the atom here with the layout fixed to the placed shape, then commit.
  async function onAtomCommit(draft: AtomDraft) {
    const shape = pendingShape;
    if (!shape) return;
    committed = true; // set before await: ComposeAtom calls onclose right after oncommit
    const layout = shape.key;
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
      await map.commitPlace({ refId: created.id, atom: optimistic });
    } catch {
      map.cancelPlace();
    }
  }

  // ComposeMolecule creates the molecule internally and hands it back via oncreated.
  function onMoleculeCreated(molecule: Molecule) {
    committed = true;
    map.commitPlace({ refId: molecule.id, molecule });
  }

  function openAtom(atom: Atom) {
    chatPane.set(null);
    paneAtom.set(atom);
    goto(`?p=${atom.id}&pt=atom`, { noScroll: true });
  }

  // Pixel geometry for a footprint (matches the prototype's CELL/GAP math).
  const fpWidth = (w: number) => w * CELL + (w - 1) * GAP;
  const fpHeight = (h: number) => h * CELL + (h - 1) * GAP;
</script>

<svelte:head>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin="anonymous" />
  <link
    href="https://fonts.googleapis.com/css2?family=Caveat:wght@500;600;700&family=Space+Grotesk:wght@400;500;600;700&family=Space+Mono:wght@400;700&display=swap"
    rel="stylesheet"
  />
</svelte:head>

<div class="slotmap">
  <!-- MASTHEAD -->
  <header class="masthead">
    <div class="eyebrow-row">
      <div class="eyebrow">Murmur · Slot Map</div>
      <div class="rule"></div>
      <div class="script">a map you build, slot by slot</div>
    </div>
    <h1>The Slot Map</h1>
  </header>

  {#if editable}
    <!-- CONTROL BAR -->
    <div class="controls">
      <div class="now">
        <span class="mono-label">now</span>
        <div class="now-chip">
          <span class="now-label">{map.currentShape.label}</span>
          <span class="now-ratio">{map.currentShape.ratio}</span>
        </div>
      </div>
      <div class="divider"></div>
      <div class="shape-picker">
        {#each SHAPES as s, i (s.key)}
          <button class="shape-btn" onclick={() => map.setShape(i)}>
            <span class="shape-label">{s.label}</span>
            <span class="shape-ratio">{s.ratio}</span>
            {#if i === map.shapeIdx}
              <div class="shape-active"></div>
            {/if}
          </button>
        {/each}
      </div>
      <div class="divider"></div>
      <button class="rotate-btn" onclick={() => map.toggleRotate()}>
        {map.autoRotate ? "⏸ rotating" : "▶ auto-rotate"}
      </button>
      <button class="reset-btn" onclick={() => map.reset()}>↺ reset</button>
      <div class="divider"></div>
      <div class="zoom">
        <button class="zoom-sq" onclick={() => map.zoomOut()}>−</button>
        <button class="zoom-pct" onclick={() => map.zoomReset()}>{map.zoomPct}</button>
        <button class="zoom-sq" onclick={() => map.zoomIn()}>+</button>
        <button class="zoom-fit" onclick={() => map.zoomFit()}>fit</button>
      </div>
      <div class="placed"><span class="placed-n">{map.placedCount}</span> placed</div>
    </div>
  {/if}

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
        {#each map.items as it (it.id)}
          <div
            class="card-slot"
            class:molecule={it.kind === "molecule"}
            style="left:{map.px(it.c)}px; top:{map.py(it.r)}px; width:{fpWidth(it.w)}px; height:{fpHeight(it.h)}px;"
          >
            {#if it.kind === "molecule" && it.molecule}
              <MoleculeCard molecule={it.molecule} />
            {:else if it.atom}
              <AtomCard atom={it.atom} layout={it.key === "molecule" ? "tile" : it.key} onopen={() => openAtom(it.atom!)} />
            {/if}
          </div>
        {/each}

        {#if editable}
          {#each map.model.ghosts as g (g.key)}
            <div
              class="ghost"
              class:pulse={g.fit && !g.hovered}
              style="left:{map.px(g.ac)}px; top:{map.py(g.ar)}px; width:{fpWidth(map.currentShape.w)}px; height:{fpHeight(map.currentShape.h)}px; opacity:{g.fit ? (g.hovered ? 1 : 0.5) : 0}; pointer-events:{g.fit ? 'auto' : 'none'}; z-index:{g.hovered ? 6 : g.fit ? 1 : 0}; background:{g.hovered ? 'rgba(47,109,176,0.16)' : 'rgba(47,109,176,0.06)'};"
              role="button"
              tabindex={g.fit ? 0 : -1}
              onmouseenter={() => g.fit && map.setHover(g.key)}
              onmouseleave={() => map.setHover(null)}
              onclick={() => g.fit && openFor(g.sr, g.sc)}
              onkeydown={(e) => {
                if (g.fit && (e.key === "Enter" || e.key === " ")) {
                  e.preventDefault();
                  openFor(g.sr, g.sc);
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
      </div>
    </div>
  </div>

  <!-- LEGEND -->
  <div class="legend">
    <div class="legend-item"><div class="sw-slot"></div> open slot (fits now — click)</div>
    <div class="legend-item"><div class="sw-atom"></div> atom</div>
    <div class="legend-item"><div class="sw-mol"></div> molecule</div>
    {#if editable}
      <div class="legend-hint">hover to aim · ⌘/Ctrl-scroll or pinch to zoom ✦</div>
    {/if}
  </div>
</div>

{#if composeMode === "atom"}
  <button class="scrim" aria-label="Close" onclick={closeCompose}></button>
  <ComposeAtom mode="draft" {profileId} onclose={closeCompose} oncommit={onAtomCommit} />
{:else if composeMode === "molecule"}
  <button class="scrim" aria-label="Close" onclick={closeCompose}></button>
  <ComposeMolecule {profileId} onclose={closeCompose} oncreated={onMoleculeCreated} />
{/if}

<style>
  .slotmap {
    background: #e8e4d9;
    border-radius: var(--radius-lg);
    padding: 28px 24px 40px;
    font-family: "Space Grotesk", system-ui, sans-serif;
    color: #1b1b1a;
    display: flex;
    flex-direction: column;
    gap: 20px;
  }

  /* masthead */
  .masthead {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .eyebrow-row {
    display: flex;
    align-items: baseline;
    gap: 14px;
    flex-wrap: wrap;
  }
  .eyebrow {
    font-family: "Space Mono", monospace;
    font-size: 12px;
    letter-spacing: 2px;
    text-transform: uppercase;
    color: #7a766a;
  }
  .rule {
    height: 1px;
    flex: 1;
    min-width: 40px;
    background: #bdb9ad;
  }
  .script {
    font-family: "Caveat", cursive;
    font-size: 20px;
    color: #2f6db0;
  }
  .masthead h1 {
    font-size: 32px;
    line-height: 1.05;
    margin: 0;
    font-weight: 700;
  }

  /* control bar */
  .controls {
    display: flex;
    gap: 14px;
    align-items: center;
    flex-wrap: wrap;
    background: #fbfaf6;
    border: 2px solid #1b1b1a;
    border-radius: 12px;
    padding: 12px 15px;
  }
  .now {
    display: flex;
    align-items: center;
    gap: 9px;
  }
  .mono-label {
    font-family: "Space Mono", monospace;
    font-size: 11px;
    letter-spacing: 1px;
    text-transform: uppercase;
    color: #7a766a;
  }
  .now-chip {
    display: flex;
    align-items: baseline;
    gap: 7px;
    background: #eaf1f9;
    border: 1.5px solid #2f6db0;
    border-radius: 8px;
    padding: 5px 11px;
  }
  .now-label {
    font-size: 15px;
    font-weight: 700;
    color: #1b3a5c;
  }
  .now-ratio {
    font-family: "Space Mono", monospace;
    font-size: 11px;
    color: #2f6db0;
  }
  .divider {
    width: 1px;
    height: 30px;
    background: #d6d2c6;
  }
  .shape-picker {
    display: flex;
    gap: 7px;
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
    background: #fff;
    border: 1.5px solid #1b1b1a;
    border-radius: 8px;
    padding: 6px 10px 7px;
    min-width: 62px;
  }
  .shape-label {
    font-size: 12px;
    font-weight: 600;
    color: #1b1b1a;
  }
  .shape-ratio {
    font-family: "Space Mono", monospace;
    font-size: 9px;
    color: #7a766a;
  }
  .shape-active {
    position: absolute;
    left: 6px;
    right: 6px;
    bottom: -1px;
    height: 3px;
    background: #2f6db0;
    border-radius: 3px;
  }
  .rotate-btn {
    cursor: pointer;
    font-family: "Space Mono", monospace;
    font-size: 12px;
    background: #1b1b1a;
    color: #fbfaf6;
    border: none;
    border-radius: 8px;
    padding: 9px 13px;
  }
  .reset-btn {
    cursor: pointer;
    font-family: "Space Mono", monospace;
    font-size: 12px;
    background: #fff;
    color: #1b1b1a;
    border: 1.5px solid #1b1b1a;
    border-radius: 8px;
    padding: 8px 13px;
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
    background: #fff;
    color: #1b1b1a;
    border: 1.5px solid #1b1b1a;
    border-radius: 8px;
  }
  .zoom-pct {
    cursor: pointer;
    min-width: 54px;
    font-family: "Space Mono", monospace;
    font-size: 12px;
    background: #fff;
    color: #1b1b1a;
    border: 1.5px solid #1b1b1a;
    border-radius: 8px;
    padding: 8px;
  }
  .zoom-fit {
    cursor: pointer;
    font-family: "Space Mono", monospace;
    font-size: 12px;
    background: #fff;
    color: #1b1b1a;
    border: 1.5px solid #1b1b1a;
    border-radius: 8px;
    padding: 8px 11px;
  }
  .placed {
    margin-left: auto;
    display: flex;
    align-items: center;
    gap: 7px;
    font-size: 13px;
    color: #7a766a;
  }
  .placed-n {
    font-family: "Space Mono", monospace;
    font-size: 18px;
    font-weight: 700;
    color: #1b1b1a;
  }

  /* map */
  .mapscroll {
    position: relative;
    height: 600px;
    overflow: auto;
    border: 2px solid #1b1b1a;
    border-radius: 14px;
    background: #fbfaf6;
  }
  .mapscroll::-webkit-scrollbar {
    height: 11px;
    width: 11px;
  }
  .mapscroll::-webkit-scrollbar-thumb {
    background: #c4c0b4;
    border-radius: 6px;
    border: 2px solid #fbfaf6;
  }
  .mapscroll::-webkit-scrollbar-track {
    background: #f0eee6;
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
    background-image: radial-gradient(circle, #d8d4c8 1.3px, transparent 1.3px);
  }

  .card-slot {
    position: absolute;
    box-sizing: border-box;
    overflow: hidden;
    z-index: 2;
    border: 1.5px solid #1b1b1a;
    border-radius: 10px;
    background: #faf7f2;
    box-shadow: 0 1px 0 rgba(0, 0, 0, 0.05);
  }
  .card-slot.molecule {
    border: 2px solid #2f6db0;
    background: #fff;
  }

  .ghost {
    position: absolute;
    box-sizing: border-box;
    border: 2px dashed #2f6db0;
    border-radius: 10px;
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    color: #2f6db0;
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
    font-family: "Space Mono", monospace;
    font-size: 9.5px;
    font-weight: 700;
  }
  @keyframes slotPulse {
    0%,
    100% {
      box-shadow: 0 0 0 0 rgba(47, 109, 176, 0);
    }
    50% {
      box-shadow: 0 0 0 5px rgba(47, 109, 176, 0.1);
    }
  }

  /* legend */
  .legend {
    display: flex;
    gap: 22px;
    flex-wrap: wrap;
    align-items: center;
    font-size: 13px;
    color: #3a382f;
  }
  .legend-item {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .sw-slot {
    width: 26px;
    height: 18px;
    border: 2px dashed #2f6db0;
    border-radius: 4px;
    background: rgba(47, 109, 176, 0.08);
  }
  .sw-atom {
    width: 18px;
    height: 14px;
    border: 1.5px solid #1b1b1a;
    border-radius: 3px;
    background: #faf7f2;
  }
  .sw-mol {
    width: 18px;
    height: 14px;
    border: 2px solid #2f6db0;
    border-radius: 3px;
    background: #fff;
  }
  .legend-hint {
    font-family: "Caveat", cursive;
    font-size: 17px;
    color: #7a766a;
    margin-left: auto;
  }

  .scrim {
    position: fixed;
    inset: 0;
    z-index: 60;
    background: rgba(0, 0, 0, 0.25);
    border: none;
    padding: 0;
    cursor: default;
  }
</style>
