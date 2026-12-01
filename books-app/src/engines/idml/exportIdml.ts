/* "InDesign package (IDML)": Name-InDesign.zip, made in the browser (Books batch 2, C; docs/bookstudio/BATCH2-PLAN.md).
     Name.idml          the inner pages (book.ts), for InDesign 2024 (19.x) or newer;
     Name-cover.idml    the cover wrap, when the book has one (cover.ts: the outside wrap, and the inside of the cover);
     Links/             each photo's print copy at 72 ppi (links.ts) and each chart as a one-page PDF;
     Document fonts/    the Google font files the text uses (optional; Google Fonts are free to share);
     README.txt         what is inside, how to open it, and what to check (readme.ts).
   Steps: the photos (each opened, drawn or passed through, and let go), the charts (the PDF engine's own drawing), the
   fonts, the .idml, then the zip (stored, written as Blob parts). Every step can be cancelled. Nothing in the book is
   changed, so both roles may export. */
import type { BookElement, BookProject } from '../../types/bookstudio';
import { idmlCoverFileName, idmlFileName, idmlPackageFileName } from '../exportGate';
import { exportBookPdf } from '../pdfEngine';
import type { FaceRequest, FetchAnswer } from '../pdf/fonts';
import { browserImagePipeline, type ImagePipeline } from '../pdf/images';
import { buildBookIdml } from './book';
import { buildCoverIdml, coverInputOf } from './cover';
import { chartFileName, chartKey, makePhotoLink, photoKey, type PhotoLinkFile } from './links';
import { readmeText, readmeWarnings, type ReadmeFacts } from './readme';
import { isTextFrame, nearestWeight, postScriptGuess, weightOfStyle, withRealFaces, type RealFace } from './typeStyles';
import type { IdmlAssets } from './writer';
import { idmlZip, storedZip, type StoredEntry } from './zip';

export interface IdmlExportOptions {
  /** put the Google font files the text uses in Document fonts/ */
  includeFonts: boolean;
}

export interface IdmlExportResult {
  blob: Blob;
  fileName: string;
  sizeBytes: number;
  readme: string;
  warnings: string[];
  facts: Array<{ label: string; value: string }>;
}

/* ---------- what the export needs from the browser (tests give their own) ---------- */

export interface IdmlEnvironment {
  images: ImagePipeline;
  /** GET from EventSphere (signed in): the font files */
  get(url: string, signal?: AbortSignal): Promise<FetchAnswer>;
  /** a chart drawn as a one-page PDF exactly its frame's size */
  chartPdf(project: BookProject, el: BookElement, signal?: AbortSignal): Promise<{ bytes: Uint8Array; warnings: string[] }>;
  /** the fonts the text is drawn with, loaded before the baselines are read */
  prepareFonts(faces: FaceRequest[]): Promise<void>;
  now(): Date;
}

async function browserGet(url: string, signal?: AbortSignal): Promise<FetchAnswer> {
  const authed = typeof window !== 'undefined' ? window.RevampAuth?.authedFetch : undefined;
  const resp = authed ? await authed(url, { signal }) : await fetch(url, { credentials: 'same-origin', signal });
  const type = (resp.headers.get('content-type') || '').toLowerCase();
  if (type.includes('application/json')) {
    let json: Record<string, unknown> | null = null;
    try {
      json = (await resp.json()) as Record<string, unknown>;
    } catch {
      json = null;
    }
    return { status: resp.status, json };
  }
  return { status: resp.status, bytes: new Uint8Array(await resp.arrayBuffer()) };
}

async function browserPrepareFonts(faces: FaceRequest[]): Promise<void> {
  const set = typeof document !== 'undefined' ? document.fonts : undefined;
  if (!set) return;
  await Promise.all(
    faces.map(async (f) => {
      const css = `${f.italic ? 'italic ' : ''}${Math.round(f.weight)} 16px "${f.family.replace(/["\\]/g, '')}"`;
      try {
        if (!set.check(css)) await Promise.race([set.load(css), new Promise((resolve) => setTimeout(resolve, 8000))]);
      } catch {
        /* a family the browser can't read: measured with its fallback, as drawn */
      }
    })
  );
}

