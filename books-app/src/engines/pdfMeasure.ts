/* A reference PDF measured from the file itself (design team feedback, 30 Nov 2026: "PDF reference fix"; the owner:
   the PDF of an existing book is uploaded so ETB2B AI reads its design). Until now ETB2B AI guessed the page size, the
   fonts and the colours from pictures of the pages. What a PDF says exactly is read here instead, and ETB2B AI is told
   to use it:
   - the page size, from each page's own boxes: the TrimBox (the finished page) when the PDF sets one, else the CropBox
     or MediaBox. PDF.js does not give the TrimBox, so the page dictionaries are read from the file's bytes
     (readPageBoxes), including those packed in compressed object streams; a page is matched by its object number;
   - spreads: pages twice as wide as the single pages, or wide pages where a portrait book is likely, are read as
     two-page spreads and one page is reported (half the width);
   - the fonts: the real names of the fonts the text is set in (PDF.js's font objects, with the "ABCDEF+" subset tag
     taken off), how much text each sets and at what sizes, each mapped to the nearest Google font with the reason;
   - the colours: the main flat colours of the drawn pages (pixel clustering; white paper, anti-aliased edges and photo
     texture left out), as #RRGGBB hints.
   Everything here is best-effort: what cannot be read is said in plain words, and never stops the upload.
   Pure functions, except readPageBoxes and inflate (which read a Blob); referencePages.ts readReferencePdf drives them
   with EventSphere's PDF reader (pdf-reader.js). */
import type { PageOrientation, TemplateAnalysisReport } from '../types/bookstudio';
import { GOOGLE_FONTS_CATALOG } from './fontEngine';
import { inferOrientation } from './dimensionEngine';

export const PT_MM = 25.4 / 72;

const pause = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
function round1(n: number): number {
  return Math.round(n * 10) / 10;
}
/** 240, 240.5, 297.6: millimetres as a person reads them */
export function mmText(n: number): string {
  return String(round1(n));
}

/* ====================================================================================================================
   Page boxes, read from the page dictionaries in the file
   ================================================================================================================== */

export type PdfBox = [number, number, number, number];
export type BoxName = 'TrimBox' | 'CropBox' | 'MediaBox';

export interface PageBoxRecord {
  /** the page object's number */
  num: number;
  /** where it was found in the file (a later one is a later edit of the same page) */
  offset: number;
  media?: PdfBox;
  crop?: PdfBox;
  trim?: PdfBox;
  bleed?: PdfBox;
  rotate?: number;
}

const NUM = '([-+]?(?:\\d+\\.?\\d*|\\.\\d+))';
const BOX_RE = new RegExp(`\\/(MediaBox|CropBox|TrimBox|BleedBox)\\s*\\[\\s*${NUM}\\s+${NUM}\\s+${NUM}\\s+${NUM}\\s*\\]`, 'g');
const PAGE_RE = /\/Type\s*\/Page(?![A-Za-z0-9])/g;
const OBJSTM_RE = /\/Type\s*\/ObjStm(?![A-Za-z0-9])/g;
const OBJ_HEAD_RE = /(\d+)\s+(\d+)\s+obj\b/g;

function normBox(a: number, b: number, c: number, d: number): PdfBox | undefined {
  const box: PdfBox = [Math.min(a, c), Math.min(b, d), Math.max(a, c), Math.max(b, d)];
  return box[2] - box[0] > 1 && box[3] - box[1] > 1 ? box : undefined;
}

/** the boxes and rotation a page dictionary sets itself (an inherited MediaBox is not there: PDF.js's view has it) */
export function boxesInDict(text: string): Omit<PageBoxRecord, 'num' | 'offset'> {
  const out: Omit<PageBoxRecord, 'num' | 'offset'> = {};
  BOX_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = BOX_RE.exec(text))) {
    const box = normBox(+m[2], +m[3], +m[4], +m[5]);
    if (!box) continue;
    const key = ({ MediaBox: 'media', CropBox: 'crop', TrimBox: 'trim', BleedBox: 'bleed' } as const)[m[1] as 'MediaBox'];
    if (!out[key]) out[key] = box;
  }
  const r = /\/Rotate\s+([-+]?\d+)/.exec(text);
  if (r) out.rotate = ((+r[1] % 360) + 360) % 360;
  return out;
}

/** the last "N G obj" in text, with where it starts and ends */
function lastObjHead(text: string): { num: number; start: number; end: number } | null {
  OBJ_HEAD_RE.lastIndex = 0;
  let m: RegExpExecArray | null, last: { num: number; start: number; end: number } | null = null;
  while ((m = OBJ_HEAD_RE.exec(text))) last = { num: +m[1], start: m.index, end: m.index + m[0].length };
  return last;
}

export interface ObjStmRef {
  /** the stream's first data byte in the file */
  offset: number;
  /** its length when the dictionary says it directly */
  length: number | null;
  n: number;
  first: number;
  /** the data is Flate-compressed (else it is plain) */
  flate: boolean;
}

/** The page dictionaries written plainly in `text` (a piece of the file starting at `base`), and the object streams it
    holds (where packed page dictionaries are). */
export function scanText(text: string, base = 0): { pages: PageBoxRecord[]; objStms: ObjStmRef[] } {
  const pages: PageBoxRecord[] = [];
  const objStms: ObjStmRef[] = [];
  PAGE_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = PAGE_RE.exec(text))) {
    const from = Math.max(0, m.index - 16384);
    const head = lastObjHead(text.slice(from, m.index));
    if (!head) continue;
    const headEnd = from + head.end;
    const before = text.slice(headEnd, m.index);
    // another object ended in between, or this is inside a stream (an uncompressed object stream: read below)
    if (before.includes('endobj') || before.includes('stream')) continue;
    let end = text.indexOf('endobj', m.index);
    if (end < 0 || end - m.index > 16384) end = Math.min(text.length, m.index + 16384);
    const stream = text.indexOf('stream', headEnd);
    if (stream >= 0 && stream < end) end = stream;
    pages.push({ num: head.num, offset: base + from + head.start, ...boxesInDict(text.slice(headEnd, end)) });
  }
  OBJSTM_RE.lastIndex = 0;
  while ((m = OBJSTM_RE.exec(text))) {
    const from = Math.max(0, m.index - 4096);
    const head = lastObjHead(text.slice(from, m.index));
    if (!head) continue;
    const headEnd = from + head.end;
    const kw = text.indexOf('stream', m.index);
    if (kw < 0 || kw - m.index > 4096) continue;
    const dict = text.slice(headEnd, kw);
    const n = /\/N\s+(\d+)/.exec(dict), first = /\/First\s+(\d+)/.exec(dict);
    if (!n || !first) continue;
    const filter = /\/Filter\s*(\[[^\]]*\]|\/[A-Za-z0-9]+)/.exec(dict);
    const filters = filter ? filter[1].replace(/[[\]]/g, ' ').trim().split(/\s+/).filter(Boolean) : [];
    if (filters.length > 1 || (filters.length === 1 && filters[0] !== '/FlateDecode')) continue;
    const predictor = /\/Predictor\s+(\d+)/.exec(dict);
    if (predictor && +predictor[1] > 1) continue;
    const len = /\/Length\s+(\d+)(?![\d.])(?!\s+\d+\s+R)/.exec(dict);
    let pos = kw + 6;
    if (text[pos] === '\r') pos++;
    if (text[pos] === '\n') pos++;
    objStms.push({ offset: base + pos, length: len ? +len[1] : null, n: +n[1], first: +first[1], flate: filters.length === 1 });
  }
  return { pages, objStms };
}

