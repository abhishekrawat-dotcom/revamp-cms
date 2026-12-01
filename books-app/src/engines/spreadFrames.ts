/* One photo across a spread (Books batch 2, docs/bookstudio/BATCH2-PLAN.md B; the design team's "image overlap in
   spread", which the owner confirmed means one photo running across both pages of a spread, 30 Nov 2026).

   The model
     - A spread frame is a photo, shape or line frame with `spread: true`, kept on the LEFT-hand page of a spread. Its
       xMm is from that page's trim-left, so it can run to the two pages' width and the bleed (2W + bleed).
     - The right-hand page draws the left page's spread frames too: drawnPage (pageFaces.ts) asks spreadFrames() for
       every inner page, and the right page gets each of them as a ghost { el, ownerPageId: the left page, dxMm: −W,
       ghost: true }. Every drawer (the canvas, Preview, the turning leaf, the template previews, the page images and
       the PDF) draws what drawnPage gives, so the two halves are one picture everywhere and meet exactly at the spine.
     - A spread is a left page and the right page after it, both inner pages of one height, neither a front or back
       cover (the PDF prints covers alone, pdfEngine planSheets): spreadAt(). Page 1 has no facing page, nor has a last
       page alone; a spread frame there is drawn on its own page only, and the design check says so.
     - Its layer on the right page: the place it has in its own page's stack, counted from the nearer end. A photo at
       the back of the left page is at the back of the right page too (under the right page's words), one at the front
       stays at the front, one two from the back stays two from the back. The ghost's `el` is the left page's own frame,
       or a copy of it that differs only in zIndex (its layer as the right page draws it).
   Editing (the canvas, the frame menu, Properties; App.tsx):
     - a change made to a ghost goes to its owner, the left page (BookCanvas handlers take ownerPageId, dxMm);
     - setSpread(): "Span the spread" on or off. On, for a frame on a right page, moves it to the left page where it
       is drawn now (x + W); off leaves it where it is (an ordinary frame crossing the spine, which Design Check lists);
     - moveFramesToPage(): an ordinary frame dragged across the spine goes to the page its middle is over;
     - joinSpreadPhotos(): two halves of one photo (left page and right page, meeting at the spine) become one spread
       photo showing exactly the pixels they showed (pdf/images.ts fitPlacement);
     - fitToPage(): a spread frame with no facing page cut back to its own page and bleed, its pixels kept.
   What prints (pdfEngine drawSheet): each page gets its half and its bleed at the gutter; the print settings'
   crossover (crossoverMm, the owner's "gutter creep", 0 unless set) pulls each half of a photo that far away from the
   spine, so the glue hides no part of the picture, and the overlap (spreadOverlapMm) lets each half run that far past
   the spine where it is more than the bleed (a page printed on its own). Both are 0 by default: the plain split.
   Rights: spanning and the frame's geometry are the design (book-rules.js: `spread` is not content); a Content editor
   may still replace the photo and its crop, on either page (the change goes to the left page).

   Pure functions of the book (no React, no DOM): functions/lib/books-spread.test.js runs them. */
import type { BookElement, BookPage, BookProject, PageDimensions, PreflightIssue } from '../types/bookstudio';
import { getEffectivePageDimensions } from './dimensionEngine';
import { coverFacesBefore } from './coverWrap';
import type { BookFaces, DrawnFrame } from './pageFaces';
import { fitPlacement, imagePlacement, type Rect } from './pdf/images';
import type { DesignCheckModule, DesignFinding } from './designCheck';
import type { PreflightModule } from './preflightEngine';
import type { SnapLine } from './snap';

/** the kinds of frame that can run across a spread: photos, shapes and lines */
export const SPREAD_FRAME_TYPES: ReadonlyArray<BookElement['type']> = ['image', 'shape', 'line'];

/** this frame can span a spread (a photo, a shape or a line) */
export function canSpan(el: Pick<BookElement, 'type'> | null | undefined): boolean {
  return !!el && SPREAD_FRAME_TYPES.includes(el.type);
}

/** a frame set to span a spread, of a kind that can */
export function isSpreadFrame(el: BookElement | null | undefined): boolean {
  return !!el && el.spread === true && canSpan(el);
}

/** pages the PDF prints alone (pdfEngine planSheets): never part of a spread */
const ALONE_ROLES = new Set(['front_cover', 'back_cover']);
/** two pages of one spread may differ in height by no more than this (the PDF's own rule) */
const SAME_HEIGHT_MM = 0.05;
/** a frame reaching past the spine by more than its bleed and this crosses it */
const CROSS_MM = 0.05;
/** a spread photo's halves, or a join, keep each point's photo pixel to within this share of a pixel */
export const SAME_PIXEL = 0.1;

const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const r2 = (v: number) => Math.round(v * 100) / 100;
const mm1 = (v: number) => `${Math.round(v * 10) / 10}`;
const nameOf = (el: BookElement) => `"${String(el.name || el.type || 'frame').slice(0, 60)}"`;

