/* The template library's own logic (Books Phase 5, the owner's brief, 30 Nov 2026): no React, no network, so it is
   tested on its own (functions/lib/books-library.test.js bundles it with esbuild).

   - The 20 premium templates in four groups, in the brief's order (LIBRARY_GROUPS).
   - Search (name, tags, description), filters for category, shape and size, and page count, and tag chips.
   - Favourites and Recently used: each person's own, kept on the server (GET/PUT /api/books/prefs); the last 8
     templates a person used, newest first.
   - Designers save a page, a spread or the whole book as a template (PUT /api/books/template). A page or spread keeps
     its pages as they are, photos by their address; a book keeps its pages, master pages, design system, page size and
     print settings, so a book made from it is complete. A template is never linked to the book it came from.
   - Inserting a saved page or spread gives every page, frame and group new ids, and leaves out what the other book
     has no use for (its manuscript links, and master pages or chapters this book doesn't have). */
import type {
  BookChapter,
  BookCover,
  BookElement,
  BookPage,
  BookProject,
  BookTemplate,
  CustomSavedTemplate,
  DesignSystem,
  DimensionPreset,
  ImageAsset,
  MasterPage,
  MeasurementUnit,
  PageDimensions,
  PrintSettings,
} from '../types/bookstudio';
import { migrateBook } from '../services/bookCover';
import { dressTemplateCover, softcoverBinding } from './coverKit';

/* The 32 basic layouts are one 7-page layout in different colours and fonts: said in one plain line */
export const BASIC_LAYOUTS_LINE = 'These share one 7-page layout, in different colours and fonts.';

/** the owner's four groups, in the brief's order */
export const LIBRARY_GROUPS = [
  'Luxury & Premium Editorial',
  'Architecture & Interior Design',
  'Corporate & Institutional',
  'Art, Culture & Heritage',
] as const;
export type LibraryGroup = (typeof LIBRARY_GROUPS)[number];

/** the category a saved template gets when none is chosen */
export const MY_TEMPLATES_CATEGORY = 'My Templates';
export const MAX_RECENT = 8;
export const MAX_FAVOURITES = 200;
/** what PUT /api/books/template keeps (api-books.js MAX_TEMPLATE_BYTES) */
export const MAX_TEMPLATE_BYTES = 900 * 1024;
/** the ids the server accepts (api-books.js ID_RE) */
export const TEMPLATE_ID_RE = /^[A-Za-z0-9_-]{1,100}$/;

/** a saved template as GET /api/books/templates lists it: who kept it first and who changed it last */
export interface LibrarySavedTemplate extends CustomSavedTemplate {
  createdBy?: string;
  updatedBy?: string;
}

export type SavedKind = 'page' | 'spread' | 'book';

/* ---------- shape and size ---------- */

export type Orientation = 'portrait' | 'landscape' | 'square';

export function orientationOf(widthMm: number, heightMm: number): Orientation {
  if (Math.abs(widthMm - heightMm) < 1) return 'square';
  return widthMm > heightMm ? 'landscape' : 'portrait';
}

function mm(n: number): string {
  return String(Math.round(n * 10) / 10);
}

/** "230 × 300 mm" */
export function sizeLabel(widthMm: number, heightMm: number): string {
  return `${mm(widthMm)} × ${mm(heightMm)} mm`;
}

/** two page sizes within a millimetre of each other */
export function sameSize(a: { widthMm: number; heightMm: number }, b: { widthMm: number; heightMm: number }): boolean {
  return Math.abs(a.widthMm - b.widthMm) <= 1 && Math.abs(a.heightMm - b.heightMm) <= 1;
}

/* ---------- what the library lists ---------- */

export interface LibraryEntry {
  id: string;
  name: string;
  description: string;
  /** a premium template's one line */
  tagline: string;
  tags: string[];
  category: string;
  widthMm: number;
  heightMm: number;
  pageCount: number;
  source: 'premium' | 'basic' | 'saved';
  /** what using it adds: a new book, or pages in the open book */
  kind: 'book' | 'spread' | 'page';
}

export function entryOfTemplate(
  t: BookTemplate,
  source: 'premium' | 'basic',
  pageCount: number,
  tagline = ''
): LibraryEntry {
  return {
    id: t.id,
    name: t.name,
    description: t.description || '',
    tagline,
    tags: Array.isArray(t.tags) ? t.tags : [],
    category: String(t.category || ''),
    widthMm: t.dimensions.widthMm,
    heightMm: t.dimensions.heightMm,
    pageCount,
    source,
    kind: 'book',
  };
}

