/* Books: turning the pages (pure logic, no DOM, no React).
   BookCanvas asks two questions when the pages it shows change:
     1. turnOf(): is this a turn? One spread forward or back in spread view, one page in single view; several spreads
        or pages at once is a 'jump' (one quick turn to the destination, never a chain of flips); a change of view
        mode, of book or of the book's page order (a page added, deleted or moved) is 'none' — nothing moves. The same
        spread drawn again (an edit, an autosave, a zoom) is 'none' too.
     2. planLeaf(): where everything is during a turn in spread view, in the new spread's own pixels: the leaf that
        turns about the spine (its front the old page, its back the new one), the old page it lands on, the new page it
        uncovers, and how far the book slides when the cover opens or the last page closes (one page alone sits on its
        own side of the spine).
   The keyframes are sampled here too, so every moving part follows one eased progress and stays in step.
   PageTurn.tsx draws it; books-pageturn.test.js runs this file in node. */

export type ViewMode = 'spread' | 'single';

/** what the canvas shows: the book index of its first page, how many pages, in which view */
export interface PageView {
  firstPageIndex: number;
  count: number;
  mode: ViewMode;
  /** the book; another book is never a turn */
  bookId?: string;
  /** the book's page order (orderKeyOf); a page added, deleted or moved is never a turn */
  orderKey?: string;
}

export type TurnKind = 'forward' | 'back' | 'jump' | 'none';

export interface Turn {
  kind: TurnKind;
  /** signed: spreads in spread view, pages in single view; above 0 is forward */
  distance: number;
}

/* ---------- timings (ms) and the look ---------- */
/** one spread forward or back */
export const TURN_MS = 650;
/** several spreads at once ("Go to", a far thumbnail): one quick turn showing the destination */
export const JUMP_MS = 350;
/** single view: a short slide with a slight fade */
export const SLIDE_MS = 250;
/** reduced motion: a cross-fade, nothing moves */
export const FADE_MS = 120;
/** a leaf that cannot be turned (a spread with no page on that side): a short cross-fade instead */
export const FALLBACK_FADE_MS = 200;
/** the perspective (about 2200 px); a large page in a canvas with little room above and below takes a longer one, just
    enough that the lifted leaf stays inside the canvas (perspectiveFor) */
export const PERSPECTIVE_PX = 2200;
export const PERSPECTIVE_MAX_PX = 6000;
/** room kept round the spread for the lifted leaf: the stage's own margins (BookCanvas: mx-12 my-14) */
export const STAGE_MARGIN = { x: 48, y: 56 };
/** ease-in-out (easeInOutCubic): the leaf lifts, travels and settles in one motion, no bounce */
export const TURN_EASING = 'cubic-bezier(0.645, 0.045, 0.355, 1)';
/** ease-out for the single-view slide */
export const SLIDE_EASING = 'cubic-bezier(0.22, 0.61, 0.36, 1)';
export const SLIDE_PX = 36;
export const SLIDE_FROM_OPACITY = 0.35;
/** the darkest the leaf's shade gets (edge-on, at the spine) */
export const LEAF_SHADE_MAX = 0.55;

const NONE: Turn = { kind: 'none', distance: 0 };

/** the spread a page is in, in spread view: the cover (index 0) alone, then pairs [1,2], [3,4] … */
export function spreadIndexOf(pageIndex: number): number {
  return pageIndex <= 0 ? 0 : Math.floor((pageIndex + 1) / 2);
}

/** which side of the spine a page sits on in spread view: the cover and every even index on the right */
export function handOf(pageIndex: number): 'left' | 'right' {
  return pageIndex % 2 === 0 ? 'right' : 'left';
}

function validView(v: PageView): boolean {
  return Number.isInteger(v.firstPageIndex) && v.firstPageIndex >= 0 && (v.count === 1 || v.count === 2) &&
    (v.mode === 'spread' || v.mode === 'single');
}

export function turnOf(prev: PageView | null | undefined, next: PageView | null | undefined): Turn {
  if (!prev || !next || !validView(prev) || !validView(next)) return NONE;
  if ((prev.bookId ?? '') !== (next.bookId ?? '')) return NONE;
  if (prev.mode !== next.mode) return NONE;
  if (prev.orderKey !== undefined && next.orderKey !== undefined && prev.orderKey !== next.orderKey) return NONE;
  const distance =
    next.mode === 'spread'
      ? spreadIndexOf(next.firstPageIndex) - spreadIndexOf(prev.firstPageIndex)
      : next.firstPageIndex - prev.firstPageIndex;
  if (distance === 0) return NONE;
  if (distance === 1) return { kind: 'forward', distance };
  if (distance === -1) return { kind: 'back', distance };
  return { kind: 'jump', distance };
}

