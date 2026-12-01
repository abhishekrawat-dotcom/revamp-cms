/* The files in Links/: each photo's print copy and each chart as a one-page PDF.
   - A photo's link is its full-size print copy (the editor shows a screen copy of at most 2400 px), with the EXIF
     rotation applied to its pixels (InDesign would turn it otherwise), written at 72 ppi: one pixel is one point, so
     the Image's GraphicBounds are its pixel size and its ItemTransform scales it to where the editor places it. A plain
     upright JPEG goes in as it is, only its resolution fields set to 72 ppi (JFIF, EXIF and Photoshop's); anything
     else is drawn once in the browser (the same pipeline the PDF uses) and saved as JPEG, or PNG when it has
     transparency (a PNG with no resolution field is 72 ppi to InDesign).
   - A photo with filters (brightness, contrast, black and white, sepia) gets its own copy with the filters drawn in;
     if that copy can't be made the plain photo is linked and README.txt says the filter was dropped.
   - A chart is the PDF engine's own drawing of it (vectors, its fonts embedded), on a page exactly the frame's size. */
import type { BookElement, BookProject, ImageAsset } from '../../types/bookstudio';
import { photoFilter, type ImagePipeline } from '../pdf/images';
import { fileSlug, hash8 } from './xml';

/** the full-size copy beside the editor's screen copy (exportEngine.printSourceOf, pdfEngine.printUrlOf: the same rule) */
export function printUrlOf(src: string): string {
  return String(src || '').replace(/^(\/api\/books\/asset\/as_[a-f0-9]{20})\/display$/, '$1/print');
}

/** a photo link's key: the photo and its filters (the same photo with other filters is another file) */
export function photoKey(el: BookElement): string {
  const im = el.image;
  if (!im || !String(im.src || '').trim()) return '';
  return `${printUrlOf(im.src)}|${photoFilter(im)}`;
}

/** a chart's key: its data and its size (copies on several pages, or a master's, share one file) */
export function chartKey(el: BookElement): string {
  if (el.type !== 'infographic' || !el.infographic) return '';
  return hash8(JSON.stringify([el.infographic, Math.round(el.widthMm * 1000), Math.round(el.heightMm * 1000)])) + hash8(JSON.stringify(el.infographic));
}

/* ---------- 72 ppi ---------- */

const JFIF_72 = [0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x01, 0x00, 0x48, 0x00, 0x48, 0x00, 0x00];

/** a JPEG's resolution set to 72 ppi everywhere InDesign reads it (JFIF, EXIF, Photoshop's resolution resource); a
    JFIF segment is added when it has none. The picture itself is not touched. */
export function jpegAt72ppi(input: Uint8Array): Uint8Array {
  if (input.length < 4 || input[0] !== 0xff || input[1] !== 0xd8) return input;
  const b = new Uint8Array(input);
  let hasJfif = false;
  let i = 2;
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff) break;
    const marker = b[i + 1];
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      i += 2;
      continue;
    }
    if (marker === 0xda || marker === 0xd9) break;
    const len = (b[i + 2] << 8) | b[i + 3];
    const s = i + 4;
    const end = i + 2 + len;
    if (end > b.length) break;
    /* JFIF: "JFIF\0", version, units, x density, y density */
    if (marker === 0xe0 && len >= 16 && b[s] === 0x4a && b[s + 1] === 0x46 && b[s + 2] === 0x49 && b[s + 3] === 0x46 && b[s + 4] === 0) {
      hasJfif = true;
      b[s + 7] = 1;
      b[s + 8] = 0;
      b[s + 9] = 72;
      b[s + 10] = 0;
      b[s + 11] = 72;
    }
    /* EXIF: XResolution, YResolution (rationals) and ResolutionUnit (inches) in IFD0 */
    if (marker === 0xe1 && len > 14 && b[s] === 0x45 && b[s + 1] === 0x78 && b[s + 2] === 0x69 && b[s + 3] === 0x66 && b[s + 4] === 0 && b[s + 5] === 0) {
      const t = s + 6;
      const le = b[t] === 0x49;
      const u16 = (o: number) => (le ? b[o] | (b[o + 1] << 8) : (b[o] << 8) | b[o + 1]);
      const u32 = (o: number) => (le ? (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0 : ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0);
      const w16 = (o: number, v: number) => {
        if (le) {
          b[o] = v & 0xff;
          b[o + 1] = (v >> 8) & 0xff;
        } else {
          b[o] = (v >> 8) & 0xff;
          b[o + 1] = v & 0xff;
        }
      };
      const w32 = (o: number, v: number) => {
        for (let k = 0; k < 4; k++) b[o + (le ? k : 3 - k)] = (v >>> (8 * k)) & 0xff;
      };
      const ifd = t + u32(t + 4);
      const n = ifd + 2 <= end ? u16(ifd) : 0;
      for (let k = 0; k < n; k++) {
        const e = ifd + 2 + k * 12;
        if (e + 12 > end) break;
        const tag = u16(e);
        if (tag === 0x011a || tag === 0x011b) {
          const at = t + u32(e + 8);
          if (at + 8 <= end) {
            w32(at, 72);
            w32(at + 4, 1);
          }
        } else if (tag === 0x0128) w16(e + 8, 2);
      }
    }
    /* Photoshop: "Photoshop 3.0\0", then 8BIM resources; 0x03ED is the resolution (16.16 fixed, per inch) */
    if (marker === 0xed && len > 18) {
      const sig = String.fromCharCode(...Array.from(b.subarray(s, s + 13)));
      if (sig === 'Photoshop 3.0') {
        let r = s + 14;
        while (r + 12 <= end && b[r] === 0x38 && b[r + 1] === 0x42 && b[r + 2] === 0x49 && b[r + 3] === 0x4d) {
          const id = (b[r + 4] << 8) | b[r + 5];
          const nameLen = b[r + 6];
          let p = r + 7 + nameLen;
          if ((nameLen + 1) % 2 === 1) p += 1;
          const size = ((b[p] << 24) | (b[p + 1] << 16) | (b[p + 2] << 8) | b[p + 3]) >>> 0;
          const data = p + 4;
          if (id === 0x03ed && size >= 16 && data + 16 <= end) {
            const put = (o: number) => {
              b[o] = 0;
              b[o + 1] = 72;
              b[o + 2] = 0;
              b[o + 3] = 0;
              b[o + 4] = 0;
              b[o + 5] = 1;
            };
            put(data);
            put(data + 8);
          }
          r = data + size + (size % 2);
        }
      }
    }
    i = end;
  }
  if (hasJfif) return b;
  const out = new Uint8Array(b.length + JFIF_72.length);
  out.set(b.subarray(0, 2), 0);
  out.set(JFIF_72, 2);
  out.set(b.subarray(2), 2 + JFIF_72.length);
  return out;
}