/** a saved book, spread or page as a library entry (a saved frame or infographic is not one: null) */
export function entryOfSaved(t: CustomSavedTemplate): LibraryEntry | null {
  const view = savedPreview(t);
  if (!view) return null;
  const use = savedTemplateUse(t);
  return {
    id: t.id,
    name: t.title || 'Untitled template',
    description: t.description || '',
    tagline: '',
    tags: Array.isArray(t.tags) ? t.tags : [],
    category: t.category || MY_TEMPLATES_CATEGORY,
    widthMm: view.widthMm,
    heightMm: view.heightMm,
    pageCount: view.pages.length,
    source: 'saved',
    kind: use === 'pages' ? (t.templateKind === 'spread' ? 'spread' : 'page') : 'book',
  };
}

/* ---------- grouping ---------- */

/** items in the brief's four groups, in its order; any other category after them, in the order first seen; empty groups left out */
export function groupByCategory<T extends { category: string }>(items: T[]): Array<{ category: string; items: T[] }> {
  const order: string[] = [...LIBRARY_GROUPS];
  const byCat = new Map<string, T[]>();
  items.forEach((it) => {
    const c = String(it.category || '');
    if (!byCat.has(c)) byCat.set(c, []);
    byCat.get(c)!.push(it);
    if (!order.includes(c)) order.push(c);
  });
  return order.filter((c) => byCat.has(c)).map((c) => ({ category: c, items: byCat.get(c)! }));
}

/** "20 premium templates: 5 Luxury & Premium Editorial, 5 …" */
export function groupCountsSentence(items: Array<{ category: string }>): string {
  const groups = groupByCategory(items);
  const parts = groups.map((g) => `${g.items.length} ${g.category}`);
  const total = items.length;
  return `${total} premium template${total === 1 ? '' : 's'}${parts.length ? ': ' + listWords(parts) : ''}`;
}

function listWords(words: string[]): string {
  if (words.length < 2) return words.join('');
  return words.slice(0, -1).join(', ') + ' and ' + words[words.length - 1];
}

/* ---------- search and filters ---------- */

export type ShapeFilter = 'all' | Orientation | `size:${string}`;
export type PageCountFilter = 'any' | 'short' | 'medium' | 'long';

export const PAGE_COUNT_FILTERS: Array<{ id: PageCountFilter; label: string; min?: number; max?: number }> = [
  { id: 'any', label: 'Any number of pages' },
  { id: 'short', label: 'Up to 14 pages', max: 14 },
  { id: 'medium', label: '15 to 18 pages', min: 15, max: 18 },
  { id: 'long', label: '19 pages or more', min: 19 },
];

export interface LibraryFilters {
  search: string;
  /** 'All', or a category */
  category: string;
  shape: ShapeFilter;
  pages: PageCountFilter;
  /** tag chips: a template must have every one chosen */
  tags: string[];
  onlyFavourites: boolean;
}

export const NO_FILTERS: LibraryFilters = { search: '', category: 'All', shape: 'all', pages: 'any', tags: [], onlyFavourites: false };

export function filtersActive(f: LibraryFilters): boolean {
  return !!f.search.trim() || f.category !== 'All' || f.shape !== 'all' || f.pages !== 'any' || f.tags.length > 0 || f.onlyFavourites;
}

function norm(s: string): string {
  return String(s || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '');
}

/** every word of the search is in the name, the tags, the description or the line under the name */
export function matchesSearch(e: Pick<LibraryEntry, 'name' | 'tags' | 'description' | 'tagline'>, query: string): boolean {
  const words = norm(query).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = norm([e.name, e.tags.join(' '), e.description, e.tagline].join(' \n '));
  return words.every((w) => hay.includes(w));
}

function sizeKey(widthMm: number, heightMm: number): string {
  return `${mm(widthMm)}x${mm(heightMm)}`;
}

export function matchesShape(e: Pick<LibraryEntry, 'widthMm' | 'heightMm'>, shape: ShapeFilter): boolean {
  if (shape === 'all') return true;
  if (shape.startsWith('size:')) return sizeKey(e.widthMm, e.heightMm) === shape.slice(5);
  return orientationOf(e.widthMm, e.heightMm) === shape;
}

