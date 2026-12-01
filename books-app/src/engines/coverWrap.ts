/* The cover as it is drawn, found and changed (Books batch 2, docs/bookstudio/BATCH2-PLAN.md A: the softcover wrap).

   BookProject.cover (types/bookstudio.ts BookCover) holds ONE outside wrap page (back | spine | front, its frames in mm
   from the back panel's trim-left, (2W + S) × H) and, when they are printed, the inside front and back pages (W × H).
   The wrap's geometry (folds, panels, hinge, glue, safe zones) is functions/lib/book-cover.js coverGeometry, never
   stored; so is the spine width (spineOf: the inner pages and the print settings, or the printer's own width).

   The spine moves the frames. The wrap's frames are stored as they were laid out (cover.layoutSpineMm); they are drawn
   and found at the spine as it is now (book-cover.js placeCoverFrames: back 0, spine half the change, front the whole
   change; a photo across the wrap stretches). So a Content editor adding pages changes no design, and the front panel
   still sits beside the spine. The wrap found (findCoverPage) is the page as it is now, sized by its
   dimensionsOverride (2W + S): everything in the editor (the canvas, Properties, align, snap) sees one set of
   positions. A change to it (mapCoverPage) that moves, resizes, turns, adds or removes a frame is a Designer's layout:
   the positions as they are now are written back and layoutSpineMm becomes the spine as it is now. Any other change
   (words, a photo, a colour) keeps the stored positions, so it never counts as a design change by itself.

   The reading sequence (pageFaces.readingSequence): front cover (the wrap's front panel), inside front cover, page 1 …,
   inside back cover, back cover (the back panel). Two faces come before page 1, so every inner page keeps its side;
   after a book with an odd number of pages a blank verso comes first, so the back cover is always a left-hand face. An
   inside page the cover does not print is drawn as unprinted card.

   Also here: the snap lines of the wrap (its folds, hinges, safe zones), the stand-in book the canvas's page grid and
   snapping use for a cover page, the cover's design checks and pre-export checks, a book resized with its cover, and
   the preview's spreads in reading order. Pure functions of the book (no React, no DOM): functions/lib/books-cover.test.js
   runs them. */
import type {
  BindingType,
  BookCover,
  BookElement,
  BookPage,
  BookProject,
  PageDimensions,
  PreflightIssue,
  ResizeStrategy,
} from '../types/bookstudio';
import { ownFrames, sideOfReadingIndex, type BookFaces, type DrawnFrame, type DrawnPage, type PageRef } from './pageFaces';
import type { DesignCheckModule, DesignFinding } from './designCheck';
import type { PreflightModule } from './preflightEngine';
import type { SnapLine } from './snap';
import { clipAtFold, coverGeometryOf, placeCoverFrames, spineOf, type CoverGeometry, type CoverRect } from '../services/bookCover';
import { transformPageElementsForResize } from './dimensionEngine';
import { isMissingPhoto } from './exportGate';

/** Which of the cover's pages: the outside wrap, or an inside page. */
export type CoverSlot = 'outside' | 'insideFront' | 'insideBack';

/** The ids of the reading sequence's faces that are not a page the book holds: an inside page the cover does not
    print, and the blank verso after an odd last page. Never stored. */
export const COVER_FACE_IDS = {
  insideFront: 'cover_face_inside_front',
  insideBack: 'cover_face_inside_back',
  blankVerso: 'cover_face_blank_verso',
} as const;

/* how a text frame's words are measured for the pre-export check (textEngine.measureTextOverflow, handed in by
   preflightEngine.ts): this file stays free of the text engine, so the design check and the template books bundle
   without it */
let textOverflows: ((el: BookElement) => boolean) | null = null;
/** The pre-export check hands in how a text frame's words are measured (its own measure, the real font). */
export function setCoverTextMeasure(fn: ((el: BookElement) => boolean) | null): void {
  textOverflows = fn;
}

/** Words on the spine need at least this much spine, mm (most printers' rule). */
export const MIN_SPINE_TEXT_MM = 5;

/* a book with no cover (absent, null, or not one): nothing to find, change or draw */
function coverOf(book: BookFaces | null | undefined): BookCover | null {
  const c = book && book.cover;
  return c && typeof c === 'object' && c.outside && typeof c.outside === 'object' && Array.isArray(c.outside.elements) ? c : null;
}
function innerCount(book: BookFaces): number {
  return Array.isArray(book.pages) ? book.pages.length : 0;
}
const num = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const r1 = (v: number): string => (Math.round(v * 10) / 10).toFixed(1);
const round = (v: number): number => Math.round(v * 1e4) / 1e4;

