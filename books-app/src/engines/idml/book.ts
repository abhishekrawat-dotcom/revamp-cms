/* A book's inner pages as an IDML document (Name.idml).
   - Facing pages, the book's size, margins, columns and bleed; one section numbered "01, 02, 03…" (the editor shows a
     page number with two digits at least).
   - One two-page master spread per master page (A, B, C…): the master's frames on both its pages, its paper colour
     behind them.
   - Spreads as the editor pairs pages, each page's frames from pageFaces.drawnPage (spreadItems.ts): a photo across a
     spread is one Rectangle from the left page, uncut, its ghost on the right page left out, stacked where the editor
     stacks each half (the right page's items slotted around it); the right page's master items go under it, so a
     master copy over its ghost stays on the page.
   - A page made from a master shows the master's frames from its master spread wherever its own copy is unchanged
     (same place, size, look and content): those copies are left out, so InDesign draws them from the master (and a
     page number there is the auto page number). Master items are drawn below a page's own items, so a copy is left
     out only when everything below it on the page is too, in the master's own order; a master frame the page changed,
     moved, filled or doesn't have is on the page's override list (InDesign hides it there), and the page's own copy
     is written on the page. A page of another size, or detached from its master, gets no master.
   - The paper colour: the master's, unless the page's differs (then the page draws its own). */
import type { BookElement, BookPage, BookProject, MasterPage } from '../../types/bookstudio';
import { getEffectivePageDimensions } from '../dimensionEngine';
import { parseColor } from '../pdf/color';
import { isSpreadFrame } from '../spreadFrames';
import { bindingLocationOf, framesOfSpread, pageFrames, planIdmlSpreads, sideOf, spreadItemOrder, type SpreadFrame } from './spreadItems';
import { SwatchBook } from './swatches';
import { isTextFrame, TypeBook } from './typeStyles';
import { IdmlWriter, type IdmlAssets, type IdmlPage, type ItemUnit, type WriterNotes } from './writer';
import { Ids } from './xml';

export interface BookIdmlResult {
  /** every part but the mimetype, in zip order */
  parts: Map<string, string>;
  notes: WriterNotes & {
    pages: number;
    spreads: number;
    masters: number;
    /** pages with a frame that runs past the spine onto the facing page and can't be cut there */
    spinePages: number[];
    /** pages with a frame set to span the spread but no facing page in the editor (cut to its page) */
    spreadAlonePages: number[];
    /** photos, shapes and lines written once across both pages of a spread */
    spreadFrames: number;
    /** page frames left out because InDesign draws them from the master */
    fromMaster: number;
  };
  fonts: Array<{ family: string; styles: string[] }>;
}

/* ---------- the master copies a page can leave to its master ---------- */

