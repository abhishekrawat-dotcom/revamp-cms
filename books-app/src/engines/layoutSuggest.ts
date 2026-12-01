/* AI layout suggestions (Books Phase 6, 30 Nov 2026): ETB2B AI suggests up to 3 other arrangements of the frames on one
   page (functions/lib/books-ai.js 'suggest-layouts', a Designer's step). This file builds what is asked and checks what
   comes back. Nothing in the book changes until the Designer applies a layout, and then only frames' positions and
   sizes change: no words, photos, charts, styles or other frames.

     pageForAi(project, pageId, { note, fit })        -> LayoutRequest | null   the request body (null: no such page)
     applySuggestion(project, pageId, suggestion, fit) -> { project, problems, moved }
         the book with the suggested positions and sizes on that page, and why it can't be applied ([] = it can):
           - a frame of the page's main kinds (text, photos, charts) inside the margins, and a photo that leaves them
             runs on to the bleed line on that side (a full-bleed photo);
           - those frames on the column grid, within 1 mm (an edge in the bleed is free);
           - text that fitted still fits (fitTextToFrame, the real font), and text that didn't fit loses no more words;
           - no two of those frames overlap that didn't before, unless one is a full-bleed photo;
           - nothing past the page and its bleed; a locked or turned frame never moves.
         Ids the page doesn't have, hidden frames, and frames the suggestion leaves out are ignored.
     pageGrid(project, pageIndex) -> PageGrid   the page's margins as they fall on it, and its columns

   The margins: a right-hand page (the 3rd, 5th… page, as the spread view shows it) has its inside margin on the left;
   the cover and left-hand pages on the right. The columns are drawn as the canvas draws them: the space inside the
   margins split into equal columns with the page's column gap between them. Page furniture (running heads, folios,
   page numbers) and shapes, rules and ornaments are not held to the margins or the grid, but stay on the page. */
import type { BookElement, BookPage, BookProject } from '../types/bookstudio';
import { getEffectivePageDimensions } from './dimensionEngine';
import { drawnTextOf, fitTextToFrame } from './textEngine';

/** how much of `text` fits `el`: textEngine.fitTextToFrame (a test passes a stand-in) */
export type LayoutFitFn = (el: BookElement, text: string) => { fits: boolean; overflowWords: number };

export interface PageGrid {
  widthMm: number;
  heightMm: number;
  bleedMm: number;
  /** the side the binding is on: 'left' on a right-hand page */
  bindingSide: 'left' | 'right';
  margins: { top: number; bottom: number; left: number; right: number };
  columnGapMm: number;
  /** each column's left and right edge, in mm from the page's left trim */
  columns: Array<{ leftMm: number; rightMm: number }>;
}

export interface LayoutFrameInfo {
  id: string;
  type: string;
  name: string;
  /** a text frame's role (heading, body, caption…); 'furniture' for running heads, folios and page numbers */
  role?: string;
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
  /** a text frame's word count (its words are never sent) */
  words?: number;
  /** about the area (width × height) its words need, as it is set */
  needsAreaMm2?: number;
  /** a photo's width ÷ height */
  imageAspect?: number;
  /** a photo that runs into the bleed now */
  fullBleed?: boolean;
  /** locked, or turned: it stays where it is */
  locked?: boolean;
}

export interface LayoutRequest {
  page: {
    widthMm: number;
    heightMm: number;
    bleedMm: number;
    bindingSide: 'left' | 'right';
    margins: { top: number; bottom: number; left: number; right: number };
    columns: number;
    /** the space between columns (the page's column gap) */
    gutterMm: number;
    columnEdges: Array<{ leftMm: number; rightMm: number }>;
    frames: LayoutFrameInfo[];
  };
  masters: Array<{ name: string; frames: Array<{ type: string; role: string; xMm: number; yMm: number; widthMm: number; heightMm: number }> }>;
  designNotes?: string;
}

export interface SuggestedFrame {
  id: string;
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
}

export interface LayoutSuggestion {
  title: string;
  rationale: string;
  frames: SuggestedFrame[];
}

export interface AppliedSuggestion {
  project: BookProject;
  problems: string[];
  /** how many frames it moves or resizes */
  moved: number;
}

/** within this of a margin, a column edge or the bleed line counts as on it */
export const GRID_TOLERANCE_MM = 1;
const MAX_MASTERS = 12;
const MAX_MASTER_FRAMES = 30;
const MAX_NOTE = 500;

const TEXT_TYPES = new Set(['text', 'header', 'footer', 'pageNumber']);
const r2 = (v: number) => Math.round(v * 100) / 100;
const mm = (v: number) => `${Math.round(v * 10) / 10}`;
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

