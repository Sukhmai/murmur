import { tick } from "svelte";
import type { Placement } from "$lib/gen/map/v1/map_pb.js";
import type { AtomsStore } from "$lib/stores/atoms.svelte.js";

export type ShapeKind = "atom";
export type ShapeKey = "compact" | "landscape" | "stacked" | "tile";

export type Shape = {
  key: ShapeKey;
  w: number;
  h: number;
  label: string;
  ratio: string;
  kind: ShapeKind;
};

// The rotating atom shapes. Footprints map 1:1 to AtomCard layouts.
// Order drives the auto-rotation cycle.
export const SHAPES: Shape[] = [
  { key: "compact", w: 1, h: 1, label: "Compact", ratio: "1×1", kind: "atom" },
  { key: "landscape", w: 2, h: 1, label: "Landscape", ratio: "2×1", kind: "atom" },
  { key: "stacked", w: 1, h: 2, label: "Stacked", ratio: "1×2", kind: "atom" },
  { key: "tile", w: 2, h: 2, label: "Tile", ratio: "2×2", kind: "atom" },
];

// A placed unit on the map. Coordinates are in grid cells (may be negative);
// pixels are derived at render time.
export type MapItem = {
  id: string;
  r: number;
  c: number;
  w: number;
  h: number;
  key: ShapeKey;
  kind: ShapeKind;
  atomId: string;
};

export type Ghost = {
  key: string;
  sr: number;
  sc: number;
  ar: number;
  ac: number;
  fit: boolean;
  hovered: boolean;
};

export const CELL = 144;
export const GAP = 12;
export const STEP = CELL + GAP;
const ZMIN = 0.25;
const ZMAX = 2.5;
const ROTATE_MS = 1600;

/** Map a stored Placement (with embedded atom) into a MapItem. */
export function placementToItem(p: Placement): MapItem {
  const layout = p.atom?.layout ?? "";
  const key = (["compact", "landscape", "stacked", "tile"].includes(layout) ? layout : "compact") as ShapeKey;
  return {
    id: p.id,
    r: p.gridRow,
    c: p.gridCol,
    w: p.gridW,
    h: p.gridH,
    key,
    kind: "atom",
    atomId: p.atom?.id ?? "",
  };
}

/** The content created by the compose flow, ready to be committed to the map.
    refId is the atom id; the atom's content must already be in the atoms store. */
export type PlacedContent = { refId: string };

