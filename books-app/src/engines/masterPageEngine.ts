import type { BookElement, BookPage, BookProject, MasterPage } from '../types/bookstudio';
import { CONTENT_KEYS, sameBook } from '../services/bookRules';
import { stackOf, tidyGroups } from './layerOrder';

/* Master pages and the words on their pages (design team feedback, 30 Nov 2026: "Data Flow is not working properly").
   A page made from a master page has copies of the master's frames, each linked to its master frame (masterElementId).
   Applying or editing the master updates those frames' DESIGN only (position, size, style, name, layer, lock, photo
   effects, chart colours): what a frame HOLDS (its words and manuscript link, the photo in it and where it sits, a
   chart's data; lib/book-rules.js names these) stays as it is on the page, and the frame keeps its id. Re-applying a
   master, or changing its background, never wipes poured or flowed text and never adds a second copy of a frame.
   The stacking is the page's own arrangement (QA, 30 Nov 2026: a Bring to Front on a master frame was undone by
   re-applying the master, leaving two frames on one layer): frames already on the page keep their order; a master
   frame new to the page goes where it is in the master's order; the layers are numbered 1..N (stackedLikeThePage). */

function clone<T>(v: T): T {
  return v === undefined ? v : JSON.parse(JSON.stringify(v));
}
function same(a: unknown, b: unknown): boolean {
  return sameBook(a as never, b as never);
}
function pick<T extends object>(o: T | undefined, keys: string[]): Partial<T> {
  const out: Record<string, unknown> = {};
  if (!o) return out as Partial<T>;
  for (const k of keys) if (Object.prototype.hasOwnProperty.call(o, k)) out[k] = (o as Record<string, unknown>)[k];
  return out as Partial<T>;
}
function words(t?: string): number {
  return t && t.trim() ? t.trim().split(/\s+/).length : 0;
}

/** what a frame holds of a kind (its words and link, the photo and its crop, the chart's data) */
function contentOf(el: BookElement | undefined): { text?: string; contentSectionId?: string; image?: object; infographic?: object } {
  if (!el) return {};
  return {
    text: el.text,
    contentSectionId: el.contentSectionId,
    image: el.image ? pick(el.image, CONTENT_KEYS.image) : undefined,
    infographic: el.infographic ? pick(el.infographic, CONTENT_KEYS.infographic) : undefined,
  };
}

/** does a page frame hold anything of its own: words, a photo or chart data that are not its master frame's */
function holdsOwnContent(el: BookElement, masterEl?: BookElement): boolean {
  if (el.contentSectionId) return true;
  if (words(el.text) > 0 && el.text !== masterEl?.text && el.textRole !== 'folio' && el.textRole !== 'running_head') return true;
  if (el.image && String(el.image.src || '').trim() && el.image.src !== masterEl?.image?.src) return true;
  if (el.infographic && !same(pick(el.infographic, CONTENT_KEYS.infographic), masterEl?.infographic ? pick(masterEl.infographic, CONTENT_KEYS.infographic) : null)) return true;
  return false;
}

/** the kind of frame content can move between when a page changes master: text by its role, else the frame's type */
function kindOf(el: BookElement): string {
  if (el.type === 'text') {
    switch (el.textRole) {
      case 'display':
      case 'heading':
      case 'subheading':
        return 'text:heading';
      case 'quote':
        return 'text:quote';
      case 'caption':
        return 'text:caption';
      case 'folio':
      case 'running_head':
        return 'furniture';
      default:
        return 'text:body';
    }
  }
  if (el.type === 'image' || el.type === 'infographic') return el.type;
  return 'furniture';
}

/**
 * A master frame's design with the page frame's content: the page frame's id, words, manuscript link, photo (src,
 * assetId, crop, focal point, caption) and chart data stay; everything else is the master's. Content still equal to
 * the master's own content before this change (`before`, the master frame as it was) follows the master instead, so a
 * Designer's new sample words or photo on the master reach pages nobody has filled.
 */
function withPageContent(masterEl: BookElement, pageEl: BookElement, before: BookElement | undefined): BookElement {
  const out: BookElement = { ...clone(masterEl), id: pageEl.id, masterElementId: masterEl.id, overriddenFromMaster: false };
  delete out.contentSectionId;
  if (pageEl.groupId) out.groupId = pageEl.groupId;
  const followsMaster = (k: 'text' | 'image' | 'infographic') => !!before && same(contentOf(pageEl)[k], contentOf(before)[k]);
  if (!followsMaster('text')) {
    if (pageEl.text !== undefined) out.text = pageEl.text;
    else delete out.text;
  }
  if (pageEl.contentSectionId) out.contentSectionId = pageEl.contentSectionId;
  if (pageEl.image && !followsMaster('image')) {
    out.image = { ...(out.image || pageEl.image), ...pick(pageEl.image, CONTENT_KEYS.image) };
    for (const k of CONTENT_KEYS.image) if (!Object.prototype.hasOwnProperty.call(pageEl.image, k)) delete (out.image as unknown as Record<string, unknown>)[k];
  }
  if (pageEl.infographic && !followsMaster('infographic')) {
    out.infographic = { ...(out.infographic || pageEl.infographic), ...pick(pageEl.infographic, CONTENT_KEYS.infographic) };
  }
  return out;
}

