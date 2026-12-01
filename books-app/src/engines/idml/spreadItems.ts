/* Which pages share a spread in the InDesign package, and which frames each page of a spread draws.
   Spreads follow the book's facing pages exactly as the editor pairs them (App.tsx visiblePages, pdfEngine
   planSheets, pageTurn spreadIndexOf): page 1 alone on the right (InDesign's BindingLocation 0), then pages 2–3,
   4–5… (an odd index is a left page), and a last left page alone.

   framesOfSpread() is the one place a spread's page items come from. Each page draws what pageFaces.drawnPage gives
   it (the editor's own drawing, every drawer's), less the ghosts:
     - one photo across a spread (engines/spreadFrames.ts: a photo, shape or line with `spread: true` on the left page
       of a spread, its xMm from the left page's trim-left, running to 2W + bleed): written ONCE, from the left page,
       uncut, so it is one Rectangle across both pages; the right page's copy of it (a ghost: ownerPageId the left
       page, `ghost: true`, its `el` possibly a copy differing only in zIndex, so it is known by its id) is left out.
       No crossover and no overlap: InDesign and the printer treat the spread as one picture;
     - its place in the spread's stack (spreadItemOrder): the editor draws the left half at the photo's place in the left
       page's stack and the right half at its ghost's place in the right page's stack (spreadFrames ghostLayer: counted
       from the nearer end, so a photo at the back stays under the right page's words and one at the front stays over
       them). InDesign stacks a spread's items in one list, so the right page's items are slotted in around it: those
       under its ghost before it, those over it after. A page's items never overlap the facing page's (they are cut at
       the spine), so both halves stack as the editor draws them;
     - a spread frame with no facing page in the editor (page 1, a last page alone, beside a cover or a page of another
       height: spreadFrames.spreadAt) is drawn on its own page only: cut to its page and bleed (at the spine where
       InDesign has a facing page), and README.txt names its page;
     - every other frame that isn't turned is cut at the spine as the editor and the PDF cut it (a full-bleed photo on
       a left page ends at the spine in InDesign too, not 3 mm into the facing page; its photo or chart stays where it
       was, only the frame's edge moves); the rest (text, ovals, triangles, turned frames) are left as they are and
       README.txt names their pages.
   The cover wrap is not a page of this book: it is written by cover.ts as its own package (Name-cover.idml). */
import type { BookElement, BookProject } from '../../types/bookstudio';
import { getEffectivePageDimensions } from '../dimensionEngine';
import { drawnPage, pageRef } from '../pageFaces';
import { isSpreadFrame, spreadOf } from '../spreadFrames';
import type { PageSide } from './geometry';

/** a spread of the package: the book's page indexes on it, left to right */
export interface PlannedSpread {
  indexes: number[];
}

/** the book's facing spreads: page 1 alone, then pairs; a last left page alone */
export function planIdmlSpreads(pageCount: number): PlannedSpread[] {
  const n = Math.max(0, Math.floor(Number(pageCount) || 0));
  const out: PlannedSpread[] = [];
  if (n === 0) return out;
  out.push({ indexes: [0] });
  for (let i = 1; i < n; i += 2) out.push({ indexes: i + 1 < n ? [i, i + 1] : [i] });
  return out;
}

/** a page's side of its spread: a left page (odd index) or a right one; a page alone keeps its side */
export function sideOf(index: number, spread: PlannedSpread): PageSide {
  if (spread.indexes.length === 1) return index % 2 === 1 ? 'left' : 'single';
  return index === spread.indexes[0] ? 'left' : 'right';
}

/** InDesign's BindingLocation for a spread: 0 for a right page alone (the binding at its left), else 1 */
export function bindingLocationOf(spread: PlannedSpread): number {
  return spread.indexes.length === 1 && spread.indexes[0] % 2 === 0 ? 0 : 1;
}

/** a frame as a page of a spread draws it: positioned from that page's trim top-left; `clipMm`, when set, is the part
    of it drawn (mm across the frame from its own left edge, before any turn): the frame is cut there (at the spine,
    or a spread frame with no facing page at its page and bleed) */
export interface SpreadFrame {
  el: BookElement;
  clipMm?: { x0: number; x1: number };
  /** one photo across the spread: on the left page, written once across both pages */
  spans?: boolean;
}