/** One spread: a left page and the right page facing it, with their sizes. */
export interface SpreadPair {
  left: BookPage;
  right: BookPage;
  leftIndex: number;
  rightIndex: number;
  /** the left page's width: the right page draws the left page's spread frames this far left (dxMm = −leftW) */
  leftW: number;
  rightW: number;
  heightMm: number;
  bleedMm: number;
}

function pagesOf(book: BookFaces): BookPage[] {
  return Array.isArray(book?.pages) ? book.pages : [];
}

function indexOfPage(book: BookFaces, pageId: string): number {
  const pages = pagesOf(book);
  for (let i = 0; i < pages.length; i++) if (pages[i] && pages[i].id === pageId) return i;
  return -1;
}

function dimOf(book: BookFaces, page: BookPage): PageDimensions | null {
  const d = getEffectivePageDimensions(page, book.dimensions as PageDimensions);
  return d && fin(Number(d.widthMm)) && Number(d.widthMm) > 0 && fin(Number(d.heightMm)) ? d : null;
}

/** the side of the spine the inner page at `index` is on, as drawnPage gives it (pageFaces.sideOfReadingIndex: the
    cover's faces before it counted, the first and every even reading index on the right; kept here so this file and
    pageFaces.ts, which asks it for every page, don't import each other) */
function sideAt(book: BookFaces, index: number): 'left' | 'right' {
  return (coverFacesBefore(book).length + index) % 2 === 0 ? 'right' : 'left';
}

/** the book with one inner page changed (a spread's pages are inner pages: pageFaces.mapPage for these) */
function mapPage<B extends BookFaces>(book: B, pageId: string, change: (page: BookPage) => BookPage): B {
  return { ...book, pages: pagesOf(book).map((p) => (p.id === pageId ? change(p) : p)) } as B;
}

/** The spread the inner page at `index` is on, or null when it has no facing page (page 1, a last page alone, a cover,
    a facing page of another height, a page the book does not have). */
export function spreadAt(book: BookFaces, index: number): SpreadPair | null {
  const pages = pagesOf(book);
  if (!(index >= 0 && index < pages.length) || !pages[index]) return null;
  const li = sideAt(book, index) === 'left' ? index : index - 1;
  const ri = li + 1;
  if (li < 0 || ri >= pages.length || sideAt(book, li) !== 'left') return null;
  const left = pages[li];
  const right = pages[ri];
  if (!left || !right || ALONE_ROLES.has(left.role) || ALONE_ROLES.has(right.role)) return null;
  const dl = dimOf(book, left);
  const dr = dimOf(book, right);
  if (!dl || !dr || Math.abs(Number(dl.heightMm) - Number(dr.heightMm)) > SAME_HEIGHT_MM) return null;
  return {
    left,
    right,
    leftIndex: li,
    rightIndex: ri,
    leftW: Number(dl.widthMm),
    rightW: Number(dr.widthMm),
    heightMm: Number(dl.heightMm),
    bleedMm: Math.max(0, Number(dl.bleedMm) || 0),
  };
}

/** The spread the page with this id is on (spreadAt), or null. */
export function spreadOf(book: BookFaces, pageId: string): SpreadPair | null {
  return spreadAt(book, indexOfPage(book, pageId));
}

/** Which side of a spread this page is ('left' holds the spread frames), or null when it has no facing page. */
export function spreadSideOf(book: BookFaces, pageId: string): 'left' | 'right' | null {
  const pair = spreadOf(book, pageId);
  return pair ? (pair.left.id === pageId ? 'left' : 'right') : null;
}

/* ---------- the right page's ghosts ---------- */

/** the frames from back to front (their layer; list order where two share one): layerOrder.stackOf */
function stack(elements: BookElement[]): BookElement[] {
  return elements
    .map((el, i) => ({ el, i }))
    .sort((a, b) => (Number(a.el.zIndex) || 0) - (Number(b.el.zIndex) || 0) || a.i - b.i)
    .map((x) => x.el);
}

/** the layer a left page's spread frame is drawn at on the right page: its place in its own page's stack, counted from
    the nearer end (the back when it is as near the back as the front), among the right page's own frames (a ghost is
    listed after the page's own frames, so where it shares a layer with one it is drawn over it) */
function ghostLayer(leftStack: BookElement[], rightStack: BookElement[], el: BookElement): number {
  const z = (e: BookElement) => Number(e.zIndex) || 0;
  const r = leftStack.indexOf(el);
  if (r < 0 || !rightStack.length) return z(el);
  const below = r;
  const above = leftStack.length - 1 - r;
  const n = rightStack.length;
  if (below <= above) return below === 0 ? z(rightStack[0]) - 1 : z(rightStack[Math.min(below, n) - 1]);
  return above === 0 ? z(rightStack[n - 1]) + 1 : z(rightStack[n - Math.min(above, n)]) - 1;
}

/* a right page's frames, kept while the page, its left page, its own frames and the left page's width are the same */
const GHOSTS = new WeakMap<BookPage, { left: BookPage; own: DrawnFrame[]; dx: number; out: DrawnFrame[] }>();