/** the objects packed in an object stream (already decompressed), each with its number */
export function objectsInStream(text: string, n: number, first: number): Array<{ num: number; text: string }> {
  const head = text.slice(0, first).trim().split(/\s+/).map(Number);
  const out: Array<{ num: number; text: string }> = [];
  for (let k = 0; k < n && 2 * k + 1 < head.length; k++) {
    const num = head[2 * k], off = head[2 * k + 1];
    const next = 2 * k + 3 < head.length ? head[2 * k + 3] : text.length - first;
    if (!Number.isFinite(num) || !Number.isFinite(off)) break;
    out.push({ num, text: text.slice(first + off, first + Math.max(off, next)) });
  }
  return out;
}

function latin1(bytes: Uint8Array): string {
  return new TextDecoder('latin1').decode(bytes);
}

/** Flate data inflated with the browser's own DecompressionStream; what came out is kept even when the data has bytes
    after its end (as a PDF stream often has) or is damaged. null when nothing came out. */
export async function inflate(data: Uint8Array, maxOut = 16 * 1024 * 1024): Promise<Uint8Array | null> {
  if (typeof DecompressionStream !== 'function' || !data.length) return null;
  const ds = new DecompressionStream('deflate');
  const writer = ds.writable.getWriter();
  writer.write(data as unknown as BufferSource).catch(() => undefined);
  writer.close().catch(() => undefined);
  const reader = ds.readable.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      size += value.length;
      if (size > maxOut) {
        reader.cancel().catch(() => undefined);
        break;
      }
    }
  } catch {
    /* trailing bytes, or damaged data: what came out before is kept */
  }
  if (!size) return null;
  const out = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

/** files up to this size are read whole for their page boxes; a larger one only where PDF.js itself read */
export const BOX_SCAN_WHOLE_BYTES = 24 * 1024 * 1024;
const BOX_SCAN_MAX_BYTES = 32 * 1024 * 1024;
const PIECE = 4 * 1024 * 1024;
const OVERLAP = 32 * 1024;
const MAX_OBJSTMS = 400;
const MAX_INFLATED = 96 * 1024 * 1024;

/** the ranges to read: the whole file when small, else the parts PDF.js read (merged, with a little either side) */
export function scanWindows(size: number, ranges?: Array<[number, number]>): Array<[number, number]> {
  if (!(size > 0)) return [];
  if (size <= BOX_SCAN_WHOLE_BYTES) return [[0, size]];
  if (!ranges || !ranges.length) return [];
  const sorted = ranges
    .map(([a, b]) => [Math.max(0, a - 4096), Math.min(size, b + 4096)] as [number, number])
    .filter(([a, b]) => b > a)
    .sort((x, y) => x[0] - y[0]);
  const merged: Array<[number, number]> = [];
  for (const r of sorted) {
    const last = merged[merged.length - 1];
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
    else merged.push([r[0], r[1]]);
  }
  const out: Array<[number, number]> = [];
  let total = 0;
  for (const [a, b] of merged) {
    if (total >= BOX_SCAN_MAX_BYTES) break;
    const end = Math.min(b, a + (BOX_SCAN_MAX_BYTES - total));
    out.push([a, end]);
    total += end - a;
  }
  return out;
}

async function readStream(blob: Blob, ref: ObjStmRef): Promise<Uint8Array | null> {
  if (ref.length !== null && ref.length > 0 && ref.length <= 16 * 1024 * 1024)
    return new Uint8Array(await blob.slice(ref.offset, ref.offset + ref.length).arrayBuffer());
  const bytes = new Uint8Array(await blob.slice(ref.offset, Math.min(blob.size, ref.offset + 2 * 1024 * 1024)).arrayBuffer());
  const end = latin1(bytes).indexOf('endstream');
  return end > 0 ? bytes.subarray(0, end) : null;
}

/** Page dictionaries read from the file, by page object number. `want`: the object numbers looked for (the reading
    stops once all are found). Never throws: a part that cannot be read is left out. */
export async function readPageBoxes(
  blob: Blob,
  opts: { ranges?: Array<[number, number]>; want?: Iterable<number> } = {}
): Promise<Map<number, PageBoxRecord>> {
  const found = new Map<number, PageBoxRecord>();
  const want = new Set(opts.want || []);
  const keep = (r: PageBoxRecord) => {
    const had = found.get(r.num);
    if (!had || r.offset >= had.offset) found.set(r.num, r);
  };
  const allFound = () => want.size > 0 && [...want].every((n) => found.has(n));
  const streams = new Map<number, ObjStmRef>();
  try {
    for (const [a, b] of scanWindows(blob.size, opts.ranges)) {
      for (let at = a; at < b; at += PIECE) {
        const end = Math.min(b, at + PIECE + OVERLAP);
        const text = latin1(new Uint8Array(await blob.slice(at, end).arrayBuffer()));
        const got = scanText(text, at);
        got.pages.forEach(keep);
        got.objStms.forEach((s) => streams.set(s.offset, s));
        await pause();
      }
    }
    if (allFound()) return found;
    let inflated = 0, read = 0;
    for (const ref of [...streams.values()].sort((x, y) => x.offset - y.offset)) {
      if (read++ >= MAX_OBJSTMS || inflated > MAX_INFLATED || allFound()) break;
      try {
        const raw = await readStream(blob, ref);
        if (!raw) continue;
        const data = ref.flate ? await inflate(raw) : raw;
        if (!data) continue;
        inflated += data.length;
        for (const o of objectsInStream(latin1(data), ref.n, ref.first)) {
          PAGE_RE.lastIndex = 0;
          if (PAGE_RE.test(o.text)) keep({ num: o.num, offset: ref.offset, ...boxesInDict(o.text) });
        }
      } catch {
        /* an encrypted or damaged stream: left out */
      }
      if (read % 20 === 0) await pause();
    }
  } catch {
    /* a file that cannot be read in parts: what was found is kept */
  }
  return found;
}

/* ====================================================================================================================
   Page size and spreads
   ================================================================================================================== */