function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o)
      .filter((k) => o[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stable(o[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(v ?? null);
}

/** what a frame draws: its place, size and turn, opacity, visibility, and its words, style, photo, shape or chart */
function drawing(el: BookElement): string {
  return stable({
    type: el.type,
    x: el.xMm,
    y: el.yMm,
    w: el.widthMm,
    h: el.heightMm,
    r: Number(el.rotation) || 0,
    o: el.opacity ?? 1,
    hidden: !!el.hidden,
    group: el.groupId || '',
    text: isTextFrame(el) ? el.text ?? '' : undefined,
    textStyle: el.textStyle,
    textRole: el.textRole,
    image: el.image,
    shape: el.shape,
    infographic: el.infographic,
  });
}

/** an unchanged copy of one of the master's frames: the master frame it copies, else null */
export function unchangedMasterCopy(el: BookElement, page: BookPage, master: MasterPage | null): BookElement | null {
  if (!master || page.detachedFromMaster || page.masterPageId !== master.id) return null;
  /* a photo across a spread is the page's own (a master page is no spread): never drawn from the master */
  if (isSpreadFrame(el)) return null;
  if (!el.masterElementId || el.overriddenFromMaster) return null;
  const mel = master.elements.find((m) => m.id === el.masterElementId);
  if (!mel) return null;
  return drawing(el) === drawing(mel) ? mel : null;
}

function stackOrder(els: BookElement[]): BookElement[] {
  return els
    .map((el, i) => ({ el, i }))
    .sort((a, b) => (Number(a.el.zIndex) || 0) - (Number(b.el.zIndex) || 0) || a.i - b.i)
    .map((x) => x.el);
}

/* a frame's box on its page with its turn (mm), to tell whether two frames overlap */
function boxOf(el: BookElement): { x0: number; y0: number; x1: number; y1: number } {
  const w = Number(el.widthMm) || 0;
  const h = Number(el.heightMm) || 0;
  const r = ((Number(el.rotation) || 0) * Math.PI) / 180;
  const ex = (Math.abs(Math.cos(r)) * w + Math.abs(Math.sin(r)) * h) / 2;
  const ey = (Math.abs(Math.sin(r)) * w + Math.abs(Math.cos(r)) * h) / 2;
  const cx = (Number(el.xMm) || 0) + w / 2;
  const cy = (Number(el.yMm) || 0) + h / 2;
  return { x0: cx - ex, y0: cy - ey, x1: cx + ex, y1: cy + ey };
}
function overlap(a: BookElement, b: BookElement): boolean {
  const p = boxOf(a);
  const q = boxOf(b);
  return p.x0 < q.x1 - 1e-6 && q.x0 < p.x1 - 1e-6 && p.y0 < q.y1 - 1e-6 && q.y0 < p.y1 - 1e-6;
}

/**
 * Which of a page's frames InDesign may draw from the master (left off the page), and which of the master's items
 * the page hides. `units` are the master page's items (a frame, or a group of frames). InDesign draws master items
 * below all of a page's own items, in the master's order; so a copy is left out only when that changes nothing that
 * shows: no visible frame of the page's own that was below it overlaps it, two left-out copies that overlap keep the
 * master's order, and whole units only (a group is shown from the master only when all of it is unchanged).
 */
export function masterShare(
  frames: BookElement[],
  page: BookPage,
  master: MasterPage,
  units: ItemUnit[]
): { leftOut: Set<string>; hiddenUnits: string[] } {
  const rank = new Map(stackOrder(master.elements).map((m, i) => [m.id, i]));
  const pageToMaster = new Map<string, string>();
  const used = new Set<string>();
  for (const el of frames) {
    const mel = unchangedMasterCopy(el, page, master);
    if (!mel || used.has(mel.id)) continue;
    used.add(mel.id);
    pageToMaster.set(el.id, mel.id);
  }
  const frameUnits = units.filter((u) => !u.background);
  const out = (el: BookElement) => {
    const mid = pageToMaster.get(el.id);
    return mid !== undefined && used.has(mid);
  };
  for (let guard = 0; guard < 1000; guard++) {
    let changed = false;
    const drop = (el: BookElement) => {
      if (used.delete(pageToMaster.get(el.id) as string)) changed = true;
    };
    /* whole units only */
    for (const u of frameUnits) {
      if (u.elementIds.every((id) => used.has(id))) continue;
      for (const id of u.elementIds) if (used.delete(id)) changed = true;
    }
    /* what shows stays as it was */
    frames.forEach((f, i) => {
      if (!out(f)) return;
      for (let j = 0; j < i; j++) {
        const g = frames[j];
        if (out(g)) {
          /* two copies from the master: drawn in the master's order */
          const rf = rank.get(pageToMaster.get(f.id) as string) ?? 0;
          const rg = rank.get(pageToMaster.get(g.id) as string) ?? 0;
          if (rg > rf && overlap(f, g) && !f.hidden && !g.hidden) {
            drop(f);
            return;
          }
        } else if (!g.hidden && overlap(f, g)) {
          /* a page frame below it would be drawn above it */
          drop(f);
          return;
        }
      }
    });
    if (!changed) break;
  }
  const leftOut = new Set<string>();
  pageToMaster.forEach((mid, pid) => {
    if (used.has(mid)) leftOut.add(pid);
  });
  const hiddenUnits = frameUnits.filter((u) => !u.elementIds.every((id) => used.has(id))).map((u) => u.self);
  return { leftOut, hiddenUnits };
}

/* ---------- the book ---------- */

function sameColour(a: string | null | undefined, b: string | null | undefined): boolean {
  const x = parseColor(a);
  const y = parseColor(b);
  if (!x || !y) return !x && !y;
  return Math.round(x.r * 255) === Math.round(y.r * 255) && Math.round(x.g * 255) === Math.round(y.g * 255) && Math.round(x.b * 255) === Math.round(y.b * 255) && Math.abs(x.a - y.a) < 0.002;
}

/** white or no paper: nothing to draw (InDesign's paper is white) */
function plainPaper(css: string | null | undefined): boolean {
  const c = parseColor(css);
  return !c || c.a <= 0 || (c.r > 0.999 && c.g > 0.999 && c.b > 0.999 && c.a >= 0.999);
}

/** master spread prefixes: A…Z, then AA, AB… */
function prefixOf(i: number): string {
  let n = i;
  let s = '';
  do {
    s = String.fromCharCode(65 + (n % 26)) + s;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0 && s.length < 4);
  return s;
}

/** a master's name without the editor's own "A — " lead (the prefix says it) */
function masterBaseName(name: string, i: number): string {
  const base = String(name || '').replace(/^[A-Z]{1,2}\s*[—–-]\s*/, '').trim();
  return base || `Master ${i + 1}`;
}

export function buildBookIdml(project: BookProject, assets: IdmlAssets, opts: { now: Date; title: string }): BookIdmlResult {
  const dims = project.dimensions;
  const paper = project.designSystem?.colors?.paper || '#FBF9F5';
  const swatches = new SwatchBook(project.designSystem);
  const allText: BookElement[] = [];
  for (const m of project.masterPages || []) for (const el of m.elements || []) allText.push(el);
  for (const p of project.pages) for (const el of p.elements || []) allText.push(el);
  const types = new TypeBook(allText, project.designSystem, swatches);
  const ids = new Ids();
  const writer = new IdmlWriter(assets, swatches, types, ids);

  const docW = Number(dims.widthMm) || 0;
  const docH = Number(dims.heightMm) || 0;
  const bleed = Math.max(0, Number(dims.bleedMm) || 0);

  /* master spreads */
  const masters = new Map<string, { self: string; master: MasterPage; units: ItemUnit[][] }>();
  (project.masterPages || []).forEach((m, i) => {
    const self = ids.next();
    const page = (side: 'left' | 'right'): IdmlPage => ({
      self: ids.next(),
      name: prefixOf(i),
      side,
      widthMm: docW,
      heightMm: docH,
      margins: dims.margins,
      columns: dims.columns,
      columnGapMm: dims.columnGapMm,
      appliedMaster: 'n',
      overrideList: [],
      backgroundColor: plainPaper(m.backgroundColor || paper) ? null : m.backgroundColor || paper,
      bleedMm: bleed,
      /* a master frame past the spine is cut there too: InDesign shows it on every page the master is applied to */
      frames: pageFrames(m.elements || [], side, docW, true).frames,
      pageNumber: 0,
    });
    const units = writer.addMasterSpread({ self, prefix: prefixOf(i), baseName: masterBaseName(m.name, i), pages: [page('left'), page('right')] });
    masters.set(m.id, { self, master: m, units });
  });

  /* spreads */
  const plan = planIdmlSpreads(project.pages.length);
  const spinePages = new Set<number>();
  const spreadAlonePages = new Set<number>();
  let spanning = 0;
  let firstPage = '';
  let fromMaster = 0;
  for (const sp of plan) {
    const pagesFrames = framesOfSpread(project, sp);
    /* each page's frames InDesign draws from the master (left off the page) */
    const kept: SpreadFrame[][] = [];
    const pages: IdmlPage[] = pagesFrames.map(({ pageIndex, frames, pastSpine, noFacing, drawn }) => {
      const page = project.pages[pageIndex];
      const d = getEffectivePageDimensions(page, dims);
      const side = sideOf(pageIndex, sp);
      const info = page.masterPageId ? masters.get(page.masterPageId) : undefined;
      const sameSize = Math.abs(d.widthMm - docW) < 0.01 && Math.abs(d.heightMm - docH) < 0.01;
      const useMaster = !!info && !page.detachedFromMaster && sameSize;
      const pageBg = page.backgroundColor || paper;
      let own = frames;
      const overrideList: string[] = [];
      let backgroundColor: string | null = plainPaper(pageBg) ? null : pageBg;
      if (pastSpine.length) spinePages.add(pageIndex + 1);
      if (noFacing.length) spreadAlonePages.add(pageIndex + 1);
      spanning += frames.filter((f) => f.spans).length;
      if (useMaster && info) {
        const units = info.units[side === 'left' ? 0 : 1];
        const bgUnit = units.find((u) => u.background);
        const sameBg = sameColour(pageBg, info.master.backgroundColor || paper);
        if (sameBg) backgroundColor = null;
        else if (bgUnit) overrideList.push(bgUnit.self);
        /* a page that draws its own paper colour would hide every master item under it: it keeps all its frames. Else
           the page's stack as the editor draws it, a photo across the spread on the right page included (master items
           go under it in InDesign) */
        const share = backgroundColor
          ? { leftOut: new Set<string>(), hiddenUnits: units.filter((u) => !u.background).map((u) => u.self) }
          : masterShare(
              drawn.map((x) => (x.ghost ? { ...x.el, id: `\u0000ghost:${x.id}` } : x.el)),
              page,
              info.master,
              units
            );
        own = frames.filter((f) => !share.leftOut.has(f.el.id));
        fromMaster += share.leftOut.size;
        overrideList.push(...share.hiddenUnits);
      }
      kept.push(own);
      const self = ids.next();
      if (!firstPage) firstPage = self;
      return {
        self,
        name: String(pageIndex + 1).padStart(2, '0'),
        side,
        widthMm: d.widthMm,
        heightMm: d.heightMm,
        margins: d.margins || dims.margins,
        columns: d.columns,
        columnGapMm: d.columnGapMm,
        appliedMaster: useMaster && info ? info.self : 'n',
        overrideList,
        backgroundColor,
        bleedMm: Math.max(0, Number(d.bleedMm ?? bleed) || 0),
        frames: own,
        pageNumber: pageIndex + 1,
        alone: sp.indexes.length === 1,
      };
    });
    /* one stacking list for the spread (a photo across it between the right page's items as the editor stacks it), less
       the frames left to the master */
    const order = spreadItemOrder(pagesFrames)
      .map((o) => {
        const f = pagesFrames[o.slot].frames[o.at];
        const at = kept[o.slot].indexOf(f);
        return at >= 0 ? { slot: o.slot, at } : null;
      })
      .filter(Boolean) as Array<{ slot: number; at: number }>;
    writer.addSpread({ self: ids.next(), pages, bindingLocation: bindingLocationOf(sp), order });
  }

  const parts = writer.finish({
    title: opts.title,
    facing: true,
    widthMm: docW,
    heightMm: docH,
    bleedMm: bleed,
    margins: dims.margins,
    columns: dims.columns,
    columnGapMm: dims.columnGapMm,
    baselineMm: dims.baselineGridMm,
    firstPage,
    pageCount: project.pages.length,
    now: opts.now,
  });
  return {
    parts,
    notes: {
      ...writer.notes,
      pages: project.pages.length,
      spreads: plan.length,
      masters: masters.size,
      spinePages: Array.from(spinePages).sort((a, b) => a - b),
      spreadAlonePages: Array.from(spreadAlonePages).sort((a, b) => a - b),
      spreadFrames: spanning,
      fromMaster,
    },
    fonts: types.usedFonts(),
  };
}