/** The cover's slot a page id names (null: not one of the cover's pages). */
export function coverSlotOf(book: BookFaces, pageId: string): CoverSlot | null {
  const c = coverOf(book);
  if (!c || !pageId) return null;
  if (c.outside.id === pageId) return 'outside';
  if (c.insideFront && c.insideFront.id === pageId) return 'insideFront';
  if (c.insideBack && c.insideBack.id === pageId) return 'insideBack';
  return null;
}

/** A page id is one of the cover's own pages (the outside wrap or a printed inside page). */
export function isCoverPageId(book: BookFaces, pageId: string): boolean {
  return coverSlotOf(book, pageId) !== null;
}

/** What each cover page is called. */
export const COVER_SLOT_LABEL: Record<CoverSlot, string> = {
  outside: 'Outside (back, spine and front)',
  insideFront: 'Inside front cover',
  insideBack: 'Inside back cover',
};

/* ---------- the outside wrap as it is now ---------- */
interface WrapNow {
  page: BookPage;
  dim: PageDimensions;
  g: CoverGeometry;
}
/* kept per stored wrap page while the size and spine are the same: drawn again, the same objects (memoised drawers) */
const WRAP = new WeakMap<BookPage, { key: string; dims: PageDimensions; now: WrapNow }>();

function wrapDim(book: PageDimensions, g: CoverGeometry): PageDimensions {
  return {
    ...book,
    widthMm: g.widthMm,
    heightMm: g.heightMm,
    orientation: 'landscape',
    rotation: 0,
    margins: { top: 0, bottom: 0, inner: 0, outer: 0 },
    gutterMm: 0,
    safeAreaMm: 0,
    columns: 1,
    columnGapMm: 0,
    baselineGridMm: 0,
    spreadMode: 'single',
  };
}

function wrapNow(book: BookFaces): WrapNow | null {
  const cover = coverOf(book);
  const dims = book.dimensions as PageDimensions | undefined;
  if (!cover || !dims) return null;
  const g = coverGeometryOf(book as Partial<BookProject>);
  const W = num(dims.widthMm);
  const key = `${g.widthMm}|${g.heightMm}|${g.spineMm}|${g.bleedMm}|${g.hingeMm}|${g.glueMm}|${cover.layoutSpineMm}|${W}`;
  const kept = WRAP.get(cover.outside);
  if (kept && kept.key === key && kept.dims === dims) return kept.now;
  const dim = wrapDim(dims, g);
  const elements = placeCoverFrames(cover.outside.elements, W, num(cover.layoutSpineMm), g.spineMm);
  const page: BookPage = { ...cover.outside, elements, dimensionsOverride: dim };
  const now = { page, dim, g };
  WRAP.set(cover.outside, { key, dims, now });
  return now;
}

/** The book's cover geometry as it is now (null: the book has no cover). */
export function coverGeometryNow(book: BookFaces): CoverGeometry | null {
  const n = wrapNow(book);
  return n ? n.g : null;
}

/** "Spine 14.2 mm · 160 pages": the spine as it is now and the inner pages it is worked out from. */
export function coverSpineLabel(book: BookFaces): string {
  const pages = innerCount(book);
  const override = coverOf(book)?.spineOverrideMm;
  const spine = spineOf(book as Partial<BookProject>);
  return `Spine ${r1(spine)} mm · ${pages} ${pages === 1 ? 'page' : 'pages'}${override != null ? " (the printer's width)" : ''}`;
}

/* ---------- the reading sequence's cover faces ---------- */
/** The cover's faces a reader meets before page 1: the front cover, then the inside front cover. */
export function coverFacesBefore(book: BookFaces): PageRef[] {
  const c = coverOf(book);
  if (!c) return [];
  return [{ pageId: c.outside.id, panel: 'front' }, { pageId: c.insideFront ? c.insideFront.id : COVER_FACE_IDS.insideFront }];
}

/** The cover's faces a reader meets after the last page: a blank verso after an odd last page, the inside back cover,
    the back cover. */
export function coverFacesAfter(book: BookFaces): PageRef[] {
  const c = coverOf(book);
  if (!c) return [];
  const out: PageRef[] = [];
  if (innerCount(book) % 2 === 1) out.push({ pageId: COVER_FACE_IDS.blankVerso });
  out.push({ pageId: c.insideBack ? c.insideBack.id : COVER_FACE_IDS.insideBack });
  out.push({ pageId: c.outside.id, panel: 'back' });
  return out;
}

/** One of the cover's pages by its id (the outside wrap as it is now, sized 2W + S; an inside page); null: not a cover
    page. */
export function findCoverPage(book: BookFaces, pageId: string): BookPage | null {
  const slot = coverSlotOf(book, pageId);
  if (!slot) return null;
  if (slot === 'outside') return wrapNow(book)?.page || null;
  return (coverOf(book) as BookCover)[slot] || null;
}

