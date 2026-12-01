/* The softcover's own PDF (Books batch 2, docs/bookstudio/BATCH2-PLAN.md A): what a printer needs to print the cover,
   apart from the inner pages (pdfEngine.exportBookPdf, whose page 1 is the book's page 1, on a right-hand page).
     sheet 1  the outside wrap: back | spine | front, (2W + S) × H, with the bleed all round, the crop marks at the
              wrap's corners and dashed fold marks at both spine folds (pdfEngine's Sheet.folds), the slug naming the
              spine width;
     sheet 2  the inside wrap, seen from inside: the inside front cover on the left, the spine, the inside back cover on
              the right; the same size, marks and folds (sheet 1's back). Only when the cover prints an inside page;
              anything in the glue area (the spine and the glue's reach either side of it) is a warning.
   Drawn with pdfEngine's own job (createJob: the fonts embedded, a print job refused when one can't be) and sheets
   (drawSheet), so the cover prints exactly as the inner pages do. The editor offers it beside the inner pages
   (ExportPreflightModal: "Inner pages / Cover / Both"). */
import { PDFDocument } from 'pdf-lib';
import type { BookPage, BookProject, PageDimensions } from '../types/bookstudio';
import {
  createJob,
  defaultPdfOptions,
  drawSheet,
  type PdfExportOptions,
  type PdfExportResult,
  type PlacedPage,
  type Sheet,
  type SheetLook,
} from './pdfEngine';
import { StreamingPdfWriter } from './pdf/writer';
import { drawnPage } from './pageFaces';
import { COVER_FACE_IDS, coverGeometryNow, coverPlacementFindings } from './coverWrap';
import { pdfFileName, summarizePdf, type PdfSummary } from './exportGate';

const r1 = (v: number) => (Math.round(v * 10) / 10).toFixed(1);

/** The cover's sheets: the outside wrap, and the inside wrap when the cover prints an inside page. Empty for a book
    with no cover. */
export function coverSheets(project: BookProject): { sheets: Sheet[]; inside: boolean } {
  const cover = project.cover;
  const g = coverGeometryNow(project);
  if (!cover || !g) return { sheets: [], inside: false };
  const folds = [g.folds[0], g.folds[1]];
  const wrap = drawnPage(project, { pageId: cover.outside.id });
  if (!wrap) return { sheets: [], inside: false };
  const outside: Sheet = {
    pages: [{ index: -1, number: 0, page: wrap.page, dim: wrap.dim, side: 'single', ox: 0, frames: wrap.frames }],
    trimW: g.widthMm,
    trimH: g.heightMm,
    folds,
  };
  const sheets: Sheet[] = [outside];
  const inside = !!(cover.insideFront || cover.insideBack);
  if (inside) {
    const front = drawnPage(project, { pageId: cover.insideFront ? cover.insideFront.id : COVER_FACE_IDS.insideFront });
    const back = drawnPage(project, { pageId: cover.insideBack ? cover.insideBack.id : COVER_FACE_IDS.insideBack });
    /* the spine inside is left unprinted (it is glued): drawn first, as card, so each inside page's own colour stops at
       its fold */
    const spineDim: PageDimensions = { ...wrap.dim, widthMm: g.spineMm, orientation: 'portrait' };
    const spinePage: BookPage = { id: 'cover_inside_spine', orderIndex: -1, label: 'Inside spine', role: 'blank', backgroundColor: 'transparent', elements: [] };
    const placed: PlacedPage[] = [{ index: -1, number: 0, page: spinePage, dim: spineDim, side: 'single', ox: g.folds[0], frames: [] }];
    if (front) placed.push({ index: -1, number: 0, page: front.page, dim: front.dim, side: 'left', ox: 0, frames: front.frames });
    if (back) placed.push({ index: -1, number: 0, page: back.page, dim: back.dim, side: 'right', ox: g.folds[1], frames: back.frames });
    sheets.push({ pages: placed, trimW: g.widthMm, trimH: g.heightMm, folds });
  }
  return { sheets, inside };
}

/** "<Book name> – cover, print-ready.pdf" or "<Book name> – cover, review.pdf" */
export function coverPdfFileName(bookName: string, mode: 'print' | 'review'): string {
  return pdfFileName(bookName, mode).replace(/ – (print-ready|review)\.pdf$/, (_m, kind) => ` – cover, ${kind}.pdf`);
}

/** The cover's PDF: the outside wrap, then the inside wrap when the cover prints an inside page. Print mode has the
    bleed, the crop marks and the fold marks (as the options say); review mode the trim only. */
