/* The backup (.bookstudio.zip), whole (the owner, 4 Dec 2026: "yes, build the full backup"): the book and every photo
   the team uploaded to it, to keep or to move, and "Open a backup" on the dashboard, which makes it a book again.
   Before, the zip held the book with links to its photos only, and nothing could open it (import/export test,
   3 Dec 2026).

   In the zip:
     README.txt          what the file is and how to open it, in words
     backup.json         for Books: the format and version, the book, each photo it holds, and any it could not
     project.json        the whole book, as the editor holds it
     photos/<id>.<ext>   each uploaded photo the book uses or keeps in its photo library, full size (the copy the
                         print PDF draws)
     design-system.json, master-pages.json, manuscript.txt   to read without Books
   The built-in sample photos (/books/samples/…) are on every EventSphere and stay links; a pasted picture is inside
   project.json already. Not in it: the book's saved versions, activity log and deleted pages.

   The zip is written here, not by JSZip: JSZip reads every photo into memory and makes the file there, and a book's
   full-size photos can come to a gigabyte. Here each photo stays a Blob the browser keeps (on disk when large), read
   once in pieces for its checksum, and the zip is a Blob of those Blobs with the headers between them (stored, not
   compressed: photos are compressed already). Opening one reads the zip's directory and takes each photo as a slice of
   the file; a zip made some other way (packed again with compression where the browser can't unpack it, ZIP64) is
   opened by JSZip instead.

   Opening a backup makes a new book (a Designer's, as every new book): a photo EventSphere still holds keeps its link
   (nothing to upload; photos are never deleted on EventSphere), any other is uploaded again from the backup and the
   book is pointed at the new copy. The browser's parts (fetching, uploading) come in through an environment, so the
   tests run all of it in Node (functions/lib/books-backup.test.js). */
import type { BookProject, ImageAsset } from '../types/bookstudio';
import JSZip from 'jszip';
import { backupFileName, formatBytes } from './exportGate';

export const BACKUP_FORMAT = 'eventsphere-books-backup';
/** 1: made before 4 Dec 2026 (the book only, no backup.json, no photos); 2: with its photos */
export const BACKUP_VERSION = 2;

const ASSET_ID = /^as_[a-f0-9]{20}$/;
const ASSET_LINK = /\/api\/books\/asset\/(as_[a-f0-9]{20})\/(display|print|thumb)(?![A-Za-z0-9_])/g;
/** a zip without ZIP64: every offset and size below 4 GiB, fewer than 65,535 files */
const ZIP_MAX_BYTES = 0xfffffffe;
const ZIP_MAX_FILES = 0xfffe;
/** the server takes a book of up to 24 MB (api-books.js MAX_BOOK_REQUEST); its JSON is read whole */
const PROJECT_JSON_MAX = 64 * 1024 * 1024;
/** photos fetched or uploaded at once */
const AT_ONCE = 3;

export const NOT_A_BACKUP = 'This file is not a Books backup. Choose a .bookstudio.zip downloaded from Books.';
export const DAMAGED_BOOK = "This backup's book could not be read: the file is damaged, or it was changed after the backup was made.";
export const PROTECTED = 'This backup is password-protected. Choose the .bookstudio.zip as Books downloaded it.';
export const NEWER = 'This backup was made by a newer version of Books. Reload this page, then open the backup again.';
export const TOO_LARGE = "This book's photos come to more than 4 GB together: too much for one backup file.";

/** a problem with the file itself, said to the person as it is */
export class BackupError extends Error {}

/* ---------- the photos a book uses ---------- */

function walkStrings(value: unknown, fn: (s: string) => void): void {
  if (typeof value === 'string') fn(value);
  else if (Array.isArray(value)) value.forEach((v) => walkStrings(v, fn));
  else if (value && typeof value === 'object') Object.values(value as Record<string, unknown>).forEach((v) => walkStrings(v, fn));
}

function cleanName(name: unknown): string {
  return String(name || '')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim()
    .slice(0, 200);
}

/** Every photo uploaded to EventSphere that the book points at, anywhere (pages, master pages, the cover, its photo
    library, the dashboard picture), in the order first met, each with the name it was uploaded with. */
