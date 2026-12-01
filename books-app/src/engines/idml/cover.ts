/* The cover as its own InDesign document (Name-cover.idml), from the softcover (Books batch 2, A: BookProject.cover,
   engines/coverWrap.ts, functions/lib/book-cover.js coverGeometry):
     page 1  the outside wrap, back | spine | front, (2W + S) × H with its bleed all round, vertical guides at both
             spine folds and both hinge scores;
     page 2  the inside wrap, seen from inside: the inside front cover | the spine | the inside back cover, each inside
             page at its place in coverGeometry().inside, its paper colour to its fold (and into the bleed on its outer
             edges), guides at the folds and at the edges of the glue area; where the cover prints no inside page that
             part is left empty (unprinted card). Only when the cover prints an inside page.
   Every frame is where it prints: read through pageFaces.drawnPage (the wrap's frames are stored for the spine they
   were laid out for, cover.layoutSpineMm, and drawn moved to the spine as it is now), never from the stored elements.
   The cover's pages have no page number: a page number frame there draws nothing (textEngine), so none is written.
   Each page is alone on its spread with its bleed on every side (the document keeps InDesign's facing-page
   placement, page 1 on the right of its spread and page 2 on the left, the placement the book's own package uses).
   README.txt says when the binding is not perfect binding (this is a softcover wrap) and what sits in the glue area. */
import type { BookElement, BookProject } from '../../types/bookstudio';
import { BINDING_LABELS } from '../dimensionEngine';
import { coverGeometryNow, coverPlacementFindings } from '../coverWrap';
import { drawnPage, type DrawnFrame } from '../pageFaces';
import { parseColor } from '../pdf/color';
import { SwatchBook } from './swatches';
import { TypeBook } from './typeStyles';
import { IdmlWriter, type IdmlAssets, type IdmlPage, type WriterNotes } from './writer';
import { Ids } from './xml';

/** one page of the cover file, its frames in mm from the wrap's trim-left (the back panel's) */
export interface IdmlCoverFace {
  /** the whole page's paper colour (null: none, or panels draw their own) */
  backgroundColor: string | null;
  elements: BookElement[];
  /** vertical ruler guides, mm from the wrap's trim-left */
  guidesMm: number[];
}

/** the cover wrap as the IDML writer needs it */
export interface IdmlCoverInput {
  /** the wrap's trim: 2W + S wide, H high */
  widthMm: number;
  heightMm: number;
  bleedMm: number;
  spineMm: number;
  outside: IdmlCoverFace;
  /** the inside wrap (page 2), or none when the cover prints no inside page */
  inside?: IdmlCoverFace | null;
  /** what README.txt says about the cover */
  notes: { binding: string | null; glue: string[] };
}

/* white or no paper: nothing to draw */
function plainPaper(css: string | null | undefined): boolean {
  const c = parseColor(css);
  return !c || c.a <= 0 || (c.r > 0.999 && c.g > 0.999 && c.b > 0.999 && c.a >= 0.999);
}

/* a page's frames as drawn, moved `dx` across the wrap; ids (and groups) kept apart per page when two pages share one
   page of the file; the page number frames left out (the cover's pages have none: textEngine draws nothing for them) */
function placed(frames: DrawnFrame[], dx: number, tag: string): BookElement[] {
  return frames
    .filter((f) => f.el.type !== 'pageNumber')
    .map((f) => ({
      ...f.el,
      id: `${tag}${f.el.id}`,
      xMm: (Number(f.el.xMm) || 0) + (Number(f.dxMm) || 0) + dx,
      ...(f.el.groupId ? { groupId: `${tag}${f.el.groupId}` } : {}),
    }));
}

/* an inside page's paper colour on the inside wrap: to its fold, into the bleed on its outer edge, at the back */
function panelPaper(id: string, name: string, colour: string, x0: number, x1: number, heightMm: number, bleedMm: number): BookElement | null {
  if (plainPaper(colour)) return null;
  return {
    id,
    name,
    type: 'shape',
    xMm: x0,
    yMm: -bleedMm,
    widthMm: x1 - x0,
    heightMm: heightMm + 2 * bleedMm,
    rotation: 0,
    opacity: 1,
    locked: true,
    hidden: false,
    zIndex: -1e9,
    shape: { shapeKind: 'rectangle', fill: colour, stroke: 'transparent', strokeWidthMm: 0, cornerRadiusMm: 0 },
  };
}

/** the book's cover wrap as it prints, or null when the book has no cover (cover null, or a book not yet moved onto
    the cover format) */
export function coverInputOf(project: BookProject): IdmlCoverInput | null {
  const cover = project.cover;
  if (!cover) return null;
  const g = coverGeometryNow(project);
  const wrap = g ? drawnPage(project, { pageId: cover.outside.id }) : null;
  if (!g || !wrap) return null;
  const paper = project.designSystem?.colors?.paper || '#FBF9F5';
  const b = g.bleedMm;
  const outsideBg = wrap.page.backgroundColor || paper;
  const outside: IdmlCoverFace = {
    backgroundColor: plainPaper(outsideBg) ? null : outsideBg,
    elements: placed(wrap.frames, 0, ''),
    guidesMm: [g.folds[0], g.folds[1], g.hinges[0], g.hinges[1]],
  };
  let inside: IdmlCoverFace | null = null;
  if (cover.insideFront || cover.insideBack) {
    const els: BookElement[] = [];
    if (cover.insideFront) {
      const f = drawnPage(project, { pageId: cover.insideFront.id });
      const r = g.inside.insideFront;
      if (f) {
        const bg = panelPaper('cover_paper_inside_front', 'Inside front cover colour', f.page.backgroundColor || paper, r.x - b, r.x + r.w, g.heightMm, b);
        if (bg) els.push(bg);
        els.push(...placed(f.frames, r.x, 'inside_front:'));
      }
    }
    if (cover.insideBack) {
      const f = drawnPage(project, { pageId: cover.insideBack.id });
      const r = g.inside.insideBack;
      if (f) {
        const bg = panelPaper('cover_paper_inside_back', 'Inside back cover colour', f.page.backgroundColor || paper, r.x, r.x + r.w + b, g.heightMm, b);
        if (bg) els.push(bg);
        els.push(...placed(f.frames, r.x, 'inside_back:'));
      }
    }
    inside = { backgroundColor: null, elements: els, guidesMm: [g.folds[0], g.folds[1], g.glue.x, g.glue.x + g.glue.w] };
  }
  const binding = project.printSettings?.bindingType;
  return {
    widthMm: g.widthMm,
    heightMm: g.heightMm,
    bleedMm: b,
    spineMm: g.spineMm,
    outside,
    inside,
    notes: {
      binding: binding && binding !== 'perfect' ? BINDING_LABELS[binding] || String(binding) : null,
      glue: coverPlacementFindings(project)
        .filter((f) => f.kind === 'glue' || f.kind === 'glue-background')
        .map((f) => f.detail),
    },
  };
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
    const bg = face.backgroundColor ? parseColor(face.backgroundColor) : null;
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
      backgroundColor: bg && !plainPaper(face.backgroundColor) ? face.backgroundColor : null,
      bleedMm: cover.bleedMm,
      frames: stackOrder(face.elements || []).map((el) => ({ el })),
      pageNumber: i + 1,
      guides: (face.guidesMm || []).map((x) => ({ orientation: 'Vertical' as const, locationMm: x })),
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