/** Every page the cover holds, as found (the outside wrap first). */
export function coverPagesOf(book: BookFaces): Array<{ slot: CoverSlot; page: BookPage }> {
  const c = coverOf(book);
  if (!c) return [];
  const out: Array<{ slot: CoverSlot; page: BookPage }> = [];
  const w = wrapNow(book);
  if (w) out.push({ slot: 'outside', page: w.page });
  if (c.insideFront) out.push({ slot: 'insideFront', page: c.insideFront });
  if (c.insideBack) out.push({ slot: 'insideBack', page: c.insideBack });
  return out;
}

const GEOMETRY: Array<keyof BookElement> = ['xMm', 'yMm', 'widthMm', 'heightMm', 'rotation'];
/* the same frames in the same places (their words, photos and looks aside) */
function sameGeometry(a: BookElement[], b: BookElement[]): boolean {
  if (a.length !== b.length) return false;
  const byId = new Map(a.map((el) => [el.id, el]));
  if (byId.size !== a.length) return false;
  for (const el of b) {
    const was = byId.get(el.id);
    if (!was) return false;
    if (GEOMETRY.some((k) => num(was[k]) !== num(el[k]))) return false;
  }
  return true;
}

/** The book with one of the cover's pages changed (`change` gets it as findCoverPage finds it); null: `pageId` is not a
    cover page. The wrap keeps its stored positions unless the change moved, resized, turned, added or removed a
    frame; then the positions as they are now are written back and the layout is for the spine as it is now. */
export function mapCoverPage<B extends BookFaces>(book: B, pageId: string, change: (page: BookPage) => BookPage): B | null {
  const slot = coverSlotOf(book, pageId);
  if (!slot) return null;
  const cover = coverOf(book) as BookCover;
  if (slot !== 'outside') {
    const next = change(cover[slot] as BookPage);
    return { ...book, cover: { ...cover, [slot]: next } };
  }
  const now = wrapNow(book);
  if (!now) return null;
  const after = change(now.page);
  if (after === now.page) return { ...book };
  const stored = cover.outside;
  const { dimensionsOverride: _size, ...rest } = after;
  void _size;
  let outside: BookPage;
  let layoutSpineMm = cover.layoutSpineMm;
  const els = Array.isArray(after.elements) ? after.elements : [];
  if (sameGeometry(now.page.elements, els)) {
    /* words, photos and looks: the stored frames' places stay (an unchanged frame is the stored one itself) */
    const at = new Map(now.page.elements.map((el, i) => [el, i]));
    const storedById = new Map(stored.elements.map((el) => [el.id, el]));
    outside = {
      ...rest,
      elements: els.map((el) => {
        const i = at.get(el);
        if (i !== undefined) return stored.elements[i];
        const s0 = storedById.get(el.id);
        return s0 && (s0.xMm !== el.xMm || s0.widthMm !== el.widthMm) ? { ...el, xMm: s0.xMm, widthMm: s0.widthMm } : el;
      }),
    };
  } else {
    /* a Designer's layout: as it is now, for the spine as it is now */
    outside = { ...rest, elements: els };
    layoutSpineMm = now.g.spineMm;
  }
  if (stored.dimensionsOverride !== undefined) outside.dimensionsOverride = stored.dimensionsOverride;
  return { ...book, cover: { ...cover, outside, layoutSpineMm } };
}

/** The cover laid out for the spine as it is now: its frames where they are drawn, layoutSpineMm the spine now (the
    design check's fix; a Designer's change). The same book when nothing moves. */
export function layoutCoverForSpine<B extends BookFaces>(book: B): B {
  const cover = coverOf(book);
  const now = wrapNow(book);
  if (!cover || !now || Math.abs(num(cover.layoutSpineMm) - now.g.spineMm) < 1e-6) return book;
  return { ...book, cover: { ...cover, outside: { ...cover.outside, elements: now.page.elements }, layoutSpineMm: now.g.spineMm } };
}

/* ---------- drawing ---------- */
/** A frame's box as it is drawn (turned frames: the box around the turned frame). */
export function frameBox(el: BookElement): CoverRect {
  const w = num(el.widthMm), h = num(el.heightMm), r = (num(el.rotation) * Math.PI) / 180;
  const bw = Math.abs(w * Math.cos(r)) + Math.abs(h * Math.sin(r));
  const bh = Math.abs(w * Math.sin(r)) + Math.abs(h * Math.cos(r));
  const cx = num(el.xMm) + w / 2, cy = num(el.yMm) + h / 2;
  return { x: cx - bw / 2, y: cy - bh / 2, w: bw, h: bh };
}
const overlapsX = (b: CoverRect, x0: number, x1: number) => b.x < x1 && b.x + b.w > x0;