export function photosOfBook(project: BookProject): Array<{ id: string; name: string }> {
  const ids: string[] = [];
  const seen = new Set<string>();
  walkStrings(project, (s) => {
    if (s.indexOf('/api/books/asset/') === -1) return;
    for (const m of s.matchAll(ASSET_LINK)) {
      if (!seen.has(m[1])) {
        seen.add(m[1]);
        ids.push(m[1]);
      }
    }
  });
  const names = new Map<string, string>();
  (Array.isArray(project.imageAssets) ? project.imageAssets : []).forEach((a) => {
    if (!a || typeof a !== 'object') return;
    const name = cleanName(a.name);
    if (!name) return;
    const own = new Set<string>();
    if (typeof a.id === 'string' && ASSET_ID.test(a.id)) own.add(a.id);
    walkStrings([a.url, a.printUrl, a.thumbUrl], (s) => {
      for (const m of s.matchAll(ASSET_LINK)) own.add(m[1]);
    });
    own.forEach((id) => {
      if (!names.has(id)) names.set(id, name);
    });
  });
  return ids.map((id) => ({ id, name: names.get(id) || `Photo ${id.slice(3, 9)}` }));
}

/** the book with each photo id in `map` changed to its new one, in links (/api/books/asset/<id>/…) and as an id; a
    photo in `lost` (not back) is taken out: a string pointing at it becomes '' (an empty frame, which the pre-export
    check names as a missing photo) and its entry in the photo library goes */
export function relinkPhotos<T>(value: T, map: Map<string, string>, lost: Set<string> = new Set()): T {
  if (!map.size && !lost.size) return value;
  const walk = (v: unknown): unknown => {
    if (typeof v === 'string') {
      if (map.has(v)) return map.get(v);
      if (lost.has(v)) return '';
      if (v.indexOf('/api/books/asset/') === -1) return v;
      let gone = false;
      const out = v.replace(ASSET_LINK, (whole, id: string, variant: string) => {
        if (lost.has(id)) gone = true;
        return map.has(id) ? `/api/books/asset/${map.get(id)}/${variant}` : whole;
      });
      return gone ? '' : out;
    }
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') {
      const out: Record<string, unknown> = {};
      Object.entries(v as Record<string, unknown>).forEach(([k, x]) => {
        out[k] = walk(x);
      });
      return out;
    }
    return v;
  };
  const out = walk(value) as T;
  if (lost.size && out && typeof out === 'object' && Array.isArray((out as { imageAssets?: unknown }).imageAssets)) {
    const book = out as unknown as BookProject;
    book.imageAssets = book.imageAssets.filter((a) => !(a && typeof a === 'object' && (lost.has(String(a.id)) || a.url === '')));
  }
  return out;
}

/* ---------- a few at a time ---------- */

async function eachAtOnce<T>(items: T[], limit: number, fn: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const item = items[next++];
      await fn(item);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}

/* ---------- the zip ---------- */

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