/** content moved into a new master's frame of the same kind (a page changing master): the frame keeps the old frame's
    id, so the manuscript's "assigned to" link still finds it */
function withMovedContent(target: BookElement, from: BookElement): BookElement {
  const out: BookElement = { ...target, id: from.id };
  if (from.type === 'text') {
    out.text = from.text;
    if (from.contentSectionId) out.contentSectionId = from.contentSectionId;
  } else if (from.type === 'image' && from.image) {
    out.image = { ...(target.image || from.image), ...pick(from.image, CONTENT_KEYS.image) };
  } else if (from.type === 'infographic' && from.infographic) {
    out.infographic = { ...(target.infographic || from.infographic), ...pick(from.infographic, CONTENT_KEYS.infographic) };
  }
  return out;
}

/**
 * The page's frames after a master is applied, stacked (layers 1..N, back to front, no two on one layer):
 *   - frames already on the page (`onPage`: the master's frames updated in place, the page's own, those kept unlinked)
 *     in the order they were stacked on the page (`pageZ`: their layer before), whatever their master says;
 *   - a frame new to the page (`added`: the master's frames the page lacked, a new master's frames) where it is in the
 *     master's own order: just in front of the nearest master frame below it that is on the page, else just behind the
 *     nearest one above it; with none of the master's frames on the page (a page changing master), among the page's
 *     frames by the master's layer number, as before (a tie behind the page's frame).
 * The list order is [...added, ...onPage], as before.
 */
function stackedLikeThePage(
  master: MasterPage,
  added: BookElement[],
  onPage: BookElement[],
  pageZ: Map<string, number>,
  linkOf: (el: BookElement) => string | undefined
): BookElement[] {
  const z = (el: BookElement) => pageZ.get(el.id) ?? (Number(el.zIndex) || 0);
  const order: BookElement[] = onPage
    .map((el, i) => ({ el, i }))
    .sort((a, b) => z(a.el) - z(b.el) || a.i - b.i)
    .map((x) => x.el);
  const masterOrder = stackOf(master.elements).map((m) => m.id);
  const newByMaster = new Map<string, BookElement>();
  for (const el of added) if (el.masterElementId) newByMaster.set(el.masterElementId, el);
  const placed = new Set<BookElement>();
  const at = (masterId: string) => order.findIndex((el) => linkOf(el) === masterId && (placed.has(el) || !newByMaster.has(masterId)));
  const anyOnPage = masterOrder.some((id) => !newByMaster.has(id) && at(id) >= 0);
  const place = (el: BookElement, i: number) => {
    order.splice(i, 0, el);
    placed.add(el);
  };
  masterOrder.forEach((mid, k) => {
    const el = newByMaster.get(mid);
    if (!el) return;
    if (anyOnPage) {
      for (let j = k - 1; j >= 0; j--) {
        const below = at(masterOrder[j]);
        if (below >= 0) return place(el, below + 1);
      }
      for (let j = k + 1; j < masterOrder.length; j++) {
        const above = newByMaster.has(masterOrder[j]) ? -1 : at(masterOrder[j]);
        if (above >= 0) return place(el, above);
      }
      return place(el, 0);
    }
    // a page changing master: by layer number among the page's frames, in the master's order
    const mz = Number(el.zIndex) || 0;
    let i = 0;
    while (i < order.length && (placed.has(order[i]) || z(order[i]) < mz)) i++;
    place(el, i);
  });
  // anything the master's order did not place (a frame with no master link) at the back, as listed
  const rest = added.filter((el) => !placed.has(el));
  order.unshift(...rest);
  const layer = new Map<BookElement, number>();
  order.forEach((el, i) => layer.set(el, i + 1));
  return [...added, ...onPage].map((el) => (el.zIndex === layer.get(el) ? el : { ...el, zIndex: layer.get(el) as number }));
}

/** frames in reading order: top to bottom, then left to right */
function byReading(a: BookElement, b: BookElement): number {
  return Math.abs(a.yMm - b.yMm) > 3 ? a.yMm - b.yMm : a.xMm - b.xMm;
}