/** a PNG without its physical pixel size (pHYs): InDesign reads it at 72 ppi */
export function pngAt72ppi(input: Uint8Array): Uint8Array {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (input.length < 8 || sig.some((v, i) => input[i] !== v)) return input;
  const keep: Array<[number, number]> = [[0, 8]];
  let i = 8;
  let dropped = false;
  while (i + 12 <= input.length) {
    const len = ((input[i] << 24) | (input[i + 1] << 16) | (input[i + 2] << 8) | input[i + 3]) >>> 0;
    const type = String.fromCharCode(input[i + 4], input[i + 5], input[i + 6], input[i + 7]);
    const next = i + 12 + len;
    if (next > input.length) {
      keep.push([i, input.length]);
      break;
    }
    if (type === 'pHYs') dropped = true;
    else keep.push([i, next]);
    i = next;
  }
  if (!dropped) return input;
  const total = keep.reduce((n, [a, z]) => n + (z - a), 0);
  const out = new Uint8Array(total);
  let at = 0;
  for (const [a, z] of keep) {
    out.set(input.subarray(a, z), at);
    at += z - a;
  }
  return out;
}

/* ---------- photos ---------- */

export interface PhotoLinkFile {
  key: string;
  file: string;
  widthPx: number;
  heightPx: number;
  bytes: Uint8Array;
  /** the filters drawn into the copy ('' for none) */
  filter: string;
  /** the filter could not be drawn in: the plain photo is linked */
  filterDropped: boolean;
}

function nameFor(project: BookProject, url: string, src: string): string {
  const assets: ImageAsset[] = Array.isArray(project.imageAssets) ? project.imageAssets : [];
  const a = assets.find((x) => x.url === src || x.url === url || x.printUrl === url || x.printUrl === src);
  const base = a?.name || decodeURIComponent(String(url).split(/[?#]/)[0].split('/').filter(Boolean).pop() || 'photo');
  return fileSlug(base.replace(/\.[A-Za-z0-9]{2,5}$/, ''), 40);
}

/**
 * One photo's link file: its print copy at 72 ppi, the EXIF turn applied, its filters drawn in (or, when they can't
 * be, dropped and said). Throws when the photo itself can't be loaded.
 */
export async function makePhotoLink(
  project: BookProject,
  el: BookElement,
  images: ImagePipeline,
  taken: Set<string>,
  signal?: AbortSignal
): Promise<PhotoLinkFile> {
  const im = el.image!;
  const url = printUrlOf(im.src);
  const filter = photoFilter(im);
  const key = photoKey(el);
  const img = await images.open(url, signal);
  try {
    const whole = { x: 0, y: 0, w: img.width, h: img.height };
    let bytes: Uint8Array;
    let ext: 'jpg' | 'png';
    let drawnFilter = filter;
    let filterDropped = false;
    if (img.passThrough && !filter) {
      bytes = jpegAt72ppi(img.passThrough);
      ext = 'jpg';
    } else {
      let out: { bytes: Uint8Array; format: 'jpg' | 'png' };
      try {
        out = await images.render(img, whole, img.width, img.height, filter);
      } catch (err) {
        if ((err as Error)?.name === 'AbortError' || !filter) throw err;
        /* the filters couldn't be drawn in: the photo as it is */
        filterDropped = true;
        drawnFilter = '';
        out = img.passThrough ? { bytes: img.passThrough, format: 'jpg' } : await images.render(img, whole, img.width, img.height, '');
      }
      ext = out.format;
      bytes = out.format === 'png' ? pngAt72ppi(out.bytes) : jpegAt72ppi(out.bytes);
    }
    const base = `Links/${nameFor(project, url, im.src)}${drawnFilter ? '-filtered' : ''}-${hash8(key).slice(0, 6)}`;
    let file = `${base}.${ext}`;
    for (let n = 2; taken.has(file.toLowerCase()); n++) file = `${base}-${n}.${ext}`;
    taken.add(file.toLowerCase());
    return { key, file, widthPx: img.width, heightPx: img.height, bytes, filter: drawnFilter, filterDropped };
  } finally {
    images.close(img);
  }
}

/** a chart's link file name */
export function chartFileName(el: BookElement, pageNumber: number, taken: Set<string>): string {
  const title = el.infographic?.title || el.name || 'chart';
  const base = `Links/chart-${pageNumber > 0 ? `p${String(pageNumber).padStart(2, '0')}-` : ''}${fileSlug(title, 32)}-${chartKey(el).slice(0, 6)}`;
  let file = `${base}.pdf`;
  for (let n = 2; taken.has(file.toLowerCase()); n++) file = `${base}-${n}.pdf`;
  taken.add(file.toLowerCase());
  return file;
}