/** CRC-32 of a Blob, read in pieces (a photo is never held whole) */
export async function crcOfBlob(blob: Blob): Promise<number> {
  let c = 0xffffffff;
  const reader = blob.stream().getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    for (let i = 0; i < value.length; i++) c = CRC_TABLE[(c ^ value[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function dosDateTime(d: Date): { time: number; date: number } {
  const year = Math.min(2107, Math.max(1980, d.getFullYear()));
  return {
    time: (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2),
    date: ((year - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(),
  };
}

export interface ZipInput {
  name: string;
  data: Blob | string;
}

/** A zip of stored files, as a Blob made of the files' own Blobs (UTF-8 names, no ZIP64). */
export async function storedZip(files: ZipInput[], when: Date): Promise<Blob> {
  if (files.length > ZIP_MAX_FILES) throw new BackupError(TOO_LARGE);
  const enc = new TextEncoder();
  const { time, date } = dosDateTime(when);
  const body: BlobPart[] = [];
  const central: Uint8Array<ArrayBuffer>[] = [];
  let offset = 0;
  for (const f of files) {
    const blob = typeof f.data === 'string' ? new Blob([enc.encode(f.data)]) : f.data;
    const name = enc.encode(f.name);
    const size = blob.size;
    if (offset + 30 + name.length + size > ZIP_MAX_BYTES) throw new BackupError(TOO_LARGE);
    const crc = await crcOfBlob(blob);
    const local = new Uint8Array(new ArrayBuffer(30 + name.length));
    const l = new DataView(local.buffer);
    l.setUint32(0, 0x04034b50, true);
    l.setUint16(4, 20, true); // version needed: 2.0
    l.setUint16(6, 0x0800, true); // UTF-8 names
    l.setUint16(8, 0, true); // stored
    l.setUint16(10, time, true);
    l.setUint16(12, date, true);
    l.setUint32(14, crc, true);
    l.setUint32(18, size, true);
    l.setUint32(22, size, true);
    l.setUint16(26, name.length, true);
    l.setUint16(28, 0, true);
    local.set(name, 30);
    const cd = new Uint8Array(new ArrayBuffer(46 + name.length));
    const c = new DataView(cd.buffer);
    c.setUint32(0, 0x02014b50, true);
    c.setUint16(4, 20, true); // made by: 2.0
    c.setUint16(6, 20, true);
    c.setUint16(8, 0x0800, true);
    c.setUint16(10, 0, true);
    c.setUint16(12, time, true);
    c.setUint16(14, date, true);
    c.setUint32(16, crc, true);
    c.setUint32(20, size, true);
    c.setUint32(24, size, true);
    c.setUint16(28, name.length, true);
    // extra, comment, disk, internal and external attributes: 0
    c.setUint32(42, offset, true);
    cd.set(name, 46);
    body.push(local, blob);
    central.push(cd);
    offset += local.length + size;
  }
  const cdSize = central.reduce((s, x) => s + x.length, 0);
  if (offset + cdSize + 22 > ZIP_MAX_BYTES) throw new BackupError(TOO_LARGE);
  const end = new Uint8Array(new ArrayBuffer(22));
  const e = new DataView(end.buffer);
  e.setUint32(0, 0x06054b50, true);
  e.setUint16(8, files.length, true);
  e.setUint16(10, files.length, true);
  e.setUint32(12, cdSize, true);
  e.setUint32(16, offset, true);
  return new Blob([...body, ...central, end], { type: 'application/zip' });
}

export interface ZipEntry {
  name: string;
  size: number;
  blob(): Promise<Blob>;
  text(): Promise<string>;
}

async function viewOf(file: Blob, start: number, end: number): Promise<DataView> {
  return new DataView(await file.slice(start, end).arrayBuffer());
}

/** the zip's files from its own directory, each read only when asked for; null: a zip this can't read (JSZip then) */
async function readZipDirectory(file: Blob): Promise<Map<string, ZipEntry> | null> {
  const tailStart = Math.max(0, file.size - (22 + 0xffff));
  const tail = new Uint8Array(await file.slice(tailStart).arrayBuffer());
  let at = -1;
  for (let i = tail.length - 22; i >= 0; i--) {
    if (tail[i] === 0x50 && tail[i + 1] === 0x4b && tail[i + 2] === 5 && tail[i + 3] === 6) {
      at = i;
      break;
    }
  }
  if (at < 0) return null;
  const end = new DataView(tail.buffer, tail.byteOffset + at, 22);
  const count = end.getUint16(10, true);
  const cdSize = end.getUint32(12, true);
  const cdOffset = end.getUint32(16, true);
  if (count === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) return null; // ZIP64
  if (cdOffset + cdSize > file.size) return null;
  const cd = await viewOf(file, cdOffset, cdOffset + cdSize);
  const dec = new TextDecoder();
  const canInflate = typeof DecompressionStream !== 'undefined';
  const out = new Map<string, ZipEntry>();
  let p = 0;
  for (let n = 0; n < count; n++) {
    if (p + 46 > cd.byteLength || cd.getUint32(p, true) !== 0x02014b50) return null;
    const flags = cd.getUint16(p + 8, true);
    const method = cd.getUint16(p + 10, true);
    const crc = cd.getUint32(p + 16, true);
    const packed = cd.getUint32(p + 20, true);
    const size = cd.getUint32(p + 24, true);
    const nameLen = cd.getUint16(p + 28, true);
    const extraLen = cd.getUint16(p + 30, true);
    const commentLen = cd.getUint16(p + 32, true);
    const localAt = cd.getUint32(p + 42, true);
    if (p + 46 + nameLen > cd.byteLength) return null;
    const name = dec.decode(new Uint8Array(cd.buffer, cd.byteOffset + p + 46, nameLen));
    p += 46 + nameLen + extraLen + commentLen;
    if (flags & 1) throw new BackupError(PROTECTED);
    if (packed === 0xffffffff || size === 0xffffffff || localAt === 0xffffffff) return null;
    if (method !== 0 && !(method === 8 && canInflate)) return null;
    if (name.endsWith('/')) continue;
    const blob = async (): Promise<Blob> => {
      const lh = await viewOf(file, localAt, localAt + 30);
      if (lh.byteLength < 30 || lh.getUint32(0, true) !== 0x04034b50) throw new BackupError(DAMAGED_BOOK);
      const start = localAt + 30 + lh.getUint16(26, true) + lh.getUint16(28, true);
      if (start + packed > file.size) throw new BackupError(DAMAGED_BOOK);
      const raw = file.slice(start, start + packed);
      const data =
        method === 0 ? raw : await new Response(raw.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob();
      if (data.size !== size || (await crcOfBlob(data)) !== crc) throw new BackupError(`${name} in this backup is damaged.`);
      return data;
    };
    out.set(name, { name, size, blob, text: async () => (await blob()).text() });
  }
  return out;
}

async function readZipWithJsZip(file: Blob): Promise<Map<string, ZipEntry>> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(await file.arrayBuffer(), { checkCRC32: true });
  } catch {
    throw new BackupError(NOT_A_BACKUP);
  }
  const out = new Map<string, ZipEntry>();
  zip.forEach((path, f) => {
    if (f.dir) return;
    const size = Number((f as unknown as { _data?: { uncompressedSize?: number } })._data?.uncompressedSize) || 0;
    out.set(path, {
      name: path,
      size,
      blob: async () => new Blob([await f.async('arraybuffer')]),
      text: () => f.async('string'),
    });
  });
  return out;
}

/** a zip's files: from its own directory when it can be read so, else by JSZip */
export async function readZip(file: Blob): Promise<Map<string, ZipEntry>> {
  const head = new Uint8Array(await file.slice(0, 4).arrayBuffer());
  if (file.size < 22 || head[0] !== 0x50 || head[1] !== 0x4b) throw new BackupError(NOT_A_BACKUP);
  let own: Map<string, ZipEntry> | null = null;
  try {
    own = await readZipDirectory(file);
  } catch (err) {
    if (err instanceof BackupError) throw err;
    own = null;
  }
  return own || readZipWithJsZip(file);
}

/* ---------- making one ---------- */

export interface BackupEnvironment {
  /** GET a photo's full-size copy from EventSphere, signed in (/api/books/asset/<id>/print) */
  getPhoto(id: string): Promise<{ status: number; blob?: Blob }>;
  now(): Date;
}

export interface BackupPhoto {
  id: string;
  file: string;
  name: string;
  type: string;
  bytes: number;
}

export interface BackupResult {
  blob: Blob;
  fileName: string;
  photos: number;
  photoBytes: number;
  /** names of photos EventSphere no longer has (404): the backup is made without them, and says so */
  missing: string[];
}

/** the photo's kind from its first bytes */
async function photoKind(blob: Blob): Promise<{ ext: string; type: string }> {
  const b = new Uint8Array(await blob.slice(0, 12).arrayBuffer());
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { ext: 'jpg', type: 'image/jpeg' };
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return { ext: 'png', type: 'image/png' };
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50)
    return { ext: 'webp', type: 'image/webp' };
  if ((b[0] === 0x49 && b[1] === 0x49 && b[2] === 0x2a) || (b[0] === 0x4d && b[1] === 0x4d && b[3] === 0x2a)) return { ext: 'tif', type: 'image/tiff' };
  return { ext: 'bin', type: blob.type || 'application/octet-stream' };
}

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

function readmeText(project: BookProject, photos: BackupPhoto[], missing: string[], when: Date): string {
  const lines = [
    `Books backup: ${project.name}`,
    `Made ${when.toISOString()} in ETB2B EventSphere (Books). ${plural(project.pages.length, 'page', 'pages')}, ${plural(photos.length, 'photo', 'photos')}.`,
    '',
    'To open it again: in Books, choose "Open a backup" on the dashboard and pick this file. It becomes a new book, with its photos.',
    '',
    'In this file:',
    '  project.json         the whole book: pages, master pages, cover, design, text and photo frames',
    `  photos/              the ${plural(photos.length, 'photo', 'photos')} uploaded to this book, full size`,
    '  backup.json          what this file holds, for Books',
    '  design-system.json   the colours, fonts and styles',
    '  master-pages.json    the master pages',
    '  manuscript.txt       the book\'s text, section by section',
    '',
    "Not in it: the book's saved versions, its activity log and deleted pages. The built-in sample photos are links: every EventSphere has them.",
  ];
  if (missing.length) {
    lines.push('', `${plural(missing.length, 'photo was', 'photos were')} not added, because EventSphere no longer has ${missing.length === 1 ? 'it' : 'them'}:`);
    missing.forEach((m) => lines.push(`  ${m}`));
  }
  return lines.join('\n') + '\n';
}

/** The backup of a book: the zip, its file name, and what went into it. A photo EventSphere no longer has (404) is
    left out and named; one that can't be fetched for any other reason (twice) stops the backup, which says so. */
export async function makeBackup(
  project: BookProject,
  env: BackupEnvironment,
  onProgress?: (done: number, total: number) => void
): Promise<BackupResult> {
  const list = photosOfBook(project);
  const got = new Map<string, { blob: Blob; ext: string; type: string }>();
  const gone: string[] = [];
  const failed: string[] = [];
  let done = 0;
  if (onProgress) onProgress(0, list.length);
  await eachAtOnce(list, AT_ONCE, async (p) => {
    let answer: { status: number; blob?: Blob } | null = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        answer = await env.getPhoto(p.id);
      } catch {
        answer = null;
      }
      if (answer && (answer.status === 200 || answer.status === 404)) break;
    }
    if (answer && answer.status === 200 && answer.blob && answer.blob.size > 0) got.set(p.id, { blob: answer.blob, ...(await photoKind(answer.blob)) });
    else if (answer && answer.status === 404) gone.push(p.name);
    else failed.push(p.name);
    done++;
    if (onProgress) onProgress(done, list.length);
  });
  if (failed.length) {
    failed.sort((a, b) => a.localeCompare(b));
    throw new Error(
      `${plural(failed.length, 'photo', 'photos')} could not be downloaded for the backup (${failed.slice(0, 3).join(', ')}${failed.length > 3 ? '…' : ''}). Check the connection and try again.`
    );
  }
  gone.sort((a, b) => a.localeCompare(b));
  const when = env.now();
  const photos: BackupPhoto[] = list
    .filter((p) => got.has(p.id))
    .map((p) => {
      const g = got.get(p.id)!;
      return { id: p.id, file: `photos/${p.id}.${g.ext}`, name: p.name, type: g.type, bytes: g.blob.size };
    });
  const manifest = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    madeAt: when.toISOString(),
    madeWith: 'ETB2B EventSphere Books',
    book: { id: project.id, name: project.name, pages: project.pages.length },
    photos,
    missing: gone,
  };
  const files: ZipInput[] = [
    { name: 'README.txt', data: readmeText(project, photos, gone, when) },
    { name: 'backup.json', data: JSON.stringify(manifest, null, 2) },
    { name: 'project.json', data: JSON.stringify(project, null, 2) },
    { name: 'design-system.json', data: JSON.stringify(project.designSystem ?? null, null, 2) },
    { name: 'master-pages.json', data: JSON.stringify(project.masterPages ?? [], null, 2) },
    {
      name: 'manuscript.txt',
      data: (project.contentSections || []).map((s) => `## ${s.title}\n${s.body}`).join('\n\n'),
    },
    ...photos.map((p) => ({ name: p.file, data: got.get(p.id)!.blob })),
  ];
  const blob = await storedZip(files, when);
  return {
    blob,
    fileName: backupFileName(project.name),
    photos: photos.length,
    photoBytes: photos.reduce((s, p) => s + p.bytes, 0),
    missing: gone,
  };
}

/** what to say once the backup is downloaded */
export function backupDoneText(r: BackupResult): string {
  const size = formatBytes(r.blob.size);
  let text = r.photos
    ? `Downloaded the backup (.bookstudio.zip, ${size}) with the book's ${plural(r.photos, 'photo', 'photos')}.`
    : `Downloaded the backup (.bookstudio.zip, ${size}). The book has no uploaded photos.`;
  if (r.missing.length) {
    text += ` ${plural(r.missing.length, 'photo is', 'photos are')} not in it, because EventSphere no longer has ${r.missing.length === 1 ? 'it' : 'them'}: ${r.missing.slice(0, 3).join(', ')}${r.missing.length > 3 ? '…' : ''}.`;
  }
  return text;
}

/* ---------- opening one ---------- */

export interface ReadBackup {
  /** the book as the backup holds it (checked to be a book) */
  project: BookProject;
  version: number;
  madeAt: string;
  /** the photos inside the backup, by the id the book knows them by */
  photos: Map<string, { name: string; blob: () => Promise<Blob> }>;
}

function arr<T>(v: unknown): T[] {
  return Array.isArray(v) ? (v as T[]) : [];
}

/** the book in project.json, if it is one: pages with their frames, a page size and a design */
export function checkedBook(raw: unknown): BookProject | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const b = raw as Record<string, unknown>;
  const dims = b.dimensions as Record<string, unknown> | undefined;
  if (!Array.isArray(b.pages)) return null;
  if (!b.pages.every((p) => p && typeof p === 'object' && typeof (p as { id?: unknown }).id === 'string' && Array.isArray((p as { elements?: unknown }).elements)))
    return null;
  if (!dims || typeof dims !== 'object' || !(Number(dims.widthMm) > 0) || !(Number(dims.heightMm) > 0)) return null;
  if (!b.designSystem || typeof b.designSystem !== 'object') return null;
  return {
    ...(b as unknown as BookProject),
    name: typeof b.name === 'string' && b.name.trim() ? b.name.trim().slice(0, 200) : 'Untitled book',
    subtitle: typeof b.subtitle === 'string' ? b.subtitle : '',
    category: typeof b.category === 'string' ? b.category : '',
    coverThumbnail: typeof b.coverThumbnail === 'string' ? b.coverThumbnail : '',
    masterPages: arr(b.masterPages),
    chapters: arr(b.chapters),
    contentSections: arr(b.contentSections),
    imageAssets: arr(b.imageAssets),
    customDimensionPresets: arr(b.customDimensionPresets),
  };
}