/** a chart as the PDF engine draws it: a one-page review PDF of the chart alone, on a page its frame's size */
export async function chartPdfViaEngine(project: BookProject, el: BookElement, signal?: AbortSignal): Promise<{ bytes: Uint8Array; warnings: string[] }> {
  const w = Number(el.widthMm) || 0;
  const h = Number(el.heightMm) || 0;
  const dims = { ...project.dimensions, widthMm: w, heightMm: h, bleedMm: 0 };
  const one: BookProject = {
    ...project,
    name: el.infographic?.title || el.name || 'Chart',
    dimensions: dims,
    masterPages: [],
    pages: [
      {
        id: 'chart',
        orderIndex: 0,
        label: 'Chart',
        role: 'infographic',
        backgroundColor: 'transparent',
        dimensionsOverride: null,
        elements: [{ ...el, xMm: 0, yMm: 0, rotation: 0, opacity: 1, hidden: false, locked: false, zIndex: 1 }],
      },
    ],
  };
  const r = await exportBookPdf(
    one,
    { mode: 'review', pages: 'all', spreads: false, marks: { crop: false, bleed: false, registration: false, slug: false }, targetPpi: 300 },
    undefined,
    signal
  );
  return { bytes: new Uint8Array(await r.blob.arrayBuffer()), warnings: r.warnings };
}

const BROWSER_ENV: IdmlEnvironment = {
  images: browserImagePipeline,
  get: browserGet,
  chartPdf: chartPdfViaEngine,
  prepareFonts: browserPrepareFonts,
  now: () => new Date(),
};

let override: Partial<IdmlEnvironment> | null = null;
/** replaces parts of what the export takes from the browser (tests); null: the browser's own */
export function setIdmlEnvironment(env: Partial<IdmlEnvironment> | null): void {
  override = env;
}
function env(): IdmlEnvironment {
  return { ...BROWSER_ENV, ...(override || {}) };
}

/* ---------- the frames the package draws ---------- */

interface Placed {
  el: BookElement;
  /** its page's number (0 on a master page) */
  page: number;
  where: string;
}

function placedFrames(project: BookProject, coverEls: BookElement[]): Placed[] {
  const out: Placed[] = [];
  (project.masterPages || []).forEach((m) => {
    for (const el of m.elements || []) out.push({ el, page: 0, where: `master page "${m.name}"` });
  });
  project.pages.forEach((p, i) => {
    for (const el of p.elements || []) out.push({ el, page: i + 1, where: `page ${i + 1}` });
  });
  for (const el of coverEls) out.push({ el, page: 0, where: 'the cover' });
  return out;
}

/** every frame the package draws: the master pages', the pages', and the cover's as it prints */
export function idmlFramesOf(project: BookProject): BookElement[] {
  const cover = coverInputOf(project);
  const coverEls = cover ? [...(cover.outside.elements || []), ...(cover.inside?.elements || [])] : [];
  return placedFrames(project, coverEls).map((p) => p.el);
}

function abortIf(signal?: AbortSignal): void {
  if (signal?.aborted) throw Object.assign(new Error('The export was cancelled.'), { name: 'AbortError' });
}

function errText(err: unknown): string {
  const m = String((err as Error)?.message || err || 'unknown error').replace(/\s+/g, ' ').trim();
  return m.length > 120 ? `${m.slice(0, 117)}…` : m;
}

/** about how large the package will be, before it is made: each photo's print copy (its upload's size where known),
    the charts, the fonts */