/**
 * The frames the inner page at `index` (`page`) draws, given its own (`own`): a right-hand page of a spread adds the
 * left page's spread frames, `dxMm` = −(the left page's width), ghosts held by the left page; every other page, `own`
 * itself. The same list while nothing it depends on changes.
 */
export function spreadFrames(book: BookFaces, index: number, page: BookPage, own: DrawnFrame[]): DrawnFrame[] {
  const pair = spreadAt(book, index);
  if (!pair || pair.rightIndex !== index) return own;
  const spanning = pair.left.elements.filter(isSpreadFrame);
  if (!spanning.length) return own;
  const dx = -pair.leftW;
  const kept = GHOSTS.get(page);
  if (kept && kept.left === pair.left && kept.own === own && kept.dx === dx) return kept.out;
  const leftStack = stack(pair.left.elements);
  const rightStack = stack(Array.isArray(page.elements) ? page.elements : []);
  const ghosts = stack(spanning).map((el): DrawnFrame => {
    const zIndex = ghostLayer(leftStack, rightStack, el);
    return { el: zIndex === el.zIndex ? el : { ...el, zIndex }, ownerPageId: pair.left.id, dxMm: dx, ghost: true };
  });
  const out = [...own, ...ghosts];
  GHOSTS.set(page, { left: pair.left, own, dx, out });
  return out;
}

/* ---------- snapping ---------- */

/** a frame's box as drawn (a turned frame by its turned bounding box, as snap.ts rotatedBounds) */
function boundsOf(el: BookElement): Rect {
  const w0 = Number(el.widthMm) || 0;
  const h0 = Number(el.heightMm) || 0;
  const r = (((Number(el.rotation) || 0) % 360) + 360) % 360;
  if (!r) return { x: el.xMm, y: el.yMm, w: w0, h: h0 };
  const rad = (r * Math.PI) / 180;
  const c = Math.abs(Math.cos(rad));
  const s = Math.abs(Math.sin(rad));
  const w = w0 * c + h0 * s;
  const h = w0 * s + h0 * c;
  return { x: el.xMm + w0 / 2 - w / 2, y: el.yMm + h0 / 2 - h / 2, w, h };
}

/** More lines a frame on this page snaps to (snap.ts extraLines), in the page's mm. On a spread: the spine, and the
    spread's far trim and bleed (the facing page's outer edge); on the right page, also the edges and middles of the left
    page's spread frames (drawn there), so they are snapped to in single-page view too. None on a page with no facing
    page. */
export function spreadSnapLines(book: BookFaces, pageId: string): SnapLine[] {
  const pair = spreadOf(book, pageId);
  if (!pair) return [];
  const b = pair.bleedMm;
  if (pair.left.id === pageId) {
    const far = pair.leftW + pair.rightW;
    const out: SnapLine[] = [
      { axis: 'x', pos: pair.leftW, kind: 'spine' },
      { axis: 'x', pos: far, kind: 'trim' },
    ];
    if (b > 0) out.push({ axis: 'x', pos: far + b, kind: 'bleed' });
    return out;
  }
  const out: SnapLine[] = [
    { axis: 'x', pos: 0, kind: 'spine' },
    { axis: 'x', pos: -pair.leftW, kind: 'trim' },
  ];
  if (b > 0) out.push({ axis: 'x', pos: -pair.leftW - b, kind: 'bleed' });
  for (const el of pair.left.elements) {
    if (!isSpreadFrame(el) || el.hidden) continue;
    const g = boundsOf(el);
    if (![g.x, g.y, g.w, g.h].every(fin)) continue;
    const x = g.x - pair.leftW;
    const ys: [number, number] = [g.y, g.y + g.h];
    const xs: [number, number] = [x, x + g.w];
    out.push(
      { axis: 'x', pos: x, kind: 'frame', span: ys },
      { axis: 'x', pos: x + g.w / 2, kind: 'frame-centre', span: ys },
      { axis: 'x', pos: x + g.w, kind: 'frame', span: ys },
      { axis: 'y', pos: g.y, kind: 'frame', span: xs },
      { axis: 'y', pos: g.y + g.h / 2, kind: 'frame-centre', span: xs },
      { axis: 'y', pos: g.y + g.h, kind: 'frame', span: xs }
    );
  }
  return out;
}

/* ---------- changing frames ---------- */

function withoutKeys(el: BookElement, keys: Array<keyof BookElement>): BookElement {
  const out = { ...el };
  for (const k of keys) delete out[k];
  return out;
}

/** a page's frames with every group of one dropped (layerOrder.tidyGroups: a group is two frames or more) */
function tidy(elements: BookElement[]): BookElement[] {
  const count = new Map<string, number>();
  for (const el of elements) if (el.groupId) count.set(el.groupId, (count.get(el.groupId) || 0) + 1);
  if (![...count.values()].some((n) => n < 2)) return elements;
  return elements.map((el) => (el.groupId && (count.get(el.groupId) || 0) < 2 ? withoutKeys(el, ['groupId']) : el));
}

