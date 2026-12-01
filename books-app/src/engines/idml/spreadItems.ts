/* Which pages share a spread in the InDesign package, and which frames each page of a spread draws.
   Spreads follow the book's facing pages exactly as the editor pairs them (App.tsx visiblePages, pdfEngine
   planSheets, pageTurn spreadIndexOf): page 1 alone on the right (InDesign's BindingLocation 0), then pages 2–3,
   4–5… (an odd index is a left page), and a last left page alone.

   framesOfSpread() is the one place a spread's page items come from. Today each page draws its own frames, cut at the
   spine as the editor and the PDF cut them (a full-bleed photo on a left page ends at the spine in InDesign too, not
   3 mm into the facing page): a frame that isn't turned is drawn only up to the spine (its photo or chart stays
   where it was; only the frame's edge moves), and the rest (text, ovals, triangles, turned frames) are left as they
   are and README.txt names their pages. This is where the batch-2 seams plug in when they land:
     - one photo across a spread (el.spread on a left-page photo, shape or line, its xMm measured from the left page's
       trim-left and able to run to 2W + bleed): keep it on the left page, where it is written once as one Rectangle
       across both pages (its position is from the left page's origin, so it crosses the spine by itself), and leave
       out the copy the right page draws of it (pageFaces.drawnPage's ghost frames);
     - the cover wrap is not a page of this book: it is written by cover.ts as its own package (Name-cover.idml). */
import type { BookElement, BookProject } from '../../types/bookstudio';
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
    of it drawn (mm across the frame from its own left edge, before any turn): the frame is cut at the spine there */
export interface SpreadFrame {
  el: BookElement;
  clipMm?: { x0: number; x1: number };
}

/** a page of a spread and the frames it draws, back first */
export interface SpreadPageFrames {
  pageIndex: number;
  frames: SpreadFrame[];
  /** frames that run past the spine and can't be cut there (text, ovals, triangles, turned frames) */
  pastSpine: BookElement[];
}

/* frames whose edge can move to the spine without changing what shows: photos, charts, rectangles and lines */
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

function crossesSpine(el: BookElement, side: 'left' | 'right', pageWidthMm: number): boolean {
  const w = Number(el.widthMm) || 0;
  const h = Number(el.heightMm) || 0;
  const r = ((Number(el.rotation) || 0) * Math.PI) / 180;
  const ex = (Math.abs(Math.cos(r)) * w + Math.abs(Math.sin(r)) * h) / 2;
  const cx = (Number(el.xMm) || 0) + w / 2;
  return side === 'left' ? cx + ex > pageWidthMm + 0.01 : cx - ex < -0.01;
}

/** a page's frames, back first; on a facing page (`facing`: its spread has a page on the other side of the spine)
    cut at the spine (a master spread's pages too: a master frame shows on the pages it is applied to) */
export function pageFrames(elements: BookElement[], side: 'left' | 'right', pageWidthMm: number, facing: boolean): { frames: SpreadFrame[]; pastSpine: BookElement[] } {
  const pastSpine: BookElement[] = [];
  const frames: SpreadFrame[] = (elements || [])
    .map((el, i) => ({ el, i }))
    .sort((a, b) => (Number(a.el.zIndex) || 0) - (Number(b.el.zIndex) || 0) || a.i - b.i)
    .map(({ el }) => {
      if (!facing) return { el };
      const cut = cuttable(el) ? spineCut(el, side, pageWidthMm) : null;
      if (cut && cut.x1 - cut.x0 > 0.01) return { el, clipMm: cut };
      if (!el.hidden && crossesSpine(el, side, pageWidthMm)) pastSpine.push(el);
      return { el };
    });
  return { frames, pastSpine };
}

/**
 * The frames each page of a spread draws, in stacking order (back first), cut at the spine where a facing page is.
 * Today: each page's own frames. When one photo across a spread lands (el.spread), it stays on its left page here,
 * uncut, and the right page leaves out its copy, so the writer places it once, across both pages.
 */
export function framesOfSpread(project: BookProject, spread: PlannedSpread, widthOf: (pageIndex: number) => number): SpreadPageFrames[] {
  const facing = spread.indexes.length === 2;
  return spread.indexes.map((pageIndex, slot) => {
    const page = project.pages[pageIndex];
    const { frames, pastSpine } = pageFrames(page?.elements || [], slot === 0 ? 'left' : 'right', widthOf(pageIndex), facing);
    return { pageIndex, frames, pastSpine };
  });
}