/** The view mode from what is shown, when the editor does not say: two pages are a spread; one page that could not be
    alone in a spread is single view; the cover, or a last page alone on the left, could be either, so the mode seen
    before is kept (spread view, the editor's default, when there is none). */
export function viewModeOf(count: number, firstPageIndex: number, totalPages: number, previous?: ViewMode): ViewMode {
  if (count >= 2) return 'spread';
  const canBeAlone = firstPageIndex === 0 || (firstPageIndex === totalPages - 1 && firstPageIndex % 2 === 1);
  if (!canBeAlone) return 'single';
  return previous ?? 'spread';
}

/** a short fingerprint of the book's page order (FNV-1a over the ids) */
export function orderKeyOf(ids: string[]): string {
  let h = 0x811c9dc5;
  for (const id of ids) {
    const s = String(id);
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    h ^= 0x1f;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return ids.length + ':' + h.toString(36);
}

export type TurnStyle = 'leaf' | 'slide' | 'fade' | 'none';

/** how a turn is shown: reduced motion never moves anything (a 120 ms cross-fade); single view slides; spread view turns a
    leaf (a jump faster); a spread with no page to turn on that side cross-fades */
export function turnStyleOf(turn: Turn, mode: ViewMode, reducedMotion: boolean, leafPossible: boolean): { style: TurnStyle; durationMs: number } {
  if (turn.kind === 'none') return { style: 'none', durationMs: 0 };
  if (reducedMotion) return { style: 'fade', durationMs: FADE_MS };
  if (mode === 'single') return { style: 'slide', durationMs: SLIDE_MS };
  if (!leafPossible) return { style: 'fade', durationMs: FALLBACK_FADE_MS };
  return { style: 'leaf', durationMs: turn.kind === 'jump' ? JUMP_MS : TURN_MS };
}

/* ---------- the geometry of a leaf turn ---------- */

/** a page as drawn: its book index and its size in screen px */
export interface PlanPage {
  index: number;
  w: number;
  h: number;
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** an edge of a page that meets the spine (where its half of the spine's shadow is drawn) */
export type SpineEdge = 'left' | 'right' | null;

export interface PlacedSheet {
  /** index into the turn's `from` (old) or `to` (new) list */
  at: number;
  box: Box;
  spineEdge: SpineEdge;
}

export interface LeafPlan {
  dir: 1 | -1;
  /** the new spread's box (the real pages' container): the plan's coordinates are its pixels */
  newW: number;
  newH: number;
  spineX: number;
  /** the book slides from here to 0 as the leaf turns (the cover opening, the last page closing) */
  shiftPx: number;
  /** the old spread's box in these coordinates (its shadow grows or shrinks to the new one) */
  oldBox: Box;
  /** the leaf's front: the old page that turns (old right going forward, old left going back) */
  front: PlacedSheet;
  /** the leaf's back: the new page it becomes, boxed where it lands */
  back: PlacedSheet;
  /** the old page on the side the leaf lands on: it stays until the leaf covers it */
  under: PlacedSheet | null;
  /** the new page the leaf uncovers as it lifts (null: nothing there, the cover's inside) */
  revealed: Box | null;
  /** index into `to` of the real page the leaf lands on: kept invisible (still clickable) until it lands */
  hiddenTo: number | null;
  /** which half of the real spine shadow stays visible during the turn (the half over the uncovered page) */
  spineHalf: 'left' | 'right';
  /** the leaf's own box before it turns (it rotates about its spine edge) */
  leafBox: Box;
  /** the drawing area: the old and new spreads with room for the lifted leaf; nothing is drawn outside it */
  clip: Box;
  /** the perspective the leaf turns in (px) */
  perspective: number;
}

/** The perspective for a leaf `leafW` × `leafH` px with `roomY` px free above and below it: about 2200 px, longer only
    when the leaf standing on its edge (where it looks tallest, leafH·P/(P−leafW)) would outgrow that room. */
export function perspectiveFor(leafW: number, leafH: number, roomY: number): number {
  const r = Math.max(1, roomY);
  const need = (leafW * (leafH + 2 * r)) / (2 * r);
  return Math.round(Math.min(PERSPECTIVE_MAX_PX, Math.max(PERSPECTIVE_PX, need)));
}

function spineOf(pages: PlanPage[]): number {
  return pages.filter((p) => handOf(p.index) === 'left').reduce((s, p) => s + p.w, 0);
}

/** Where everything is during a leaf turn. `from` and `to` are the old and new spreads, left to right. `roomY` is the
    free height above and below the spread on screen (at least the stage's margins are always there): the leaf may rise
    into it, never beyond, so a turn never makes the canvas scroll. Null when there is no page to turn (going forward
    from a last page alone, say): the caller cross-fades instead. */
export function planLeaf(from: PlanPage[], to: PlanPage[], dir: 1 | -1, roomY = 0): LeafPlan | null {
  if (!from.length || !to.length) return null;
  const turnSide = dir > 0 ? 'right' : 'left';
  const landSide = dir > 0 ? 'left' : 'right';
  const fi = from.findIndex((p) => handOf(p.index) === turnSide);
  const bi = to.findIndex((p) => handOf(p.index) === landSide);
  if (fi < 0 || bi < 0) return null;
  const ui = from.findIndex((p) => handOf(p.index) === landSide);
  const ri = to.findIndex((p) => handOf(p.index) === turnSide);

  const newW = to.reduce((s, p) => s + p.w, 0);
  const newH = Math.max(...to.map((p) => p.h));
  const oldW = from.reduce((s, p) => s + p.w, 0);
  const oldH = Math.max(...from.map((p) => p.h));
  const spineX = spineOf(to);
  const oldSpine = spineOf(from);
  /* both spreads are centred on the stage; the old one's spine is put on the new one's and the book slides back */
  const shiftPx = newW / 2 - spineX - (oldW / 2 - oldSpine);

  const slot = (p: PlanPage): Box => ({
    x: handOf(p.index) === 'left' ? spineX - p.w : spineX,
    y: (newH - p.h) / 2,
    w: p.w,
    h: p.h,
  });
  const edge = (p: PlanPage, spreadCount: number): SpineEdge =>
    spreadCount < 2 ? null : handOf(p.index) === 'left' ? 'right' : 'left';

  const f = from[fi];
  const b = to[bi];
  const leafW = Math.max(f.w, b.w);
  const leafBox: Box = { x: dir > 0 ? spineX : spineX - leafW, y: 0, w: leafW, h: newH };
  const oldBox: Box = { x: spineX - oldSpine, y: (newH - oldH) / 2, w: oldW, h: oldH };

  const margin = { x: STAGE_MARGIN.x, y: Math.max(STAGE_MARGIN.y, Math.floor(roomY)) };
  const perspective = perspectiveFor(leafW, Math.max(f.h, b.h), margin.y);
  const boxes = [oldBox, { x: 0, y: 0, w: newW, h: newH }, slot(f), slot(b)];
  const x0 = Math.min(...boxes.map((r) => r.x));
  const y0 = Math.min(...boxes.map((r) => r.y));
  const x1 = Math.max(...boxes.map((r) => r.x + r.w));
  const y1 = Math.max(...boxes.map((r) => r.y + r.h));

  return {
    dir,
    newW,
    newH,
    spineX,
    shiftPx: Math.abs(shiftPx) < 0.5 ? 0 : shiftPx,
    oldBox,
    front: { at: fi, box: slot(f), spineEdge: edge(f, from.length) },
    back: { at: bi, box: slot(b), spineEdge: edge(b, to.length) },
    under: ui >= 0 ? { at: ui, box: slot(from[ui]), spineEdge: edge(from[ui], from.length) } : null,
    revealed: ri >= 0 ? slot(to[ri]) : null,
    hiddenTo: bi,
    spineHalf: dir > 0 ? 'right' : 'left',
    leafBox,
    clip: { x: x0 - margin.x, y: y0 - margin.y, w: x1 - x0 + margin.x * 2, h: y1 - y0 + margin.y * 2 },
    perspective,
  };
}

/** the old pages where they were on screen (both spreads centred), for the cross-fade */
export function fadeBoxes(from: PlanPage[], newW: number, newH: number): Box[] {
  const oldW = from.reduce((s, p) => s + p.w, 0);
  let x = (newW - oldW) / 2;
  return from.map((p) => {
    const b = { x, y: (newH - p.h) / 2, w: p.w, h: p.h };
    x += p.w;
    return b;
  });
}

/* ---------- keyframes: one eased progress p (0 → 1) drives every part ---------- */

/** the screen distance from the spine to the leaf's outer edge at progress p (the leaf at 180·p degrees), with the
    perspective's foreshortening (perspective origin on the spine) */
export function projectedEdgePx(p: number, pageW: number, perspective = PERSPECTIVE_PX): number {
  const a = Math.PI * Math.min(1, Math.max(0, p));
  const x = pageW * Math.abs(Math.cos(a));
  const z = pageW * Math.sin(a);
  return (x * perspective) / Math.max(1, perspective - z);
}

const SAMPLES = 16;
function samples(): number[] {
  return Array.from({ length: SAMPLES + 1 }, (_, i) => i / SAMPLES);
}
const r3 = (n: number) => Math.round(n * 1000) / 1000;

/** a keyframe (a type, not an interface, so it is a Web Animations Keyframe as it is) */
export type Frame = {
  offset: number;
  transform?: string;
  opacity?: number;
};

/** the leaf: 0 → −180° going forward (the right page over to the left), 0 → +180° going back */
export function leafFrames(dir: 1 | -1): Frame[] {
  return [
    { offset: 0, transform: 'rotateY(0deg)' },
    { offset: 1, transform: `rotateY(${dir > 0 ? -180 : 180}deg)` },
  ];
}

/** the shade on the leaf, darker towards the spine: the front darkens as it lifts towards edge-on, the back lightens
    as it comes down; nothing at either end, so the leaf starts and lands as the page itself */
export function leafShadeFrames(face: 'front' | 'back'): Frame[] {
  return samples().map((p) => {
    const c = Math.cos(Math.PI * p);
    const o = face === 'front' ? (p <= 0.5 ? 1 - c : 1) : p >= 0.5 ? 1 + c : 1;
    return { offset: r3(p), opacity: r3(Math.max(0, Math.min(1, o)) * LEAF_SHADE_MAX) };
  });
}

/** The shadow the leaf casts, just beyond its outer edge. 'lift': on the new page it uncovers (first half), 'land': on
    the old page it is about to cover (second half). `side` is +1 when the band lies right of the spine. Each frame
    moves the band's near edge to the leaf's projected edge. */
export function castShadowFrames(phase: 'lift' | 'land', side: 1 | -1, leafW: number, bandW: number, perspective = PERSPECTIVE_PX): Frame[] {
  return samples().map((p) => {
    const e = projectedEdgePx(p, leafW, perspective);
    let o: number;
    let x: number;
    if (phase === 'lift') {
      x = p < 0.5 ? e : 0;
      o = p < 0.08 ? (p / 0.08) * 0.9 : p <= 0.5 ? 0.9 - ((p - 0.08) / 0.42) * 0.35 : p < 0.65 ? 0.55 * (1 - (p - 0.5) / 0.15) : 0;
    } else {
      x = p > 0.5 ? e : 0;
      o = p <= 0.5 ? 0 : p < 0.6 ? ((p - 0.5) / 0.1) * 0.5 : p < 0.9 ? 0.5 + ((p - 0.6) / 0.3) * 0.5 : 1;
    }
    /* the band's near edge on the leaf's edge: to the right of the spine it starts at +x; to the left it ends at −x */
    const tx = side > 0 ? x : -x - bandW;
    return { offset: r3(p), transform: `translateX(${r3(tx)}px)`, opacity: r3(Math.max(0, Math.min(1, o))) };
  });
}

/** The book's shadow on the desk while one page alone becomes a spread or the other way round (the cover opening or
    closing, the last page alone): a side with no page under the leaf casts a shadow only while the leaf is over it, so
    no empty page is ever outlined. The frames move and scale the spread's own shadow layer (its box is the new spread,
    transform-origin 0 0). Null when both sides hold a page all through: the shadow stays as it is. */
export function bookShadowFrames(plan: LeafPlan): Frame[] | null {
  if (plan.revealed && plan.under) return null;
  const P = plan.perspective;
  const fw = plan.front.box.w;
  const bw = plan.back.box.w;
  return samples().map((p) => {
    const lifting = p < 0.5 ? Math.min(fw, projectedEdgePx(p, fw, P)) : 0;
    const landing = p > 0.5 ? Math.min(bw, projectedEdgePx(p, bw, P)) : 0;
    const turnSide = plan.revealed ? Math.max(plan.revealed.w, lifting) : lifting;
    const landSide = plan.under ? Math.max(plan.under.box.w, landing) : landing;
    const left = plan.dir > 0 ? landSide : turnSide;
    const right = plan.dir > 0 ? turnSide : landSide;
    const x0 = plan.spineX - left;
    const w = Math.max(0.5, left + right);
    const y = plan.oldBox.y * (1 - p);
    const h = plan.oldBox.h + (plan.newH - plan.oldBox.h) * p;
    return {
      offset: r3(p),
      transform: `translate(${r3(x0)}px, ${r3(y)}px) scale(${r3(w / plan.newW)}, ${r3(h / plan.newH)})`,
    };
  });
}

/** the gutter of the uncovered page darkens while the leaf stands over the spine */
export function gutterShadeFrames(): Frame[] {
  return samples().map((p) => ({ offset: r3(p), opacity: r3(0.6 * Math.pow(Math.sin(Math.PI * p), 2)) }));
}