/** A .bookstudio.zip read back: the book, checked, and the photos in it (read only when they are uploaded). */
export async function readBackup(file: Blob): Promise<ReadBackup> {
  const entries = await readZip(file);
  const pj = entries.get('project.json');
  if (!pj) throw new BackupError(NOT_A_BACKUP);
  if (pj.size > PROJECT_JSON_MAX) throw new BackupError(DAMAGED_BOOK);
  let raw: unknown;
  try {
    raw = JSON.parse(await pj.text());
  } catch (err) {
    if (err instanceof BackupError) throw err;
    throw new BackupError(DAMAGED_BOOK);
  }
  const project = checkedBook(raw);
  if (!project) throw new BackupError(DAMAGED_BOOK);
  let manifest: Record<string, unknown> | null = null;
  const mj = entries.get('backup.json');
  if (mj) {
    try {
      const m = JSON.parse(await mj.text());
      manifest = m && typeof m === 'object' && m.format === BACKUP_FORMAT ? (m as Record<string, unknown>) : null;
    } catch {
      manifest = null;
    }
  }
  const version = manifest ? Math.max(1, Math.floor(Number(manifest.version) || 1)) : 1;
  if (version > BACKUP_VERSION) throw new BackupError(NEWER);
  const photos = new Map<string, { name: string; blob: () => Promise<Blob> }>();
  arr<Record<string, unknown>>(manifest?.photos).forEach((p) => {
    const id = String(p?.id || '');
    const fileName = String(p?.file || '');
    if (!ASSET_ID.test(id) || !/^photos\/[A-Za-z0-9_.-]{1,80}$/.test(fileName)) return;
    const entry = entries.get(fileName);
    if (!entry) return;
    photos.set(id, { name: cleanName(p.name) || fileName.slice(7), blob: () => entry.blob() });
  });
  return { project, version, madeAt: typeof manifest?.madeAt === 'string' ? manifest.madeAt : '', photos };
}

