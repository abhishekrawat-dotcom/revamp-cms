/* The canvas's zoom and scroll (design team feedback, 30 Nov 2026: "Canvas zoom and scroll").

   100% is real size on screen: 96 CSS pixels to the inch (3.7795 px per mm), as InDesign shows it. The steps are
   InDesign's (25 … 800%), the range 10–800%; Fit Page and Fit Spread are worked out from the canvas's size.

   The canvas (BookCanvas.tsx) scrolls: a stage sized to the spread plus a pasteboard around it, centred when it is
   smaller than the window and never clipped. A zoom keeps the point under the pointer (or the window's centre) where
   it was: the stage's new size and offset are known in advance (stageLayout), so the new scroll position is worked
   out before the frame is painted (anchorScroll).

   The rulers stay pinned at the canvas's top and left edges and follow the scroll and the zoom: each page counts from
   its own top-left trim (as the X and Y of a frame do), in the book's unit (rulerTicks).

   Pure functions: no DOM, no React. functions/lib/books-zoom.test.js runs them. */
import type { MeasurementUnit } from '../types/bookstudio';
import { mmToUnit, unitToMm } from './dimensionEngine';

/** CSS pixels per millimetre at 100%: 96 px to the inch */
export const PX_PER_MM_AT_100 = 96 / 25.4;
export const ZOOM_MIN = 0.1;
export const ZOOM_MAX = 8;
/** InDesign's zoom steps (Zoom In / Zoom Out, the zoom tool, the menu) */
export const ZOOM_STEPS: readonly number[] = [0.25, 0.33, 0.5, 0.66, 0.75, 1, 1.25, 1.5, 2, 3, 4, 6, 8];

/** the stage's pasteboard around the spread (it holds the bleed guide, the page captions and the canvas strip) */
export const STAGE_PAD_X = 48;
export const STAGE_PAD_Y = 56;
/** the rulers' thickness (pinned at the canvas's top and left edges) */
export const RULER_PX = 20;
/** once the spread is larger than the window, the pasteboard on each side is this share of the window, so an edge of
    the page can be scrolled well into view and a zoom about any point of the page can keep that point in place */
export const PASTEBOARD_SHARE = 0.85;

export function clampZoom(z: number): number {
  if (!Number.isFinite(z)) return 1;
  return Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, z));
}

/** the next InDesign step in (dir 1) or out (dir -1); below the smallest step, out goes to 10% */
export function stepZoom(z: number, dir: 1 | -1): number {
  const cur = clampZoom(z);
  const eps = 0.004;
  if (dir > 0) {
    for (const s of ZOOM_STEPS) if (s > cur + eps) return s;
    return ZOOM_MAX;
  }
  for (let i = ZOOM_STEPS.length - 1; i >= 0; i--) if (ZOOM_STEPS[i] < cur - eps) return ZOOM_STEPS[i];
  return ZOOM_MIN;
}

/** a zoom typed in the box: "150", "150%", " 66.5 % " → 1.5, 0.665; anything else null (the box goes back) */
export function parseZoomPercent(text: string): number | null {
  const m = /^\s*(\d+(?:[.,]\d+)?)\s*%?\s*$/.exec(String(text ?? ''));
  if (!m) return null;
  const pct = Number(m[1].replace(',', '.'));
  if (!(pct > 0)) return null;
  return clampZoom(Math.round(pct * 100) / 10000);
}

/** how a zoom is shown: whole percent, one decimal below 10% */
export function zoomPercentLabel(z: number): string {
  const pct = clampZoom(z) * 100;
  return `${pct < 10 ? Math.round(pct * 10) / 10 : Math.round(pct)}%`;
}

/** The largest zoom (whole percent, 10–800%) at which widthMm × heightMm (the page or spread with its bleed) is wholly
    inside a canvas of areaW × areaH px, its pasteboard and (when shown) its rulers taken off. null until the canvas
    has a size. */
export function fitZoomFor(
  areaW: number,
  areaH: number,
  widthMm: number,
  heightMm: number,
  opts: { rulers?: boolean } = {}
): number | null {
  if (!(areaW > 0 && areaH > 0 && widthMm > 0 && heightMm > 0)) return null;
  const ruler = opts.rulers ? RULER_PX : 0;
  const w = areaW - ruler - STAGE_PAD_X * 2 - 8;
  const h = areaH - ruler - STAGE_PAD_Y * 2 - 8;
  const z = Math.min(w / (widthMm * PX_PER_MM_AT_100), h / (heightMm * PX_PER_MM_AT_100));
  return clampZoom(Math.floor(z * 100) / 100);
}

export interface StageLayout {
  /** the stage's size (the scrollable area) */
  stageW: number;
  stageH: number;
  /** where the spread's box (its bounding box as drawn, turned with the view) starts on the stage */
  offX: number;
  offY: number;
}

/** One axis: the stage is the window's size while the spread and its pasteboard fit (the spread centred, no scroll);
    past that it is the spread with PASTEBOARD_SHARE of the window as pasteboard on either side. */