export function matchesPageCount(pageCount: number, f: PageCountFilter): boolean {
  const b = PAGE_COUNT_FILTERS.find((x) => x.id === f);
  if (!b || f === 'any') return true;
  if (b.min !== undefined && pageCount < b.min) return false;
  if (b.max !== undefined && pageCount > b.max) return false;
  return true;
}

export function matchesFilters(e: LibraryEntry, f: LibraryFilters, favourites: string[]): boolean {
  if (f.onlyFavourites && !favourites.includes(e.id)) return false;
  if (f.category !== 'All' && e.category !== f.category) return false;
  if (!matchesShape(e, f.shape)) return false;
  if (!matchesPageCount(e.pageCount, f.pages)) return false;
  if (f.tags.length) {
    const have = new Set(e.tags.map(norm));
    if (!f.tags.every((t) => have.has(norm(t)))) return false;
  }
  return matchesSearch(e, f.search);
}

export function filterEntries(entries: LibraryEntry[], f: LibraryFilters, favourites: string[]): LibraryEntry[] {
  return entries.filter((e) => matchesFilters(e, f, favourites));
}

/** the shape-and-size choices: the three shapes, then every size the entries have (largest page first) */
export function shapeOptions(entries: Array<Pick<LibraryEntry, 'widthMm' | 'heightMm'>>): Array<{ value: ShapeFilter; label: string }> {
  const out: Array<{ value: ShapeFilter; label: string }> = [
    { value: 'all', label: 'Any shape and size' },
    { value: 'portrait', label: 'Portrait' },
    { value: 'landscape', label: 'Landscape' },
    { value: 'square', label: 'Square' },
  ];
  const seen = new Map<string, { w: number; h: number }>();
  entries.forEach((e) => {
    const k = sizeKey(e.widthMm, e.heightMm);
    if (!seen.has(k)) seen.set(k, { w: e.widthMm, h: e.heightMm });
  });
  [...seen.entries()]
    .sort((a, b) => b[1].w * b[1].h - a[1].w * a[1].h || a[0].localeCompare(b[0]))
    .forEach(([k, s]) => out.push({ value: `size:${k}`, label: `${sizeLabel(s.w, s.h)}, ${orientationOf(s.w, s.h)}` }));
  return out;
}

/** the tags most templates share (the word "premium" says nothing here), most used first */
export function topTags(entries: Array<Pick<LibraryEntry, 'tags'>>, n = 16): string[] {
  const count = new Map<string, number>();
  entries.forEach((e) =>
    new Set(e.tags.map((t) => String(t || '').trim().toLowerCase()).filter(Boolean)).forEach((t) => {
      if (t === 'premium') return;
      count.set(t, (count.get(t) || 0) + 1);
    })
  );
  return [...count.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, n)
    .map(([t]) => t);
}

/* ---------- favourites and recently used ---------- */

export interface TemplatePrefs {
  favourites: string[];
  recent: string[];
}

function cleanIds(list: unknown, max: number): string[] {
  const out: string[] = [];
  (Array.isArray(list) ? list : []).forEach((x) => {
    const s = String(x ?? '');
    if (TEMPLATE_ID_RE.test(s) && !out.includes(s)) out.push(s);
  });
  return out.slice(0, max);
}

/** what GET/PUT /api/books/prefs answers, made safe to use */
export function normalisePrefs(raw: unknown): TemplatePrefs {
  const r = (raw && typeof raw === 'object' ? raw : {}) as { favourites?: unknown; recent?: unknown };
  return { favourites: cleanIds(r.favourites, MAX_FAVOURITES), recent: cleanIds(r.recent, MAX_RECENT) };
}

/** starred: added first; starred again: taken off */
export function toggleFavourite(favourites: string[], id: string): string[] {
  if (favourites.includes(id)) return favourites.filter((x) => x !== id);
  return cleanIds([id, ...favourites], MAX_FAVOURITES);
}

/** the template just used goes first; the list keeps the last 8 */
export function recordRecent(recent: string[], id: string, max = MAX_RECENT): string[] {
  return cleanIds([id, ...recent.filter((x) => x !== id)], max);
}

/** the items named in `recent`, in its order (an id no longer in the library is left out) */
export function orderByRecent<T extends { id: string }>(items: T[], recent: string[]): T[] {
  const byId = new Map(items.map((t) => [t.id, t]));
  return recent.map((id) => byId.get(id)).filter((t): t is T => !!t);
}

/* ---------- saving a page, a spread or the book ---------- */

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v));
}