const zOf = (els: BookElement[], pick: 'min' | 'max') =>
  els.length ? (pick === 'min' ? Math.min : Math.max)(...els.map((e) => Number(e.zIndex) || 0)) : 0;

/**
 * "Span the spread" on or off for one frame. On: the frame (a photo, shape or line, on a page with a facing page) spans
 * the spread; on a right-hand page it moves to the left page, where it is drawn now (x + the left page's width), at the
 * back of it when it was nearer the back of its page, else at the front. Off: it no longer spans, and stays where it is.
 * The book and the page the frame is on afterwards; null when nothing can be done (no such frame, a kind that can't
 * span, no facing page). The same book when it already is so.
 */
export function setSpread<B extends BookFaces>(book: B, pageId: string, elementId: string, on: boolean): { book: B; pageId: string } | null {
  const index = indexOfPage(book, pageId);
  const page = index >= 0 ? book.pages[index] : null;
  const el = page?.elements.find((e) => e.id === elementId);
  if (!page || !el) return null;
  if (!on) {
    if (el.spread === undefined) return { book, pageId };
    const next = withoutKeys(el, ['spread']);
    return { book: mapPage(book, pageId, (p) => ({ ...p, elements: p.elements.map((e) => (e.id === elementId ? next : e)) })), pageId };
  }
  if (!canSpan(el)) return null;
  const pair = spreadAt(book, index);
  if (!pair) return null;
  if (pair.left.id === pageId) {
    if (el.spread === true) return { book, pageId };
    return { book: mapPage(book, pageId, (p) => ({ ...p, elements: p.elements.map((e) => (e.id === elementId ? { ...e, spread: true } : e)) })), pageId };
  }
  /* on the right page: to the left page, where it is drawn now */
  const own = stack(page.elements);
  const r = own.indexOf(el);
  const back = r <= own.length - 1 - r;
  const leftEls = pair.left.elements;
  const moved: BookElement = {
    ...withoutKeys(el, ['masterElementId', 'overriddenFromMaster']),
    xMm: r2(el.xMm + pair.leftW),
    spread: true,
    zIndex: back ? zOf(leftEls, 'min') - 1 : zOf(leftEls, 'max') + 1,
  };
  let next = mapPage(book, pageId, (p) => ({ ...p, elements: tidy(p.elements.filter((e) => e.id !== elementId)) }));
  next = mapPage(next, pair.left.id, (p) => ({ ...p, elements: tidy([...p.elements, moved]) }));
  return { book: next, pageId: pair.left.id };
}

/**
 * Frames moved from one page to another (an ordinary frame dragged across the spine): taken off `fromPageId`, put on
 * `toPageId` `dxMm` further right (the same place on the spread), in front of that page's frames in their own order.
 * Their master link is let go (a master's frame belongs to its own page); a group stays a group when all of it moves.
 */
export function moveFramesToPage<B extends BookFaces>(book: B, fromPageId: string, toPageId: string, ids: string[], dxMm: number): B {
  const from = pagesOf(book).find((p) => p.id === fromPageId);
  const to = pagesOf(book).find((p) => p.id === toPageId);
  if (!from || !to || fromPageId === toPageId || !ids.length) return book;
  const want = new Set(ids);
  const going = stack(from.elements).filter((e) => want.has(e.id));
  if (!going.length) return book;
  const top = zOf(to.elements, 'max');
  const arriving = going.map((e, i) => ({
    ...withoutKeys(e, ['masterElementId', 'overriddenFromMaster']),
    xMm: r2(e.xMm + dxMm),
    zIndex: top + 1 + i,
  }));
  let next = mapPage(book, fromPageId, (p) => ({ ...p, elements: tidy(p.elements.filter((e) => !want.has(e.id))) }));
  next = mapPage(next, toPageId, (p) => ({ ...p, elements: tidy([...p.elements, ...arriving]) }));
  return next;
}

/* ---------- photos: keeping the pixels that show ---------- */

/** where a photo frame's whole photo lies, in its page's mm (its frame's own placement moved to the frame's place) */
function photoOnPage(el: BookElement, dxMm = 0): Rect | null {
  const im = el.image;
  if (!im || !im.src || !(Number(im.naturalWidth) > 0) || !(Number(im.naturalHeight) > 0)) return null;
  const p = imagePlacement(el.widthMm, el.heightMm, Number(im.naturalWidth), Number(im.naturalHeight), im.fit, im.zoom, im.focalX, im.focalY);
  return { x: el.xMm + dxMm + p.x, y: el.yMm + p.y, w: p.w, h: p.h };
}

/** mm per photo pixel where the photo lies at `at` */
const mmPerPx = (el: BookElement, at: Rect) => at.w / Math.max(1, Number(el.image?.naturalWidth) || 1);

/** a photo frame at a new box, its photo where it was on the page (to within a tenth of a pixel); null when its fit,
    zoom and focal point can't put it there */