export function createSlotMap(getProfileId: () => string, initial: Placement[], atoms: AtomsStore) {
  let items = $state<MapItem[]>(initial.map(placementToItem));

  // Positions whose atom still exists in the store. Geometry, occupancy, and
  // rendering all run over this, so removing an atom from the store frees its
  // cell and drops its card with no SlotMap-side bookkeeping.
  const visible = $derived(items.filter((it) => atoms.has(it.atomId)));
  let shapeIdx = $state(0);
  // Whether a shape is actively selected. When false, no ghosts/open slots show.
  let active = $state(true);
  let autoRotate = $state(initial.length === 0);
  let paused = $state(false);
  let hoverKey = $state<string | null>(null);
  let zoom = $state(1);
  let pending = $state<{ sr: number; sc: number; shape: Shape } | null>(null);

  let scrollEl: HTMLElement | null = null;
  let wheelHandler: ((e: WheelEvent) => void) | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;

  const currentShape = () => SHAPES[shapeIdx];

  // ---- occupancy + geometry (ported verbatim from the prototype) ----
  function getOcc(list: MapItem[]): Set<string> {
    const s = new Set<string>();
    for (const it of list)
      for (let dr = 0; dr < it.h; dr++)
        for (let dc = 0; dc < it.w; dc++) s.add(it.r + dr + "," + (it.c + dc));
    return s;
  }
  // Pure fit-test against a precomputed occupancy set. No origin guard — cells may be negative.
  function fitsWith(set: Set<string>, r: number, c: number, w: number, h: number): boolean {
    for (let dr = 0; dr < h; dr++)
      for (let dc = 0; dc < w; dc++) if (set.has(r + dr + "," + (c + dc))) return false;
    return true;
  }

  // Bounding box of all items, padded 8 cells on every side.
  // 8 cells = 1248px — enough left/top margin that centerInitial can scroll
  // the origin ghost to the viewport center on any realistic screen size.
  function computeBounds(list: MapItem[]) {
    if (!list.length) return { r0: -8, c0: -8, r1: 8, c1: 8 };
    let minR = 1e9,
      minC = 1e9,
      maxR = -1e9,
      maxC = -1e9;
    for (const it of list) {
      if (it.r < minR) minR = it.r;
      if (it.c < minC) minC = it.c;
      if (it.r + it.h - 1 > maxR) maxR = it.r + it.h - 1;
      if (it.c + it.w - 1 > maxC) maxC = it.c + it.w - 1;
    }
    return { r0: minR - 8, c0: minC - 8, r1: maxR + 8, c1: maxC + 8 };
  }

  // Slots open on all four sides: any empty cell edge-adjacent to a filled one.
  function frontier(set: Set<string>): { r: number; c: number }[] {
    if (!visible.length) return [{ r: 0, c: 0 }];
    const b = computeBounds(visible);
    const out: { r: number; c: number }[] = [];
    for (let r = b.r0 + 1; r <= b.r1 - 1; r++)
      for (let c = b.c0 + 1; c <= b.c1 - 1; c++) {
        if (set.has(r + "," + c)) continue;
        if (
          set.has(r + "," + (c - 1)) ||
          set.has(r + "," + (c + 1)) ||
          set.has(r - 1 + "," + c) ||
          set.has(r + 1 + "," + c)
        )
          out.push({ r, c });
      }
    return out;
  }

  // Anchor-aware growth: footprint grows away from whichever side is filled,
  // decided independently per axis. Returns the footprint's top-left anchor.
  function anchorFor(set: Set<string>, sr: number, sc: number, w: number, h: number) {
    const leftOcc = set.has(sr + "," + (sc - 1));
    const rightOcc = set.has(sr + "," + (sc + 1));
    const topOcc = set.has(sr - 1 + "," + sc);
    const botOcc = set.has(sr + 1 + "," + sc);
    const ac = rightOcc && !leftOcc ? sc - (w - 1) : sc;
    const ar = botOcc && !topOcc ? sr - (h - 1) : sr;
    return { ar, ac };
  }

  // ---- zoom plumbing (ported from the prototype) ----
  function attachScroll(el: HTMLElement | null) {
    if (scrollEl === el) return;
    if (scrollEl && wheelHandler) scrollEl.removeEventListener("wheel", wheelHandler);
    scrollEl = el;
    if (el) {
      wheelHandler = (ev: WheelEvent) => onWheel(ev);
      el.addEventListener("wheel", wheelHandler, { passive: false });
    }
  }
  function onWheel(ev: WheelEvent) {
    if (!(ev.ctrlKey || ev.metaKey)) return; // plain wheel = normal scroll/pan
    ev.preventDefault(); // trackpad pinch arrives as wheel + ctrlKey
    if (!scrollEl) return;
    const r = scrollEl.getBoundingClientRect();
    zoomTo(zoom * Math.exp(-ev.deltaY * 0.01), ev.clientX - r.left, ev.clientY - r.top);
  }
  // Zoom toward viewport point (cx,cy), keeping the content under it pinned.
  function zoomTo(z: number, cx: number, cy: number) {
    const old = zoom;
    z = Math.min(ZMAX, Math.max(ZMIN, z));
    if (Math.abs(z - old) < 0.0005) return;
    const k = z / old;
    const el = scrollEl;
    const nl = el ? (cx + el.scrollLeft) * k - cx : 0;
    const nt = el ? (cy + el.scrollTop) * k - cy : 0;
    zoom = z;
    tick().then(() => {
      if (el) {
        el.scrollLeft = nl;
        el.scrollTop = nt;
      }
    });
  }
  function viewCenter() {
    if (!scrollEl) return { cx: 400, cy: 300 };
    const r = scrollEl.getBoundingClientRect();
    return { cx: r.width / 2, cy: r.height / 2 };
  }
  function zoomBtn(f: number) {
    const { cx, cy } = viewCenter();
    zoomTo(zoom * f, cx, cy);
  }
  function setZoom(z: number) {
    const { cx, cy } = viewCenter();
    zoomTo(z, cx, cy);
  }
  function fit() {
    if (!scrollEl) return;
    const r = scrollEl.getBoundingClientRect();
    if (!visible.length) return;
    // Compute tight content bounds (no padding) so we zoom to fit the actual items.
    let minR = 1e9, minC = 1e9, maxR = -1e9, maxC = -1e9;
    for (const it of visible) {
      if (it.r < minR) minR = it.r;
      if (it.c < minC) minC = it.c;
      if (it.r + it.h - 1 > maxR) maxR = it.r + it.h - 1;
      if (it.c + it.w - 1 > maxC) maxC = it.c + it.w - 1;
    }
    const pad = 48;
    const contentW = (maxC - minC + 1) * CELL + Math.max(maxC - minC, 0) * GAP;
    const contentH = (maxR - minR + 1) * CELL + Math.max(maxR - minR, 0) * GAP;
    const z = Math.max(ZMIN, Math.min((r.width - pad) / contentW, (r.height - pad) / contentH, 1));
    zoom = z;
    const b = computeBounds(visible);
    // Canvas pixel origin of the content block (computeBounds pads by 8 cells).
    const contentLeft = (minC - b.c0) * STEP * z;
    const contentTop = (minR - b.r0) * STEP * z;
    tick().then(() => {
      if (scrollEl) {
        scrollEl.scrollLeft = Math.max(0, contentLeft - (r.width - contentW * z) / 2);
        scrollEl.scrollTop = Math.max(0, contentTop - (r.height - contentH * z) / 2);
      }
    });
  }

  function centerInitial() {
    if (!scrollEl) return;
    const rect = scrollEl.getBoundingClientRect();
    const m = model;
    const gh = m.ghosts[0];
    if (!gh) return;
    const sh = currentShape();
    const itemW = sh.w * CELL + (sh.w - 1) * GAP;
    const itemH = sh.h * CELL + (sh.h - 1) * GAP;
    const canvasX = (gh.ac - m.bounds.c0) * STEP;
    const canvasY = (gh.ar - m.bounds.r0) * STEP;
    scrollEl.scrollLeft = Math.max(0, canvasX * zoom + (itemW * zoom) / 2 - rect.width / 2);
    scrollEl.scrollTop = Math.max(0, canvasY * zoom + (itemH * zoom) / 2 - rect.height / 2);
  }

  function centerAt(r: number, c: number, w: number, h: number) {
    if (!scrollEl) return;
    const rect = scrollEl.getBoundingClientRect();
    const b = model.bounds;
    const itemW = w * CELL + (w - 1) * GAP;
    const itemH = h * CELL + (h - 1) * GAP;
    const canvasX = (c - b.c0) * STEP;
    const canvasY = (r - b.r0) * STEP;
    scrollEl.scrollTo({
      left: Math.max(0, canvasX * zoom + (itemW * zoom) / 2 - rect.width / 2),
      top: Math.max(0, canvasY * zoom + (itemH * zoom) / 2 - rect.height / 2),
      behavior: "smooth",
    });
  }

  function centerItem(item: MapItem) {
    centerAt(item.r, item.c, item.w, item.h);
  }

  // Center a ghost's footprint; the footprint comes from the current shape.
  function centerGhost(g: Ghost) {
    const sh = currentShape();
    centerAt(g.ar, g.ac, sh.w, sh.h);
  }

  // ---- rotation lifecycle ----
  function start() {
    if (timer) return;
    timer = setInterval(() => {
      if (autoRotate && !paused) shapeIdx = (shapeIdx + 1) % SHAPES.length;
    }, ROTATE_MS);
  }
  function stop() {
    if (timer) clearInterval(timer);
    timer = null;
    if (scrollEl && wheelHandler) scrollEl.removeEventListener("wheel", wheelHandler);
  }

  // ---- placement (two-phase: request → compose → commit) ----
  // Capture a fitting frontier cell + the current shape, pause rotation, and
  // return the shape so the view can open the right composer. Returns null if
  // the shape doesn't actually fit at the computed anchor.
  function requestPlace(sr: number, sc: number): Shape | null {
    const sh = currentShape();
    const set = getOcc(visible);
    const { ar, ac } = anchorFor(set, sr, sc, sh.w, sh.h);
    if (!fitsWith(set, ar, ac, sh.w, sh.h)) return null;
    pending = { sr, sc, shape: sh };
    paused = true;
    return sh;
  }
  function cancelPlace() {
    pending = null;
    paused = false;
  }
  // Persist the composed content at the captured anchor, append it, and
  // compensate scroll so existing content stays visually pinned.
  async function commitPlace(content: PlacedContent): Promise<boolean> {
    if (!pending) return false;
    const sh = pending.shape;
    const set = getOcc(visible);
    const { ar, ac } = anchorFor(set, pending.sr, pending.sc, sh.w, sh.h);
    if (!fitsWith(set, ar, ac, sh.w, sh.h)) {
      cancelPlace();
      return false;
    }

    const before = computeBounds(visible);
    try {
      const res = await fetch("/api/map", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          profileId: getProfileId(),
          refId: content.refId,
          gridRow: ar,
          gridCol: ac,
          gridW: sh.w,
          gridH: sh.h,
        }),
      });
      if (!res.ok) throw new Error(await res.text());
      const { placement } = await res.json();

      // Prune positions whose atom was removed from the store while appending
      // the new one (its content was upserted before commit).
      items = [
        ...items.filter((it) => atoms.has(it.atomId)),
        {
          id: placement?.id ?? content.refId,
          r: ar,
          c: ac,
          w: sh.w,
          h: sh.h,
          key: sh.key,
          kind: "atom",
          atomId: content.refId,
        },
      ];
    } catch {
      cancelPlace();
      return false;
    }

    pending = null;
    paused = false;

    await tick();
    const after = computeBounds(visible);
    const dC = before.c0 - after.c0;
    const dR = before.r0 - after.r0;
    if (scrollEl) {
      if (dC) scrollEl.scrollLeft += dC * STEP * zoom;
      if (dR) scrollEl.scrollTop += dR * STEP * zoom;
    }
    return true;
  }

  // Returns a boolean per SHAPES index: true if that shape fits at the pending
  // seed position. null when no compose is in progress.
  function pendingFits(): boolean[] | null {
    if (!pending) return null;
    const set = getOcc(visible);
    return SHAPES.map((sh) => {
      const { ar, ac } = anchorFor(set, pending!.sr, pending!.sc, sh.w, sh.h);
      return fitsWith(set, ar, ac, sh.w, sh.h);
    });
  }

  function reshapePlace(sh: Shape): { ar: number; ac: number } | null {
    if (!pending) return null;
    const set = getOcc(visible);
    const { ar, ac } = anchorFor(set, pending.sr, pending.sc, sh.w, sh.h);
    if (!fitsWith(set, ar, ac, sh.w, sh.h)) return null;
    pending = { sr: pending.sr, sc: pending.sc, shape: sh };
    return { ar, ac };
  }

  function setShape(i: number) {
    // Clicking the already-selected shape deselects it (hides the ghosts);
    // clicking any shape (incl. the same one again) reselects.
    if (active && shapeIdx === i) {
      active = false;
    } else {
      shapeIdx = i;
      active = true;
    }
    autoRotate = false;
  }
  function toggleRotate() {
    autoRotate = !autoRotate;
    if (autoRotate) active = true;
  }
  function setHover(key: string | null) {
    hoverKey = key;
    paused = key !== null;
  }

  // ---- reactive render model ----
  const model = $derived.by(() => {
    const set = getOcc(visible);
    const sh = currentShape();
    const b = computeBounds(visible);
    const cols = b.c1 - b.c0 + 1;
    const rows = b.r1 - b.r0 + 1;
    const W = Math.max(cols * STEP, 7 * STEP);
    const H = Math.max(rows * STEP, 4 * STEP);
    const ghosts: Ghost[] = frontier(set).map((f) => {
      const key = f.r + "_" + f.c;
      const a = anchorFor(set, f.r, f.c, sh.w, sh.h);
      const fitOk = fitsWith(set, a.ar, a.ac, sh.w, sh.h);
      return { key, sr: f.r, sc: f.c, ar: a.ar, ac: a.ac, fit: fitOk, hovered: hoverKey === key };
    });
    return { bounds: b, W, H, ghosts };
  });

  return {
    get visibleItems() {
      return visible;
    },
    get shapeIdx() {
      return shapeIdx;
    },
    get active() {
      return active;
    },
    get autoRotate() {
      return autoRotate;
    },
    get hoverKey() {
      return hoverKey;
    },
    get zoom() {
      return zoom;
    },
    get model() {
      return model;
    },
    get currentShape() {
      return currentShape();
    },
    get placedCount() {
      return visible.length;
    },
    get zoomPct() {
      return Math.round(zoom * 100) + "%";
    },
    px: (c: number) => (c - model.bounds.c0) * STEP,
    py: (r: number) => (r - model.bounds.r0) * STEP,
    attachScroll,
    start,
    stop,
    get pendingFits() { return pendingFits(); },
    requestPlace,
    reshapePlace,
    cancelPlace,
    commitPlace,
    setShape,
    toggleRotate,
    setHover,
    zoomIn: () => zoomBtn(1.25),
    zoomOut: () => zoomBtn(0.8),
    zoomInStep: () => zoomBtn(1.015),
    zoomOutStep: () => zoomBtn(0.985),
    zoomReset: () => setZoom(1),
    zoomFit: () => fit(),
    centerInitial,
    centerItem,
    centerGhost,
    centerAt,
  };
}

export type SlotMapController = ReturnType<typeof createSlotMap>;