/** the pages shown side by side with `pageId`: the cover alone, then 2–3, 4–5 … (BottomPageNavigator's spreads) */
export function spreadPageIds(pages: Array<Pick<BookPage, 'id'>>, pageId: string): string[] {
  const i = pages.findIndex((p) => p.id === pageId);
  if (i < 0) return [];
  if (i === 0) return [pages[0].id];
  const first = i % 2 === 1 ? i : i - 1;
  return pages.slice(first, first + 2).map((p) => p.id);
}

/** what a saved page or spread holds */
export interface PagesPayload {
  pages: BookPage[];
  /** the size of the book it was saved from */
  pageSize: { widthMm: number; heightMm: number };
  sourceBook: string;
}

/** what a saved book holds: everything a new book made from it needs */
export interface SavedBook {
  name: string;
  subtitle: string;
  category: string;
  unit: MeasurementUnit;
  coverThumbnail: string;
  dimensions: PageDimensions;
  designSystem: DesignSystem;
  masterPages: MasterPage[];
  chapters: BookChapter[];
  printSettings: PrintSettings;
  pages: BookPage[];
  imageAssets: ImageAsset[];
  customDimensionPresets: DimensionPreset[];
  /** the book's softcover (Books batch 2); absent in a book saved before the cover existed (bookFromTemplate moves it
      on, as a stored book is) */
  cover?: BookCover | null;
}
export interface BookPayload {
  book: SavedBook;
}

/** the pages named, in the book's order, as they are (photos stay as their addresses) */
export function pagesPayload(project: BookProject, pageIds: string[]): PagesPayload {
  const want = new Set(pageIds);
  return {
    pages: clone(project.pages.filter((p) => want.has(p.id))),
    pageSize: { widthMm: project.dimensions.widthMm, heightMm: project.dimensions.heightMm },
    sourceBook: project.name,
  };
}

/** the photo-library entries a book's pages and master pages use */
function usedAssets(project: BookProject): ImageAsset[] {
  const srcs = new Set<string>();
  const ids = new Set<string>();
  const cover = project.cover ? [project.cover.outside, project.cover.insideFront, project.cover.insideBack].filter((p): p is BookPage => !!p) : [];
  [...project.pages, ...(project.masterPages || []), ...cover].forEach((p) =>
    p.elements.forEach((el) => {
      if (el.type === 'image' && el.image?.src) srcs.add(el.image.src);
      if (el.image?.assetId) ids.add(el.image.assetId);
    })
  );
  return (project.imageAssets || []).filter((a) => ids.has(a.id) || srcs.has(a.url));
}

/** the whole book: its pages, master pages, design system, page size and print settings (no manuscript, no history) */
export function bookPayload(project: BookProject): BookPayload {
  return {
    book: clone({
      name: project.name,
      subtitle: project.subtitle || '',
      category: project.category || '',
      unit: project.unit,
      coverThumbnail: project.coverThumbnail || '',
      dimensions: project.dimensions,
      designSystem: project.designSystem,
      masterPages: project.masterPages || [],
      chapters: project.chapters || [],
      printSettings: project.printSettings,
      pages: project.pages,
      imageAssets: usedAssets(project),
      customDimensionPresets: project.customDimensionPresets || [],
      ...(project.cover !== undefined ? { cover: project.cover } : {}),
    }),
  };
}

/** the size the server weighs: the payload as JSON, in UTF-8 bytes */
export function payloadBytes(payload: unknown): number {
  return new TextEncoder().encode(JSON.stringify(payload ?? {})).length;
}

/** ok, its size in bytes, and when it is too large the sentence that says so (else '') */
export interface SizeCheck {
  ok: boolean;
  bytes: number;
  message: string;
}

/** a template is kept whole in one record of up to 900 KB: too large is said plainly, with what to do instead */
export function sizeCheck(kind: SavedKind, payload: unknown, limit = MAX_TEMPLATE_BYTES): SizeCheck {
  const bytes = payloadBytes(payload);
  if (bytes <= limit) return { ok: true, bytes, message: '' };
  const kb = Math.ceil(bytes / 1024);
  const max = Math.round(limit / 1024);
  const message =
    kind === 'book'
      ? `This book is too large to keep as one template (${kb} KB; a template holds up to ${max} KB). Save its spreads as templates instead.`
      : `This ${kind} is too large to keep as a template (${kb} KB; a template holds up to ${max} KB). Move some of its text to another page, or upload its photos instead of pasting them.`;
  return { ok: false, bytes, message };
}

