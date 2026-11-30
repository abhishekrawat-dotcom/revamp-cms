/* Large reference designs, read in the browser (owner, 30 Nov 2026: "the upload design template should not be limited
   to 20 mb, it should be with a max limit of 500mb").

   Our hosting takes at most 32 MB in one request, so a reference file of up to 500 MB never travels whole. The browser
   reads it and sends ETB2B AI only what it looks at:
   - a PDF that fits (PDF_WHOLE_MAX_BYTES with what is already chosen) goes as it is, as before;
   - a larger PDF is opened with EventSphere's PDF reader (pdf-reader.js RevampPdf.openFile, which reads only the parts
     of the file it needs, so a 500 MB file is never held whole), and up to PDF_PAGES_FOR_AI pages, spread from the
     first page to the last, are drawn as pictures 1600 px on their long side (the size a photo is sent at, imageForAi);
   - pictures were already made small here (api.ts imageForAi); they may now be up to 500 MB too;
   - an IDML package larger than the server takes is cut down here to the entries it reads (slimIdml).
   Every PDF is also measured here (design team feedback, 30 Nov 2026, "PDF reference fix"; engines/pdfMeasure.ts): its
   page size from the page boxes, spreads, the fonts' real names and the main colours, which ETB2B AI is told to use
   instead of guessing them from pictures. A PDF of more than PDF_WHOLE_MAX_PAGES pages is always read as pages (a long
   book sent whole is more than ETB2B AI takes in one request), and a PDF sent whole gets a thumbnail of its first page. */
import JSZip from 'jszip';
import {
  ColourTally,
  addFontUse,
  pageSizeOf,
  readPageBoxes,
  readPageSize,
  summariseFonts,
  type FontUse,
  type PageBoxRecord,
  type GoogleFamily,
  type PdfBox,
  type PdfMeasurement,
  type PixelImage,
  type SampledPage,
} from './pdfMeasure';

export const MAX_REFERENCE_FILE_BYTES = 500 * 1024 * 1024;
/** PDFs up to this size in all go to ETB2B AI whole (the server takes 24 MB of reference files together) */
export const PDF_WHOLE_MAX_BYTES = 18 * 1024 * 1024;
/** the pages of one large PDF drawn for ETB2B AI */
export const PDF_PAGES_FOR_AI = 8;
/** a PDF of more pages than this is never sent whole, however small: it is read as pages (Claude takes about 100 PDF
    pages in one request, and a long book's every page is far more than ETB2B AI needs to read its design) */
export const PDF_WHOLE_MAX_PAGES = 20;
/** the pages of a PDF sent whole that are measured here */
export const PDF_MEASURE_PAGES = 8;
/** how large a page is drawn for measuring its colours, and its thumbnail */
const MEASURE_PX = 1000;
const THUMB_PX = 360;
/** reference pictures in one analysis (books-ai.js MAX_REF_IMAGES) */
export const MAX_REFERENCE_PICTURES = 16;
/** an IDML package up to this size goes to the server as it is (api-books.js MAX_IDML_BYTES is 30 MB) */
export const IDML_WHOLE_MAX_BYTES = 28 * 1024 * 1024;

export function sizeMb(bytes: number): string {
  return bytes >= 100 * 1024 * 1024 ? `${Math.round(bytes / 1048576)} MB` : `${(bytes / 1048576).toFixed(1)} MB`;
}

export function tooLargeText(name: string, bytes: number): string {
  return `${name} is ${sizeMb(bytes)}; a reference file can be up to 500 MB. Export fewer pages, or lower-resolution spreads, and try again.`;
}

/** Which pages of a document of `count` pages to look at: all of them when there are few, else `want` spread evenly
    from the first page to the last (1-based, in order, no repeats). */
