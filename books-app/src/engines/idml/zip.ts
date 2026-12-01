/* The two kinds of zip the package needs.
   - An .idml is a UCF container (IDML spec, Appendix A): its first entry is "mimetype", stored (no compression, no
     data descriptor, no extra field) and holding application/vnd.adobe.indesign-idml-package; every other part is
     compressed. Made with JSZip (its parts are small XML).
   - Name-InDesign.zip holds the .idml, the photos and charts, the fonts and README.txt. The pictures are already
     compressed, so every entry is stored; the zip is written as Blob parts, one file read at a time (for its CRC) and
     let go, so a package of large photos never sits whole in the page's memory. Names are UTF-8 (the book's own
     words, in any language). Plain zip, no Zip64: a package is refused above 4 GB. */
import JSZip from 'jszip';
import { IDML_MIMETYPE } from './writer';

/** an .idml from its parts (zip order kept; mimetype first and stored) */
export async function idmlZip(parts: Map<string, string>, now: Date): Promise<Uint8Array> {
  const z = new JSZip();
  z.file('mimetype', IDML_MIMETYPE, { compression: 'STORE', createFolders: false, date: now, binary: false });
  for (const [name, text] of parts) z.file(name, text, { compression: 'DEFLATE', compressionOptions: { level: 6 }, createFolders: false, date: now });
  return z.generateAsync({ type: 'uint8array', platform: 'DOS', streamFiles: false });
}

/* ---------- a stored zip, in Blob parts ---------- */

let CRC_TABLE: Uint32Array | null = null;
function crcTable(): Uint32Array {
  if (CRC_TABLE) return CRC_TABLE;
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  CRC_TABLE = t;
  return t;
}

export function crc32(bytes: Uint8Array, crc = 0): number {
  const t = crcTable();
  let c = (crc ^ 0xffffffff) >>> 0;
  for (let i = 0; i < bytes.length; i++) c = t[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function dosTime(d: Date): { time: number; date: number } {
  const y = Math.max(1980, d.getFullYear());
  return {
    time: ((d.getHours() & 31) << 11) | ((d.getMinutes() & 63) << 5) | (Math.floor(d.getSeconds() / 2) & 31),
    date: (((y - 1980) & 127) << 9) | (((d.getMonth() + 1) & 15) << 5) | (d.getDate() & 31),
  };
}

const ZIP_LIMIT = 0xffffffff - 1024 * 1024;

export interface StoredEntry {
  name: string;
  data: Blob | Uint8Array | string;
}

const enc = new TextEncoder();

async function bytesOf(data: Blob | Uint8Array | string): Promise<Uint8Array> {
  if (typeof data === 'string') return enc.encode(data);
  if (data instanceof Uint8Array) return data;
  return new Uint8Array(await data.arrayBuffer());
}

/** a zip of stored entries, written as Blob parts (see above); `onFile` is told after each file */
export async function storedZip(entries: StoredEntry[], now: Date, onFile?: (i: number, n: number) => void, signal?: AbortSignal): Promise<Blob> {
  const parts: BlobPart[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  const { time, date } = dosTime(now);
  for (let i = 0; i < entries.length; i++) {
    if (signal?.aborted) throw Object.assign(new Error('The export was cancelled.'), { name: 'AbortError' });
    const e = entries[i];
    const name = enc.encode(e.name);
    const utf8 = /[^\x20-\x7e]/.test(e.name);
    let bytes: Uint8Array | null = await bytesOf(e.data);
    const size = bytes.length;
    const crc = crc32(bytes);
    if (offset + 30 + name.length + size > ZIP_LIMIT) {
      throw new Error("The package would be larger than 4 GB, which a zip file without Zip64 can't hold.");
    }
    const head = new Uint8Array(30 + name.length);
    const h = new DataView(head.buffer);
    h.setUint32(0, 0x04034b50, true);
    h.setUint16(4, 20, true);
    h.setUint16(6, utf8 ? 0x0800 : 0, true);
    h.setUint16(8, 0, true);
    h.setUint16(10, time, true);
    h.setUint16(12, date, true);
    h.setUint32(14, crc, true);
    h.setUint32(18, size, true);
    h.setUint32(22, size, true);
    h.setUint16(26, name.length, true);
    h.setUint16(28, 0, true);
    head.set(name, 30);
    parts.push(head);
    /* the file itself: a Blob stays the browser's (it may keep it outside the page's memory) */
    parts.push(e.data instanceof Blob ? e.data : (bytes as BlobPart));
    bytes = null;
    const c = new Uint8Array(46 + name.length);
    const v = new DataView(c.buffer);
    v.setUint32(0, 0x02014b50, true);
    v.setUint16(4, 20, true);
    v.setUint16(6, 20, true);
    v.setUint16(8, utf8 ? 0x0800 : 0, true);
    v.setUint16(10, 0, true);
    v.setUint16(12, time, true);
    v.setUint16(14, date, true);
    v.setUint32(16, crc, true);
    v.setUint32(20, size, true);
    v.setUint32(24, size, true);
    v.setUint16(28, name.length, true);
    v.setUint16(30, 0, true);
    v.setUint16(32, 0, true);
    v.setUint16(34, 0, true);
    v.setUint16(36, 0, true);
    v.setUint32(38, 0, true);
    v.setUint32(42, offset, true);
    c.set(name, 46);
    central.push(c);
    offset += head.length + size;
    onFile?.(i + 1, entries.length);
  }
  const cdSize = central.reduce((n, c) => n + c.length, 0);
  if (offset + cdSize + 22 > ZIP_LIMIT) throw new Error("The package would be larger than 4 GB, which a zip file without Zip64 can't hold.");
  const end = new Uint8Array(22);
  const d = new DataView(end.buffer);
  d.setUint32(0, 0x06054b50, true);
  d.setUint16(8, entries.length, true);
  d.setUint16(10, entries.length, true);
  d.setUint32(12, cdSize, true);
  d.setUint32(16, offset, true);
  return new Blob([...parts, ...central, end] as BlobPart[], { type: 'application/zip' });
}