export interface SampledPage {
  /** 1-based page number */
  number: number;
  /** PDF.js's view: the CropBox within the MediaBox, in points */
  view: PdfBox;
  rotate: number;
  userUnit: number;
  /** the page object's number (PDF.js page.ref.num) */
  objNum?: number | null;
}

export interface PageSizeReading {
  number: number;
  widthMm: number;
  heightMm: number;
  box: BoxName;
}

/** one page's size in millimetres, from its TrimBox when the file sets one */
export function pageSizeOf(p: SampledPage, rec?: PageBoxRecord | null): PageSizeReading | null {
  const v = p && Array.isArray(p.view) ? p.view.map(Number) : null;
  if (!v || v.length !== 4 || v.some((n) => !Number.isFinite(n))) return null;
  const vw = Math.abs(v[2] - v[0]), vh = Math.abs(v[3] - v[1]);
  if (vw < 1 || vh < 1) return null;
  let w = vw, h = vh, box: BoxName = rec ? (rec.crop ? 'CropBox' : 'MediaBox') : 'CropBox';
  const t = rec?.trim;
  if (t) {
    const tw = t[2] - t[0], th = t[3] - t[1];
    // a trim box is the finished page: never larger than the page drawn, and not a sliver of it
    if (tw >= 20 && th >= 20 && tw <= vw + 2 && th <= vh + 2 && tw >= vw * 0.5 && th >= vh * 0.5) {
      w = tw;
      h = th;
      box = 'TrimBox';
    }
  }
  const uu = Number(p.userUnit) > 0 ? Number(p.userUnit) : 1;
  const rot = ((Number(p.rotate) || 0) % 360 + 360) % 360;
  if (rot === 90 || rot === 270) [w, h] = [h, w];
  return { number: p.number, widthMm: round1(w * uu * PT_MM), heightMm: round1(h * uu * PT_MM), box };
}

export type SpreadFinding = 'single' | 'spreads' | 'maybe';

export interface PageFinding {
  /** one page: half a spread when the PDF's pages are read as spreads */
  widthMm: number;
  heightMm: number;
  box: BoxName;
  spreads: SpreadFinding;
  /** the PDF's own page when it is (or may be) a spread */
  spreadWidthMm?: number;
  /** some pages read are single pages and some are spreads */
  mixed?: boolean;
  /** what was read, in plain words */
  note: string;
  /** which box the size comes from, in plain words */
  boxNote: string;
}

export const BOX_NOTES: Record<BoxName, string> = {
  TrimBox: "from the PDF's trim box (the finished page)",
  CropBox: "from the PDF's crop box: it sets no trim box, so any bleed or printer's marks are included",
  MediaBox: "from the PDF's media box: it sets no trim box, so any bleed or printer's marks are included",
};

/** The page size a reference PDF is made at, with spreads read as two pages. */
export function readPageSize(readings: Array<PageSizeReading | null>, fileName = ''): PageFinding | null {
  const list = readings.filter((r): r is PageSizeReading => !!r && r.widthMm > 0 && r.heightMm > 0);
  if (!list.length) return null;
  const groups: Array<{ w: number; h: number; count: number; boxes: Record<string, number> }> = [];
  for (const r of list) {
    const g = groups.find((x) => Math.abs(x.w - r.widthMm) <= 1.5 && Math.abs(x.h - r.heightMm) <= 1.5);
    if (g) {
      g.count++;
      g.boxes[r.box] = (g.boxes[r.box] || 0) + 1;
    } else groups.push({ w: r.widthMm, h: r.heightMm, count: 1, boxes: { [r.box]: 1 } });
  }
  groups.sort((a, b) => b.count - a.count);
  const boxOf = (g: (typeof groups)[number]) =>
    (Object.keys(g.boxes).sort((a, b) => g.boxes[b] - g.boxes[a])[0] || 'CropBox') as BoxName;
  const size = (w: number, h: number) => `${mmText(w)} × ${mmText(h)} mm`;

  // single pages and spreads together (a cover or a first right-hand page, then spreads)
  const narrow = groups.reduce((a, b) => (b.w < a.w ? b : a));
  const spreadGroups = groups.filter(
    (g) => g !== narrow && Math.abs(g.w - 2 * narrow.w) <= Math.max(3, 0.02 * g.w) && Math.abs(g.h - narrow.h) <= 2
  );
  if (spreadGroups.length) {
    const spreads = spreadGroups.reduce((n, g) => n + g.count, 0);
    const wide = spreadGroups[0];
    const box = boxOf(narrow);
    return {
      widthMm: narrow.w,
      heightMm: narrow.h,
      box,
      spreads: 'spreads',
      spreadWidthMm: wide.w,
      mixed: true,
      note:
        `Read as spreads: each page is half. ${spreads} of the ${list.length} pages read ${spreads === 1 ? 'is a two-page spread' : 'are two-page spreads'} ` +
        `of ${size(wide.w, wide.h)}; the others are single ${size(narrow.w, narrow.h)} pages.`,
      boxNote: BOX_NOTES[box],
    };
  }

  const main = groups[0];
  const box = boxOf(main);
  const ratio = main.w / main.h;
  const half = round1(main.w / 2);
  const spreadsByName = /spread/i.test(fileName);
  if (ratio >= 1.75 || (ratio >= 1.25 && (spreadsByName || main.w >= 380))) {
    return {
      widthMm: half,
      heightMm: main.h,
      box,
      spreads: 'spreads',
      spreadWidthMm: main.w,
      note: `Read as spreads: each page is half (the PDF's pages are ${size(main.w, main.h)} two-page spreads).`,
      boxNote: BOX_NOTES[box],
    };
  }
  if (ratio >= 1.25) {
    return {
      widthMm: main.w,
      heightMm: main.h,
      box,
      spreads: 'maybe',
      spreadWidthMm: main.w,
      note: `The PDF's pages are ${size(main.w, main.h)}, wider than tall. If each is a two-page spread, a page is ${size(half, main.h)}.`,
      boxNote: BOX_NOTES[box],
    };
  }
  return {
    widthMm: main.w,
    heightMm: main.h,
    box,
    spreads: 'single',
    note: groups.length > 1 ? `Most pages read are ${size(main.w, main.h)}; ${list.length - main.count} differ.` : '',
    boxNote: BOX_NOTES[box],
  };
}

/* ====================================================================================================================
   Fonts: the PDF's own names, and the nearest Google font
   ================================================================================================================== */

export interface GoogleFamily {
  family: string;
  category?: string;
}

