/* A photo placed from the photo library with no frame selected (small fixes, 4 Dec 2026). Before, it always landed as a
   110 × 82 mm frame at the top margin, over the text there (the original app's behaviour, noted by QA on 30 Nov).
   Now: into the page's first empty photo frame ("Portrait — drop a photo here"), if it has one; else, for a Designer,
   a new frame the photo's shape, inside the margins, where the page has least under it. A photo dropped on the page
   still lands where it is dropped. */
import type { BookElement, BookPage, PageDimensions } from '../types/bookstudio';

/** the page's first empty photo frame, top to bottom then left to right (never a hidden or locked one) */
export function emptyPhotoFrame(page: BookPage): BookElement | null {
  const empty = page.elements.filter((e) => e.type === 'image' && e.image && !String(e.image.src || '').trim() && !e.hidden && !e.locked);
  empty.sort((a, b) => a.yMm - b.yMm || a.xMm - b.xMm);
  return empty[0] || null;
}

function overlap(a: { xMm: number; yMm: number; widthMm: number; heightMm: number }, b: { xMm: number; yMm: number; widthMm: number; heightMm: number }): number {
  const w = Math.min(a.xMm + a.widthMm, b.xMm + b.widthMm) - Math.max(a.xMm, b.xMm);
  const h = Math.min(a.yMm + a.heightMm, b.yMm + b.heightMm) - Math.max(a.yMm, b.yMm);
  return w > 0 && h > 0 ? w * h : 0;
}

/**
 * Where a new photo frame goes: the photo's shape (`aspect` = width ÷ height), inside the margins, at the place
 * (3 across × 9 down) that covers least of what is on the page; a frame filling most of the page (a background) does
 * not count. It is tried at most 110 mm wide (and 70% of the text area's high), then smaller (80, then 60 mm wide):
 * the first size with a place where it covers nothing is taken, else the place covering least (the larger size on a
 * tie). Ties of place go to the top, then the outer edge.
 */
export function freeSpotForPhoto(
  page: BookPage,
  dims: PageDimensions,
  pageIndex: number,
  aspect: number
): { xMm: number; yMm: number; widthMm: number; heightMm: number } {
  const m = dims.margins;
  const left = pageIndex % 2 === 1; // page 1 is a right-hand page (pageTurn.handOf)
  const x0 = left ? m.outer : m.inner;
  const boxW = Math.max(10, dims.widthMm - m.inner - m.outer);
  const boxH = Math.max(10, dims.heightMm - m.top - m.bottom);
  const r = aspect > 0 && Number.isFinite(aspect) ? aspect : 110 / 82;
  const pageArea = dims.widthMm * dims.heightMm;
  const under = page.elements.filter((e) => !e.hidden && e.widthMm * e.heightMm < pageArea * 0.8);
  let best: { xMm: number; yMm: number; widthMm: number; heightMm: number } | null = null;
  let bestScore = Infinity;
  for (const maxW of [110, 80, 60]) {
    let w = Math.min(maxW, boxW);
    let h = w / r;
    if (h > boxH * 0.7 * (maxW / 110)) {
      h = boxH * 0.7 * (maxW / 110);
      w = h * r;
    }
    const xs = left ? [x0, x0 + (boxW - w) / 2, x0 + boxW - w] : [x0 + boxW - w, x0 + (boxW - w) / 2, x0];
    for (let row = 0; row < 9; row++) {
      const y = m.top + ((boxH - h) * row) / 8;
      for (const x of xs) {
        const spot = { xMm: x, yMm: y, widthMm: w, heightMm: h };
        const score = under.reduce((s2, e) => s2 + overlap(spot, e), 0);
        if (score < bestScore - 0.01) {
          best = spot;
          bestScore = score;
        }
      }
    }
    if (bestScore <= 0.01) break;
  }
  const b = best!;
  return { xMm: Number(b.xMm.toFixed(1)), yMm: Number(b.yMm.toFixed(1)), widthMm: Number(b.widthMm.toFixed(1)), heightMm: Number(b.heightMm.toFixed(1)) };
}
