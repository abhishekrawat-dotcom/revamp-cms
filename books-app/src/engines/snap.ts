/* Smart Snap and smart guides (design team feedback, 30 Nov 2026: "Smart Snap"), as InDesign does them.

   While a frame (or a selection, or a group) is moved, a frame resized, or a new frame drawn, its edges and centre snap
   to the nearest of:
     - the margins as they fall on this page (a right-hand page has its inside margin on the left: layoutSuggest's
       pageGrid, the one place that works the margins and columns out);
     - every column edge (and so every gutter's edges);
     - the trim and the bleed edges; the page's centre lines;
     - every other visible frame's edges and centres, on this page and, in spread view, on the facing page (a turned
       frame by its turned bounding box);
     - equal spacing: as far from its neighbour as that neighbour is from the next, or halfway between two;
     - the baseline grid, counted from the top margin, only when Snap to Grid is on;
     - a feature's own lines handed in (SnapContextOptions.extraLines: the cover's folds, a spread's spine).
   The moving box's left, centre and right (top, middle, bottom) are all tried; the nearest target within about 6 screen
   pixels wins (the tolerance in mm is 6 px over the zoom). Holding Cmd/Ctrl while dragging turns snapping off.

   Smart guides: only the stretch that spans the aligned things is drawn (a frame and the frame it lines up with; a few
   mm either side of the frame for a page guide), never a line across the whole page; equal gaps are marked.

   Pure functions in the page's millimetres (0,0 = the page's top-left trim): no DOM, no React.
   functions/lib/books-snap.test.js runs them. */
import type { BookElement, BookProject } from '../types/bookstudio';
import { getEffectivePageDimensions } from './dimensionEngine';
import { pageGrid } from './layoutSuggest';

/** the snap distance on screen, in CSS pixels */
export const SNAP_SCREEN_PX = 6;
/** a page guide's drawn stretch past the frame on either side */
const GUIDE_OVERHANG_MM = 4;
/** two positions closer than this are the same line */
const SAME_MM = 0.02;
/** two gaps closer than this are equal */
const SAME_GAP_MM = 0.06;

export interface SnapBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type SnapKind =
  | 'frame'
  | 'frame-centre'
  | 'margin'
  | 'column'
  | 'trim'
  | 'bleed'
  | 'spine'
  | 'page-centre'
  | 'baseline'
  | 'spacing';

/** a line something can snap to: x = a vertical line at pos, y = a horizontal one */
export interface SnapLine {
  axis: 'x' | 'y';
  pos: number;
  kind: SnapKind;
  /** a frame's extent along the other axis (its top to bottom for an x line), so its guide spans it */
  span?: [number, number];
}

export interface SnapContext {
  widthMm: number;
  heightMm: number;
  x: SnapLine[];
  y: SnapLine[];
  /** the other frames' boxes (for equal spacing) */
  frames: SnapBox[];
  /** the snap distance in mm at this zoom */
  tolMm: number;
  smart: boolean;
  grid: boolean;
}

/** a smart guide to draw: along `axis` at `pos`, from `from` to `to` on the other axis (page mm) */
export interface SmartGuide {
  axis: 'x' | 'y';
  pos: number;
  from: number;
  to: number;
  kind: SnapKind;
}

/** an equal gap: along `axis` from `from` to `to`, drawn at `at` on the other axis (page mm) */
export interface SpacingMark {
  axis: 'x' | 'y';
  from: number;
  to: number;
  at: number;
}

export interface SnapResult {
  dx: number;
  dy: number;
  snappedX: boolean;
  snappedY: boolean;
  guides: SmartGuide[];
  spacing: SpacingMark[];
}

/* ties at the same distance: a frame's edge first, then the margins and columns, then centres, the trim, the bleed */
const PRIORITY: Record<SnapKind, number> = {
  frame: 0,
  margin: 1,
  column: 2,
  'frame-centre': 3,
  'page-centre': 4,
  trim: 5,
  /* a spread's spine (engines/spreadFrames.ts): where two facing pages meet */
  spine: 5,
  bleed: 6,
  spacing: 7,
  baseline: 8,
};