function photoAt(el: BookElement, box: Rect, at: Rect): BookElement | null {
  const im = el.image!;
  const tol = SAME_PIXEL * mmPerPx(el, at);
  const fit = fitPlacement(box.w, box.h, Number(im.naturalWidth), Number(im.naturalHeight), { x: at.x - box.x, y: at.y - box.y, w: at.w, h: at.h }, tol);
  if (!fit) return null;
  return {
    ...el,
    xMm: box.x,
    yMm: box.y,
    widthMm: box.w,
    heightMm: box.h,
    image: { ...im, ...fit, originalCrop: { zoom: fit.zoom, focalX: fit.focalX, focalY: fit.focalY, fit: fit.fit } },
  };
}

const LOOK_KEYS = ['brightness', 'contrast', 'grayscale', 'sepia', 'borderRadiusMm'] as const;
const sameLook = (a: BookElement, b: BookElement) =>
  (a.opacity ?? 1) === (b.opacity ?? 1) && LOOK_KEYS.every((k) => (Number(a.image?.[k]) || 0) === (Number(b.image?.[k]) || 0));

/** a photo frame that can be half of a spread photo: a photo, shown, not turned, not locked, not already spanning */
const halfCandidate = (el: BookElement) =>
  el.type === 'image' && !el.hidden && !el.locked && !el.spread && !(Number(el.rotation) || 0) && !!el.image?.src && !(Number(el.image?.borderRadiusMm) || 0);