export function pagesToSample(count: number, want = PDF_PAGES_FOR_AI): number[] {
  const n = Math.max(0, Math.floor(count)), k = Math.max(0, Math.floor(want));
  if (!n || !k) return [];
  if (n <= k) return Array.from({ length: n }, (_, i) => i + 1);
  if (k === 1) return [1];
  const out: number[] = [];
  for (let i = 0; i < k; i++) {
    const p = 1 + Math.round((i * (n - 1)) / (k - 1));
    if (out[out.length - 1] !== p) out.push(p);
  }
  return out;
}

/* ---------- PDF: a few pages drawn as pictures, and the PDF measured ---------- */

interface RefTextItem {
  str?: string;
  fontName?: string;
  transform?: number[];
}
interface RefPdfPage {
  cleanup?(): void;
  /** PDF.js: the CropBox within the MediaBox, in points; the rotation; the user unit; the page object */
  view?: number[];
  rotate?: number;
  userUnit?: number;
  ref?: { num: number; gen: number } | null;
  getTextContent?(): Promise<{ items: RefTextItem[] }>;
  getOperatorList?(): Promise<unknown>;
  commonObjs?: { get(id: string, callback?: (data: unknown) => void): unknown; has?(id: string): boolean };
}
interface RefPdfDoc {
  numPages: number;
  getPage(n: number): Promise<RefPdfPage>;
  destroy?(): Promise<void>;
}
interface PdfReader {
  openFile(blob: Blob, extra?: Record<string, unknown>): Promise<RefPdfDoc>;
  renderPage(page: RefPdfPage, px: number): Promise<HTMLCanvasElement>;
}

/** EventSphere's PDF reader (pdf-reader.js, loaded by books.html), when it has what is needed */
function pdfReader(): PdfReader | null {
  const r = (window as unknown as { RevampPdf?: Partial<PdfReader> }).RevampPdf;
  return r && typeof r.openFile === 'function' && typeof r.renderPage === 'function' ? (r as PdfReader) : null;
}

export interface ReferencePage {
  name: string;
  mimeType: 'image/jpeg';
  base64: string;
  /** a data: URL of the same picture, for the thumbnail */
  previewUrl: string;
}

/** why a PDF could not be read: 'no-reader' and 'unreadable' still let a small PDF go whole, unmeasured */
export type ReferencePdfErrorCode = 'too-large' | 'no-reader' | 'password' | 'unreadable' | 'no-room' | 'no-pages';
function failure(code: ReferencePdfErrorCode, message: string): Error & { code: ReferencePdfErrorCode } {
  return Object.assign(new Error(message), { code });
}
export function referencePdfErrorCode(err: unknown): ReferencePdfErrorCode | null {
  const c = (err as { code?: unknown })?.code;
  return typeof c === 'string' ? (c as ReferencePdfErrorCode) : null;
}

export interface ReferencePdfRead {
  /** 'whole': the PDF goes to ETB2B AI as it is; 'pages': `pages` go instead */
  mode: 'whole' | 'pages';
  pageCount: number;
  pages: ReferencePage[];
  /** the first page, small, for the upload box (a PDF sent whole) */
  thumbnailUrl?: string;
  measurement: PdfMeasurement;
}

const pause = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function pixelsOf(canvas: HTMLCanvasElement): PixelImage {
  const ctx = canvas.getContext('2d');
  if (!ctx || !(canvas.width > 2) || !(canvas.height > 2)) throw new Error('no pixels');
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

function thumbnailOf(canvas: HTMLCanvasElement): string | undefined {
  try {
    const k = THUMB_PX / Math.max(canvas.width, canvas.height);
    const small = document.createElement('canvas');
    small.width = Math.max(1, Math.round(canvas.width * k));
    small.height = Math.max(1, Math.round(canvas.height * k));
    const ctx = small.getContext('2d');
    if (!ctx) throw new Error('no context');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, small.width, small.height);
    ctx.drawImage(canvas, 0, 0, small.width, small.height);
    const url = small.toDataURL('image/jpeg', 0.82);
    small.width = small.height = 0;
    return url;
  } catch {
    try {
      return canvas.toDataURL('image/jpeg', 0.7);
    } catch {
      return undefined;
    }
  }
}