const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** the snap distance in mm: SNAP_SCREEN_PX screen pixels at this zoom */
export function snapToleranceMm(pxPerMm: number, screenPx = SNAP_SCREEN_PX): number {
  return pxPerMm > 0 && Number.isFinite(pxPerMm) ? screenPx / pxPerMm : 0;
}

/** a frame's box as it is drawn: turned frames by their turned bounding box (turned about their centre) */
export function rotatedBounds(el: Pick<BookElement, 'xMm' | 'yMm' | 'widthMm' | 'heightMm'> & { rotation?: number }): SnapBox {
  const w0 = Number(el.widthMm) || 0;
  const h0 = Number(el.heightMm) || 0;
  const r = (((Number(el.rotation) || 0) % 360) + 360) % 360;
  if (!r) return { x: el.xMm, y: el.yMm, w: w0, h: h0 };
  const rad = (r * Math.PI) / 180;
  const c = Math.abs(Math.cos(rad));
  const s = Math.abs(Math.sin(rad));
  const w = w0 * c + h0 * s;
  const h = w0 * s + h0 * c;
  const cx = el.xMm + w0 / 2;
  const cy = el.yMm + h0 / 2;
  return { x: cx - w / 2, y: cy - h / 2, w, h };
}

/** the box around several boxes (a selection or a group moving together) */
export function unionBox(boxes: SnapBox[]): SnapBox | null {
  if (!boxes.length) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const b of boxes) {
    x0 = Math.min(x0, b.x);
    y0 = Math.min(y0, b.y);
    x1 = Math.max(x1, b.x + b.w);
    y1 = Math.max(y1, b.y + b.h);
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

export interface SnapContextOptions {
  /** the frames that are moving (never targets) */
  exclude: Iterable<string>;
  /** the facing page in spread view, and where its top-left is from this page's (mm) */
  facing?: { pageIndex: number; offsetXMm: number; offsetYMm: number } | null;
  /** Smart Guides: the page's guides and the other frames */
  smart: boolean;
  /** Snap to Grid: the baseline grid */
  grid: boolean;
  /** the canvas's scale, for the tolerance */
  pxPerMm: number;
  screenPx?: number;
  /** more lines to snap to with Smart Guides on, in this page's mm (a feature's own guides: the cover's folds, hinge
      and glue area, a spread's spine and its spread frames' edges); each snaps as its kind does */
  extraLines?: SnapLine[];
}

/** what a frame on page `pageIndex` can snap to */
export function buildSnapContext(project: BookProject, pageIndex: number, opts: SnapContextOptions): SnapContext {
  const page = project.pages[pageIndex];
  const tolMm = snapToleranceMm(opts.pxPerMm, opts.screenPx);
  const out: SnapContext = { widthMm: 0, heightMm: 0, x: [], y: [], frames: [], tolMm, smart: !!opts.smart, grid: !!opts.grid };
  if (!page) return out;
  const g = pageGrid(project, pageIndex);
  const W = g.widthMm;
  const H = g.heightMm;
  out.widthMm = W;
  out.heightMm = H;
  const exclude = new Set(opts.exclude);
  const addX = (pos: number, kind: SnapKind, span?: [number, number]) => {
    if (fin(pos)) out.x.push(span ? { axis: 'x', pos, kind, span } : { axis: 'x', pos, kind });
  };
  const addY = (pos: number, kind: SnapKind, span?: [number, number]) => {
    if (fin(pos)) out.y.push(span ? { axis: 'y', pos, kind, span } : { axis: 'y', pos, kind });
  };

  if (opts.smart) {
    /* the page: margins as they fall on it, every column edge, the trim, the bleed, the centre lines */
    const left = g.margins.left;
    const right = W - g.margins.right;
    addX(left, 'margin');
    addX(right, 'margin');
    for (const c of g.columns) {
      if (Math.abs(c.leftMm - left) > SAME_MM) addX(c.leftMm, 'column');
      if (Math.abs(c.rightMm - right) > SAME_MM) addX(c.rightMm, 'column');
    }
    addY(g.margins.top, 'margin');
    addY(H - g.margins.bottom, 'margin');
    addX(0, 'trim');
    addX(W, 'trim');
    addY(0, 'trim');
    addY(H, 'trim');
    if (g.bleedMm > 0) {
      addX(-g.bleedMm, 'bleed');
      addX(W + g.bleedMm, 'bleed');
      addY(-g.bleedMm, 'bleed');
      addY(H + g.bleedMm, 'bleed');
    }
    addX(W / 2, 'page-centre');
    addY(H / 2, 'page-centre');
    for (const l of opts.extraLines || []) {
      if (l && l.axis === 'x') addX(l.pos, l.kind, l.span);
      else if (l && l.axis === 'y') addY(l.pos, l.kind, l.span);
    }

    /* every other visible frame: its edges and centres (this page's, and the facing page's moved into this page's mm) */
    const addFrames = (els: BookElement[], ox: number, oy: number) => {
      for (const el of els) {
        if (!el || el.hidden || exclude.has(el.id)) continue;
        if (!fin(el.xMm) || !fin(el.yMm) || !fin(el.widthMm) || !fin(el.heightMm)) continue;
        const b0 = rotatedBounds(el);
        const b = { x: b0.x + ox, y: b0.y + oy, w: b0.w, h: b0.h };
        out.frames.push(b);
        const ys: [number, number] = [b.y, b.y + b.h];
        const xs: [number, number] = [b.x, b.x + b.w];
        addX(b.x, 'frame', ys);
        addX(b.x + b.w / 2, 'frame-centre', ys);
        addX(b.x + b.w, 'frame', ys);
        addY(b.y, 'frame', xs);
        addY(b.y + b.h / 2, 'frame-centre', xs);
        addY(b.y + b.h, 'frame', xs);
      }
    };
    addFrames(page.elements || [], 0, 0);
    const f = opts.facing;
    if (f && f.pageIndex !== pageIndex && fin(f.offsetXMm) && fin(f.offsetYMm)) {
      const fp = project.pages[f.pageIndex];
      if (fp) addFrames(fp.elements || [], f.offsetXMm, f.offsetYMm);
    }
  }

  if (opts.grid) {
    /* the baseline grid, from the top margin down */
    const dim = getEffectivePageDimensions(page, project.dimensions);
    const step = Math.max(1, Number(dim.baselineGridMm) || 4);
    for (let i = 0, v = g.margins.top; v <= H + 1e-6 && i < 4000; i++, v = g.margins.top + i * step) {
      addY(Math.round(v * 1000) / 1000, 'baseline');
    }
  }
  return out;
}

interface Candidate {
  d: number;
  kind: SnapKind;
}

function lineCandidates(anchors: number[], lines: SnapLine[], tol: number, out: Candidate[]) {
  for (const l of lines) {
    for (const a of anchors) {
      const d = l.pos - a;
      if (Math.abs(d) <= tol) out.push({ d, kind: l.kind });
    }
  }
}

/** the nearest candidate (ties: the PRIORITY order) */
function nearest(cands: Candidate[]): Candidate | null {
  let best: Candidate | null = null;
  for (const c of cands) {
    if (
      !best ||
      Math.abs(c.d) < Math.abs(best.d) - 1e-9 ||
      (Math.abs(Math.abs(c.d) - Math.abs(best.d)) <= 1e-9 && PRIORITY[c.kind] < PRIORITY[best.kind])
    )
      best = c;
  }
  return best;
}

/* along axis 'x': a box's start, size and its cross range; and the same for 'y' */
const startOf = (b: SnapBox, axis: 'x' | 'y') => (axis === 'x' ? b.x : b.y);
const sizeOf = (b: SnapBox, axis: 'x' | 'y') => (axis === 'x' ? b.w : b.h);
const crossOf = (b: SnapBox, axis: 'x' | 'y'): [number, number] => (axis === 'x' ? [b.y, b.y + b.h] : [b.x, b.x + b.w]);

/** the frames in the same row (axis 'x') or column (axis 'y') as the box: they overlap it across the axis */
function rowOf(box: SnapBox, frames: SnapBox[], axis: 'x' | 'y'): SnapBox[] {
  const [a0, a1] = crossOf(box, axis);
  return frames.filter((f) => {
    const [f0, f1] = crossOf(f, axis);
    return f0 < a1 - SAME_MM && f1 > a0 + SAME_MM;
  });
}

interface Neighbours {
  L?: SnapBox;
  LL?: SnapBox;
  R?: SnapBox;
  RR?: SnapBox;
}

/** the nearest frames before and after the box along the axis (and the next ones beyond them), split at `split` */
function neighboursOf(box: SnapBox, row: SnapBox[], axis: 'x' | 'y', strict: boolean): Neighbours {
  const s = startOf(box, axis);
  const e = s + sizeOf(box, axis);
  const leftLimit = strict ? s + SAME_MM : s + sizeOf(box, axis) / 2;
  const rightLimit = strict ? e - SAME_MM : s + sizeOf(box, axis) / 2;
  const endOf = (f: SnapBox) => startOf(f, axis) + sizeOf(f, axis);
  let L: SnapBox | undefined;
  let R: SnapBox | undefined;
  for (const f of row) {
    if (endOf(f) <= leftLimit && (!L || endOf(f) > endOf(L))) L = f;
    if (startOf(f, axis) >= rightLimit && (!R || startOf(f, axis) < startOf(R, axis))) R = f;
  }
  let LL: SnapBox | undefined;
  let RR: SnapBox | undefined;
  if (L) {
    for (const f of row) {
      if (f === L) continue;
      if (endOf(f) <= startOf(L, axis) + SAME_MM && (!LL || endOf(f) > endOf(LL))) LL = f;
    }
  }
  if (R) {
    for (const f of row) {
      if (f === R) continue;
      if (startOf(f, axis) >= endOf(R) - SAME_MM && (!RR || startOf(f, axis) < startOf(RR, axis))) RR = f;
    }
  }
  return { L, LL, R, RR };
}

/** equal spacing targets for the box's start along the axis */
function spacingCandidates(box: SnapBox, frames: SnapBox[], axis: 'x' | 'y', tol: number, out: Candidate[]) {
  const row = rowOf(box, frames, axis);
  if (!row.length) return;
  const { L, LL, R, RR } = neighboursOf(box, row, axis, false);
  const s = startOf(box, axis);
  const size = sizeOf(box, axis);
  const endOf = (f: SnapBox) => startOf(f, axis) + sizeOf(f, axis);
  const push = (target: number) => {
    const d = target - s;
    if (Math.abs(d) <= tol) out.push({ d, kind: 'spacing' });
  };
  if (L && LL) {
    const gap = startOf(L, axis) - endOf(LL);
    if (gap > 0.5) push(endOf(L) + gap);
  }
  if (R && RR) {
    const gap = startOf(RR, axis) - endOf(R);
    if (gap > 0.5) push(startOf(R, axis) - gap - size);
  }
  if (L && R) {
    const room = startOf(R, axis) - endOf(L) - size;
    if (room > 1) push(endOf(L) + room / 2);
  }
}

/** the equal gaps beside the box (after it has moved), to be marked */
export function spacingMarks(box: SnapBox, frames: SnapBox[]): SpacingMark[] {
  const marks: SpacingMark[] = [];
  for (const axis of ['x', 'y'] as const) {
    const row = rowOf(box, frames, axis);
    if (!row.length) continue;
    const { L, LL, R, RR } = neighboursOf(box, row, axis, true);
    const endOf = (f: SnapBox) => startOf(f, axis) + sizeOf(f, axis);
    const gap = (a: SnapBox, b: SnapBox) => startOf(b, axis) - endOf(a);
    const mark = (a: SnapBox, b: SnapBox): SpacingMark => {
      const [a0, a1] = crossOf(a, axis);
      const [b0, b1] = crossOf(b, axis);
      const lo = Math.max(a0, b0);
      const hi = Math.min(a1, b1);
      return { axis, from: endOf(a), to: startOf(b, axis), at: hi > lo ? (lo + hi) / 2 : (a0 + a1 + b0 + b1) / 4 };
    };
    const eq = (g1: number, g2: number) => g1 > 0.5 && g2 > 0.5 && Math.abs(g1 - g2) <= SAME_GAP_MM;
    const add = (m: SpacingMark) => {
      if (!marks.some((o) => o.axis === m.axis && Math.abs(o.from - m.from) < SAME_MM && Math.abs(o.to - m.to) < SAME_MM)) marks.push(m);
    };
    if (L && R && eq(gap(L, box), gap(box, R))) {
      add(mark(L, box));
      add(mark(box, R));
    }
    if (L && LL && eq(gap(LL, L), gap(L, box))) {
      add(mark(LL, L));
      add(mark(L, box));
    }
    if (R && RR && eq(gap(box, R), gap(R, RR))) {
      add(mark(box, R));
      add(mark(R, RR));
    }
  }
  return marks;
}

/** the guides for the anchors (positions along the axis) that sit on a line, each drawn over `cross` and the frames
    it lines up with; one guide per position */
function guidesAt(axis: 'x' | 'y', anchors: number[], cross: [number, number], lines: SnapLine[]): SmartGuide[] {
  const byPos: SmartGuide[] = [];
  for (const l of lines) {
    if (!anchors.some((a) => Math.abs(a - l.pos) <= SAME_MM)) continue;
    const from = l.span ? Math.min(cross[0], l.span[0]) : cross[0] - GUIDE_OVERHANG_MM;
    const to = l.span ? Math.max(cross[1], l.span[1]) : cross[1] + GUIDE_OVERHANG_MM;
    const same = byPos.find((g) => Math.abs(g.pos - l.pos) <= SAME_MM);
    if (same) {
      same.from = Math.min(same.from, from);
      same.to = Math.max(same.to, to);
      if (PRIORITY[l.kind] < PRIORITY[same.kind]) same.kind = l.kind;
    } else {
      byPos.push({ axis, pos: l.pos, from, to, kind: l.kind });
    }
  }
  return byPos;
}

const NO_SNAP: SnapResult = { dx: 0, dy: 0, snappedX: false, snappedY: false, guides: [], spacing: [] };

/** How far a drag must go along one axis, in snap tolerances, before the other axis is held (dragAxisHeld). */
export const AXIS_INTENT = 3;

/** A drag along one axis keeps the other where it started (minor gaps, 1 Dec 2026: two frames dragged straight across
    a spread moved up 3 mm, their bottom snapping to the bottom of the facing page's photos). When the pointer has gone
    at least AXIS_INTENT tolerances along one axis and no more than one tolerance along the other, the other axis is
    held: 'y' for a sideways drag, 'x' for an up-and-down one; null otherwise (a short or a slanting drag moves and
    snaps freely). Moving the pointer more than the tolerance across lets that axis go again. */
export function dragAxisHeld(dxMm: number, dyMm: number, tolMm: number): 'x' | 'y' | null {
  if (!(tolMm > 0) || !Number.isFinite(dxMm) || !Number.isFinite(dyMm)) return null;
  const ax = Math.abs(dxMm), ay = Math.abs(dyMm);
  if (ax >= AXIS_INTENT * tolMm && ay <= tolMm) return 'y';
  if (ay >= AXIS_INTENT * tolMm && ax <= tolMm) return 'x';
  return null;
}

/** Moving a box (a frame, or a selection's or a group's box): how far to shift it to snap, and the guides to draw.
    `bypass` (Cmd/Ctrl held) turns snapping off; `held` (dragAxisHeld) keeps that axis from snapping. */
export function snapMove(box: SnapBox, ctx: SnapContext, opts: { bypass?: boolean; held?: 'x' | 'y' | null } = {}): SnapResult {
  if (opts.bypass || (!ctx.smart && !ctx.grid) || !(ctx.tolMm > 0)) return { ...NO_SNAP, guides: [], spacing: [] };
  const tol = ctx.tolMm;
  const ax = [box.x, box.x + box.w / 2, box.x + box.w];
  const ay = [box.y, box.y + box.h / 2, box.y + box.h];
  const cx: Candidate[] = [];
  const cy: Candidate[] = [];
  if (opts.held !== 'x') lineCandidates(ax, ctx.x, tol, cx);
  if (opts.held !== 'y') lineCandidates(ay, ctx.y, tol, cy);
  if (ctx.smart) {
    if (opts.held !== 'x') spacingCandidates(box, ctx.frames, 'x', tol, cx);
    if (opts.held !== 'y') spacingCandidates(box, ctx.frames, 'y', tol, cy);
  }
  const bx = nearest(cx);
  const by = nearest(cy);
  const dx = bx ? bx.d : 0;
  const dy = by ? by.d : 0;
  const moved: SnapBox = { x: box.x + dx, y: box.y + dy, w: box.w, h: box.h };
  const guides = [
    ...guidesAt('x', [moved.x, moved.x + moved.w / 2, moved.x + moved.w], [moved.y, moved.y + moved.h], ctx.x),
    ...guidesAt('y', [moved.y, moved.y + moved.h / 2, moved.y + moved.h], [moved.x, moved.x + moved.w], ctx.y),
  ];
  return { dx, dy, snappedX: !!bx, snappedY: !!by, guides, spacing: ctx.smart ? spacingMarks(moved, ctx.frames) : [] };
}

export type ResizeEdges = { left?: boolean; right?: boolean; top?: boolean; bottom?: boolean };

/** Resizing: only the edges being dragged snap. Returns the new box and the guides. */
export function snapResize(
  box: SnapBox,
  edges: ResizeEdges,
  ctx: SnapContext,
  opts: { bypass?: boolean } = {}
): { box: SnapBox; snappedX: boolean; snappedY: boolean; guides: SmartGuide[] } {
  if (opts.bypass || (!ctx.smart && !ctx.grid) || !(ctx.tolMm > 0)) return { box: { ...box }, snappedX: false, snappedY: false, guides: [] };
  const tol = ctx.tolMm;
  const out = { ...box };
  const xs = edges.left ? [box.x] : edges.right ? [box.x + box.w] : [];
  const ys = edges.top ? [box.y] : edges.bottom ? [box.y + box.h] : [];
  const cx: Candidate[] = [];
  const cy: Candidate[] = [];
  lineCandidates(xs, ctx.x, tol, cx);
  lineCandidates(ys, ctx.y, tol, cy);
  const bx = nearest(cx);
  const by = nearest(cy);
  if (bx) {
    if (edges.left) {
      out.x += bx.d;
      out.w -= bx.d;
    } else out.w += bx.d;
  }
  if (by) {
    if (edges.top) {
      out.y += by.d;
      out.h -= by.d;
    } else out.h += by.d;
  }
  const gx = edges.left ? [out.x] : edges.right ? [out.x + out.w] : [];
  const gy = edges.top ? [out.y] : edges.bottom ? [out.y + out.h] : [];
  return {
    box: out,
    snappedX: !!bx,
    snappedY: !!by,
    guides: [...guidesAt('x', gx, [out.y, out.y + out.h], ctx.x), ...guidesAt('y', gy, [out.x, out.x + out.w], ctx.y)],
  };
}

/** Drawing a new frame: the corner being dragged (or the first click) snaps as a point */
export function snapPoint(
  x: number,
  y: number,
  ctx: SnapContext,
  opts: { bypass?: boolean } = {}
): { x: number; y: number; snappedX: boolean; snappedY: boolean; guides: SmartGuide[] } {
  if (opts.bypass || (!ctx.smart && !ctx.grid) || !(ctx.tolMm > 0)) return { x, y, snappedX: false, snappedY: false, guides: [] };
  const cx: Candidate[] = [];
  const cy: Candidate[] = [];
  lineCandidates([x], ctx.x, ctx.tolMm, cx);
  lineCandidates([y], ctx.y, ctx.tolMm, cy);
  const bx = nearest(cx);
  const by = nearest(cy);
  const nx = x + (bx ? bx.d : 0);
  const ny = y + (by ? by.d : 0);
  return {
    x: nx,
    y: ny,
    snappedX: !!bx,
    snappedY: !!by,
    guides: [...guidesAt('x', [nx], [ny, ny], ctx.x), ...guidesAt('y', [ny], [nx, nx], ctx.y)],
  };
}

/** the guides for a drawn rectangle's moving corner (from snapPoint's result), spanning the whole rectangle */
export function guidesForRect(rect: SnapBox, cornerX: number, cornerY: number, ctx: SnapContext): SmartGuide[] {
  return [
    ...guidesAt('x', [cornerX], [rect.y, rect.y + rect.h], ctx.x),
    ...guidesAt('y', [cornerY], [rect.x, rect.x + rect.w], ctx.y),
  ];
}
