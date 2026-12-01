// The shared Books cover rules (functions/lib/book-cover.js): the spine width, the softcover wrap's folds, panels, safe
// zones, hinge and glue area, and moving a stored book onto the current format. The server runs the same file (it
// migrates every book it puts together and every book it saves), so the editor takes it in whole (esbuild bundles the
// CommonJS file) instead of keeping a second copy that could drift.
import cover from '../../../functions/lib/book-cover.js';
import type { BookProject, PrintSettings } from '../types/bookstudio';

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
  coverGeometry(size: CoverSize): CoverGeometry;
  coverGeometryOf(book: Partial<BookProject>): CoverGeometry;
  migrateBook<T>(book: T): T;
  FORMAT_VERSION: number;
}
const C = cover as unknown as CoverRules;

/** The format migrateBook leaves a book in (BookProject.formatVersion). */
export const FORMAT_VERSION = C.FORMAT_VERSION;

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

/** A book in the current format. Run on every book that reaches the editor without the server putting it together:
    one made from a template, a version restored. It never changes a book twice (today: no change at all). */
export function migrateBook<T extends Partial<BookProject>>(book: T): T {
  return C.migrateBook(book);
}
