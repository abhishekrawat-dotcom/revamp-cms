// The shared Books cover rules (functions/lib/book-cover.js): the spine width, the softcover wrap's folds, panels, safe
// zones, hinge and glue area, and moving a stored book onto the current format. The server runs the same file (it
// migrates every book it puts together and every book it saves), so the editor takes it in whole (esbuild bundles the
// CommonJS file) instead of keeping a second copy that could drift.
import cover from '../../../functions/lib/book-cover.js';
import type { BookCover, BookElement, BookProject, PrintSettings } from '../types/bookstudio';

/** The spine width and what it is made of, mm; the warning names a page count the binding does not suit. */
export interface SpineWidth {
  spineMm: number;
  textBlockMm: number;
  boardsMm: number;
  warning?: string;
}

/** A box in mm: x from the back panel's trim-left, y from the top trim. */
export interface CoverRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** What coverGeometry needs: the page size W × H, the spine S and the bleed, mm; the rest have defaults. */
export interface CoverSize {
  widthMm: number;
  heightMm: number;
  spineMm: number;
  bleedMm: number;
  /** the hinge score's distance from each spine fold (default 6) */
  hingeMm?: number;
  /** the glue's reach past each spine fold on the inside (default 6) */
  glueMm?: number;
  /** how far words keep inside the trim (default 6) */
  safeMm?: number;
  /** how far spine words keep from each fold (default 1.6) */
  spineSafeMm?: number;
}

/** The softcover wrap, worked out from its size (never stored): see functions/lib/book-cover.js. */
export interface CoverGeometry {
  /** the wrap's trim: 2W + S by H */
  widthMm: number;
  heightMm: number;
  spineMm: number;
  bleedMm: number;
  trim: CoverRect;
  bleed: CoverRect;
  /** the two spine folds, left to right: [W, W + S] */
  folds: [number, number];
  /** the outside wrap, left to right: back | spine | front */
  panels: { back: CoverRect; spine: CoverRect; front: CoverRect };
  /** the inside wrap (the sheet's other side, seen from inside): inside front | spine | inside back */
  inside: { insideFront: CoverRect; spine: CoverRect; insideBack: CoverRect };
  hingeMm: number;
  /** the hinge score lines: [W − hinge, W + S + hinge] */
  hinges: [number, number];
  /** the strips between each hinge score and its fold */
  hinge: { back: CoverRect; front: CoverRect };
  glueMm: number;
  /** where the inside of the cover is glued to the pages: the spine and glueMm either side */
  glue: CoverRect;
  safeMm: number;
  spineSafeMm: number;
  /** where words are safe on each panel */
  safe: { back: CoverRect; spine: CoverRect; front: CoverRect };
}

interface CoverRules {
  spineWidthMm(pageCount: number, print: PrintSettings): SpineWidth;
  spineOf(book: Partial<BookProject>): number;
  coverGeometry(size: CoverSize): CoverGeometry;
  coverGeometryOf(book: Partial<BookProject>): CoverGeometry;
  placeCoverFrames(elements: BookElement[], widthMm: number, fromSpineMm: number, toSpineMm: number): BookElement[];
  migrateBook<T>(book: T): T;
  newCover(book: Partial<BookProject>): BookCover;
  clipAtFold(el: BookElement, fold: number, side: 'back' | 'front', reachMm: number): BookElement;
  FORMAT_VERSION: number;
  COVER_PAGE_IDS: { outside: string; insideFront: string; insideBack: string };
  BLANK_PAGE_IDS: { frontCover: string; insideFrontCover: string; backCover: string };
  DEFAULT_SPINE_SAFE_MM: number;
}
const C = cover as unknown as CoverRules;

/** The format migrateBook leaves a book in (BookProject.formatVersion). */
export const FORMAT_VERSION = C.FORMAT_VERSION;

/** The ids a new cover's pages get, and the blank pages a migrated book gets in its covers' places. */
export const COVER_PAGE_IDS = C.COVER_PAGE_IDS;
export const BLANK_PAGE_IDS = C.BLANK_PAGE_IDS;
/** How far spine words keep from each fold, mm (coverGeometry's default). */
export const DEFAULT_SPINE_SAFE_MM = C.DEFAULT_SPINE_SAFE_MM;

/** The spine as it is now: the cover's printer's width when it has one, else worked out from the inner pages and the
    print settings. Never stored. */
export function spineOf(book: Partial<BookProject>): number {
  return C.spineOf(book);
}

/** The outside wrap's frames, laid out for a `fromSpineMm` spine, moved to a `toSpineMm` one: each edge moves with its
    panel (back 0, spine half the change, front the whole change); a turned frame moves its centre. The same list when
    the spine is the same. */
export function placeCoverFrames(elements: BookElement[], widthMm: number, fromSpineMm: number, toSpineMm: number): BookElement[] {
  return C.placeCoverFrames(elements, widthMm, fromSpineMm, toSpineMm);
}

/** An empty softcover for a book (a Designer's "Add a cover"): its outside wrap, laid out for the spine as it is now. */
export function newCover(book: Partial<BookProject>): BookCover {
  return C.newCover(book);
}

/** A back or front panel's photo or shape that runs up to reachMm past its spine fold, clipped at the fold (the bleed of
    the single cover page it was made on is the spine on the wrap); the same object when it does not (words, turned
    frames, photos meant to run across the wrap). */
export function clipAtFold(el: BookElement, fold: number, side: 'back' | 'front', reachMm: number): BookElement {
  return C.clipAtFold(el, fold, side, reachMm);
}

/** The spine width from the page count and the printer's paper, boards and glue allowance. */
export function spineWidthMm(pageCount: number, print: PrintSettings): SpineWidth {
  return C.spineWidthMm(pageCount, print);
}

/** The softcover wrap's folds, panels, safe zones, hinge and glue area, from W, H, the spine and the bleed. */
export function coverGeometry(size: CoverSize): CoverGeometry {
  return C.coverGeometry(size);
}

/** coverGeometry for a book: its page size and bleed, and its spine as it is now. */
export function coverGeometryOf(book: Partial<BookProject>): CoverGeometry {
  return C.coverGeometryOf(book);
}

/** A book in the current format (functions/lib/book-cover.js): a front cover at index 0 becomes the cover's outside
    wrap, a blank page 1 in its place, every inner page on its side. Run on every book that reaches the editor without
    the server putting it together: one made from a template, a version restored. It never changes a book twice. */
export function migrateBook<T extends Partial<BookProject>>(book: T): T {
  return C.migrateBook(book);
}