/* Google fonts beyond the editor's catalog, for when the whole list (GET /api/books/fonts) cannot be read */
const MORE_GOOGLE_FAMILIES: Array<[string, string]> = [
  ['Inter', 'sans-serif'], ['Inter Tight', 'sans-serif'], ['Roboto', 'sans-serif'], ['Roboto Condensed', 'sans-serif'], ['Roboto Slab', 'serif'],
  ['Roboto Serif', 'serif'], ['Roboto Mono', 'monospace'], ['Open Sans', 'sans-serif'], ['Poppins', 'sans-serif'], ['Nunito', 'sans-serif'],
  ['Nunito Sans', 'sans-serif'], ['PT Sans', 'sans-serif'], ['PT Serif', 'serif'], ['Libre Franklin', 'sans-serif'], ['Libre Caslon Text', 'serif'],
  ['Libre Caslon Display', 'serif'], ['Libre Bodoni', 'serif'], ['Arimo', 'sans-serif'], ['Tinos', 'serif'], ['Cousine', 'monospace'], ['Carlito', 'sans-serif'],
  ['Caladea', 'serif'], ['Courier Prime', 'monospace'], ['Crimson Text', 'serif'], ['Alegreya', 'serif'], ['Alegreya Sans', 'sans-serif'], ['Rubik', 'sans-serif'],
  ['Fira Sans', 'sans-serif'], ['Barlow', 'sans-serif'], ['Mulish', 'sans-serif'], ['Heebo', 'sans-serif'], ['Bitter', 'serif'], ['Zilla Slab', 'serif'],
  ['Arvo', 'serif'], ['Bebas Neue', 'display'], ['Anton', 'sans-serif'], ['Cabin', 'sans-serif'], ['Quicksand', 'sans-serif'], ['Ubuntu', 'sans-serif'],
  ['Space Grotesk', 'sans-serif'], ['Instrument Serif', 'serif'], ['Instrument Sans', 'sans-serif'], ['Newsreader', 'serif'], ['Literata', 'serif'],
  ['Domine', 'serif'], ['Cormorant', 'serif'], ['Red Hat Display', 'sans-serif'], ['Red Hat Text', 'sans-serif'], ['Hanken Grotesk', 'sans-serif'],
  ['Albert Sans', 'sans-serif'], ['Epilogue', 'sans-serif'], ['Lexend', 'sans-serif'], ['Kanit', 'sans-serif'], ['Titillium Web', 'sans-serif'],
  ['Overpass', 'sans-serif'], ['Asap', 'sans-serif'], ['Josefin Slab', 'serif'], ['Merriweather Sans', 'sans-serif'], ['Sorts Mill Goudy', 'serif'],
  ['Playfair', 'serif'], ['Playfair Display SC', 'serif'], ['Source Code Pro', 'monospace'], ['Archivo Narrow', 'sans-serif'], ['Barlow Semi Condensed', 'sans-serif'],
  ['Dancing Script', 'handwriting'], ['Raleway Dots', 'display'], ['GFS Didot', 'serif'], ['Questrial', 'sans-serif'], ['Didact Gothic', 'sans-serif'],
  ['Hind', 'sans-serif'], ['Mukta', 'sans-serif'], ['Teko', 'sans-serif'], ['Exo 2', 'sans-serif'], ['Schibsted Grotesk', 'sans-serif'], ['Onest', 'sans-serif'],
];

/** the Google fonts the editor knows without asking the server */
export const BUILT_IN_GOOGLE_FAMILIES: GoogleFamily[] = [
  ...GOOGLE_FONTS_CATALOG.map((f) => ({ family: f.family, category: f.category })),
  ...MORE_GOOGLE_FAMILIES.map(([family, category]) => ({ family, category })),
];

