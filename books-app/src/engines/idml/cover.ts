/* The cover as its own InDesign document (Name-cover.idml): page 1 is the outside wrap, back | spine | front,
   (2W + S) × H with its bleed, and vertical guides at the folds; page 2, when the book has them, is the inside covers
   on one page of the same size. Each page is alone on its spread, its bleed on every side (the document keeps
   InDesign's facing-page placement, page 1 on the right of its spread and page 2 on the left, the placement the book's
   own package uses).

   This is the cover's entry point. The softcover wrap (BookProject.cover, functions/lib/book-cover.js coverGeometry())
   lands on another branch; until then no book has a cover of its own and coverInputOf() says so (null), so the
   package holds Name.idml only, with the front and back cover pages as the book's own pages, exactly as the editor
   shows them. When it lands, coverInputOf() maps coverGeometry() and the cover's pages into IdmlCoverInput; nothing
   else changes. */
import type { BookElement, BookProject } from '../../types/bookstudio';
import { parseColor } from '../pdf/color';
import { SwatchBook } from './swatches';
import { TypeBook } from './typeStyles';
import { IdmlWriter, type IdmlAssets, type IdmlPage, type WriterNotes } from './writer';
import { Ids } from './xml';

/** one face of the cover, positioned in mm from the wrap's trim-left (the back panel's) */
export interface IdmlCoverFace {
  backgroundColor: string;
  elements: BookElement[];
}

/** the cover wrap as the IDML writer needs it */
export interface IdmlCoverInput {
  /** the wrap's trim: 2W + S wide, H high */
  widthMm: number;
  heightMm: number;
  bleedMm: number;
  /** the folds and other lines to guide by, mm from the wrap's trim-left (back|spine, spine|front, hinges) */
  foldsMm: number[];
  outside: IdmlCoverFace;
  /** the inside covers on one page of the same size (page 2), or none */
  inside?: IdmlCoverFace | null;
}

/** the book's cover wrap, or null when the book has none of its own (every book today: see above) */
export function coverInputOf(project: BookProject): IdmlCoverInput | null {
  void project;
  return null;
}

function stackOrder(els: BookElement[]): BookElement[] {
  return els
    .map((el, i) => ({ el, i }))
    .sort((a, b) => (Number(a.el.zIndex) || 0) - (Number(b.el.zIndex) || 0) || a.i - b.i)
    .map((x) => x.el);
}

/** Name-cover.idml's parts (all but the mimetype) */
export function buildCoverIdml(
  project: BookProject,
  cover: IdmlCoverInput,
  assets: IdmlAssets,
  opts: { now: Date; title: string }
): { parts: Map<string, string>; notes: WriterNotes; fonts: Array<{ family: string; styles: string[] }> } {
  const swatches = new SwatchBook(project.designSystem);
  const faces = [cover.outside, ...(cover.inside ? [cover.inside] : [])];
  const types = new TypeBook(
    faces.flatMap((f) => f.elements || []),
    project.designSystem,
    swatches
  );
  const ids = new Ids();
  const writer = new IdmlWriter(assets, swatches, types, ids);
  const noMargins = { top: 0, bottom: 0, inner: 0, outer: 0 };
  let firstPage = '';
  faces.forEach((face, i) => {
    const self = ids.next();
    if (!firstPage) firstPage = self;
    const bg = parseColor(face.backgroundColor);
    const page: IdmlPage = {
      self,
      name: String(i + 1),
      side: i === 0 ? 'single' : 'left',
      alone: true,
      widthMm: cover.widthMm,
      heightMm: cover.heightMm,
      margins: noMargins,
      columns: 1,
      columnGapMm: 0,
      appliedMaster: 'n',
      overrideList: [],
      backgroundColor: bg && !(bg.r > 0.999 && bg.g > 0.999 && bg.b > 0.999 && bg.a >= 0.999) ? face.backgroundColor : null,
      bleedMm: cover.bleedMm,
      frames: stackOrder(face.elements || []).map((el) => ({ el })),
      pageNumber: i + 1,
      guides: (cover.foldsMm || []).map((x) => ({ orientation: 'Vertical' as const, locationMm: x })),
    };
    writer.addSpread({ self: ids.next(), pages: [page], bindingLocation: i === 0 ? 0 : 1 });
  });
  const parts = writer.finish({
    title: opts.title,
    facing: true,
    widthMm: cover.widthMm,
    heightMm: cover.heightMm,
    bleedMm: cover.bleedMm,
    margins: noMargins,
    columns: 1,
    columnGapMm: 0,
    baselineMm: project.dimensions.baselineGridMm,
    firstPage,
    pageCount: faces.length,
    now: opts.now,
  });
  return { parts, notes: writer.notes, fonts: types.usedFonts() };
}