export interface ApplyMasterOptions {
  /** the master page as it was before this change (when an edited master is synced to its pages): a page frame still
      holding the master's own words or photo follows the edit, and a master frame the page did not have then (it was
      taken off the page) is not put back */
  previous?: MasterPage | null;
  /** the book's master pages: when a page changes master, what its frames from the old master hold of their own moves
      into the new master's frames of the same kind */
  masters?: MasterPage[];
}

/**
 * Applies a master page to a page.
 *   - Frames linked to this master (masterElementId) take the master frame's design and keep their own content and id;
 *     a frame a Designer changed on the page (overriddenFromMaster) is left as it is.
 *   - The master's frames the page lacks are added (new ids, unique on the page), except, when an edited master is
 *     synced (`previous`), frames the master already had: those were taken off this page on purpose.
 *   - Frames linked to another master (the page changes master), changed on the page or not: their own words, photos
 *     and chart data move into the new master's frames of the same kind, in reading order; what has no such frame stays
 *     on the page unlinked, so nothing anyone wrote is lost; frames holding only the old master's own content go.
 *   - Frames of the page's own (no master link) stay.
 * `replaceAll` (not used by the editor) replaces every frame with fresh copies of the master's.
 */
export function applyMasterToPage(page: BookPage, master: MasterPage, replaceAll = false, opts: ApplyMasterOptions = {}): BookPage {
  const used = new Set(page.elements.map((e) => e.id));
  const freshId = (mel: BookElement, idx: number) => {
    const base = `el_${page.id}_m_${mel.id}_${idx}`;
    let id = base;
    for (let n = 2; used.has(id); n++) id = `${base}_${n}`;
    used.add(id);
    return id;
  };
  const freshCopy = (mel: BookElement, idx: number): BookElement => {
    const copy: BookElement = { ...clone(mel), id: freshId(mel, idx), masterElementId: mel.id, overriddenFromMaster: false };
    delete copy.contentSectionId;
    return copy;
  };
  const look = { masterPageId: master.id, detachedFromMaster: false, backgroundColor: master.backgroundColor };

  if (replaceAll) {
    used.clear();
    const copies = master.elements.map(freshCopy);
    // the master's own order, numbered 1..N (no two on one layer)
    const layer = new Map(stackOf(copies).map((el, i) => [el.id, i + 1]));
    return { ...page, ...look, elements: tidyGroups(copies.map((el) => ({ ...el, zIndex: layer.get(el.id) as number }))) };
  }

  const thisMaster = new Set(master.elements.map((m) => m.id));
  const before = opts.previous && opts.previous.id === master.id ? opts.previous : page.masterPageId === master.id ? master : null;
  const beforeEl = new Map((before?.elements || []).map((m) => [m.id, m]));
  const otherMasterEl = new Map<string, BookElement>();
  for (const m of opts.masters || []) if (m.id !== master.id) for (const e of m.elements) otherMasterEl.set(e.id, e);

  /* a page frame's master frame: its link, or (books made before links were kept: a new blank book's pages copied the
     master's frames with the master's own ids) the frame of this master with its id, on a page of this master */
  const linkOf = (el: BookElement): string | undefined =>
    el.masterElementId || (page.masterPageId === master.id && thisMaster.has(el.id) ? el.id : undefined);
  const linked = new Map<string, BookElement>();
  for (const el of page.elements) {
    const l = linkOf(el);
    if (l && thisMaster.has(l) && !linked.has(l)) linked.set(l, el);
  }

  /* 1 this master's frames: the page's own copy updated in place, or a new copy */
  const updated = new Map<string, BookElement>();
  const added: BookElement[] = [];
  master.elements.forEach((mel, idx) => {
    const pageEl = linked.get(mel.id);
    if (pageEl) {
      updated.set(pageEl.id, pageEl.overriddenFromMaster ? pageEl : withPageContent(mel, pageEl, beforeEl.get(mel.id)));
      return;
    }
    if (opts.previous && beforeEl.has(mel.id) && page.masterPageId === master.id) return; // taken off this page on purpose
    added.push(freshCopy(mel, idx));
  });

  /* 2 frames linked to another master (or to a frame this master no longer has) */
  const moved = new Map<string, BookElement | null>(); // old frame id -> the new frame now holding its content (null: removed)
  const leaving = page.elements.filter((el) => {
    const l = linkOf(el);
    return !!l && !(thisMaster.has(l) && linked.get(l) === el);
  });
  const freeTargets = [...added].sort(byReading);
  for (const el of [...leaving].sort(byReading)) {
    const l = linkOf(el)!;
    const masterEl = otherMasterEl.get(l) || beforeEl.get(l);
    if (holdsOwnContent(el, masterEl)) {
      const kind = kindOf(el);
      /* the new master's frame of the same role first (a heading to a heading, not to a chapter numeral), else kind */
      let at = kind === 'furniture' ? -1 : freeTargets.findIndex((t) => kindOf(t) === kind && t.type === el.type && t.textRole === el.textRole);
      if (at < 0 && kind !== 'furniture') at = freeTargets.findIndex((t) => kindOf(t) === kind);
      if (at >= 0) {
        const target = freeTargets.splice(at, 1)[0];
        const filled = withMovedContent(target, el);
        added[added.indexOf(target)] = filled;
        moved.set(el.id, null);
      } else {
        moved.set(el.id, { ...el, masterElementId: undefined, overriddenFromMaster: false });
      }
    } else {
      moved.set(el.id, null);
    }
  }

  const kept: BookElement[] = [];
  for (const el of page.elements) {
    if (updated.has(el.id)) kept.push(updated.get(el.id)!);
    else if (moved.has(el.id)) {
      const m = moved.get(el.id);
      if (m) kept.push(m);
    } else kept.push(el);
  }
  /* the stacking stays the page's: each frame still on it at its own layer (not the master's), new ones where the
     master has them */
  const pageZ = new Map(page.elements.map((el) => [el.id, Number(el.zIndex) || 0]));
  // a group a frame that went leaves with one frame is no group (engines/layerOrder)
  return { ...page, ...look, elements: tidyGroups(stackedLikeThePage(master, added, kept, pageZ, linkOf)) };
}