/** a font PDF.js has read, from the document's shared objects (it arrives once the page's text has been drawn) */
function fontObject(page: RefPdfPage, id: string, ms = 2000): Promise<{ name?: unknown; fallbackName?: unknown } | null> {
  const objs = page.commonObjs;
  if (!objs || typeof objs.get !== 'function') return Promise.resolve(null);
  return new Promise((resolve) => {
    let done = false;
    const finish = (v: unknown) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(v && typeof v === 'object' ? (v as { name?: unknown; fallbackName?: unknown }) : null);
    };
    const timer = setTimeout(() => finish(null), ms);
    try {
      objs.get(id, finish);
    } catch {
      finish(null);
    }
  });
}

/** One page's text: how many characters each font sets, at which sizes (the font's real name from PDF.js). Returns
    the characters read. */
async function fontsOfPage(page: RefPdfPage, names: Map<string, { name: string; fallback?: string } | null>, uses: Map<string, FontUse>): Promise<number> {
  if (typeof page.getTextContent !== 'function') return 0;
  const tc = await page.getTextContent();
  const uu = Number(page.userUnit) > 0 ? Number(page.userUnit) : 1;
  const items: Array<{ id: string; chars: number; size: number }> = [];
  for (const it of tc?.items || []) {
    if (!it || typeof it.str !== 'string' || !it.fontName) continue;
    const chars = it.str.replace(/\s+/g, '').length;
    if (!chars) continue;
    const t = Array.isArray(it.transform) ? it.transform : [];
    const size = (Math.hypot(t[2] || 0, t[3] || 0) || Math.hypot(t[0] || 0, t[1] || 0)) * uu;
    items.push({ id: it.fontName, chars, size });
  }
  const ids = [...new Set(items.map((i) => i.id))].filter((id) => !names.has(id));
  if (ids.length) {
    // drawing the page sends its fonts; when it was not drawn here, reading its drawing instructions does the same
    const objs = page.commonObjs;
    if (ids.some((id) => !(objs && typeof objs.has === 'function' && objs.has(id))) && typeof page.getOperatorList === 'function') {
      try {
        await page.getOperatorList();
      } catch {
        /* the names may still come */
      }
    }
    const got = await Promise.all(ids.map((id) => fontObject(page, id)));
    ids.forEach((id, k) => {
      const f = got[k];
      const name = f && typeof f.name === 'string' ? f.name : '';
      names.set(id, name ? { name, fallback: typeof f?.fallbackName === 'string' ? f.fallbackName : undefined } : null);
    });
  }
  let total = 0;
  for (const i of items) {
    total += i.chars;
    const n = names.get(i.id);
    if (n) addFontUse(uses, n.name, i.chars, i.size, n.fallback);
  }
  return total;
}

/** Reads a reference PDF: opens it a piece at a time, and either keeps it whole (when `mayGoWhole` and it has at most
    PDF_WHOLE_MAX_PAGES pages) or draws up to `want` pages, spread across it, as JPEG pictures `px` on their long side.
    Either way the pages looked at are measured (engines/pdfMeasure.ts); a measuring step that fails is said in the
    measurement's notes and never stops the reading. */