interface PanelFace {
  page: BookPage;
  dim: PageDimensions;
  frames: DrawnFrame[];
}
const PANELS = new WeakMap<BookPage, Partial<Record<'front' | 'spine' | 'back', PanelFace>>>();
function panelFace(book: BookFaces, now: WrapNow, panel: 'front' | 'spine' | 'back'): PanelFace {
  const kept = PANELS.get(now.page) || {};
  const hit = kept[panel];
  if (hit) return hit;
  const rect = now.g.panels[panel];
  const b = now.g.bleedMm;
  const dims = book.dimensions as PageDimensions;
  const dim: PageDimensions = panel === 'spine' ? { ...now.dim, widthMm: rect.w, orientation: 'portrait' } : dims;
  const els = now.page.elements.filter((el) => overlapsX(frameBox(el), rect.x - b, rect.x + rect.w + b));
  const { dimensionsOverride: _wrap, ...base } = now.page;
  void _wrap;
  const page: BookPage = panel === 'spine' ? { ...base, elements: els, dimensionsOverride: dim } : { ...base, elements: els };
  const frames = els.map((el) => ({ el, ownerPageId: now.page.id, dxMm: -rect.x, ghost: false }));
  const face = { page, dim, frames };
  PANELS.set(now.page, { ...kept, [panel]: face });
  return face;
}

/* an inside page the cover does not print (unprinted card), or the blank verso after an odd last page */
const BLANKS = new WeakMap<object, Record<string, BookPage>>();
function blankFace(book: BookFaces, id: string): BookPage {
  const key = (book.cover || book) as object;
  const kept = BLANKS.get(key) || {};
  if (kept[id]) return kept[id];
  const paper = (book as Partial<BookProject>).designSystem?.colors?.paper || '#FFFFFF';
  const page: BookPage =
    id === COVER_FACE_IDS.blankVerso
      ? { id, orderIndex: -1, label: 'Blank', role: 'blank', backgroundColor: paper, elements: [] }
      : {
          id,
          orderIndex: -1,
          label: id === COVER_FACE_IDS.insideFront ? 'Inside front cover (unprinted)' : 'Inside back cover (unprinted)',
          role: id === COVER_FACE_IDS.insideFront ? 'inside_front_cover' : 'inside_back_cover',
          backgroundColor: '#FFFFFF',
          elements: [],
        };
  BLANKS.set(key, { ...kept, [id]: page });
  return page;
}

/** A cover page or panel as it is drawn: the wrap (its frames moved to the spine as it is now), a panel of it alone as
    the reader meets it, an inside page; null: `ref` is not the cover's. */
export function drawnCoverPage(book: BookFaces, ref: PageRef): DrawnPage | null {
  const cover = coverOf(book);
  if (!cover || !ref || !book.dimensions) return null;
  const n = innerCount(book);
  const afterInner = 2 + n + (n % 2);
  const dims = book.dimensions as PageDimensions;
  const face = (page: BookPage, readingIndex: number): DrawnPage => ({
    ref,
    page,
    dim: page.dimensionsOverride || dims,
    number: null,
    readingIndex,
    side: sideOfReadingIndex(readingIndex),
    frames: ownFrames(page),
  });
  if (ref.pageId === cover.outside.id) {
    const now = wrapNow(book);
    if (!now) return null;
    if (!ref.panel) return { ref, page: now.page, dim: now.dim, number: null, readingIndex: 0, side: 'right', frames: ownFrames(now.page) };
    const p = panelFace(book, now, ref.panel);
    const readingIndex = ref.panel === 'front' ? 0 : ref.panel === 'back' ? afterInner + 1 : -1;
    return { ref, page: p.page, dim: p.dim, number: null, readingIndex, side: ref.panel === 'back' ? 'left' : 'right', frames: p.frames };
  }
  if (ref.panel) return null;
  if (cover.insideFront && ref.pageId === cover.insideFront.id) return face(cover.insideFront, 1);
  if (cover.insideBack && ref.pageId === cover.insideBack.id) return face(cover.insideBack, afterInner);
  if (ref.pageId === COVER_FACE_IDS.insideFront && !cover.insideFront) return face(blankFace(book, ref.pageId), 1);
  if (ref.pageId === COVER_FACE_IDS.insideBack && !cover.insideBack) return face(blankFace(book, ref.pageId), afterInner);
  if (ref.pageId === COVER_FACE_IDS.blankVerso && n % 2 === 1) return face(blankFace(book, ref.pageId), 2 + n);
  return null;
}