export interface RestoreEnvironment {
  /** does EventSphere still hold this photo? */
  hasPhoto(id: string): Promise<boolean>;
  /** a photo uploaded again: the new one */
  upload(blob: Blob, name: string): Promise<ImageAsset>;
  newBookId(): string;
  now(): Date;
}

export interface RestoreResult {
  /** the new book, ready to be saved */
  project: BookProject;
  /** photos EventSphere still holds: their links kept */
  kept: number;
  /** photos uploaded again from the backup */
  added: number;
  /** photos in the backup that could not be uploaded again */
  failed: Array<{ name: string; error: string }>;
  /** photos neither on EventSphere nor in the backup (a backup made before 4 Dec 2026 has none) */
  missing: string[];
}

/** the book's name, or "<name> (from backup)" (then "(from backup 2)", …) when the team already has a book so named */
export function restoredName(name: string, taken: Iterable<string>): string {
  const have = new Set(Array.from(taken, (n) => String(n || '').trim().toLowerCase()));
  const base = String(name || '').trim() || 'Untitled book';
  if (!have.has(base.toLowerCase())) return base;
  for (let i = 1; ; i++) {
    const n = i === 1 ? `${base} (from backup)` : `${base} (from backup ${i})`;
    if (!have.has(n.toLowerCase())) return n;
  }
}