/**
 * Propagates edits made on a Master Page to every linked, non-detached page in the book: each page's frames take the
 * new design and keep what they hold (applyMasterToPage with the master as it was).
 */
export function syncMasterChangesAcrossBook(project: BookProject, updatedMaster: MasterPage): BookProject {
  const previous = project.masterPages.find((m) => m.id === updatedMaster.id) || null;
  const nextMasters = project.masterPages.map((m) => (m.id === updatedMaster.id ? updatedMaster : m));
  const nextPages = project.pages.map((page) => {
    if (page.masterPageId !== updatedMaster.id || page.detachedFromMaster) return page;
    return applyMasterToPage(page, updatedMaster, false, { previous, masters: project.masterPages });
  });
  return { ...project, masterPages: nextMasters, pages: nextPages };
}

/**
 * Detaches a page from its Master Page so all elements become independent local objects.
 */
export function detachPageFromMaster(page: BookPage): BookPage {
  return {
    ...page,
    detachedFromMaster: true,
    elements: page.elements.map((el) => ({
      ...el,
      masterElementId: undefined,
      overriddenFromMaster: false,
    })),
  };
}

/**
 * Captures an existing page as a reusable Master Page.
 */
export function createMasterFromPage(page: BookPage, name: string, description: string): MasterPage {
  return {
    id: `master_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name,
    role: page.role,
    description,
    backgroundColor: page.backgroundColor,
    elements: page.elements.map((el) => ({
      ...structuredClone(el),
      masterElementId: undefined,
      overriddenFromMaster: false,
    })),
    isBuiltIn: false,
  };
}

/* What a new page shares with one of the book's own layouts (the owner, 26 Nov 2026: a new page is made from the book's
   layouts, so a Content editor may add one too; lib/book-rules.js checks a new page's settings whole): */

/** the page settings of a page made from a master page: linked to it, with its background */
export function pageLookFromMaster(master: MasterPage): Pick<BookPage, 'masterPageId' | 'backgroundColor'> {
  return { masterPageId: master.id, backgroundColor: master.backgroundColor };
}

/** the page settings of a copy of an existing page: everything but its id, place, label, chapter, type and frames */
export function pageLookFromPage(page: BookPage): Omit<BookPage, 'id' | 'orderIndex' | 'label' | 'chapterId' | 'role' | 'elements'> {
  const { id, orderIndex, label, chapterId, role, elements, ...look } = page;
  void id; void orderIndex; void label; void chapterId; void role; void elements;
  return structuredClone(look);
}

/** a new page's settings when nothing says which layout: the first master page's, else the current page's (or, in a
    book with neither, the first page's, else a plain paper page) */
export function newPageLook(
  project: BookProject,
  current?: BookPage | null
): Pick<BookPage, 'backgroundColor'> & Partial<Pick<BookPage, 'masterPageId' | 'detachedFromMaster' | 'dimensionsOverride'>> {
  const master = project.masterPages[0];
  if (master) return pageLookFromMaster(master);
  const src = current || project.pages[0];
  if (src) return pageLookFromPage(src);
  return { backgroundColor: project.designSystem.colors.paper };
}