/** What a reader calls a face: "Front cover", "Inside front cover", "Page 3", "Inside back cover", "Back cover". */
export function faceName(book: BookFaces, ref: PageRef): string {
  const c = coverOf(book);
  if (c && ref.pageId === c.outside.id) return ref.panel === 'back' ? 'Back cover' : ref.panel === 'spine' ? 'Spine' : ref.panel === 'front' ? 'Front cover' : 'Cover';
  if (c && (ref.pageId === COVER_FACE_IDS.insideFront || (c.insideFront && ref.pageId === c.insideFront.id))) return 'Inside front cover';
  if (c && (ref.pageId === COVER_FACE_IDS.insideBack || (c.insideBack && ref.pageId === c.insideBack.id))) return 'Inside back cover';
  if (ref.pageId === COVER_FACE_IDS.blankVerso) return 'Blank page';
  const i = (Array.isArray(book.pages) ? book.pages : []).findIndex((p) => p && p.id === ref.pageId);
  return i >= 0 ? `Page ${i + 1}` : '';
}

/** The reading indexes shown together in the preview at a reading index: the front cover alone (on the right), then
    facing pairs, the back cover alone at the end (on the left); one face at a time in single view. */
export function readingGroupAt(count: number, readingIndex: number, spreads: boolean): number[] {
  if (count <= 0) return [];
  const i = Math.max(0, Math.min(count - 1, Math.round(readingIndex)));
  if (!spreads || i === 0) return [i];
  const left = i % 2 === 1 ? i : i - 1;
  return left + 1 < count ? [left, left + 1] : [left];
}

/* ---------- the page grid and snapping for a cover page ---------- */
const FACE_IDS: string[] = Object.values(COVER_FACE_IDS);
/** For a cover page (or a face of the reading sequence that is not an inner page), a stand-in book whose page `index`
    is that page as found (so the canvas's page grid and Smart Snap read its size, its margins on the right sides and
    its frames), and which of the cover's pages it is; null for an inner page. */
export function coverGridBook(book: BookProject, pageId: string): { book: BookProject; index: number; slot: CoverSlot | null } | null {
  const slot = coverSlotOf(book, pageId);
  let page = slot ? findCoverPage(book, pageId) : null;
  if (!slot && coverOf(book) && FACE_IDS.includes(pageId)) page = drawnCoverPage(book, { pageId })?.page || null;
  if (!page) return null;
  /* index 1: a left-hand page (the inside front, binding on its right); 2: a right-hand one (the inside back) */
  const right = slot === 'insideBack' || pageId === COVER_FACE_IDS.insideBack;
  return { book: { ...book, pages: [page, page, page] }, index: right ? 2 : 1, slot };
}

/** More lines a frame on a cover page snaps to, in the page's mm: the wrap's folds, hinges, safe zones and each panel's
    centre; the glue area's edge on an inside page. */
export function coverSnapLines(book: BookFaces, pageId: string): SnapLine[] {
  const slot = coverSlotOf(book, pageId);
  if (!slot) return [];
  const g = coverGeometryNow(book);
  if (!g) return [];
  const out: SnapLine[] = [];
  const x = (pos: number, kind: SnapLine['kind']) => out.push({ axis: 'x', pos, kind });
  const y = (pos: number, kind: SnapLine['kind']) => out.push({ axis: 'y', pos, kind });
  const W = g.panels.back.w;
  if (slot === 'outside') {
    g.folds.forEach((f) => x(f, 'trim'));
    g.hinges.forEach((h) => x(h, 'margin'));
    for (const k of ['back', 'spine', 'front'] as const) {
      const s = g.safe[k];
      if (s.w > 0) {
        x(s.x, 'margin');
        x(s.x + s.w, 'margin');
      }
    }
    x(g.panels.back.x + W / 2, 'page-centre');
    x(g.panels.front.x + W / 2, 'page-centre');
    y(g.safe.front.y, 'margin');
    y(g.safe.front.y + g.safe.front.h, 'margin');
  } else {
    x(slot === 'insideFront' ? W - g.glueMm : g.glueMm, 'margin');
  }
  return out;
}

/* ---------- the book resized (Document Setup) ---------- */
/** The book's cover after its page size changes from `from` to `to`: the back and front panels' frames resized as a
    page's are (the front panel moved with the new width), the spine's frames kept on the spine at the same height in
    the page; the inside pages as pages. The same book when it has no cover. */
export function resizeCover<B extends Partial<BookProject>>(book: B, from: PageDimensions, to: PageDimensions, strategy: ResizeStrategy): B {
  const cover = book.cover;
  if (!cover || !cover.outside || !from || !to) return book;
  const W0 = num(from.widthMm), W1 = num(to.widthMm), L = num(cover.layoutSpineMm);
  /* the wrap's size is the page's: the same width and height, nothing to move */
  if (W0 === W1 && num(from.heightMm) === num(to.heightMm)) return book;
  const sy = strategy === 'preserve' ? 1 : num(to.heightMm) / Math.max(1, num(from.heightMm));
  const elements = cover.outside.elements.map((el) => {
    const b = frameBox(el);
    const cx = b.x + b.w / 2;
    if (cx < W0) return transformPageElementsForResize([el], from, to, strategy)[0];
    if (cx > W0 + L) {
      const moved = transformPageElementsForResize([{ ...el, xMm: el.xMm - W0 - L }], from, to, strategy)[0];
      return { ...moved, xMm: round(moved.xMm + W1 + L) };
    }
    const cy = el.yMm + el.heightMm / 2;
    return { ...el, xMm: round(el.xMm + W1 - W0), yMm: round(el.yMm + cy * sy - cy) };
  });
  const next: BookCover = { ...cover, outside: { ...cover.outside, elements } };
  if (cover.insideFront) next.insideFront = { ...cover.insideFront, elements: transformPageElementsForResize(cover.insideFront.elements, from, to, strategy) };
  if (cover.insideBack) next.insideBack = { ...cover.insideBack, elements: transformPageElementsForResize(cover.insideBack.elements, from, to, strategy) };
  return { ...book, cover: next };
}