/** tags typed as "gallery, black and white; full bleed": trimmed, lower case, each once, at most 30 of 40 letters */
export function parseTags(text: string): string[] {
  const out: string[] = [];
  String(text || '')
    .split(/[,;\n]/)
    .map((t) => t.trim().toLowerCase().slice(0, 40))
    .filter(Boolean)
    .forEach((t) => {
      if (!out.includes(t)) out.push(t);
    });
  return out.slice(0, 30);
}

/** the categories a template can be saved in: the four groups, My Templates, then the team's own */
export function categoryChoices(saved: Array<Pick<CustomSavedTemplate, 'category'>>): string[] {
  const out: string[] = [...LIBRARY_GROUPS, MY_TEMPLATES_CATEGORY];
  const own = new Set<string>();
  saved.forEach((t) => {
    const c = String(t.category || '').trim();
    if (c && !out.includes(c)) own.add(c);
  });
  return [...out, ...[...own].sort((a, b) => a.localeCompare(b))];
}

export function newTemplateRecord(o: {
  id: string;
  kind: SavedKind;
  title: string;
  category: string;
  description: string;
  tags: string[];
  payload: PagesPayload | BookPayload;
  now: string;
}): CustomSavedTemplate {
  return {
    id: o.id,
    templateKind: o.kind,
    collectionName: MY_TEMPLATES_CATEGORY,
    category: String(o.category || '').trim().slice(0, 80) || MY_TEMPLATES_CATEGORY,
    title: String(o.title || '').trim().slice(0, 160) || 'Untitled template',
    description: String(o.description || '').trim().slice(0, 600),
    tags: (o.tags || []).slice(0, 30),
    payload: o.payload as unknown as Record<string, unknown>,
    createdAt: o.now,
    updatedAt: o.now,
  };
}

/** a copy kept as its own template: a new id, "(copy)" after the name */
export function duplicateRecord(t: CustomSavedTemplate, id: string, now: string): CustomSavedTemplate {
  const { createdBy, updatedBy, ...rest } = t as LibrarySavedTemplate;
  void createdBy;
  void updatedBy;
  return {
    ...clone(rest),
    id,
    title: `${t.title || 'Untitled template'} (copy)`.slice(0, 160),
    createdAt: now,
    updatedAt: now,
  };
}

/* ---------- reading a saved template ---------- */

function isPage(p: unknown): p is BookPage {
  const x = p as BookPage;
  return !!x && typeof x === 'object' && typeof x.id === 'string' && Array.isArray(x.elements);
}

function isSavedBook(b: unknown): b is SavedBook {
  const x = b as SavedBook;
  return !!x && typeof x === 'object' && Array.isArray(x.pages) && x.pages.length > 0 && x.pages.every(isPage) &&
    !!x.dimensions && x.dimensions.widthMm > 0 && x.dimensions.heightMm > 0 && !!x.designSystem;
}

/** what a saved template is for: a new book (saved here, or by the AI generator before), pages to insert, or a frame */
export function savedTemplateUse(t: CustomSavedTemplate): 'book' | 'legacy-book' | 'pages' | 'element' | 'none' {
  const p = (t && t.payload) || {};
  if (t.templateKind === 'book' && isSavedBook((p as { book?: unknown }).book)) return 'book';
  const legacy = (p as { bookTemplate?: { pages?: unknown; dimensions?: PageDimensions; designSystem?: unknown } }).bookTemplate;
  if (t.templateKind === 'book' && legacy && Array.isArray(legacy.pages) && legacy.pages.every(isPage) && legacy.dimensions && legacy.designSystem)
    return 'legacy-book';
  const pages = (p as { pages?: unknown }).pages;
  if ((t.templateKind === 'page' || t.templateKind === 'spread') && Array.isArray(pages) && pages.length > 0 && pages.every(isPage)) return 'pages';
  if ((p as { element?: unknown }).element) return 'element';
  return 'none';
}

/** a saved book, spread or page as the previews draw it (null for a frame, or a template that can't be read) */
export function savedPreview(t: CustomSavedTemplate): { pages: BookPage[]; widthMm: number; heightMm: number } | null {
  const use = savedTemplateUse(t);
  const p = t.payload as Record<string, unknown>;
  if (use === 'book') {
    const b = p.book as SavedBook;
    return { pages: b.pages, widthMm: b.dimensions.widthMm, heightMm: b.dimensions.heightMm };
  }
  if (use === 'legacy-book') {
    const b = p.bookTemplate as { pages: BookPage[]; dimensions: PageDimensions };
    return { pages: b.pages, widthMm: b.dimensions.widthMm, heightMm: b.dimensions.heightMm };
  }
  if (use === 'pages') {
    const pp = p as unknown as PagesPayload;
    const size = pp.pageSize && pp.pageSize.widthMm > 0 && pp.pageSize.heightMm > 0 ? pp.pageSize : { widthMm: 210, heightMm: 297 };
    return { pages: pp.pages, widthMm: size.widthMm, heightMm: size.heightMm };
  }
  return null;
}