export function compact(s: string): string {
  return String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

/** "ABCDEF+MinionPro-Regular" -> "MinionPro-Regular": the subset tag a PDF puts before an embedded font's name */
export function stripSubset(name: string): string {
  return String(name || '').trim().replace(/^[A-Z]{6}\+/, '');
}

export interface FontNameParts {
  /** the name as the PDF has it, subset tag off */
  postscript: string;
  /** the family, in words ("Minion Pro") */
  family: string;
  /** the style words ("Bold Italic"), empty for a regular */
  style: string;
  weight: number;
  italic: boolean;
  condensed: boolean;
}

const WEIGHTS: Array<[RegExp, number]> = [
  [/thin|hairline/i, 100],
  [/extra ?light|ultra ?light/i, 200],
  [/light/i, 300],
  [/semi ?bold|demi ?bold|demi/i, 600],
  [/extra ?bold|ultra ?bold/i, 800],
  [/heavy|black|ultra/i, 900],
  [/bold/i, 700],
  [/medium/i, 500],
];
const GLUED_STYLE = /(?:Thin|ExtraLight|UltraLight|Light|Regular|Medium|SemiBold|Semibold|DemiBold|ExtraBold|UltraBold|Bold|Heavy|Black|Italic|Oblique)+$/;

function words(s: string): string {
  return s
    .replace(/_/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/([A-Za-z])(\d)/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim();
}

/** A PDF font name read as family and style: "ABCDEF+MinionPro-BoldIt" -> Minion Pro, Bold Italic. */
export function parseFontName(raw: string): FontNameParts {
  let ps = stripSubset(raw).replace(/[-_]\d{3,}$/, ''); // a tool's numbered copy ("PlayfairDisplay-Bold-9742")
  const cut = ps.search(/[-,]/);
  let fam = cut > 0 ? ps.slice(0, cut) : ps;
  let style = cut > 0 ? ps.slice(cut + 1).replace(/[-,]/g, ' ') : '';
  // glued on: ArialMT, TimesNewRomanPSMT, ArialNarrowBold
  fam = fam.replace(/(?:PSMT|PS|MT)$/, '') || fam;
  if (!style) {
    const g = GLUED_STYLE.exec(fam);
    if (g && g.index >= 3) {
      style = g[0];
      fam = fam.slice(0, g.index);
    }
  }
  style = style.replace(/(?:PSMT|MT|PS)$/, '');
  let family = words(fam);
  if (/^A ?Garamond/i.test(family)) family = family.replace(/^A ?Garamond/i, 'Adobe Garamond');
  const styleWords = words(style).replace(/\bIt\b/, 'Italic').replace(/\bObl\b/, 'Oblique').replace(/\bCond\b/, 'Condensed');
  const all = `${family} ${styleWords}`;
  const weight = (WEIGHTS.find(([re]) => re.test(styleWords)) || [null, 400])[1];
  ps = ps.trim();
  return {
    postscript: ps,
    family: family || ps,
    style: /^(regular|roman|book|normal|plain)$/i.test(styleWords) ? '' : styleWords,
    weight,
    italic: /italic|oblique|\bit\b|kursiv/i.test(styleWords),
    condensed: /cond|narrow|compress|compact/i.test(all),
  };
}

export type FontKind = 'serif' | 'sans' | 'mono' | 'script';

/* well-known fonts that are not Google fonts, and the Google font nearest each (compact name prefixes) */
const NEAREST: Array<{ keys: string[]; google: string; why: string }> = [
  { keys: ['minion'], google: 'Crimson Pro', why: 'a Garamond-style book serif, like Minion' },
  { keys: ['adobegaramond', 'garamondpremier', 'garamondprmr', 'garamond', 'stempelgaramond', 'simoncini', 'monotypegaramond'], google: 'EB Garamond', why: 'a Garamond revival' },
  { keys: ['sabon', 'bembo', 'janson', 'granjon', 'jenson', 'dante', 'poliphilus', 'plantin', 'galliard', 'ehrhardt'], google: 'EB Garamond', why: 'an old-style book serif of the same family of designs' },
  { keys: ['caslon', 'bigcaslon'], google: 'Libre Caslon Text', why: 'a Caslon revival' },
  { keys: ['baskerville', 'newbaskerville', 'mrseaves'], google: 'Libre Baskerville', why: 'a Baskerville revival' },
  { keys: ['bodoni', 'bauerbodoni'], google: 'Bodoni Moda', why: 'a Bodoni revival' },
  { keys: ['didot', 'hfdidot', 'linotypedidot'], google: 'Playfair Display', why: 'a high-contrast serif in the Didot manner' },
  { keys: ['timesnewroman', 'timesroman', 'times', 'timesten'], google: 'Tinos', why: 'drawn to the same letter widths as Times' },
  { keys: ['georgia'], google: 'Gelasio', why: 'drawn to the same letter widths as Georgia' },
  { keys: ['helveticaneue', 'helvetica', 'neuehaas', 'akzidenz', 'univers', 'nimbussans', 'suisse', 'aktivgrotesk'], google: 'Inter', why: 'a neo-grotesque sans serif like Helvetica' },
  { keys: ['arialnarrow'], google: 'Archivo Narrow', why: 'a narrow grotesque like Arial Narrow' },
  { keys: ['arial'], google: 'Arimo', why: 'drawn to the same letter widths as Arial' },
  { keys: ['futura'], google: 'Jost', why: 'a geometric sans serif drawn after Futura' },
  { keys: ['avenirnext', 'avenir'], google: 'Nunito Sans', why: 'a geometric sans serif close to Avenir' },
  { keys: ['gotham', 'proximanova'], google: 'Montserrat', why: 'a wide geometric sans serif of the same kind' },
  { keys: ['gillsans'], google: 'Cabin', why: 'a humanist sans serif inspired by Gill and Johnston' },
  { keys: ['myriad'], google: 'Source Sans 3', why: 'a humanist sans serif close to Myriad' },
  { keys: ['dincondensed', 'dinnextcondensed'], google: 'Barlow Condensed', why: 'a condensed DIN-like grotesque' },
  { keys: ['din', 'dinpro', 'dinnext', 'dinot', 'ffdin'], google: 'Barlow', why: 'a DIN-like grotesque' },
  { keys: ['trajan'], google: 'Cinzel', why: 'Roman inscriptional capitals like Trajan' },
  { keys: ['couriernew', 'courier'], google: 'Courier Prime', why: 'a typewriter face drawn after Courier' },
  { keys: ['calibri'], google: 'Carlito', why: 'drawn to the same letter widths as Calibri' },
  { keys: ['cambria'], google: 'Caladea', why: 'drawn to the same letter widths as Cambria' },
  { keys: ['franklingothic'], google: 'Libre Franklin', why: 'a Franklin Gothic revival' },
  { keys: ['segoeui', 'segoe'], google: 'Open Sans', why: 'a humanist sans serif close to Segoe' },
  { keys: ['rockwell'], google: 'Arvo', why: 'a geometric slab serif like Rockwell' },
  { keys: ['sourcesanspro'], google: 'Source Sans 3', why: 'the same design, renamed on Google Fonts' },
  { keys: ['sourceserifpro'], google: 'Source Serif 4', why: 'the same design, renamed on Google Fonts' },
];
/* what may follow a family's name in a PDF without making it another design */
const CUT_SUFFIX = /^(?:pro|std|lt|mt|ps|pt|com|nova|next|ot|bt|ef|w\d|\d+pt|\d+|display|text|caption|subhead|deck|poster|soft|supersoft|sc|smallcaps|condensed|semicondensed|extracondensed|narrow|expanded|semiexpanded|variable|vf|static|roman|book)*$/;
const FOUNDRY = /^(?:itc|adobe|linotype|monotype|ff|urw|bitstream)(?=[a-z]{3})/;

const SANS_WORDS = /sans|grotesk|grotesque|gothic|helvetica|arial|futura|gill|avenir|gotham|proxima|univers|frutiger|myriad|\bdin|akzidenz|verdana|tahoma|segoe|calibri|optima|franklin|graphik|circular|brandon|haas|suisse|aktiv|walsheim|apercu|akkurat|unica|whitney|interstate|officina|corbel|candara|eurostile|kabel|gilroy|museo ?sans|avant ?garde|trade ?gothic|news ?gothic|benton ?sans/i;
const SERIF_WORDS = /serif|garamond|times|caslon|baskerville|bodoni|didot|georgia|palatino|bembo|sabon|janson|minion|plantin|century|cheltenham|clarendon|mercury|chronicle|tiempos|freight|lyon|canela|sectra|miller|utopia|warnock|kepler|arno|perpetua|goudy|cochin|antiqua|walbaum|filosofia|electra|fournier|galliard|ehrhardt|rockwell|sentinel|cambria|book ?antiqua|granjon|jenson/i;

/** serif, sans, mono or script, from the name first and PDF.js's own reading of the font second */
export function fontKind(family: string, fallbackName?: string): FontKind {
  const n = String(family || '');
  if (/mono|courier|consol|typewriter|code\b/i.test(n) || fallbackName === 'monospace') return 'mono';
  if (/script|hand|brush|callig|signature/i.test(n)) return 'script';
  if (/sans/i.test(n)) return 'sans';
  if (SERIF_WORDS.test(n)) return 'serif';
  if (SANS_WORDS.test(n)) return 'sans';
  return fallbackName === 'serif' ? 'serif' : 'sans';
}

const KIND_OF_CATEGORY: Record<string, FontKind> = { serif: 'serif', 'sans-serif': 'sans', monospace: 'mono', handwriting: 'script' };

export interface GoogleMatch {
  google: string;
  /** the PDF's font is itself this Google font (or a cut of it) */
  exact: boolean;
  reason: string;
  kind: FontKind;
}

export function googleIndex(list: GoogleFamily[] | null | undefined): Map<string, GoogleFamily> {
  const m = new Map<string, GoogleFamily>();
  for (const f of [...(list && list.length ? list : []), ...BUILT_IN_GOOGLE_FAMILIES]) {
    const k = compact(f && f.family);
    if (k && !m.has(k)) m.set(k, f);
  }
  return m;
}

/** The nearest Google font to a PDF's font, with the reason: the same family when it is a Google font, else a
    well-known equivalent, else the closest by style (serif or sans, display or text). */
export function nearestGoogleFont(
  parts: Pick<FontNameParts, 'family' | 'condensed'>,
  opts: { index?: Map<string, GoogleFamily>; display?: boolean; fallbackName?: string } = {}
): GoogleMatch {
  const index = opts.index || googleIndex(null);
  const family = parts.family;
  const c = compact(family);
  const own = index.get(c);
  if (own) return { google: own.family, exact: true, reason: `${own.family} is a Google font, so it is used as it is.`, kind: KIND_OF_CATEGORY[own.category || ''] || fontKind(own.family) };
  // a cut of a Google family: "Fraunces 72pt Soft", "Playfair Display SC" when only the family is known
  let best: GoogleFamily | null = null;
  for (const [k, f] of index) {
    if (k.length >= 4 && c.startsWith(k) && CUT_SUFFIX.test(c.slice(k.length)) && (!best || k.length > compact(best.family).length)) best = f;
  }
  if (best)
    return { google: best.family, exact: true, reason: `${family} is a cut of the Google font ${best.family}.`, kind: KIND_OF_CATEGORY[best.category || ''] || fontKind(best.family) };
  const bare = c.replace(FOUNDRY, '');
  for (const n of NEAREST) {
    if (n.keys.some((k) => bare === k || (bare.startsWith(k) && CUT_SUFFIX.test(bare.slice(k.length))))) {
      const g = parts.condensed && n.google === 'Barlow' ? 'Barlow Condensed' : n.google;
      return { google: g, exact: false, reason: `${family} is not on Google Fonts; ${g} is the closest: ${n.why}.`, kind: fontKind(family, opts.fallbackName) };
    }
  }
  const kind = fontKind(family, opts.fallbackName);
  const display = !!opts.display;
  let google: string, what: string;
  if (kind === 'mono') [google, what] = ['IBM Plex Mono', 'a monospaced face'];
  else if (kind === 'script') [google, what] = ['Great Vibes', 'a script face'];
  else if (kind === 'serif') [google, what] = display ? ['Playfair Display', 'a serif for display sizes'] : ['Source Serif 4', 'a serif for running text'];
  else if (parts.condensed) [google, what] = display ? ['Oswald', 'a condensed sans serif for display sizes'] : ['Barlow Condensed', 'a condensed sans serif'];
  else [google, what] = display ? ['Montserrat', 'a sans serif for display sizes'] : ['Inter', 'a sans serif for running text'];
  return { google, exact: false, reason: `${family} is not on Google Fonts; ${google} is the closest by style: ${what}.`, kind };
}

/** one font's text in the pages read: characters set, at which sizes */
export interface FontUse {
  pdfName: string;
  fallbackName?: string;
  chars: number;
  /** characters by size in pt (rounded to half a point) */
  sizes: Record<string, number>;
}

export interface MeasuredFont {
  /** the family in words, from the PDF's names */
  family: string;
  /** the PDF's own font names (subset tag off) */
  pdfNames: string[];
  /** the styles used ("Regular", "Italic", "Bold") */
  styles: string[];
  google: string;
  exact: boolean;
  reason: string;
  kind: FontKind;
  display: boolean;
  /** the part of all the text measured set in this family (0–1) */
  share: number;
  chars: number;
  /** the sizes it is set at, most text first */
  uses: Array<{ sizePt: number; chars: number }>;
}

const SYMBOL_FONT = /symbol|dingbat|wingding|webding|fontawesome|icons?\b/i;

export function addFontUse(acc: Map<string, FontUse>, pdfName: string, chars: number, sizePt: number, fallbackName?: string): void {
  const name = stripSubset(pdfName);
  if (!name || !(chars > 0)) return;
  const u = acc.get(name) || { pdfName: name, fallbackName, chars: 0, sizes: {} };
  u.chars += chars;
  if (sizePt >= 3 && sizePt <= 500) {
    const k = String(Math.round(sizePt * 2) / 2);
    u.sizes[k] = (u.sizes[k] || 0) + chars;
  }
  acc.set(name, u);
}

/** The fonts the text is set in, one entry per family, most text first, each with its nearest Google font. */
export function summariseFonts(uses: Iterable<FontUse>, google?: GoogleFamily[] | null, max = 12): MeasuredFont[] {
  const index = googleIndex(google);
  const fams = new Map<string, { parts: FontNameParts; names: Set<string>; styles: Set<string>; chars: number; sizes: Record<string, number>; fallback?: string }>();
  let total = 0;
  for (const u of uses) {
    if (!u || !(u.chars > 0) || SYMBOL_FONT.test(u.pdfName)) continue;
    const parts = parseFontName(u.pdfName);
    const key = compact(parts.family);
    if (!key) continue;
    const f = fams.get(key) || { parts, names: new Set<string>(), styles: new Set<string>(), chars: 0, sizes: {}, fallback: u.fallbackName };
    f.names.add(parts.postscript);
    f.styles.add(parts.style || 'Regular');
    f.chars += u.chars;
    Object.entries(u.sizes).forEach(([s, n]) => (f.sizes[s] = (f.sizes[s] || 0) + n));
    if (parts.condensed) f.parts = { ...f.parts, condensed: true };
    fams.set(key, f);
    total += u.chars;
  }
  const out: MeasuredFont[] = [];
  for (const f of fams.values()) {
    const usesList = Object.entries(f.sizes)
      .map(([s, n]) => ({ sizePt: Number(s), chars: n }))
      .sort((a, b) => b.chars - a.chars || b.sizePt - a.sizePt);
    const main = usesList[0]?.sizePt || 0;
    const display = /display|headline|poster|titling|deck|banner|\bfat\b|hairline|stencil/i.test(f.parts.family) || main >= 20;
    const match = nearestGoogleFont(f.parts, { index, display, fallbackName: f.fallback });
    out.push({
      family: f.parts.family,
      pdfNames: [...f.names].slice(0, 6),
      styles: [...f.styles].slice(0, 6),
      google: match.google,
      exact: match.exact,
      reason: match.reason,
      kind: match.kind,
      display,
      share: total ? Math.round((f.chars / total) * 1000) / 1000 : 0,
      chars: f.chars,
      uses: usesList.slice(0, 6),
    });
  }
  return out.sort((a, b) => b.chars - a.chars).slice(0, max);
}

export type MeasuredRole = 'bodyFont' | 'headingFont' | 'displayFont' | 'captionFont';
/** the review's six type roles */
export type TypeRole = MeasuredRole | 'quoteFont' | 'numericalFont';
export interface RoleGuess {
  google: string;
  family: string;
  sizePt: number;
}

/** Which measured font sets which kind of text, from how much text it sets at which size: body (the most text at 6–14
    pt), display (the largest, 20 pt and up), heading (between the two), caption (smaller than the body). */
export function fontRoles(fonts: MeasuredFont[]): Partial<Record<MeasuredRole, RoleGuess>> {
  const pairs = fonts.flatMap((f) => f.uses.map((u) => ({ f, sizePt: u.sizePt, chars: u.chars })));
  const pick = (list: typeof pairs, by: (a: (typeof pairs)[number], b: (typeof pairs)[number]) => number) => [...list].sort(by)[0];
  const guess = (p?: (typeof pairs)[number]): RoleGuess | undefined => (p ? { google: p.f.google, family: p.f.family, sizePt: p.sizePt } : undefined);
  const out: Partial<Record<MeasuredRole, RoleGuess>> = {};
  const body = pick(pairs.filter((p) => p.sizePt >= 6 && p.sizePt <= 14), (a, b) => b.chars - a.chars);
  if (!body) return out;
  out.bodyFont = guess(body);
  const display = pick(pairs.filter((p) => p.sizePt >= 20 && p.chars >= 3), (a, b) => b.sizePt - a.sizePt || b.chars - a.chars);
  if (display) out.displayFont = guess(display);
  const heading = pick(pairs.filter((p) => p.sizePt >= body.sizePt + 2 && p.sizePt < 20), (a, b) => b.chars - a.chars);
  if (heading) out.headingFont = guess(heading);
  else if (display) out.headingFont = guess(display);
  const caption = pick(pairs.filter((p) => p.sizePt >= 5 && p.sizePt <= body.sizePt - 0.75), (a, b) => b.chars - a.chars);
  if (caption) out.captionFont = guess(caption);
  return out;
}

/* ====================================================================================================================
   Colours: the main flat colours of the drawn pages
   ================================================================================================================== */

export interface PixelImage {
  data: ArrayLike<number>;
  width: number;
  height: number;
}
export type ColourKind = 'dark' | 'light' | 'grey' | 'colour';
export interface SampledColour {
  hex: string;
  /** the part of the flat, coloured area (white paper left out) it covers (0–1) */
  share: number;
  kind: ColourKind;
}

function hex2(n: number): string {
  return Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
}
export function rgbHex(r: number, g: number, b: number): string {
  return `#${hex2(r)}${hex2(g)}${hex2(b)}`.toUpperCase();
}
function colourKind(r: number, g: number, b: number): ColourKind {
  const max = Math.max(r, g, b) / 255, min = Math.min(r, g, b) / 255;
  const l = (max + min) / 2, s = max === min ? 0 : (max - min) / (1 - Math.abs(2 * l - 1));
  if (l < 0.22) return 'dark';
  if (l > 0.86) return 'light';
  if (s < 0.12) return 'grey';
  return 'colour';
}
/* a colour distance that weighs red and blue as the eye does ("redmean") */
function dist(a: number[], b: number[]): number {
  const rm = (a[0] + b[0]) / 2, dr = a[0] - b[0], dg = a[1] - b[1], db = a[2] - b[2];
  return Math.sqrt((2 + rm / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rm) / 256) * db * db);
}

/** A running tally of flat colours over several drawn pages (add each, then colours()). A pixel counts only when its
    right and lower neighbours are the same colour within a little: the soft edges of type and lines (anti-aliasing)
    and photo grain are left out, and near-white paper is counted apart. */
export class ColourTally {
  private counts = new Uint32Array(32768);
  private sums = new Float64Array(32768 * 3);
  flat = 0;
  white = 0;
  seen = 0;

  add(img: PixelImage, step?: number): void {
    const { data, width: w, height: h } = img;
    if (!data || !(w > 2) || !(h > 2) || data.length < w * h * 4) return;
    const s = Math.max(1, Math.floor(step || Math.sqrt((w * h) / 250000)));
    const flatTo = (i: number, j: number) => Math.abs(data[i] - data[j]) + Math.abs(data[i + 1] - data[j + 1]) + Math.abs(data[i + 2] - data[j + 2]) <= 12;
    for (let y = 0; y < h - 1; y += s) {
      for (let x = 0; x < w - 1; x += s) {
        const i = (y * w + x) * 4;
        this.seen++;
        if (data[i + 3] < 200) continue;
        if (!flatTo(i, i + 4) || !flatTo(i, i + w * 4)) continue;
        const r = data[i], g = data[i + 1], b = data[i + 2];
        if (r >= 243 && g >= 243 && b >= 243) {
          this.white++;
          continue;
        }
        this.flat++;
        const bin = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
        this.counts[bin]++;
        this.sums[bin * 3] += r;
        this.sums[bin * 3 + 1] += g;
        this.sums[bin * 3 + 2] += b;
      }
    }
  }

  /** the main colours, largest first: near ones merged, each at least minShare of the flat coloured area */
  colours(max = 8, minShare = 0.004): SampledColour[] {
    if (!this.flat) return [];
    const bins: Array<{ c: number[]; n: number }> = [];
    for (let k = 0; k < this.counts.length; k++) {
      const n = this.counts[k];
      if (n) bins.push({ n, c: [this.sums[k * 3] / n, this.sums[k * 3 + 1] / n, this.sums[k * 3 + 2] / n] });
    }
    bins.sort((a, b) => b.n - a.n);
    const clusters: Array<{ c: number[]; n: number }> = [];
    for (const b of bins) {
      if (b.n < this.flat * 0.0005) break;
      const near = clusters.find((k) => dist(k.c, b.c) <= 45);
      if (near) {
        const n = near.n + b.n;
        near.c = near.c.map((v, i) => (v * near.n + b.c[i] * b.n) / n);
        near.n = n;
      } else clusters.push({ c: b.c.slice(), n: b.n });
    }
    return clusters
      .filter((k) => k.n / this.flat >= minShare)
      .sort((a, b) => b.n - a.n)
      .slice(0, max)
      .map((k) => ({ hex: rgbHex(k.c[0], k.c[1], k.c[2]), share: Math.round((k.n / this.flat) * 1000) / 1000, kind: colourKind(k.c[0], k.c[1], k.c[2]) }));
  }
}

/** the main colours of some drawn pages (see ColourTally) */
export function sampleColours(images: PixelImage[], max = 8): SampledColour[] {
  const t = new ColourTally();
  images.forEach((img) => t.add(img));
  return t.colours(max);
}

/* ====================================================================================================================
   One PDF's measurement, what ETB2B AI is told, and what the review is filled with
   ================================================================================================================== */

export interface PdfMeasurement {
  fileName: string;
  pageCount: number;
  /** the pages measured (1-based) */
  pagesRead: number[];
  page: PageFinding | null;
  fonts: MeasuredFont[];
  colours: SampledColour[];
  /** what could not be read, in plain words */
  notes: string[];
}

export function pct(share: number): string {
  const p = share * 100;
  return p >= 10 ? `${Math.round(p)}%` : p >= 1 ? `${round1(p)}%` : 'under 1%';
}

/** what is sent with the analysis (the server checks every field again: books-ai.js measuredFacts) */
export function measurementForAi(m: PdfMeasurement) {
  return {
    fileName: m.fileName.slice(0, 120),
    pageCount: m.pageCount,
    pagesRead: m.pagesRead.slice(0, 16),
    page: m.page
      ? {
          widthMm: m.page.widthMm,
          heightMm: m.page.heightMm,
          box: m.page.box,
          spreads: m.page.spreads,
          spreadWidthMm: m.page.spreadWidthMm,
          mixed: !!m.page.mixed,
        }
      : null,
    fonts: m.fonts.slice(0, 12).map((f) => ({
      family: f.family,
      pdfNames: f.pdfNames.slice(0, 6),
      google: f.google,
      exact: f.exact,
      kind: f.kind,
      display: f.display,
      share: f.share,
      sizesPt: f.uses.slice(0, 4).map((u) => u.sizePt),
    })),
    colours: m.colours.slice(0, 10).map((c) => ({ hex: c.hex, share: c.share, kind: c.kind })),
    notes: m.notes.slice(0, 6),
  };
}

/** a short line for the upload box: what was measured */
export function measurementSummary(m: PdfMeasurement): string {
  const bits: string[] = [];
  if (m.page)
    bits.push(
      `pages ${mmText(m.page.widthMm)} × ${mmText(m.page.heightMm)} mm (${m.page.box === 'TrimBox' ? 'trim box' : m.page.box === 'CropBox' ? 'crop box' : 'media box'}` +
        `${m.page.spreads === 'spreads' ? ', read as spreads' : m.page.spreads === 'maybe' ? ', may be spreads' : ''})`
    );
  if (m.fonts.length) bits.push(`${m.fonts.length} font${m.fonts.length === 1 ? '' : 's'} (${m.fonts.slice(0, 3).map((f) => f.family).join(', ')}${m.fonts.length > 3 ? '…' : ''})`);
  if (m.colours.length) bits.push(`${m.colours.length} colour${m.colours.length === 1 ? '' : 's'}`);
  return bits.length ? `Measured from the PDF: ${bits.join(', ')}.` : 'Nothing could be measured from this PDF; ETB2B AI will read its pages.';
}

/** what the review marks as measured, and offers back when it has been changed */
export interface MeasuredMarks {
  files: string[];
  page: (PageFinding & { fileName: string }) | null;
  fonts: Partial<Record<TypeRole, RoleGuess & { reason: string }>>;
  fontList: MeasuredFont[];
  colours: SampledColour[];
  notes: string[];
}

const TYPE_ROLES: MeasuredRole[] = ['displayFont', 'headingFont', 'bodyFont', 'captionFont'];

/** The fonts of several PDFs as one list (the same family added together). */
export function mergeFonts(lists: MeasuredFont[][]): MeasuredFont[] {
  const by = new Map<string, MeasuredFont>();
  let total = 0;
  for (const f of lists.flat()) {
    total += f.chars;
    const k = compact(f.family);
    const had = by.get(k);
    if (!had) {
      by.set(k, { ...f, pdfNames: [...f.pdfNames], styles: [...f.styles], uses: f.uses.map((u) => ({ ...u })) });
      continue;
    }
    had.chars += f.chars;
    f.pdfNames.forEach((n) => !had.pdfNames.includes(n) && had.pdfNames.length < 6 && had.pdfNames.push(n));
    f.styles.forEach((s) => !had.styles.includes(s) && had.styles.length < 6 && had.styles.push(s));
    for (const u of f.uses) {
      const same = had.uses.find((x) => x.sizePt === u.sizePt);
      if (same) same.chars += u.chars;
      else had.uses.push({ ...u });
    }
    had.uses.sort((a, b) => b.chars - a.chars);
    had.display = had.display || f.display;
  }
  return [...by.values()].map((f) => ({ ...f, share: total ? Math.round((f.chars / total) * 1000) / 1000 : 0 })).sort((a, b) => b.chars - a.chars);
}

function sameFamily(a: string, b: string): boolean {
  return compact(a) === compact(b) && !!compact(a);
}

/** The analysis filled in from what was measured (the measured page size, and a measured font for a role where ETB2B AI
    chose one the PDF does not use), and the marks the review shows. */
export function applyMeasurements(
  report: TemplateAnalysisReport,
  measurements: PdfMeasurement[]
): { report: TemplateAnalysisReport; marks: MeasuredMarks | null } {
  const ms = (measurements || []).filter(Boolean);
  if (!ms.length) return { report, marks: null };
  const withPage = ms.find((m) => m.page);
  const fontList = mergeFonts(ms.map((m) => m.fonts));
  const roles = fontRoles(fontList);
  const colours = ms.flatMap((m) => m.colours).slice(0, 10);
  const marks: MeasuredMarks = {
    files: ms.map((m) => m.fileName),
    page: withPage && withPage.page ? { ...withPage.page, fileName: withPage.fileName } : null,
    fonts: {},
    fontList,
    colours,
    notes: ms.flatMap((m) => m.notes.map((n) => (ms.length > 1 ? `${m.fileName}: ${n}` : n))).slice(0, 8),
  };
  const next: TemplateAnalysisReport = { ...report, pageSize: { ...report.pageSize }, typography: { ...report.typography } };
  if (marks.page) {
    const p = marks.page;
    let w = p.widthMm;
    // a page that may be a spread: ETB2B AI saw the pictures, and its reading of half the page is kept
    if (p.spreads === 'maybe' && Math.abs(Number(report.pageSize?.widthMm) - p.widthMm / 2) <= Math.max(3, p.widthMm * 0.03)) w = round1(p.widthMm / 2);
    next.pageSize.widthMm = w;
    next.pageSize.heightMm = p.heightMm;
    next.pageSize.orientation = inferOrientation(w, p.heightMm) as PageOrientation;
  }
  const measuredGoogle = fontList.map((f) => f.google);
  const typo = next.typography as unknown as Record<string, string>;
  for (const role of TYPE_ROLES) {
    const g = roles[role];
    if (!g) continue;
    const reason = fontList.find((f) => sameFamily(f.family, g.family))?.reason || '';
    const chosen = typo[role] || '';
    // ETB2B AI's own choice stands when it is one of the PDF's fonts; else the measured one is put in
    if (!measuredGoogle.some((m) => sameFamily(m, chosen))) typo[role] = g.google;
    const now = fontList.find((f) => sameFamily(f.google, typo[role]));
    if (now) marks.fonts[role] = { google: now.google, family: now.family, sizePt: g.sizePt, reason: now.reason || reason };
  }
  for (const role of ['quoteFont', 'numericalFont'] as const) {
    const now = fontList.find((f) => sameFamily(f.google, typo[role]));
    if (now) marks.fonts[role] = { google: now.google, family: now.family, sizePt: now.uses[0]?.sizePt || 0, reason: now.reason };
  }
  return { report: next, marks };
}