export async function readReferencePdf(
  file: File,
  opts: {
    mayGoWhole?: boolean;
    want?: number;
    px?: number;
    /** the whole Google Fonts list (or its coming answer), to tell a Google font from the rest; waited for at most 3 s */
    googleFonts?: GoogleFamily[] | null | Promise<GoogleFamily[] | null>;
    onProgress?: (done: number, total: number, stage: 'pages' | 'measure') => void;
  } = {}
): Promise<ReferencePdfRead> {
  if (file.size > MAX_REFERENCE_FILE_BYTES) throw failure('too-large', tooLargeText(file.name, file.size));
  const reader = pdfReader();
  if (!reader) throw failure('no-reader', 'The PDF reader is not loaded. Reload the page and try again.');
  /* the parts PDF.js reads while it opens the file and finds the pages: where the page dictionaries are */
  let finding = true;
  const ranges: Array<[number, number]> = [];
  const source = {
    size: file.size,
    slice(a: number, b: number) {
      if (finding) ranges.push([a, b]);
      return file.slice(a, b);
    },
  };
  let doc: RefPdfDoc;
  try {
    doc = await reader.openFile(source as unknown as Blob);
  } catch (err) {
    const e = err as { name?: string; message?: string };
    if (e?.name === 'PasswordException') throw failure('password', `${file.name} is protected by a password. Save a copy without one and try again.`);
    if (e?.message && /PDF reader/.test(e.message)) throw failure('no-reader', e.message);
    throw failure('unreadable', `${file.name} could not be read as a PDF. Export it from your design tool again and try once more.`);
  }
  try {
    const pageCount = Math.max(0, Math.floor(Number(doc.numPages) || 0));
    const whole = !!opts.mayGoWhole && pageCount > 0 && pageCount <= PDF_WHOLE_MAX_PAGES;
    const want = whole ? PDF_MEASURE_PAGES : Math.max(0, Math.floor(opts.want ?? PDF_PAGES_FOR_AI));
    if (!pageCount) throw failure('no-pages', `${file.name} has no pages to read.`);
    if (!want) throw failure('no-room', `ETB2B AI looks at up to ${MAX_REFERENCE_PICTURES} reference pages at once. Remove some to add ${file.name}.`);
    const numbers = pagesToSample(pageCount, want);
    const pages: RefPdfPage[] = [];
    for (const n of numbers) pages.push(await doc.getPage(n));
    finding = false;

    const px = opts.px || 1600;
    const base = file.name.replace(/\.pdf$/i, '');
    const stage = whole ? 'measure' : 'pages';
    const out: ReferencePage[] = [];
    const sampled: SampledPage[] = [];
    const tally = new ColourTally();
    const uses = new Map<string, FontUse>();
    const names = new Map<string, { name: string; fallback?: string } | null>();
    let thumbnailUrl: string | undefined;
    let drawn = 0, chars = 0, fontsFailed = false;
    for (let i = 0; i < pages.length; i++) {
      opts.onProgress?.(i, pages.length, stage);
      const page = pages[i], n = numbers[i];
      try {
        if (Array.isArray(page.view) && page.view.length === 4)
          sampled.push({ number: n, view: page.view.map(Number) as PdfBox, rotate: Number(page.rotate) || 0, userUnit: Number(page.userUnit) || 1, objNum: page.ref?.num ?? null });
        let canvas: HTMLCanvasElement | null = null;
        try {
          canvas = await reader.renderPage(page, whole ? MEASURE_PX : px);
        } catch (err) {
          // a page ETB2B AI is to look at must be drawn; one only measured is left out of the colours
          if (!whole) throw err;
        }
        if (canvas) {
          drawn++;
          try {
            tally.add(pixelsOf(canvas));
          } catch {
            /* no pixels to read here: no colours from this page */
          }
          if (!whole) {
            const dataUrl = canvas.toDataURL('image/jpeg', 0.86);
            out.push({
              name: `Page ${n} of ${pageCount}, ${base}`,
              mimeType: 'image/jpeg',
              base64: dataUrl.slice(dataUrl.indexOf(',') + 1),
              previewUrl: dataUrl,
            });
          } else if (i === 0) thumbnailUrl = thumbnailOf(canvas);
          canvas.width = canvas.height = 0;
        }
        try {
          chars += await fontsOfPage(page, names, uses);
        } catch {
          fontsFailed = true;
        }
      } finally {
        page.cleanup?.();
      }
      await pause();
    }
    opts.onProgress?.(pages.length, pages.length, stage);
    if (!whole && !out.length) throw failure('no-pages', `${file.name} has no pages to read.`);

    /* the page boxes, from the page dictionaries in the file (PDF.js does not give the TrimBox) */
    const notes: string[] = [];
    let boxes = new Map<number, PageBoxRecord>();
    try {
      boxes = await readPageBoxes(file, { ranges, want: sampled.map((s) => s.objNum).filter((x): x is number => typeof x === 'number') });
    } catch {
      /* the boxes PDF.js gives are used */
    }
    const page = readPageSize(
      sampled.map((s) => pageSizeOf(s, s.objNum != null ? boxes.get(s.objNum) : null)),
      file.name
    );
    if (!page) notes.push('The page size could not be read.');
    let fonts: ReturnType<typeof summariseFonts> = [];
    try {
      const google = uses.size
        ? await Promise.race([Promise.resolve(opts.googleFonts).catch(() => null), new Promise<null>((resolve) => setTimeout(() => resolve(null), 3000))])
        : null;
      fonts = summariseFonts(uses.values(), google);
    } catch {
      fontsFailed = true;
    }
    if (!fonts.length) {
      if (fontsFailed) notes.push('The fonts could not be read.');
      else if (!chars) notes.push('No text was found in the pages read (a scan, or text turned into outlines), so the fonts could not be read.');
      else notes.push("The fonts' names could not be read.");
    }
    const colours = tally.colours();
    if (!colours.length) notes.push(drawn ? 'No main colours were found in the pages read.' : 'The pages could not be drawn here, so no colours were sampled.');
    return {
      mode: whole ? 'whole' : 'pages',
      pageCount,
      pages: out,
      thumbnailUrl,
      measurement: { fileName: file.name, pageCount, pagesRead: numbers, page, fonts, colours, notes },
    };
  } finally {
    void doc.destroy?.();
  }
}