function stageAxis(content: number, view: number, pad: number): { stage: number; off: number } {
  const c = Math.max(0, content);
  const v = Math.max(0, view);
  if (c + pad * 2 <= v) return { stage: v, off: (v - c) / 2 };
  const margin = Math.max(pad, v * PASTEBOARD_SHARE);
  return { stage: c + margin * 2, off: margin };
}

/** the stage for a spread box of contentW × contentH px (already turned with the view) in a window of viewW × viewH */
export function stageLayout(contentW: number, contentH: number, viewW: number, viewH: number): StageLayout {
  const x = stageAxis(contentW, viewW, STAGE_PAD_X);
  const y = stageAxis(contentH, viewH, STAGE_PAD_Y);
  return { stageW: x.stage, stageH: y.stage, offX: x.off, offY: y.off };
}

/** The scroll position after a zoom that keeps the point (pointX, pointY, in px from the window's top-left) over the
    same spot of the book. `ratio` is the new zoom ÷ the old; `before` the scroll and the spread box's offset before;
    `after` the stage after. Clamped to what can be scrolled. */
export function anchorScroll(
  before: { scrollLeft: number; scrollTop: number; offX: number; offY: number },
  after: StageLayout,
  ratio: number,
  pointX: number,
  pointY: number,
  viewW: number,
  viewH: number
): { scrollLeft: number; scrollTop: number } {
  const bx = before.scrollLeft + pointX - before.offX;
  const by = before.scrollTop + pointY - before.offY;
  const left = after.offX + bx * ratio - pointX;
  const top = after.offY + by * ratio - pointY;
  return {
    scrollLeft: Math.max(0, Math.min(Math.max(0, after.stageW - viewW), left)),
    scrollTop: Math.max(0, Math.min(Math.max(0, after.stageH - viewH), top)),
  };
}

/** a pinch or Cmd/Ctrl + wheel: the zoom after one wheel event (deltaMode 1 = lines, 2 = pages). A trackpad pinch
    sends small deltas, a mouse wheel notch about 100 px: about a quarter more or less per notch. */
export function wheelZoom(z: number, deltaY: number, deltaMode = 0): number {
  const px = deltaMode === 1 ? deltaY * 33 : deltaMode === 2 ? deltaY * 400 : deltaY;
  const d = Math.max(-200, Math.min(200, px));
  return clampZoom(z * Math.pow(2, -d / 300));
}

export type ZoomCommand = 'in' | 'out' | 'fit-page' | 'fit-spread' | 'actual';

/** the zoom shortcuts, as the View menu shows them, written the Windows way (shown ⌘= on a Mac by engines/keyLabels) */
export const ZOOM_SHORTCUTS: Readonly<Record<ZoomCommand, string>> = {
  in: 'Ctrl+=',
  out: 'Ctrl+−',
  'fit-page': 'Ctrl+0',
  'fit-spread': 'Ctrl+Alt+0',
  actual: 'Ctrl+1',
};

/** which zoom command a key press is, if any. Only with Cmd or Ctrl held (plain keys type, and move between spreads
    in Preview). The key's code is read as well as its character: Alt changes the character on a Mac (Alt+0 is "º"). */
export function zoomCommandOf(e: {
  key: string;
  code?: string;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey?: boolean;
}): ZoomCommand | null {
  if (!(e.metaKey || e.ctrlKey)) return null;
  const key = e.key;
  const code = e.code || '';
  const zero = code === 'Digit0' || code === 'Numpad0' || key === '0';
  if (zero) return e.altKey ? 'fit-spread' : 'fit-page';
  if (e.altKey) return null;
  if (key === '=' || key === '+' || code === 'Equal' || code === 'NumpadAdd') return 'in';
  if (key === '-' || key === '_' || key === '−' || code === 'Minus' || code === 'NumpadSubtract') return 'out';
  if (!e.shiftKey && (code === 'Digit1' || code === 'Numpad1' || key === '1')) return 'actual';
  return null;
}

/* ---------- the rulers ---------- */

/** a stretch of a ruler (screen px along it, from its start) that counts from one page's edge: a value in mm is
    (s - origin) × dir ÷ px per mm (dir -1 when the view is turned so the page's axis runs backwards) */
export interface RulerSegment {
  from: number;
  to: number;
  origin: number;
  dir: 1 | -1;
}
export interface RulerTick {
  /** px along the ruler */
  at: number;
  major: boolean;
  /** the number written at a major tick, in the book's unit */
  label?: string;
}

/* round numbers of each unit for the numbered ticks */
const NICE: Record<MeasurementUnit, number[]> = {
  mm: [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000],
  cm: [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100],
  in: [0.0625, 0.125, 0.25, 0.5, 1, 2, 5, 10, 20, 50],
  pt: [1, 2, 5, 10, 25, 50, 100, 250, 500, 1000, 2500],
  px: [1, 2, 5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000],
};
/** numbered ticks at least this far apart on screen */
export const RULER_LABEL_GAP_PX = 50;