export async function exportCoverPdf(
  project: BookProject,
  options: Partial<PdfExportOptions>,
  onProgress?: (done: number, total: number, what: string) => void,
  signal?: AbortSignal
): Promise<PdfExportResult> {
  const mode = options?.mode === 'review' ? 'review' : 'print';
  const opts: PdfExportOptions = { ...defaultPdfOptions(project, mode), ...(options || {}), mode, pages: 'all', spreads: false } as PdfExportOptions;
  const g = coverGeometryNow(project);
  const { sheets, inside } = coverSheets(project);
  if (!g || !sheets.length) throw new Error('This book has no cover to export.');
  const progress = (done: number, total: number, what: string) => {
    try {
      onProgress?.(done, total, what);
    } catch {
      /* the screen's own trouble is not the export's */
    }
  };
  const warnings: string[] = [];
  if (!inside) warnings.push('The inside of the cover is left unprinted, so the cover PDF has one sheet: the outside.');
  for (const f of coverPlacementFindings(project)) {
    if (f.kind === 'glue' || f.kind === 'glue-background') warnings.push(`In the glue area: ${f.detail}`);
  }

  const now = new Date();
  const doc = await PDFDocument.create({ updateMetadata: false });
  doc.setTitle(`${project.name || 'Book'} – cover`, { showInWindowTitleBar: true });
  doc.setSubject(`${mode === 'print' ? 'Print-ready' : 'Review'} softcover PDF · spine ${r1(g.spineMm)} mm · colour: RGB (no CMYK conversion)`);
  doc.setCreator('ETB2B EventSphere Books');
  doc.setProducer('ETB2B EventSphere Books (pdf-lib, fontkit)');
  doc.setCreationDate(now);
  doc.setModificationDate(now);

  progress(0, sheets.length, 'Fonts');
  const job = await createJob(doc, opts, sheets, signal, warnings);
  const writer = new StreamingPdfWriter(doc);
  let done = 0;
  const names = [`Cover, outside: back | spine ${r1(g.spineMm)} mm | front`, 'Cover, inside: inside front | spine | inside back'];
  const look: SheetLook = {
    paper: project.designSystem?.colors?.paper || '#FBF9F5',
    bookName: project.name || 'Book',
    date: now.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }),
    pageLabel: () => names[Math.min(done, names.length - 1)],
    progress: (what) => progress(done, sheets.length, what),
    slugPart: (sheet) => names[Math.max(0, sheets.indexOf(sheet))] || 'Cover',
  };
  for (const sheet of sheets) {
    if (signal?.aborted) {
      const e = new Error('The export was cancelled.');
      e.name = 'AbortError';
      throw e;
    }
    await drawSheet(job, sheet, look);
    writer.flushStreams();
    done += 1;
  }
  progress(sheets.length, sheets.length, 'Finishing the PDF');
  for (const w of job.fonts.warnings) warnings.push(w);
  if (job.fallbackText.size)
    warnings.push(`Set in a standard font (Helvetica), because ${job.fallbackText.size === 1 ? 'this font' : 'these fonts'} can't be embedded: ${Array.from(job.fallbackText).join(', ')}`);
  for (const w of job.fonts.missingWarnings()) warnings.push(w);
  if (job.emptyPhotos.length) warnings.push(`${job.emptyPhotos.length === 1 ? 'A photo frame on the cover is empty and prints' : `${job.emptyPhotos.length} photo frames on the cover are empty and print`} blank`);
  if (job.failedPhotos.length) warnings.push(`Not drawn on the cover, because they couldn't be loaded: ${job.failedPhotos.slice(0, 12).map((t) => t.replace(/^page 0 /, '')).join('; ')}`);
  if (job.rasterCharts.length) warnings.push('A chart on the cover is drawn as a 300 ppi picture, not as vectors');

  const blob = await writer.finish();
  /* the drawing names the cover's sheets as page 0 (they have no page number): said as the cover */
  const said = warnings.map((w) => w.replace(/\bon page 0\b/g, 'on the cover').replace(/\bpages? 0\b/g, 'the cover'));
  return { blob, pageCount: sheets.length, fonts: job.fonts.reports(), images: { ...job.images }, sizeBytes: blob.size, warnings: said, colorSpace: 'RGB' };
}

/** The short summary shown after the cover's PDF is made (the inner pages' summary, for the cover). */
export function summarizeCoverPdf(result: PdfExportResult, opts: { bookName: string; mode: 'print' | 'review'; targetPpi: number; spineMm: number }): PdfSummary {
  const s = summarizePdf(result, { bookName: opts.bookName, mode: opts.mode, targetPpi: opts.targetPpi, pages: 'all', spreads: false, bookPages: result.pageCount });
  const sheets = result.pageCount === 1 ? 'The outside wrap (1 PDF page)' : 'The outside and inside wraps (2 PDF pages)';
  return {
    ...s,
    heading: opts.mode === 'print' ? "The cover's print-ready PDF is ready" : "The cover's review PDF is ready",
    fileName: coverPdfFileName(opts.bookName, opts.mode),
    facts: [{ label: 'Cover', value: `${sheets}, spine ${r1(opts.spineMm)} mm` }, ...s.facts.filter((f) => f.label !== 'Pages')],
  };
}