function isFurniture(el: BookElement): boolean {
  return el.type === 'header' || el.type === 'footer' || el.type === 'pageNumber' || el.textRole === 'folio' || el.textRole === 'running_head';
}
/** the page's main frames: held to the margins and the grid */
function isMain(el: BookElement): boolean {
  return (el.type === 'text' || el.type === 'image' || el.type === 'infographic') && !isFurniture(el);
}
function isTurned(el: BookElement): boolean {
  return (Number(el.rotation) || 0) % 360 !== 0;
}
/* a frame across the spread (engines/spreadFrames.ts) belongs to the spread, not to the page's layout */
function isFixed(el: BookElement): boolean {
  return !!el.locked || isTurned(el) || el.spread === true;
}
function frameName(el: BookElement): string {
  const kind = el.type === 'image' ? 'photo' : el.type === 'infographic' ? 'chart' : el.type === 'text' ? 'text' : el.type;
  return `"${String(el.name || kind).slice(0, 60)}"`;
}
function list(words: string[]): string {
  return words.length <= 1 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`;
}

export function pageGrid(project: BookProject, pageIndex: number): PageGrid {
  const page = project.pages[pageIndex];
  const dim = getEffectivePageDimensions(page, project.dimensions);
  const W = Number(dim.widthMm) || 0;
  const H = Number(dim.heightMm) || 0;
  const m = dim.margins || { top: 0, bottom: 0, inner: 0, outer: 0 };
  const inner = Math.max(0, Number(m.inner) || 0);
  const outer = Math.max(0, Number(m.outer) || 0);
  const bindingSide: 'left' | 'right' = pageIndex > 0 && pageIndex % 2 === 0 ? 'left' : 'right';
  const left = bindingSide === 'left' ? inner : outer;
  const right = bindingSide === 'left' ? outer : inner;
  const count = Math.max(1, Math.round(Number(dim.columns) || 1));
  const gap = Math.max(0, Number(dim.columnGapMm) || 0);
  const contentW = Math.max(10, W - left - right);
  const colW = (contentW - gap * (count - 1)) / count;
  const columns = Array.from({ length: count }, (_, i) => ({ leftMm: r2(left + i * (colW + gap)), rightMm: r2(left + i * (colW + gap) + colW) }));
  return {
    widthMm: W,
    heightMm: H,
    bleedMm: Math.max(0, Number(dim.bleedMm) || 0),
    bindingSide,
    margins: { top: Math.max(0, Number(m.top) || 0), bottom: Math.max(0, Number(m.bottom) || 0), left, right },
    columnGapMm: gap,
    columns,
  };
}

/* the area a text frame's words need at its present width: the least height that holds them, times the width */
function neededArea(el: BookElement, text: string, fit: LayoutFitFn, pageHeightMm: number): number | undefined {
  if (!el.textStyle || !text.trim() || !(el.widthMm > 0)) return undefined;
  let hi = Math.max(el.heightMm, pageHeightMm) * 2;
  if (!fit({ ...el, heightMm: hi }, text).fits) return undefined;
  let lo = 0;
  for (let i = 0; i < 12; i++) {
    const mid = (lo + hi) / 2;
    if (fit({ ...el, heightMm: mid }, text).fits) hi = mid;
    else lo = mid;
  }
  return Math.round(hi * el.widthMm);
}

function reachesBleed(el: Pick<BookElement, 'xMm' | 'yMm' | 'widthMm' | 'heightMm'>, g: PageGrid) {
  const t = GRID_TOLERANCE_MM;
  return {
    left: el.xMm <= -g.bleedMm + t,
    right: el.xMm + el.widthMm >= g.widthMm + g.bleedMm - t,
    top: el.yMm <= -g.bleedMm + t,
    bottom: el.yMm + el.heightMm >= g.heightMm + g.bleedMm - t,
  };
}
function isFullBleedPhoto(el: BookElement, g: PageGrid): boolean {
  if (el.type !== 'image') return false;
  const b = reachesBleed(el, g);
  return b.left || b.right || b.top || b.bottom;
}

/** The request for 'suggest-layouts': the page's size, margins, columns and frames (no words, photos or charts). */
export function pageForAi(
  project: BookProject,
  pageId: string,
  options: { note?: string; fit?: LayoutFitFn } = {}
): LayoutRequest | null {
  const index = project.pages.findIndex((p) => p.id === pageId);
  if (index < 0) return null;
  const page: BookPage = project.pages[index];
  const g = pageGrid(project, index);
  const fit = options.fit || fitTextToFrame;
  const frames: LayoutFrameInfo[] = [...page.elements]
    .filter((el) => !el.hidden)
    .sort((a, b) => (a.zIndex || 0) - (b.zIndex || 0))
    .map((el) => {
      const info: LayoutFrameInfo = {
        id: el.id,
        type: el.type,
        name: String(el.name || '').slice(0, 60),
        xMm: r2(el.xMm),
        yMm: r2(el.yMm),
        widthMm: r2(el.widthMm),
        heightMm: r2(el.heightMm),
      };
      if (isFurniture(el)) info.role = 'furniture';
      else if (el.type === 'text') info.role = el.textRole || 'body';
      if (TEXT_TYPES.has(el.type)) {
        const text = drawnTextOf(el);
        const words = text.trim() ? text.trim().split(/\s+/).length : 0;
        info.words = words;
        const area = words ? neededArea(el, text, fit, g.heightMm) : undefined;
        if (area !== undefined) info.needsAreaMm2 = area;
      }
      if (el.type === 'image') {
        const w = Number(el.image?.naturalWidth);
        const h = Number(el.image?.naturalHeight);
        if (w > 0 && h > 0) info.imageAspect = Math.round((w / h) * 1000) / 1000;
        if (isFullBleedPhoto(el, g)) info.fullBleed = true;
      }
      if (isFixed(el)) info.locked = true;
      return info;
    });
  const masters = (project.masterPages || []).slice(0, MAX_MASTERS).map((mp) => ({
    name: String(mp.name || '').slice(0, 80),
    frames: (mp.elements || [])
      .filter((el) => !el.hidden)
      .slice(0, MAX_MASTER_FRAMES)
      .map((el) => ({
        type: el.type,
        role: isFurniture(el) ? 'furniture' : el.type === 'text' ? el.textRole || 'body' : '',
        xMm: r2(el.xMm),
        yMm: r2(el.yMm),
        widthMm: r2(el.widthMm),
        heightMm: r2(el.heightMm),
      })),
  }));
  const note = String(options.note || '').trim().slice(0, MAX_NOTE);
  return {
    page: {
      widthMm: g.widthMm,
      heightMm: g.heightMm,
      bleedMm: g.bleedMm,
      bindingSide: g.bindingSide,
      margins: g.margins,
      columns: g.columns.length,
      gutterMm: g.columnGapMm,
      columnEdges: g.columns,
      frames,
    },
    masters,
    ...(note ? { designNotes: note } : {}),
  };
}

function overlaps(a: Pick<BookElement, 'xMm' | 'yMm' | 'widthMm' | 'heightMm'>, b: Pick<BookElement, 'xMm' | 'yMm' | 'widthMm' | 'heightMm'>): boolean {
  const t = 0.5;
  const w = Math.min(a.xMm + a.widthMm, b.xMm + b.widthMm) - Math.max(a.xMm, b.xMm);
  const h = Math.min(a.yMm + a.heightMm, b.yMm + b.heightMm) - Math.max(a.yMm, b.yMm);
  return w > t && h > t;
}

/** The book with the suggestion's positions and sizes on the page, and why it can't be applied ([] = it can). */
export function applySuggestion(
  project: BookProject,
  pageId: string,
  suggestion: LayoutSuggestion | null | undefined,
  fit: LayoutFitFn = fitTextToFrame
): AppliedSuggestion {
  const index = project.pages.findIndex((p) => p.id === pageId);
  if (index < 0) return { project, problems: ['This page is no longer in the book.'], moved: 0 };
  const page = project.pages[index];
  const g = pageGrid(project, index);
  const t = GRID_TOLERANCE_MM;

  const wanted = new Map<string, SuggestedFrame>();
  for (const f of Array.isArray(suggestion?.frames) ? suggestion!.frames : []) {
    if (!f || typeof f.id !== 'string' || wanted.has(f.id)) continue;
    if (![f.xMm, f.yMm, f.widthMm, f.heightMm].every(finite) || !(f.widthMm > 0) || !(f.heightMm > 0)) continue;
    wanted.set(f.id, f);
  }

  const problems: string[] = [];
  const before = new Map<string, BookElement>();
  const changed = new Set<string>();
  const elements = page.elements.map((el) => {
    const f = wanted.get(el.id);
    if (!f || el.hidden) return el;
    const geo = { xMm: r2(f.xMm), yMm: r2(f.yMm), widthMm: r2(f.widthMm), heightMm: r2(f.heightMm) };
    const same =
      Math.abs(geo.xMm - el.xMm) < 0.05 &&
      Math.abs(geo.yMm - el.yMm) < 0.05 &&
      Math.abs(geo.widthMm - el.widthMm) < 0.05 &&
      Math.abs(geo.heightMm - el.heightMm) < 0.05;
    if (same) return el;
    if (isFixed(el)) {
      problems.push(
        el.locked
          ? `${frameName(el)} is locked, and this layout moves it. Unlock it first if it may move.`
          : el.spread === true && !isTurned(el)
            ? `${frameName(el)} runs across the spread, and this layout moves it. A frame across the spread stays where it is.`
            : `${frameName(el)} is turned, and this layout moves it. Turned frames stay where they are.`
      );
      return el;
    }
    before.set(el.id, el);
    changed.add(el.id);
    const next: BookElement = { ...el, ...geo };
    /* moved on its page, as dragging it does: it no longer follows its master page's frame */
    if (el.masterElementId) next.overriddenFromMaster = true;
    return next;
  });

  for (const el of elements) {
    if (!changed.has(el.id)) continue;
    const L = el.xMm;
    const R = el.xMm + el.widthMm;
    const T = el.yMm;
    const B = el.yMm + el.heightMm;

    /* nothing past the page and its bleed */
    if (L < -g.bleedMm - t || T < -g.bleedMm - t || R > g.widthMm + g.bleedMm + t || B > g.heightMm + g.bleedMm + t) {
      problems.push(`${frameName(el)} would run past the edge of the page and its bleed.`);
      continue;
    }

    if (isMain(el)) {
      const photo = el.type === 'image';
      const bleeds = photo ? reachesBleed(el, g) : { left: false, right: false, top: false, bottom: false };
      const inMargin: string[] = [];
      if (!bleeds.left && L < g.margins.left - t) inMargin.push('left');
      if (!bleeds.right && R > g.widthMm - g.margins.right + t) inMargin.push('right');
      if (!bleeds.top && T < g.margins.top - t) inMargin.push('top');
      if (!bleeds.bottom && B > g.heightMm - g.margins.bottom + t) inMargin.push('bottom');
      if (inMargin.length) {
        const where = `the ${list(inMargin)} margin${inMargin.length > 1 ? 's' : ''}`;
        problems.push(
          photo
            ? `${frameName(el)} would end in ${where}: a photo stays inside the margins, or runs ${mm(g.bleedMm)} mm past the page edge as a full-bleed photo.`
            : `${frameName(el)} would run into ${where}.`
        );
      }
      /* the column grid, for the edges inside the page */
      const offLeft = bleeds.left ? 0 : Math.min(...g.columns.map((c) => Math.abs(L - c.leftMm)));
      const offRight = bleeds.right ? 0 : Math.min(...g.columns.map((c) => Math.abs(R - c.rightMm)));
      if (offLeft > t + 1e-6 || offRight > t + 1e-6) {
        const edges = [offLeft > t + 1e-6 ? `its left edge is ${mm(offLeft)} mm` : '', offRight > t + 1e-6 ? `its right edge is ${mm(offRight)} mm` : '']
          .filter(Boolean)
          .join(' and ');
        problems.push(`${frameName(el)} would not line up with the column grid (${edges} off a column edge).`);
      }
    }

    /* text that fitted still fits; text that didn't loses no more words */
    if (TEXT_TYPES.has(el.type) && el.textStyle) {
      const text = drawnTextOf(el);
      if (text.trim()) {
        const was = fit(before.get(el.id)!, text);
        const now = fit(el, text);
        const lostBefore = was.fits ? 0 : Math.max(1, was.overflowWords);
        const lostNow = now.fits ? 0 : Math.max(1, now.overflowWords);
        if (lostNow > lostBefore) {
          const n = lostNow;
          problems.push(
            lostBefore === 0
              ? `${frameName(el)} would be too small for its words: ${n} word${n === 1 ? '' : 's'} would not fit.`
              : `${frameName(el)} would hold fewer of its words: ${n} would not fit, against ${lostBefore} now.`
          );
        }
      }
    }
  }

  /* no two main frames overlap that didn't before, unless one is a full-bleed photo */
  const main = elements.filter((el) => !el.hidden && isMain(el));
  const old = new Map(page.elements.map((el) => [el.id, el]));
  for (let i = 0; i < main.length; i++) {
    for (let j = i + 1; j < main.length; j++) {
      const a = main[i];
      const b = main[j];
      if (!changed.has(a.id) && !changed.has(b.id)) continue;
      if (isFullBleedPhoto(a, g) || isFullBleedPhoto(b, g)) continue;
      if (overlaps(a, b) && !overlaps(old.get(a.id)!, old.get(b.id)!)) problems.push(`${frameName(a)} and ${frameName(b)} would overlap.`);
    }
  }

  if (!changed.size && !problems.length) problems.push('This layout leaves every frame where it is.');

  const nextPage: BookPage = { ...page, elements };
  return {
    project: changed.size ? { ...project, pages: project.pages.map((p, i) => (i === index ? nextPage : p)) } : project,
    problems,
    moved: changed.size,
  };
}