/** the ruler's step at this zoom: a numbered tick every `majorMm`, `minorCount` small ticks between */
export function rulerStepFor(pxPerMm: number, unit: MeasurementUnit): { majorMm: number; minorCount: number; decimals: number } {
  const list = NICE[unit] || NICE.mm;
  let step = list[list.length - 1];
  for (const v of list) {
    if (unitToMm(v, unit) * pxPerMm >= RULER_LABEL_GAP_PX) {
      step = v;
      break;
    }
  }
  const majorMm = unitToMm(step, unit);
  const lead = Number(String(step).replace(/^0\.0*/, '').charAt(0));
  let minorCount = unit === 'in' ? 4 : lead === 2 ? 4 : lead === 5 ? 5 : 10;
  while (minorCount > 1 && (majorMm / minorCount) * pxPerMm < 5) minorCount = minorCount % 2 === 0 ? minorCount / 2 : 1;
  const decimals = step >= 1 ? 0 : String(step).split('.')[1]?.length || 0;
  return { majorMm, minorCount, decimals };
}

/** every tick of the ruler's segments (numbered ones labelled), at most 4000 */
export function rulerTicks(segments: RulerSegment[], pxPerMm: number, unit: MeasurementUnit): RulerTick[] {
  const out: RulerTick[] = [];
  if (!(pxPerMm > 0)) return out;
  const { majorMm, minorCount, decimals } = rulerStepFor(pxPerMm, unit);
  const minorMm = majorMm / minorCount;
  segments.forEach((seg, si) => {
    if (!(seg.to > seg.from)) return;
    /* a page's last tick at the spine is the next page's 0: drawn once, as the next page's */
    const last = si === segments.length - 1;
    const v0 = ((seg.from - seg.origin) * seg.dir) / pxPerMm;
    const v1 = ((seg.to - seg.origin) * seg.dir) / pxPerMm;
    const lo = Math.min(v0, v1);
    const hi = Math.max(v0, v1);
    const k0 = Math.ceil(lo / minorMm - 1e-9);
    const k1 = Math.floor(hi / minorMm + 1e-9);
    for (let k = k0; k <= k1 && out.length < 4000; k++) {
      const mm = k * minorMm;
      const at = seg.origin + mm * pxPerMm * seg.dir;
      if (at < seg.from - 0.5 || at > seg.to + 0.5 || (!last && at > seg.to - 0.5)) continue;
      const major = k % minorCount === 0;
      if (major) {
        const v = mmToUnit(mm, unit);
        const label = (Math.abs(v) < 1e-9 ? 0 : v).toFixed(decimals).replace(/\.?0+$/, (m) => (decimals ? '' : m));
        out.push({ at, major, label: label === '-0' ? '0' : label });
      } else out.push({ at, major });
    }
  });
  return out;
}

/** a page as the ruler sees it: where its top-left trim is on the stage (px), which way its x and y axes run on the
    screen (a turned view), and the box it covers on the stage */
export interface RulerPage {
  id: string;
  originX: number;
  originY: number;
  /** the page's x axis on the screen, and its y axis: (1,0)/(0,1) unturned */
  ux: [number, number];
  uy: [number, number];
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

/** The segments of one ruler ('x' the top one, 'y' the left one) for a window `length` px long scrolled by `scroll`:
    pages side by side along the ruler each count from their own edge (split at the spine); pages one over the other
    (or a single page) count from the page being worked on. */
export function rulerSegments(
  axis: 'x' | 'y',
  pages: RulerPage[],
  activeId: string,
  scroll: number,
  length: number
): RulerSegment[] {
  if (!pages.length || !(length > 0)) return [];
  const seg = (p: RulerPage, from: number, to: number): RulerSegment | null => {
    const along = axis === 'x' ? [p.ux[0], p.uy[0]] : [p.ux[1], p.uy[1]];
    const d = Math.abs(along[0]) > 0.5 ? along[0] : along[1];
    if (!(Math.abs(d) > 0.5)) return null;
    const origin = (axis === 'x' ? p.originX : p.originY) - scroll;
    return { from, to, origin, dir: d > 0 ? 1 : -1 };
  };
  const span = (p: RulerPage): [number, number] => (axis === 'x' ? [p.x0 - scroll, p.x1 - scroll] : [p.y0 - scroll, p.y1 - scroll]);
  const sorted = [...pages].sort((a, b) => span(a)[0] - span(b)[0]);
  const apart = sorted.every((p, i) => i === 0 || span(p)[0] >= span(sorted[i - 1])[1] - 1);
  if (!apart || sorted.length === 1) {
    const p = pages.find((x) => x.id === activeId) || pages[0];
    const s = seg(p, 0, length);
    return s ? [s] : [];
  }
  const out: RulerSegment[] = [];
  for (let i = 0; i < sorted.length; i++) {
    const from = i === 0 ? 0 : (span(sorted[i - 1])[1] + span(sorted[i])[0]) / 2;
    const to = i === sorted.length - 1 ? length : (span(sorted[i])[1] + span(sorted[i + 1])[0]) / 2;
    const s = seg(sorted[i], Math.max(0, from), Math.min(length, to));
    if (s && s.to > s.from) out.push(s);
  }
  return out;
}