export function estimateIdmlPackageBytes(project: BookProject, includeFonts: boolean): number {
  const keys = new Map<string, number>();
  let charts = 0;
  const families = new Set<string>();
  const assets = Array.isArray(project.imageAssets) ? project.imageAssets : [];
  for (const el of idmlFramesOf(project)) {
    const k = el.type === 'image' ? photoKey(el) : '';
    if (k && !keys.has(k)) {
      const a = assets.find((x) => x.url === el.image?.src || x.printUrl === el.image?.src);
      keys.set(k, Number(a?.sizeBytes) > 0 ? Number(a?.sizeBytes) : 3 * 1024 * 1024);
    }
    if (el.type === 'infographic' && el.infographic) charts += 1;
    if (isTextFrame(el)) families.add(`${el.textStyle?.fontFamily}|${el.textStyle?.fontWeight}|${el.textStyle?.fontStyle}`);
  }
  let n = 200 * 1024 + charts * 120 * 1024;
  keys.forEach((v) => (n += v));
  if (includeFonts) n += families.size * 250 * 1024;
  return n;
}

/* ---------- the export ---------- */

export async function exportIdmlPackage(
  project: BookProject,
  options: IdmlExportOptions,
  onProgress?: (done: number, total: number, what: string) => void,
  signal?: AbortSignal
): Promise<IdmlExportResult> {
  const E = env();
  const now = E.now();
  const progress = (done: number, total: number, what: string) => {
    try {
      onProgress?.(done, total, what);
    } catch {
      /* the screen's own trouble is not the export's */
    }
  };
  abortIf(signal);
  if (!project.pages.length) throw new Error('This book has no pages to export.');

  const cover = coverInputOf(project);
  const coverEls = cover ? [...(cover.outside.elements || []), ...(cover.inside?.elements || [])] : [];
  const frames = placedFrames(project, coverEls);

  /* what to fetch and draw */
  const photoOf = new Map<string, Placed>();
  const chartOf = new Map<string, Placed>();
  const faces = new Map<string, FaceRequest>();
  for (const p of frames) {
    const el = p.el;
    if (el.type === 'image') {
      const k = photoKey(el);
      if (k && !photoOf.has(k)) photoOf.set(k, p);
    } else if (el.type === 'infographic' && el.infographic) {
      const k = chartKey(el);
      if (k && !chartOf.has(k)) chartOf.set(k, p);
    } else if (isTextFrame(el) && el.textStyle) {
      const f = { family: el.textStyle.fontFamily, weight: Number(el.textStyle.fontWeight) || 400, italic: el.textStyle.fontStyle === 'italic' };
      faces.set(`${f.family}|${f.weight}|${f.italic}`, f);
    }
  }
  const steps = photoOf.size + chartOf.size + (options.includeFonts ? 1 : 0) + 2;
  let done = 0;

  /* 1. photos (each file handed to the browser as a Blob as soon as it is made: a long photo book never holds all its
     pictures in the page's memory) */
  const taken = new Set<string>();
  const photos = new Map<string, Omit<PhotoLinkFile, 'bytes'> & { blob: Blob }>();
  const failedPhotos: string[] = [];
  const droppedFilters: string[] = [];
  for (const [k, p] of photoOf) {
    abortIf(signal);
    progress(done, steps, `Photos (${photos.size + failedPhotos.length + 1} of ${photoOf.size})`);
    try {
      const made = await makePhotoLink(project, p.el, E.images, taken, signal);
      const { bytes, ...link } = made;
      photos.set(k, { ...link, blob: new Blob([bytes as BlobPart], { type: link.file.endsWith('.png') ? 'image/png' : 'image/jpeg' }) });
      if (link.filterDropped) droppedFilters.push(`${p.where} (${p.el.name || 'photo'})`);
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') throw err;
      failedPhotos.push(`${p.where} (${p.el.name || 'photo'}: ${errText(err)})`);
    }
    done += 1;
  }

  /* 2. charts */
  const charts = new Map<string, { file: string; blob: Blob }>();
  const failedCharts: string[] = [];
  const chartNotes = new Set<string>();
  for (const [k, p] of chartOf) {
    abortIf(signal);
    progress(done, steps, `Charts (${charts.size + failedCharts.length + 1} of ${chartOf.size})`);
    try {
      const made = await E.chartPdf(project, p.el, signal);
      charts.set(k, { file: chartFileName(p.el, p.page, taken), blob: new Blob([made.bytes as BlobPart], { type: 'application/pdf' }) });
      for (const w of made.warnings || []) {
        if (/standard font|Helvetica/i.test(w)) chartNotes.add(`The chart "${p.el.infographic?.title || p.el.name}" (${p.where}) is set in Helvetica in its PDF, because its font couldn't be embedded.`);
      }
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') throw err;
      failedCharts.push(`${p.where} ("${p.el.infographic?.title || p.el.name}": ${errText(err)})`);
    }
    done += 1;
  }

  /* 3. the .idml (the fonts are loaded first: each frame's first baseline is read from them) */
  abortIf(signal);
  progress(done, steps, 'Writing the InDesign file');
  await E.prepareFonts(Array.from(faces.values()));
  /* the weights each family has, from the server's Google Fonts list (a weight no family has is asked, and the
     answer names the ones it does have); a family that can't be asked keeps its styles as set */
  const realWeights = new Map<string, { weights: number[]; italic: boolean }>();
  for (const family of new Set(Array.from(faces.values()).map((f) => String(f.family || '').trim()).filter(Boolean))) {
    abortIf(signal);
    try {
      const ans = await E.get(`/api/books/font-file?family=${encodeURIComponent(family)}&weight=1&italic=0`, signal);
      const j = ans?.json || null;
      const weights = j && Array.isArray(j.weights) ? (j.weights as unknown[]).map(Number).filter((n) => n > 0) : [];
      if (ans && ans.status === 404 && j && j.code === 'font-weight' && weights.length)
        realWeights.set(family.toLowerCase(), { weights, italic: j.italic !== false });
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') throw err;
    }
  }
  const realFace: RealFace | null = realWeights.size
    ? (family, weight, italic) => {
        const known = realWeights.get(String(family).trim().toLowerCase());
        if (!known) return { weight, italic };
        return { weight: nearestWeight(Math.round(weight), known.weights), italic: italic && known.italic };
      }
    : null;
  const assets: IdmlAssets = {
    photo: (el) => {
      const l = photos.get(photoKey(el));
      return l ? { file: l.file, widthPx: l.widthPx, heightPx: l.heightPx } : null;
    },
    chart: (el) => {
      const c = charts.get(chartKey(el));
      return c ? { file: c.file } : null;
    },
  };
  const idmlName = idmlFileName(project.name);
  const book = withRealFaces(realFace, () => buildBookIdml(project, assets, { now, title: idmlName }));
  const idmlBytes = await idmlZip(book.parts, now);
  let coverEntry: StoredEntry | null = null;
  let fonts = book.fonts;
  if (cover) {
    const c = withRealFaces(realFace, () => buildCoverIdml(project, cover, assets, { now, title: idmlCoverFileName(project.name) }));
    coverEntry = { name: idmlCoverFileName(project.name), data: await idmlZip(c.parts, now) };
    const merged = new Map(fonts.map((f) => [f.family, new Set(f.styles)]));
    for (const f of c.fonts) {
      const s = merged.get(f.family) || new Set<string>();
      f.styles.forEach((x) => s.add(x));
      merged.set(f.family, s);
    }
    fonts = Array.from(merged.entries())
      .map(([family, s]) => ({ family, styles: Array.from(s) }))
      .sort((a, b) => a.family.localeCompare(b.family));
  }
  done += 1;

  /* 4. fonts */
  let fontFiles: ReadmeFacts['fontFiles'] = null;
  const fontEntries: StoredEntry[] = [];
  if (options.includeFonts) {
    abortIf(signal);
    progress(done, steps, 'Fonts');
    fontFiles = { included: [], missing: [] };
    for (const f of fonts) {
      for (const style of f.styles) {
        abortIf(signal);
        const { weight, italic } = weightOfStyle(style);
        const url = `/api/books/font-file?family=${encodeURIComponent(f.family)}&weight=${weight}&italic=${italic ? 1 : 0}`;
        let ans: FetchAnswer | null = null;
        try {
          ans = await E.get(url, signal);
        } catch (err) {
          if ((err as Error)?.name === 'AbortError') throw err;
          ans = null;
        }
        if (ans && ans.status === 200 && ans.bytes && ans.bytes.length > 4) {
          const otf = ans.bytes[0] === 0x4f && ans.bytes[1] === 0x54 && ans.bytes[2] === 0x54 && ans.bytes[3] === 0x4f;
          const name = `Document fonts/${postScriptGuess(f.family, style)}.${otf ? 'otf' : 'ttf'}`;
          fontEntries.push({ name, data: ans.bytes });
          fontFiles.included.push(`${f.family} ${style}`);
        } else fontFiles.missing.push(`${f.family} ${style}`);
      }
    }
    done += 1;
  }

  /* 5. the package */
  abortIf(signal);
  progress(done, steps, 'Packing the zip');
  const links: StoredEntry[] = [
    ...Array.from(photos.values()).map((l) => ({ name: l.file, data: l.blob })),
    ...Array.from(charts.values()).map((c) => ({ name: c.file, data: c.blob })),
  ];
  const sizeOf = (e: StoredEntry) => (typeof e.data === 'string' ? e.data.length : e.data instanceof Blob ? e.data.size : e.data.length);
  const before = [{ name: idmlName, data: idmlBytes } as StoredEntry, ...(coverEntry ? [coverEntry] : []), ...links, ...fontEntries];
  const approxBytes = before.reduce((n, e) => n + sizeOf(e) + 80 + e.name.length * 2, 0) + 8 * 1024;
  const n = book.notes;
  const facts: ReadmeFacts = {
    bookName: String(project.name || 'Book'),
    idmlName,
    coverName: coverEntry ? coverEntry.name : null,
    cover: coverEntry && cover ? { spineMm: cover.spineMm, inside: !!cover.inside, binding: cover.notes.binding, glue: cover.notes.glue } : null,
    madeOn: now,
    pages: n.pages,
    spreads: n.spreads,
    masters: n.masters,
    photos: n.photoFrames,
    photoFiles: photos.size,
    charts: charts.size,
    fonts,
    fontFiles,
    filteredPhotos: Array.from(photos.values()).filter((l) => !!l.filter).length,
    droppedFilters,
    overflowPages: Array.from(n.overflowPages),
    spinePages: n.spinePages,
    spreadAlonePages: n.spreadAlonePages,
    caseStylePages: Array.from(n.caseStylePages),
    emptyPhotoPages: Array.from(n.emptyPhotoPages),
    failedPhotos,
    failedCharts,
    chartNotes: Array.from(chartNotes),
    sizeBytes: approxBytes,
  };
  const readme = readmeText(facts);
  const blob = await storedZip([...before, { name: 'README.txt', data: readme }], now, undefined, signal);
  done += 1;
  progress(done, steps, 'Done');
  return {
    blob,
    fileName: idmlPackageFileName(project.name),
    sizeBytes: blob.size,
    readme,
    warnings: readmeWarnings(facts),
    facts: [
      { label: 'Pages', value: `${n.pages} on ${n.spreads} ${n.spreads === 1 ? 'spread' : 'spreads'}${n.masters ? `, ${n.masters} master ${n.masters === 1 ? 'page' : 'pages'}` : ''}` },
      { label: 'Photos', value: photos.size ? `${photos.size} in Links${failedPhotos.length ? `, ${failedPhotos.length} not loaded` : ''}` : failedPhotos.length ? `${failedPhotos.length} not loaded` : 'None' },
      { label: 'Charts', value: charts.size ? `${charts.size} as PDF${failedCharts.length ? `, ${failedCharts.length} not made` : ''}` : 'None' },
      { label: 'Fonts', value: fontFiles ? `${fontFiles.included.length} files in Document fonts${fontFiles.missing.length ? `, ${fontFiles.missing.length} not found` : ''}` : `${fonts.reduce((k, f) => k + f.styles.length, 0)} styles to install` },
    ],
  };
}
