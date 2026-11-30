/* Large reference designs, read in the browser (owner, 30 Nov 2026: "the upload design template should not be limited
   to 20 mb, it should be with a max limit of 500mb").

   Our hosting takes at most 32 MB in one request, so a reference file of up to 500 MB never travels whole. The browser
   reads it and sends ETB2B AI only what it looks at:
   - a PDF that fits (PDF_WHOLE_MAX_BYTES with what is already chosen) goes as it is, as before;
   - a larger PDF is opened with EventSphere's PDF reader (pdf-reader.js RevampPdf.openFile, which reads only the parts
     of the file it needs, so a 500 MB file is never held whole), and up to PDF_PAGES_FOR_AI pages, spread from the
     first page to the last, are drawn as pictures 1600 px on their long side (the size a photo is sent at, imageForAi);
   - pictures were already made small here (api.ts imageForAi); they may now be up to 500 MB too;
   - an IDML package larger than the server takes is cut down here to the entries it reads (slimIdml). */
import JSZip from 'jszip';

export const MAX_REFERENCE_FILE_BYTES = 500 * 1024 * 1024;
/** PDFs up to this size in all go to ETB2B AI whole (the server takes 24 MB of reference files together) */
export const PDF_WHOLE_MAX_BYTES = 18 * 1024 * 1024;
/** the pages of one large PDF drawn for ETB2B AI */
export const PDF_PAGES_FOR_AI = 8;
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

/* ---------- PDF: a few pages drawn as pictures ---------- */

interface RefPdfPage {
  cleanup?(): void;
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

/** Draws up to `want` pages of a PDF, spread across it, as JPEG pictures `px` on their long side. */
export async function pdfPagesForAi(
  file: File,
  want = PDF_PAGES_FOR_AI,
  onProgress?: (done: number, total: number) => void,
  px = 1600
): Promise<{ pages: ReferencePage[]; pageCount: number }> {
  if (file.size > MAX_REFERENCE_FILE_BYTES) throw new Error(tooLargeText(file.name, file.size));
  const reader = pdfReader();
  if (!reader) throw new Error('The PDF reader is not loaded. Reload the page and try again.');
  let doc: RefPdfDoc;
  try {
    doc = await reader.openFile(file);
  } catch (err) {
    const e = err as { name?: string; message?: string };
    if (e?.name === 'PasswordException') throw new Error(`${file.name} is protected by a password. Save a copy without one and try again.`);
    if (e?.message && /PDF reader/.test(e.message)) throw new Error(e.message);
    throw new Error(`${file.name} could not be read as a PDF. Export it from your design tool again and try once more.`);
  }
  try {
    const numbers = pagesToSample(doc.numPages, want);
    const base = file.name.replace(/\.pdf$/i, '');
    const pages: ReferencePage[] = [];
    for (let i = 0; i < numbers.length; i++) {
      onProgress?.(i, numbers.length);
      const page = await doc.getPage(numbers[i]);
      try {
        const canvas = await reader.renderPage(page, px);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.86);
        canvas.width = canvas.height = 0;
        pages.push({
          // the page first: a tile shows the start of the name (combined QA, 30 Nov 2026)
          name: `Page ${numbers[i]} of ${doc.numPages}, ${base}`,
          mimeType: 'image/jpeg',
          base64: dataUrl.slice(dataUrl.indexOf(',') + 1),
          previewUrl: dataUrl
        });
      } finally {
        page.cleanup?.();
      }
    }
    onProgress?.(numbers.length, numbers.length);
    if (!pages.length) throw new Error(`${file.name} has no pages to read.`);
    return { pages, pageCount: doc.numPages };
  } finally {
    void doc.destroy?.();
  }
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