/* ---------- checks ---------- */
const WORD_TYPES = new Set(['text', 'header', 'footer', 'pageNumber', 'logo']);
const isWords = (el: BookElement) => WORD_TYPES.has(el.type) && !el.hidden && String(el.text || '').trim() !== '';
const frameName = (el: BookElement) => `"${String(el.name || el.type || 'Frame').slice(0, 60)}"`;
const EDGE = 0.05;

export interface CoverFinding {
  kind: 'fold' | 'hinge' | 'spine-wide' | 'spine-narrow' | 'glue' | 'glue-background' | 'spine-edge';
  pageId: string;
  el?: BookElement;
  slot: CoverSlot;
  detail: string;
}

/** What is wrong with where things sit on the cover (both checks list these): words across a fold or in a hinge, spine
    words wider than the spine (or a spine too narrow for words), and anything printed in the glue area inside. */
export function coverPlacementFindings(book: BookFaces): CoverFinding[] {
  const out: CoverFinding[] = [];
  const now = wrapNow(book);
  const cover = coverOf(book);
  if (!now || !cover) return out;
  const g = now.g;
  const [f0, f1] = g.folds;
  /* a photo or shape of the back or front panel running a bleed's width onto the spine (minor gaps, 1 Dec 2026): made
     on a single cover page, where that edge was bleed (clipAtFold; a book moved onto the cover format since then has it
     clipped already) */
  for (const el of now.page.elements) {
    if (el.hidden || isWords(el)) continue;
    const side = clipAtFold(el, f0, 'back', g.bleedMm) !== el ? 'back' : clipAtFold(el, f1, 'front', g.bleedMm) !== el ? 'front' : null;
    if (!side) continue;
    const over = side === 'back' ? el.xMm + el.widthMm - f0 : f1 - el.xMm;
    out.push({
      kind: 'spine-edge',
      pageId: now.page.id,
      el,
      slot: 'outside',
      detail: `${frameName(el)} runs ${r1(over)} mm past the fold onto the spine. On a single ${side} cover page that edge was bleed; on the wrap it prints on the spine.`,
    });
  }
  for (const el of now.page.elements) {
    if (!isWords(el)) continue;
    const b = frameBox(el);
    const x0 = b.x, x1 = b.x + b.w, cx = (x0 + x1) / 2;
    /* words centred on the spine are the spine's (wider than it, or a spine too narrow for words); others must keep
       off the folds and out of the hinges */
    if (cx > f0 && cx < f1) {
      const room = g.spineMm - 2 * g.spineSafeMm;
      if (b.w > room + EDGE)
        out.push({
          kind: 'spine-wide',
          pageId: now.page.id,
          el,
          slot: 'outside',
          detail: `${frameName(el)} is ${r1(b.w)} mm across; the spine is ${r1(g.spineMm)} mm, and its words keep ${r1(g.spineSafeMm)} mm from each fold (${r1(Math.max(0, room))} mm of room).`,
        });
      else if (g.spineMm < MIN_SPINE_TEXT_MM)
        out.push({
          kind: 'spine-narrow',
          pageId: now.page.id,
          el,
          slot: 'outside',
          detail: `The spine is ${r1(g.spineMm)} mm wide. Most printers need at least ${MIN_SPINE_TEXT_MM} mm for words on the spine, because the spine can shift by a millimetre or so in binding.`,
        });
      continue;
    }
    const crosses = g.folds.find((f) => x0 < f - EDGE && x1 > f + EDGE);
    if (crosses !== undefined) {
      out.push({ kind: 'fold', pageId: now.page.id, el, slot: 'outside', detail: `${frameName(el)} runs across a spine fold (${r1(crosses)} mm from the back's edge): the fold would crease its words.` });
      continue;
    }
    const inHinge = (x0 < f0 && x1 > g.hinges[0] + EDGE) || (x1 > f1 && x0 < g.hinges[1] - EDGE);
    if (inHinge)
      out.push({
        kind: 'hinge',
        pageId: now.page.id,
        el,
        slot: 'outside',
        detail: `${frameName(el)} reaches into the hinge, the ${r1(g.hingeMm)} mm beside the spine where the cover is scored and bends.`,
      });
  }
  const W = g.panels.back.w, glue = g.glueMm;
  for (const slot of ['insideFront', 'insideBack'] as const) {
    const page = cover[slot];
    if (!page) continue;
    const g0 = slot === 'insideFront' ? W - glue : -Infinity, g1 = slot === 'insideFront' ? Infinity : glue;
    const name = slot === 'insideFront' ? 'inside front cover' : 'inside back cover';
    const bg = String(page.backgroundColor || '').trim().toLowerCase();
    if (bg && !['#fff', '#ffffff', 'white', 'transparent', '#ffffff00'].includes(bg))
      out.push({
        kind: 'glue-background',
        pageId: page.id,
        slot,
        detail: `The ${name}'s background colour runs into the glue area (the ${r1(glue)} mm beside the spine). Glue holds badly on ink, so most printers keep this strip clear.`,
      });
    for (const el of page.elements) {
      if (el.hidden) continue;
      const b = frameBox(el);
      if (b.x < g1 - EDGE && b.x + b.w > g0 + EDGE)
        out.push({
          kind: 'glue',
          pageId: page.id,
          el,
          slot,
          detail: `${frameName(el)} on the ${name} reaches into the glue area, the ${r1(glue)} mm beside the spine where the cover is glued to the pages.`,
        });
    }
  }
  return out;
}