/** The backup as a new book: each photo still on EventSphere kept, each other one uploaded again from the backup and
    the book pointed at the new copy; a Draft with a new id, its name kept unless the team has a book so named. */
export async function restoreBackup(
  read: ReadBackup,
  env: RestoreEnvironment,
  opts: { takenNames: Iterable<string>; onProgress?: (done: number, total: number) => void }
): Promise<RestoreResult> {
  const list = photosOfBook(read.project);
  const map = new Map<string, string>();
  const lost = new Set<string>();
  const failed: Array<{ name: string; error: string }> = [];
  const missing: string[] = [];
  let kept = 0;
  let added = 0;
  let done = 0;
  if (opts.onProgress) opts.onProgress(0, list.length);
  await eachAtOnce(list, AT_ONCE, async (p) => {
    let there = false;
    try {
      there = await env.hasPhoto(p.id);
    } catch {
      there = false; // not known: uploaded again (at worst a second copy)
    }
    const inside = read.photos.get(p.id);
    if (there) kept++;
    else if (!inside) {
      missing.push(p.name);
      lost.add(p.id);
    } else {
      try {
        const asset = await env.upload(await inside.blob(), inside.name || p.name);
        if (!asset || !ASSET_ID.test(String(asset.id))) throw new Error('The photo could not be uploaded.');
        map.set(p.id, asset.id);
        added++;
      } catch (err) {
        failed.push({ name: inside.name || p.name, error: err instanceof Error && err.message ? err.message : 'The photo could not be uploaded.' });
        lost.add(p.id);
      }
    }
    done++;
    if (opts.onProgress) opts.onProgress(done, list.length);
  });
  failed.sort((a, b) => a.name.localeCompare(b.name));
  missing.sort((a, b) => a.localeCompare(b));
  const now = env.now().toISOString();
  const { ownerId: _owner, ...book } = relinkPhotos(read.project, map, lost);
  void _owner;
  const project: BookProject = {
    ...book,
    id: env.newBookId(),
    name: restoredName(read.project.name, opts.takenNames),
    status: 'draft',
    createdAt: now,
    updatedAt: now,
  };
  return { project, kept, added, failed, missing };
}

/** what to say once the backup is a book again; `problem`: some photos are not back */
export function restoreDoneText(r: RestoreResult): { text: string; problem: boolean } {
  const photos = r.kept + r.added;
  let text = `Opened the backup as "${r.project.name}"${photos ? `, with its ${plural(photos, 'photo', 'photos')}` : ''}. It is a Draft.`;
  if (r.failed.length) {
    text += ` ${plural(r.failed.length, 'photo', 'photos')} could not be uploaded again (${r.failed
      .slice(0, 3)
      .map((f) => `${f.name}: ${f.error}`)
      .join('; ')}${r.failed.length > 3 ? '…' : ''}).`;
  }
  if (r.missing.length) {
    text += ` ${plural(r.missing.length, 'photo was', 'photos were')} not in the backup and EventSphere no longer has ${r.missing.length === 1 ? 'it' : 'them'} (${r.missing
      .slice(0, 3)
      .join(', ')}${r.missing.length > 3 ? '…' : ''}).`;
  }
  if (r.failed.length || r.missing.length) text += ' Their frames are empty: add the photos again, or open the backup again later.';
  return { text, problem: r.failed.length + r.missing.length > 0 };
}