/** a page of a spread and the frames it draws, back first (the right page's ghosts left out) */
export interface SpreadPageFrames {
  pageIndex: number;
  frames: SpreadFrame[];
  /** frames that run past the spine and can't be cut there (text, ovals, triangles, turned frames) */
  pastSpine: BookElement[];
  /** frames set to span the spread on a page with no facing page in the editor */
  noFacing: BookElement[];
  /** the page's stack as the editor draws it, back first: its own frames by id, and (the right page) the ghosts of the
      left page's spread frames, by their own id, at the layer the editor draws them; a ghost's box is moved onto this
      page (for what overlaps what on it) */
  drawn: Array<{ id: string; ghost: boolean; el: BookElement }>;
}

/* frames whose edge can move without changing what shows: photos, charts, rectangles and lines */
function cuttable(el: BookElement): boolean {
  if (Math.abs(Number(el.rotation) || 0) % 360 > 1e-9) return false;
  if (el.type === 'image' || el.type === 'infographic') return true;
  if ((el.type === 'shape' || el.type === 'line' || el.type === 'decorative') && el.shape) {
    const k = el.shape.shapeKind;
    return el.type === 'line' || k === 'rule' || k === 'rectangle' || k === 'frame' || k === 'ornament';
  }
  return false;
}

/** the frame's part on its own side of the spine (null: it doesn't cross it) */
function spineCut(el: BookElement, side: 'left' | 'right', pageWidthMm: number): { x0: number; x1: number } | null {
  const x = Number(el.xMm) || 0;
  const w = Number(el.widthMm) || 0;
  if (side === 'left' && x + w > pageWidthMm + 1e-6) return { x0: 0, x1: Math.max(0, pageWidthMm - x) };
  if (side === 'right' && x < -1e-6) return { x0: Math.min(w, -x), x1: w };
  return null;
}

/** the frame's part between lo and hi, mm across its page (null: it is all inside) */
function rangeCut(el: BookElement, lo: number, hi: number): { x0: number; x1: number } | null {
  const x = Number(el.xMm) || 0;
  const w = Number(el.widthMm) || 0;
  if (x >= lo - 1e-6 && x + w <= hi + 1e-6) return null;
  return { x0: Math.min(w, Math.max(0, lo - x)), x1: Math.max(0, Math.min(w, hi - x)) };
}

function crossesSpine(el: BookElement, side: 'left' | 'right', pageWidthMm: number): boolean {
  const w = Number(el.widthMm) || 0;
  const h = Number(el.heightMm) || 0;
  const r = ((Number(el.rotation) || 0) * Math.PI) / 180;
  const ex = (Math.abs(Math.cos(r)) * w + Math.abs(Math.sin(r)) * h) / 2;
  const cx = (Number(el.xMm) || 0) + w / 2;
  return side === 'left' ? cx + ex > pageWidthMm + 0.01 : cx - ex < -0.01;
}

function stack<T extends { el: BookElement }>(list: T[]): T[] {
  return list
    .map((f, i) => ({ f, i }))
    .sort((a, b) => (Number(a.f.el.zIndex) || 0) - (Number(b.f.el.zIndex) || 0) || a.i - b.i)
    .map((x) => x.f);
}

/** a page's frames, back first; on a facing page (`facing`: its spread has a page on the other side of the spine)
    cut at the spine (a master spread's pages too: a master frame shows on the pages it is applied to; a master page is
    no spread, so a spread frame there is cut like any frame) */
export function pageFrames(elements: BookElement[], side: 'left' | 'right', pageWidthMm: number, facing: boolean): { frames: SpreadFrame[]; pastSpine: BookElement[] } {
  const pastSpine: BookElement[] = [];
  const frames: SpreadFrame[] = stack((elements || []).map((el) => ({ el }))).map(({ el }) => {
    if (!facing) return { el };
    const cut = cuttable(el) ? spineCut(el, side, pageWidthMm) : null;
    if (cut && cut.x1 - cut.x0 > 0.01) return { el, clipMm: cut };
    if (!el.hidden && crossesSpine(el, side, pageWidthMm)) pastSpine.push(el);
    return { el };
  });
  return { frames, pastSpine };
}

/**
 * The frames each page of a spread draws, in stacking order (back first), from pageFaces.drawnPage: a left page's
 * spread frames whole (spans), the right page's ghosts of them left out, every other frame cut at the spine where a
 * facing page is, and a spread frame with no facing page cut to its page and bleed.
 */