/** Draws up to `want` pages of a PDF, spread across it, as JPEG pictures `px` on their long side (never whole). */
export async function pdfPagesForAi(
  file: File,
  want = PDF_PAGES_FOR_AI,
  onProgress?: (done: number, total: number) => void,
  px = 1600
): Promise<{ pages: ReferencePage[]; pageCount: number }> {
  const read = await readReferencePdf(file, { want, onProgress, px });
  return { pages: read.pages, pageCount: read.pageCount };
}

/* ---------- IDML: only what the server reads ---------- */

/** the entries api-books.js parseIdml reads; every other entry is kept as an empty one, so its count stays right */
export function idmlEntryKept(name: string): boolean {
  return (
    name === 'designmap.xml' ||
    name === 'mimetype' ||
    /^Resources\/(Preferences|Fonts|Styles|Graphic)\.xml$/.test(name) ||
    /^(MasterSpreads|Spreads)\/[^/]+\.xml$/.test(name)
  );
}

/** A large IDML package cut down to the entries the server reads (an IDML holds no pictures, so this is small). */
export async function slimIdml(file: File): Promise<Blob> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(await file.arrayBuffer());
  } catch {
    throw new Error(`${file.name} could not be read. In InDesign, choose File › Export › InDesign Markup (IDML), and upload that file.`);
  }
  if (!zip.file('designmap.xml'))
    throw new Error(`${file.name} is not an InDesign IDML package. In InDesign, choose File › Export › InDesign Markup (IDML).`);
  const out = new JSZip();
  for (const entry of Object.values(zip.files)) {
    // a folder entry is kept as it was (the server counts every entry), never made up where there was none
    if (entry.dir) {
      out.file(entry.name, null, { dir: true, createFolders: false });
      continue;
    }
    out.file(entry.name, idmlEntryKept(entry.name) ? await entry.async('uint8array') : '', { createFolders: false });
  }
  // entries in the package's own order, so the server's "first master spread" is the same one
  const bytes = await out.generateAsync({ type: 'uint8array', compression: 'DEFLATE', compressionOptions: { level: 6 } });
  const blob = new Blob([bytes as BlobPart], { type: 'application/zip' });
  if (blob.size > IDML_WHOLE_MAX_BYTES)
    throw new Error(`The spreads in ${file.name} are too large to read (${sizeMb(blob.size)}). Upload PDF spreads of the design instead.`);
  return blob;
}