const BINDING_NAME: Record<BindingType, string> = {
  perfect: 'perfect binding',
  smyth_hardcover: 'Smyth-sewn hardcover',
  layflat: 'lay-flat binding',
  saddle_stitch: 'saddle stitching',
  wire_o: 'wire-o binding',
};

const FINDING_TITLE: Record<CoverFinding['kind'], string> = {
  fold: 'Words across a spine fold',
  hinge: "Words in the cover's hinge",
  'spine-wide': 'Words on the spine are wider than the spine',
  'spine-narrow': 'The spine is narrow for words',
  glue: 'A frame in the glue area',
  'glue-background': 'Colour in the glue area',
  'spine-edge': 'A photo or shape runs onto the spine',
};

const ANY_REACH_MM = 1e6;

/** The book with one photo or shape of the cover clipped at the spine fold it runs past (the design check's fix for a
    'spine-edge' finding): worked on the frame as it is kept, laid out for the cover's own spine. The same book when
    there is nothing to clip. */
export function clipCoverFrameAtFold(book: BookProject, elementId: string): BookProject {
  const cover = book.cover;
  if (!cover || !cover.outside) return book;
  const W = num(book.dimensions?.widthMm), L = num(cover.layoutSpineMm);
  let changed = false;
  const elements = cover.outside.elements.map((el) => {
    if (el.id !== elementId) return el;
    const cx = el.xMm + el.widthMm / 2;
    /* any reach: the check found it (a reach that is not a finite number counts as 0 in the shared rules) */
    const next = cx < W ? clipAtFold(el, W, 'back', ANY_REACH_MM) : cx > W + L ? clipAtFold(el, W + L, 'front', ANY_REACH_MM) : el;
    if (next !== el) changed = true;
    return next;
  });
  return changed ? { ...book, cover: { ...cover, outside: { ...cover.outside, elements } } } : book;
}

/** The cover's design checks (listed by designCheck.ts after its own, under "The cover"). */
export const coverDesignChecks: DesignCheckModule = {
  kinds: [
    {
      kind: 'cover',
      label: 'The cover',
      about: 'Words across a spine fold or in the hinge, spine words wider than the spine, a photo or shape running onto the spine, frames in the glue area inside, and a cover laid out for another spine width.',
    },
  ],
  check: (project: BookProject): DesignFinding[] => {
    const out: DesignFinding[] = [];
    const cover = coverOf(project);
    const now = wrapNow(project);
    if (!cover || !now) return out;
    coverPlacementFindings(project).forEach((f) => {
      const id = f.el?.id;
      out.push({
        id: `dc_cover_${f.kind}_${f.el ? f.el.id : f.pageId}`,
        kind: 'cover',
        severity: f.kind === 'fold' || f.kind === 'spine-wide' || f.kind === 'spine-edge' ? 'look' : 'note',
        pageId: f.pageId,
        pageNumber: 0,
        ...(f.el ? { elementId: f.el.id } : {}),
        title: FINDING_TITLE[f.kind],
        detail: f.detail,
        ...(f.kind === 'spine-edge' && id ? { fix: { label: 'Clip it at the fold', apply: (p: BookProject) => clipCoverFrameAtFold(p, id) } } : {}),
      });
    });
    const L = num(cover.layoutSpineMm), S = now.g.spineMm;
    if (Math.abs(L - S) >= 0.05)
      out.push({
        id: 'dc_cover_layout_spine',
        kind: 'cover',
        severity: 'note',
        pageId: now.page.id,
        pageNumber: 0,
        title: `Laid out for a ${r1(L)} mm spine; the spine is now ${r1(S)} mm`,
        detail: `Pages were added or taken away since the cover was laid out. Its frames are drawn moved with the spine: the front panel's by ${r1(S - L)} mm, the spine's by half that, and frames across the wrap stretch. Check the spine, then lay it out for ${r1(S)} mm.`,
        fix: { label: `Lay it out for ${r1(S)} mm`, apply: (p) => layoutCoverForSpine(p) },
      });
    return out;
  },
};