export function framesOfSpread(project: BookProject, spread: PlannedSpread): SpreadPageFrames[] {
  const facing = spread.indexes.length === 2;
  return spread.indexes.map((pageIndex, slot) => {
    const page = project.pages[pageIndex];
    const side: 'left' | 'right' = slot === 0 ? 'left' : 'right';
    const dim = getEffectivePageDimensions(page, project.dimensions);
    const pw = Number(dim.widthMm) || 0;
    const bleed = Math.max(0, Number(dim.bleedMm) || 0);
    const drawn = stack(drawnPage(project, pageRef(page.id), page)?.frames || []);
    const pastSpine: BookElement[] = [];
    const noFacing: BookElement[] = [];
    const frames: SpreadFrame[] = [];
    for (const f of drawn) {
      /* the right page's copy of the left page's spread frame: written once, from the left page */
      if (f.ghost || f.ownerPageId !== page.id) continue;
      const el = f.el;
      if (isSpreadFrame(el)) {
        const pair = spreadOf(project, page.id);
        if (pair && facing && slot === 0 && pair.left.id === page.id && pair.right.id === project.pages[spread.indexes[1]]?.id) {
          frames.push({ el, spans: true });
          continue;
        }
        /* no facing page in the editor: drawn on its own page only, as far as its bleed (the spine where InDesign has
           a facing page) */
        if (!el.hidden) noFacing.push(el);
        const lo = facing && side === 'right' ? 0 : -bleed;
        const hi = facing && side === 'left' ? pw : pw + bleed;
        const cut = cuttable(el) ? rangeCut(el, lo, hi) : null;
        if (cut && cut.x1 - cut.x0 > 0.01) frames.push({ el, clipMm: cut });
        else frames.push({ el });
        continue;
      }
      if (!facing) {
        frames.push({ el });
        continue;
      }
      const cut = cuttable(el) ? spineCut(el, side, pw) : null;
      if (cut && cut.x1 - cut.x0 > 0.01) frames.push({ el, clipMm: cut });
      else {
        if (!el.hidden && crossesSpine(el, side, pw)) pastSpine.push(el);
        frames.push({ el });
      }
    }
    return {
      pageIndex,
      frames,
      pastSpine,
      noFacing,
      drawn: drawn.map((f) => ({
        id: f.el.id,
        ghost: !!f.ghost || f.ownerPageId !== page.id,
        el: f.dxMm ? { ...f.el, xMm: (Number(f.el.xMm) || 0) + f.dxMm } : f.el,
      })),
    };
  });
}

/**
 * The spread's items in InDesign's one stacking list, back first: { slot: 0 for the left page, 1 for the right; at:
 * the frame's place in that page's frames }. A page alone, or a spread with no photo across it: the left page's items,
 * then the right page's. A photo across the spread: the right page's items under its ghost go before it, those over
 * it after (see above); a ghost the right page's stack has out of the left page's order is passed and its photo stays
 * where it is on the left.
 */
export function spreadItemOrder(pages: SpreadPageFrames[]): Array<{ slot: number; at: number }> {
  const out: Array<{ slot: number; at: number }> = [];
  const [left, right] = pages;
  if (!left) return out;
  const leftOut = left.frames.map((_, at) => ({ slot: 0, at }));
  if (!right) return leftOut;
  const rightAt = new Map(right.frames.map((f, at) => [f.el.id, at]));
  /* the right page's stack as the editor draws it: its own items (by their place in its frames) and the ghosts */
  const rightSeq = right.drawn
    .map((d) => (d.ghost ? { ghost: d.id } : rightAt.has(d.id) ? { at: rightAt.get(d.id) as number } : null))
    .filter(Boolean) as Array<{ ghost?: string; at?: number }>;
  let r = 0;
  left.frames.forEach((f, at) => {
    if (f.spans) {
      const g = rightSeq.findIndex((x, k) => k >= r && x.ghost === f.el.id);
      if (g >= 0) {
        for (; r < g; r++) if (rightSeq[r].at !== undefined) out.push({ slot: 1, at: rightSeq[r].at as number });
        r = g + 1;
      }
    }
    out.push({ slot: 0, at });
  });
  for (; r < rightSeq.length; r++) if (rightSeq[r].at !== undefined) out.push({ slot: 1, at: rightSeq[r].at as number });
  /* anything the right page draws that its stack did not list (never: drawnPage lists every frame) */
  const seen = new Set(out.filter((o) => o.slot === 1).map((o) => o.at));
  right.frames.forEach((_, at) => {
    if (!seen.has(at)) out.push({ slot: 1, at });
  });
  return out;
}