/** the groups of pages a preview steps through: a book's cover alone, then facing pages; a spread together; a page alone */
export function previewSpreads(pageCount: number, kind: 'book' | 'spread' | 'page'): number[][] {
  if (pageCount <= 0) return [];
  if (kind === 'page') return Array.from({ length: pageCount }, (_, i) => [i]);
  const out: number[][] = [];
  const start = kind === 'book' ? 1 : 0;
  if (kind === 'book') out.push([0]);
  for (let i = start; i < pageCount; i += 2) out.push(i + 1 < pageCount ? [i, i + 1] : [i]);
  return out;
}

/* ---------- using a saved template ---------- */

export type IdMaker = (prefix: string) => string;

/**
 * Saved pages, ready to go into `target`: every page, frame and group gets a new id; the manuscript links are left
 * out; a master page link is kept only when this book has that master page (and that frame of it), otherwise the page
 * stands on its own; the chapter is the one given (the current page's), else kept only when this book has it.
 */
export function pagesForInsert(
  saved: BookPage[],
  target: Pick<BookProject, 'masterPages' | 'chapters'>,
  opts: { newId: IdMaker; chapterId?: string }
): { pages: BookPage[]; detached: number } {
  const masters = new Map((target.masterPages || []).map((m) => [m.id, m]));
  const chapters = new Set((target.chapters || []).map((c) => c.id));
  let detached = 0;
  const pages = saved.map((src) => {
    const page = clone(src);
    const master = page.masterPageId ? masters.get(page.masterPageId) : undefined;
    if (page.masterPageId && !master) {
      detached++;
      delete page.masterPageId;
      page.detachedFromMaster = true;
    }
    const masterEls = new Set((master?.elements || []).map((e) => e.id));
    const groups = new Map<string, string>();
    page.elements = page.elements.map((el: BookElement) => {
      const copy = { ...el, id: opts.newId('el') };
      if (copy.groupId) {
        if (!groups.has(copy.groupId)) groups.set(copy.groupId, opts.newId('grp'));
        copy.groupId = groups.get(copy.groupId);
      }
      delete copy.contentSectionId;
      if (copy.masterElementId && !masterEls.has(copy.masterElementId)) {
        delete copy.masterElementId;
        delete copy.overriddenFromMaster;
      }
      return copy;
    });
    page.id = opts.newId('pg');
    page.orderIndex = 0;
    if (opts.chapterId) page.chapterId = opts.chapterId;
    else if (page.chapterId && !chapters.has(page.chapterId)) delete page.chapterId;
    return page;
  });
  return { pages, detached };
}

/** a new book from a saved one: complete (pages, master pages, design system, size, print settings, its cover), a draft,
    its own id, in the current format (services/bookCover.ts migrateBook), its cover dressed where it is bare
    (engines/coverKit.ts) */
export function bookFromTemplate(saved: SavedBook, opts: { id: string; now: string; name?: string }): BookProject {
  const b = clone(saved);
  return dressTemplateCover(migrateBook(softcoverBinding({
    id: opts.id,
    name: String(opts.name || b.name || 'Untitled book').slice(0, 160),
    subtitle: b.subtitle || '',
    category: b.category || '',
    status: 'draft',
    unit: b.unit || 'mm',
    coverThumbnail: b.coverThumbnail || '',
    dimensions: b.dimensions,
    designSystem: b.designSystem,
    masterPages: b.masterPages || [],
    chapters: (b.chapters || []).map((c, i) => ({ ...c, orderIndex: i })),
    contentSections: [],
    imageAssets: b.imageAssets || [],
    pages: b.pages.map((p, i) => ({ ...p, orderIndex: i })),
    templateReport: null,
    printSettings: b.printSettings,
    customDimensionPresets: b.customDimensionPresets || [],
    createdAt: opts.now,
    updatedAt: opts.now,
    ...(b.cover !== undefined ? { cover: b.cover } : {}),
  })));
}