/** The cover's pre-export checks (listed by preflightEngine.ts after its own): no cover, a binding a softcover does not
    suit, spine words wider than the spine, words across a fold or in the hinge, anything in the glue area inside; and
    on the cover's pages, as on the inner ones, empty photo frames and words that don't fit. */
export const coverPreflightChecks: PreflightModule = {
  check: (project: BookProject): PreflightIssue[] => {
    const issues: PreflightIssue[] = [];
    if (project.cover === null) {
      issues.push({
        id: 'pf_cover_none',
        severity: 'warning',
        category: 'binding',
        title: 'This book has no cover',
        detail: 'The print-ready PDF holds the inner pages only. A softcover is printed from its own PDF: the back, the spine and the front on one sheet.',
        suggestion: 'A Designer adds one in Document Setup › Cover, or the printer makes the cover.',
      });
      return issues;
    }
    const cover = coverOf(project);
    if (!cover) return issues;
    const binding = project.printSettings?.bindingType;
    if (binding && binding !== 'perfect') {
      issues.push({
        id: 'pf_cover_binding',
        severity: 'warning',
        category: 'binding',
        pageId: cover.outside.id,
        title: `The cover is a softcover, but the binding is ${BINDING_NAME[binding] || binding}`,
        detail: 'A softcover wraps a perfect-bound book. The spine is worked out for the binding chosen, so it may not be the width the printer needs.',
        suggestion: 'A Designer chooses Perfect binding in Document Setup, or checks the spine width with the printer.',
      });
    }
    for (const f of coverPlacementFindings(project)) {
      const where = f.slot === 'insideFront' ? 'inside front cover' : 'inside back cover';
      issues.push({
        id: `pf_cover_${f.kind}_${f.el ? f.el.id : f.pageId}`,
        severity: 'warning',
        category: f.kind === 'glue' || f.kind === 'glue-background' || f.kind === 'spine-edge' ? 'bleed' : 'safe_area',
        pageId: f.pageId,
        ...(f.el ? { elementId: f.el.id } : {}),
        title: f.kind === 'glue' || f.kind === 'glue-background' ? `${FINDING_TITLE[f.kind]} of the ${where}` : FINDING_TITLE[f.kind],
        detail: f.detail,
        suggestion:
          f.kind === 'spine-wide'
            ? 'A Designer makes the spine words smaller or the frame narrower; adding pages widens the spine.'
            : f.kind === 'spine-narrow'
              ? 'Ask the printer, or a Designer takes the words off the spine.'
              : f.kind === 'glue' || f.kind === 'glue-background'
                ? 'A Designer moves it out of the glue area, or checks with the printer.'
                : f.kind === 'spine-edge'
                  ? 'A Designer clips it at the fold: Design Check › The cover › "Clip it at the fold".'
                : 'A Designer moves the words onto one panel, clear of the hinge.',
      });
    }
    for (const { page, slot } of coverPagesOf(project)) {
      const where = slot === 'outside' ? 'the cover' : slot === 'insideFront' ? 'the inside front cover' : 'the inside back cover';
      for (const el of page.elements) {
        if (isMissingPhoto(el))
          issues.push({
            id: `pf_cover_photo_${page.id}_${el.id}`,
            severity: 'error',
            category: 'missing_image',
            pageId: page.id,
            elementId: el.id,
            title: `A photo frame on ${where} has no photo`,
            detail: `${frameName(el)} would print empty.`,
            suggestion: 'Drop a photo into it, or a Designer deletes the frame.',
          });
        else if (el.type === 'text' && !el.hidden && el.textStyle && textOverflows && textOverflows(el))
          issues.push({
            id: `pf_cover_overflow_${page.id}_${el.id}`,
            severity: 'error',
            category: 'text_overflow',
            pageId: page.id,
            elementId: el.id,
            title: `Words don't fit on ${where}`,
            detail: `${frameName(el)}: the words that don't fit are not printed.`,
            suggestion: 'Shorten the words, or a Designer makes the frame larger.',
          });
      }
    }
    return issues;
  },
};