/** a frame name without "left half" at its end ("Spread photograph, left half" → "Spread photograph") */
function joinedName(name: string): string {
  const out = String(name || '').replace(/[\s,(–—-]*\(?\s*left\s+half\s*\)?\s*$/i, '').trim();
  return out || String(name || 'Spread photograph');
}

/** The one spread photo two halves make (a on the left page, b on the right): a's frame, from a's outer edge to b's,
    the photo exactly where a showed it; null when they are not two halves of one photo that line up. */
function joinedFrame(pair: SpreadPair, a: BookElement, b: BookElement): BookElement | null {
  if (!halfCandidate(a) || !halfCandidate(b) || a.image!.src !== b.image!.src || !sameLook(a, b)) return null;
  if (Math.abs(a.yMm - b.yMm) > SAME_HEIGHT_MM || Math.abs(a.heightMm - b.heightMm) > SAME_HEIGHT_MM) return null;
  /* a reaches the spine and b starts at it */
  if (a.xMm + a.widthMm < pair.leftW - CROSS_MM || b.xMm > CROSS_MM || a.xMm >= pair.leftW || b.xMm + b.widthMm <= 0) return null;
  const pa = photoOnPage(a);
  const pb = photoOnPage(b, pair.leftW);
  if (!pa || !pb) return null;
  const tol = SAME_PIXEL * mmPerPx(a, pa);
  if (Math.abs(pa.w - pb.w) > tol || Math.abs(pa.h - pb.h) > tol || Math.abs(pa.x - pb.x) > tol || Math.abs(pa.y - pb.y) > tol) return null;
  const right = pair.leftW + b.xMm + b.widthMm;
  const joined = photoAt(a, { x: a.xMm, y: a.yMm, w: r2(right - a.xMm), h: a.heightMm }, pa);
  if (!joined) return null;
  return { ...joined, name: joinedName(a.name), spread: true, ...(a.masterElementId ? { overriddenFromMaster: true } : {}) };
}

/** Two halves of one photo made one spread photo on the left page (Design Check's "Make one spread photo"): the left
    half's frame runs on to the right half's outer edge and shows exactly the pixels the two showed; the right half
    goes. The same book when they are no longer two halves that line up. */
export function joinSpreadPhotos<B extends BookFaces>(book: B, leftPageId: string, leftId: string, rightId: string): B {
  const pair = spreadOf(book, leftPageId);
  if (!pair || pair.left.id !== leftPageId) return book;
  const a = pair.left.elements.find((e) => e.id === leftId);
  const b = pair.right.elements.find((e) => e.id === rightId);
  const joined = a && b ? joinedFrame(pair, a, b) : null;
  if (!joined) return book;
  let next = mapPage(book, pair.left.id, (p) => ({ ...p, elements: p.elements.map((e) => (e.id === leftId ? joined : e)) }));
  next = mapPage(next, pair.right.id, (p) => ({ ...p, elements: tidy(p.elements.filter((e) => e.id !== rightId)) }));
  return next;
}

/** A spread frame cut back to its own page and bleed, no longer spanning (Design Check's fix for one with no facing
    page): a photo keeps exactly the pixels it showed there. Null when its photo can't be kept where it was. */
function fittedToPage(el: BookElement, dim: PageDimensions): BookElement | null {
  const b = Math.max(0, Number(dim.bleedMm) || 0);
  const x0 = Math.max(el.xMm, -b);
  const y0 = Math.max(el.yMm, -b);
  const x1 = Math.min(el.xMm + el.widthMm, Number(dim.widthMm) + b);
  const y1 = Math.min(el.yMm + el.heightMm, Number(dim.heightMm) + b);
  if (!(x1 - x0 > 0.5 && y1 - y0 > 0.5) || (Number(el.rotation) || 0)) return null;
  const box = { x: r2(x0), y: r2(y0), w: r2(x1 - x0), h: r2(y1 - y0) };
  const plain = withoutKeys(el, ['spread']);
  if (el.type !== 'image' || !el.image?.src) return { ...plain, xMm: box.x, yMm: box.y, widthMm: box.w, heightMm: box.h };
  const at = photoOnPage(el);
  return at ? photoAt(plain, box, at) : null;
}

/** The book with a spread frame on a page with no facing page cut back to its page (fittedToPage); the same book when
    it can't be. */
export function fitToPage<B extends BookFaces>(book: B, pageId: string, elementId: string): B {
  const page = pagesOf(book).find((p) => p.id === pageId);
  const el = page?.elements.find((e) => e.id === elementId);
  const dim = page ? dimOf(book, page) : null;
  const next = el && dim && el.spread ? fittedToPage(el, dim) : null;
  if (!next) return book;
  return mapPage(book, pageId, (p) => ({ ...p, elements: p.elements.map((e) => (e.id === elementId ? next : e)) }));
}

/* ---------- pasting ---------- */

/** A frame pasted onto a page (App's Cmd/Ctrl+V): the copy as the paste makes it (its new id, moved a little so it shows
    as a copy, at the front) and the frame it was copied from. */
export interface PastedFrame {
  copy: BookElement;
  original: BookElement;
}

/** The page the pasted frames are worked on from: the left page facing `pageId` when a spread frame among them goes
    there (pasted on a right-hand page), else `pageId`. */
export function pastedFramesPage(book: BookFaces, pageId: string, frames: BookElement[]): string {
  const index = indexOfPage(book, pageId);
  const pair = index >= 0 ? spreadAt(book, index) : null;
  return pair && pair.right.id === pageId && frames.some(isSpreadFrame) ? pair.left.id : pageId;
}

/**
 * Frames pasted onto a page (minor gaps, 1 Dec 2026: a pasted spread photo kept "spans the spread" wherever it landed,
 * 6 mm off its place). A spread frame is placed by its spread, so it goes where the one it was copied from sits on its
 * spread, not moved for the paste:
 *   - on the left-hand page of a spread, as a spread frame;
 *   - on the right-hand page, to the left page facing it (spread frames are kept there), in front of its frames;
 *   - on a page with no facing page (page 1, a last page alone, a cover), cut back to that page and its bleed, its
 *     photo's pixels kept, no longer spanning (fittedToPage); one that can't be cut back is pasted as an ordinary frame.
 * Every other frame goes on the page as the paste made it. A page that is not one of the book's pages (the cover's)
 * is changed through `mapAnyPage` (pageFaces.mapPage), spread frames pasted there as ordinary frames. The same book
 * when there is nothing to paste or no such page.
 */
export function pasteFrames<B extends BookFaces>(
  book: B,
  pageId: string,
  frames: PastedFrame[],
  mapAnyPage?: (book: B, pageId: string, change: (page: BookPage) => BookPage) => B
): B {
  if (!frames.length) return book;
  const index = indexOfPage(book, pageId);
  if (index < 0) {
    if (!mapAnyPage) return book;
    const plain = frames.map(({ copy }) => (copy.spread === undefined ? copy : withoutKeys(copy, ['spread'])));
    return mapAnyPage(book, pageId, (p) => ({ ...p, elements: [...p.elements, ...plain] }));
  }
  const page = book.pages[index];
  const pair = index >= 0 ? spreadAt(book, index) : null;
  const dim = dimOf(book, page);
  const here: BookElement[] = [];
  const toLeft: BookElement[] = [];
  for (const { copy, original } of frames) {
    if (!isSpreadFrame(copy)) {
      here.push(copy);
      continue;
    }
    const inPlace: BookElement = { ...copy, xMm: original.xMm, yMm: original.yMm, spread: true };
    if (pair && pair.left.id === page.id) here.push(inPlace);
    else if (pair) toLeft.push(inPlace);
    else here.push((dim && fittedToPage(inPlace, dim)) || withoutKeys(copy, ['spread']));
  }
  let next = here.length ? mapPage(book, page.id, (p) => ({ ...p, elements: [...p.elements, ...here] })) : book;
  if (pair && toLeft.length) {
    const top = zOf(pair.left.elements, 'max');
    next = mapPage(next, pair.left.id, (p) => ({ ...p, elements: [...p.elements, ...toLeft.map((e, i) => ({ ...e, zIndex: top + 1 + i }))] }));
  }
  return next;
}

/* ---------- the design check ---------- */

/** how far a frame on a page of a spread runs past the spine, beyond its bleed there (≤ 0: it doesn't) */
function pastSpine(pair: SpreadPair, onLeft: boolean, el: BookElement): number {
  const g = boundsOf(el);
  return onLeft ? g.x + g.w - (pair.leftW + pair.bleedMm) : -pair.bleedMm - g.x;
}

/** why a page has no facing page, for a sentence */
function aloneReason(book: BookFaces, index: number): string {
  const pages = pagesOf(book);
  const page = pages[index];
  if (index === 0) return 'page 1 has no page facing it';
  if (ALONE_ROLES.has(page.role)) return `page ${index + 1} is a cover, printed on its own`;
  if (sideAt(book, index) === 'left' && index === pages.length - 1) return `page ${index + 1} is the last page, alone on the left`;
  const other = sideAt(book, index) === 'left' ? pages[index + 1] : pages[index - 1];
  if (other && ALONE_ROLES.has(other.role)) return `the page facing page ${index + 1} is a cover, printed on its own`;
  return `the page facing page ${index + 1} is another size`;
}

function spreadFindings(project: BookProject): DesignFinding[] {
  const out: DesignFinding[] = [];
  pagesOf(project).forEach((page, index) => {
    const pair = spreadAt(project, index);
    const onLeft = !!pair && pair.left.id === page.id;
    for (const el of page.elements || []) {
      if (!el || el.hidden) continue;
      if (isSpreadFrame(el)) {
        if (pair && onLeft) continue;
        if (pair) {
          /* on the right-hand page of a spread (pages added or moved before it): a frame reaching back across the spine
             goes to the left page, where it is drawn; one that doesn't is cut back to this page */
          const reachesBack = boundsOf(el).x < -pair.bleedMm - CROSS_MM;
          const dim = dimOf(project, page);
          out.push({
            id: `spread_right_${page.id}_${el.id}`,
            kind: 'spread',
            severity: 'look',
            pageId: page.id,
            pageNumber: index + 1,
            elementId: el.id,
            title: 'Spans the spread from the right-hand page',
            detail: `${nameOf(el)} is set to span the spread, but a spread frame belongs to the left-hand page (page ${pair.leftIndex + 1}). From page ${index + 1} only the part on this page prints.`,
            ...(el.locked
              ? {}
              : reachesBack
                ? { fix: { label: 'Move it to the left-hand page', apply: (p: BookProject) => setSpread(p, page.id, el.id, true)?.book ?? p } }
                : dim && fittedToPage(el, dim)
                  ? { fix: { label: 'Fit it to this page', apply: (p: BookProject) => fitToPage(p, page.id, el.id) } }
                  : {}),
          });
          continue;
        }
        /* no facing page: page 1, a last page alone, a cover, a facing page of another size */
        const dim = dimOf(project, page);
        out.push({
          id: `spread_alone_${page.id}_${el.id}`,
          kind: 'spread',
          severity: 'look',
          pageId: page.id,
          pageNumber: index + 1,
          elementId: el.id,
          title: 'Spans a spread with no facing page',
          detail: `${nameOf(el)} is set to span the spread, but ${aloneReason(project, index)}, so only the part on page ${index + 1} prints, cut at its edge.`,
          ...(!el.locked && dim && fittedToPage(el, dim) ? { fix: { label: 'Fit it to this page', apply: (p: BookProject) => fitToPage(p, page.id, el.id) } } : {}),
        });
        continue;
      }
      /* an ordinary frame crossing the spine */
      if (!pair) continue;
      const past = pastSpine(pair, onLeft, el);
      if (!(past > CROSS_MM)) continue;
      const other = onLeft ? pair.rightIndex + 1 : pair.leftIndex + 1;
      const spannable = canSpan(el);
      out.push({
        id: `spread_cross_${page.id}_${el.id}`,
        kind: 'spread',
        severity: 'look',
        pageId: page.id,
        pageNumber: index + 1,
        elementId: el.id,
        title: 'Crosses the spine',
        detail: `${nameOf(el)} runs ${mm1(past + pair.bleedMm)} mm past the spine onto page ${other}, but only the part on page ${index + 1} prints.${
          spannable ? ' Set it to span the spread to print it on both pages.' : ' Only photos, shapes and lines can span a spread: move it back onto its page.'
        }`,
        ...(spannable && !el.locked ? { fix: { label: 'Span the spread', apply: (p: BookProject) => setSpread(p, page.id, el.id, true)?.book ?? p } } : {}),
      });
    }
    /* two halves of one photo, meeting at the spine */
    if (pair && onLeft) {
      const used = new Set<string>();
      for (const a of pair.left.elements) {
        if (!halfCandidate(a)) continue;
        const b = pair.right.elements.find((c) => !used.has(c.id) && joinedFrame(pair, a, c));
        if (!b) continue;
        used.add(b.id);
        out.push({
          id: `spread_join_${page.id}_${a.id}_${b.id}`,
          kind: 'spread',
          severity: 'note',
          pageId: page.id,
          pageNumber: index + 1,
          elementId: a.id,
          title: 'Two halves of one photo',
          detail: `${nameOf(a)} on page ${pair.leftIndex + 1} and ${nameOf(b)} on page ${pair.rightIndex + 1} show one photo split at the spine. As one spread photo the two halves always line up, and each prints with its bleed at the spine.`,
          fix: { label: 'Make one spread photo', apply: (p: BookProject) => joinSpreadPhotos(p, page.id, a.id, b.id) },
        });
      }
    }
  });
  return out;
}

/** The spread frames' design checks (listed by designCheck.ts after its own, under "Photos across a spread"): an
    ordinary frame crossing the spine (fix: span the spread), a spread frame with no facing page (fix: fit it to its
    page) or on a right-hand page (fix: move it to the left page), and two halves of one photo (fix: make one spread
    photo). Each fix changes only the design, as every design check fix does. */
export const spreadDesignChecks: DesignCheckModule = {
  kinds: [
    {
      kind: 'spread',
      label: 'Photos across a spread',
      about: 'Frames crossing the spine without spanning the spread, frames set to span a spread they are not on, and two halves of one photo that can be one.',
    },
  ],
  check: (project) => spreadFindings(project),
};

/* ---------- the pre-export check ---------- */

function spreadIssues(project: BookProject): PreflightIssue[] {
  const out: PreflightIssue[] = [];
  pagesOf(project).forEach((page, index) => {
    const n = index + 1;
    const pair = spreadAt(project, index);
    const onLeft = !!pair && pair.left.id === page.id;
    for (const el of page.elements || []) {
      if (!el || el.hidden) continue;
      const at = { pageId: page.id, pageNumber: n, elementId: el.id };
      if (isSpreadFrame(el)) {
        if (!pair || !onLeft) {
          out.push({
            id: `pf_spread_alone_${page.id}_${el.id}`,
            severity: 'warning',
            category: 'page_sequence',
            ...at,
            title: `Spread photo with no facing page on page ${n}`,
            detail: `"${el.name}" is set to run across a spread, but ${pair ? 'it is on the right-hand page' : aloneReason(project, index)}, so it prints on page ${n} only, cut at the page edge.`,
            suggestion: pair ? 'Open Design Check and move it to the left-hand page.' : 'Open Design Check and fit it to this page, or move the page so another page faces it.',
          });
          continue;
        }
        /* on its spread: off the spread and its bleed, or stopping at the spread's trim */
        const W = pair.leftW + pair.rightW;
        const H = pair.heightMm;
        const b = pair.bleedMm;
        const g = boundsOf(el);
        if (g.x >= W + b || g.x + g.w <= -b || g.y >= H + b || g.y + g.h <= -b) {
          out.push({
            id: `pf_spread_offpage_${page.id}_${el.id}`,
            severity: 'warning',
            category: 'bleed',
            ...at,
            title: `Frame off the spread on pages ${n}–${n + 1}`,
            detail: `"${el.name}" lies outside the spread and its bleed, so it won't print.`,
            suggestion: 'Move it onto the spread if it should print, or delete it.',
          });
          continue;
        }
        const fills =
          el.type === 'image' || (el.type === 'shape' && !!el.shape && el.shape.shapeKind !== 'rule' && !!el.shape.fill && el.shape.fill !== 'transparent');
        if (fills && b > 0 && !(Number(el.rotation) || 0)) {
          const near = 1.5;
          const edges: string[] = [];
          const right = el.xMm + el.widthMm;
          const bottom = el.yMm + el.heightMm;
          if (el.xMm >= 0 && el.xMm <= near) edges.push('left');
          if (right <= W && right >= W - near) edges.push('right');
          if (el.yMm >= 0 && el.yMm <= near) edges.push('top');
          if (bottom <= H && bottom >= H - near) edges.push('bottom');
          if (edges.length) {
            out.push({
              id: `pf_spread_bleed_${page.id}_${el.id}`,
              severity: 'warning',
              category: 'bleed',
              ...at,
              title: `Stops at the spread's edge on pages ${n}–${n + 1}`,
              detail: `"${el.name}" ends at the ${edges.join(', ')} edge of the spread instead of running ${mm1(b)} mm into the bleed, so a thin white line may show after cutting.`,
              suggestion: `Pull the frame ${mm1(b)} mm past the edge, into the bleed.`,
            });
          }
        }
        continue;
      }
      if (!pair) continue;
      if (!(pastSpine(pair, onLeft, el) > CROSS_MM)) continue;
      out.push({
        id: `pf_spread_cross_${page.id}_${el.id}`,
        severity: 'warning',
        category: 'bleed',
        ...at,
        title: `Crosses the spine on page ${n}`,
        detail: `"${el.name}" runs past the spine onto page ${onLeft ? pair.rightIndex + 1 : pair.leftIndex + 1}, but only the part on page ${n} prints.`,
        suggestion: canSpan(el) ? 'Set it to span the spread (the frame menu or Properties), or move it back onto its page.' : 'Move it back onto its page.',
      });
    }
  });
  return out;
}

/** The spread frames' pre-export checks (listed by preflightEngine.ts after its own): a spread frame with no facing
    page, off its spread, or stopping at the spread's trim instead of the bleed; an ordinary frame crossing the spine.
    The built-in trim and bleed checks leave a spread frame on its spread to these. */
export const spreadPreflightChecks: PreflightModule = { check: (project) => spreadIssues(project) };
