/* The content workflow (Books Phase 3, 27 Nov 2026): pouring the manuscript into the book's own text frames (no AI),
   choosing the layout a new page is made from, and the editorial word counts. Pure functions only: nothing here
   measures text itself (the caller passes the real-font fit and overflow measures from textEngine) and nothing here
   imports at run time, so a test can bundle this file alone.

   What the pour never does (lib/book-rules.js decides what is design): move, resize or restyle a frame, add or remove
   a frame on an existing page, or change a page's settings. It writes a frame's words and its contentSectionId, marks
   each placed manuscript section with where it starts, and (when the person chose it) adds pages made from one of the
   book's own layouts, which a Content editor may do too. */
import type { BookElement, BookPage, BookProject, ContentSection, PageRole } from '../types/bookstudio';

/* ---------- words ---------- */

/** the number of words in a text (as textEngine.countWords counts them) */
export function wordsIn(text?: string | null): number {
  if (!text || !text.trim()) return 0;
  return text.trim().split(/\s+/).length;
}

/** what goes between two manuscript sections poured into one frame: a paragraph break */
export const SECTION_BREAK = '\n\n';

/* ---------- placeholder words ---------- */

/** the words the editor itself puts in a new frame (App.tsx createElementFromKind): a frame still holding them is empty */
export const NEW_FRAME_TEXTS = [
  'Section Heading',
  'ARCHITECTURAL SUBHEADING',
  'Double-click to edit editorial copy inside this locked frame. Surrounding photography and grids remain undisturbed.',
  'Plate 04 — Hand-finished travertine colonnade at late afternoon.',
  '“True luxury in print lies in measured silence, generous margins, and the weight of honest paper.”',
];

/** "Lorem ipsum" and the like: sample words, never anyone's text */
const SAMPLE_WORDS = /\blorem\s+ipsum\b|\bdolor\s+sit\s+amet\b|\bconsectetur\s+adipiscing\b|^(click|double-click|tap) (here )?to (edit|add|type)\b|^(your|add your|type your|enter your) (text|copy|heading|title|caption|quote)\b/i;

export function normText(t?: string | null): string {
  return String(t || '').replace(/\s+/g, ' ').trim().toLowerCase();
}

/* a one-word template text ("Milestones", "Contents") is the template's only in the frame the template or a master
   page put it in: it is kept per frame, under a key no frame's words can be (normText leaves no control character) */
const KEY = '\u0001';
function frameKey(kind: 'el' | 'master', id: string, normalised: string): string {
  return `${KEY}${kind}${KEY}${id}${KEY}${normalised}`;
}

/**
 * The words a template put in the book's frames, which count as empty: the master pages' frames, the pages of the
 * built-in template the book was made from (matched by its design system's sourceTemplateName), and the editor's own
 * new-frame words. Words of two or more count as the template's in any frame; a one-word text ("Milestones",
 * "Contents") only in the frame it was put in (that frame of the template, or a page's frame linked to that master
 * frame), so the same word someone typed in another frame stays theirs. A contents page's own heading is kept by the
 * pour all the same (isBookLabel).
 */
export function collectPlaceholderTexts(
  project: BookProject,
  templates?: Array<{ name: string; buildPages: () => BookPage[] }>
): Set<string> {
  const out = new Set<string>();
  const add = (el: Pick<BookElement, 'id' | 'text'>, kind: 'el' | 'master') => {
    const n = normText(el.text);
    if (!n) return;
    if (n.split(' ').length > 1) out.add(n);
    else if (el.id) out.add(frameKey(kind, el.id, n));
  };
  NEW_FRAME_TEXTS.forEach((t) => out.add(normText(t)));
  (project.masterPages || []).forEach((m) => (m.elements || []).forEach((el) => add(el, 'master')));
  const source = project.designSystem?.sourceTemplateName;
  const tpl = source && templates ? templates.find((t) => t.name === source) : undefined;
  if (tpl) {
    try {
      tpl.buildPages().forEach((p) => (p.elements || []).forEach((el) => add(el, 'el')));
    } catch {
      /* a template that cannot be built adds nothing */
    }
  }
  return out;
}

/**
 * true when a frame's words are empty or are a template's sample words (placeholders). Pass the frame to match a
 * one-word template text, which counts only in the frame the template or its master page put it in.
 */
export function isPlaceholderText(
  text: string | undefined | null,
  placeholders?: Set<string>,
  frame?: Pick<BookElement, 'id' | 'masterElementId'>
): boolean {
  const n = normText(text);
  if (!n) return true;
  if (SAMPLE_WORDS.test(n)) return true;
  if (!placeholders) return false;
  if (placeholders.has(n)) return true;
  if (frame && n.indexOf(' ') === -1) {
    if (frame.masterElementId && placeholders.has(frameKey('master', frame.masterElementId, n))) return true;
    if (frame.id && placeholders.has(frameKey('el', frame.id, n))) return true;
  }
  return false;
}

/**
 * A contents page's heading ("Contents"): the book's own label, not sample words. The pour leaves it alone, and the
 * word counts do not list it, unless the person chose "Replace text in frames that already have words".
 */
export function isBookLabel(el: BookElement, page: Pick<BookPage, 'role'>): boolean {
  return page.role === 'table_of_contents' && groupOfFrame(el) === 'heading' && wordsIn(el.text) > 0;
}

/* ---------- frames and their kinds ---------- */

/** the kinds the pour matches: a manuscript section goes only into a frame of its kind */
export type FrameGroup = 'heading' | 'body' | 'quote' | 'caption';

export const GROUP_LABEL: Record<FrameGroup, string> = {
  heading: 'heading',
  body: 'body text',
  quote: 'quote',
  caption: 'caption',
};

/** a text frame's kind, or null for a frame the pour never fills (running heads, page numbers, hidden frames) */
export function groupOfFrame(el: BookElement): FrameGroup | null {
  if (el.type !== 'text' || el.hidden) return null;
  switch (el.textRole) {
    case 'display':
    case 'heading':
    case 'subheading':
      return 'heading';
    case 'quote':
      return 'quote';
    case 'caption':
      return 'caption';
    case 'folio':
    case 'running_head':
      return null;
    default:
      return 'body';
  }
}

export function groupOfSection(kind: ContentSection['kind']): FrameGroup {
  if (kind === 'heading' || kind === 'subheading') return 'heading';
  if (kind === 'quote') return 'quote';
  if (kind === 'caption') return 'caption';
  return 'body'; // body, interview
}

/** frames within this many millimetres of each other's top edge are read as one row, left to right */
const ROW_MM = 3;

/** a page's frames in reading order: top to bottom, and left to right within a row */
export function readingOrder<T extends { xMm: number; yMm: number }>(elements: T[]): T[] {
  const byTop = [...elements].sort((a, b) => a.yMm - b.yMm || a.xMm - b.xMm);
  const rows: T[][] = [];
  for (const el of byTop) {
    const row = rows[rows.length - 1];
    if (row && Math.abs(el.yMm - row[0].yMm) <= ROW_MM) row.push(el);
    else rows.push([el]);
  }
  return rows.flatMap((r) => r.sort((a, b) => a.xMm - b.xMm));
}

/* ---------- where each manuscript section is ---------- */

export interface SectionPlace {
  placed: boolean;
  pageIds: string[];
  pageNumbers: number[];
  /** the frame the section starts in, when it is on a page */
  firstElementId?: string;
}

/** each section's place in the book: the frames that carry it (contentSectionId), or the frame it was assigned to */
export function sectionPlacement(project: BookProject): Record<string, SectionPlace> {
  const out: Record<string, SectionPlace> = {};
  const pageIndex = new Map<string, number>();
  const elementPage = new Map<string, number>();
  project.pages.forEach((p, i) => {
    pageIndex.set(p.id, i);
    p.elements.forEach((el) => elementPage.set(el.id, i));
  });
  for (const s of project.contentSections) {
    const pages = new Set<number>();
    let first: string | undefined;
    project.pages.forEach((p, i) => {
      for (const el of p.elements) {
        if (el.contentSectionId === s.id && wordsIn(el.text) > 0) {
          pages.add(i);
          if (!first) first = el.id;
        }
      }
    });
    if (s.assignedElementId && elementPage.has(s.assignedElementId)) {
      pages.add(elementPage.get(s.assignedElementId)!);
      first = s.assignedElementId;
    }
    const idx = [...pages].sort((a, b) => a - b);
    out[s.id] = {
      placed: idx.length > 0,
      pageIds: idx.map((i) => project.pages[i].id),
      pageNumbers: idx.map((i) => i + 1),
      firstElementId: first,
    };
  }
  return out;
}

/** the manuscript sections on no page, in manuscript order */
export function sectionsNotPlaced(project: BookProject): ContentSection[] {
  const where = sectionPlacement(project);
  return manuscriptOrder(project.contentSections).filter((s) => !where[s.id]?.placed);
}

export function manuscriptOrder(sections: ContentSection[]): ContentSection[] {
  return sections
    .map((s, i) => ({ s, i }))
    .sort((a, b) => (a.s.orderIndex ?? a.i) - (b.s.orderIndex ?? b.i) || a.i - b.i)
    .map((x) => x.s);
}

/* ---------- a new page's layout ---------- */

export interface PageLayoutChoice {
  /** 'master:<id>' | 'page:<id>' | 'blank:<id>' */
  id: string;
  kind: 'master' | 'page' | 'blank';
  sourceId: string;
  label: string;
  /** what the new page gets, in plain words */
  detail: string;
}

let idSeq = 0;
function defaultId(prefix: string): string {
  idSeq = (idSeq + 1) % 1e6;
  return `${prefix}_${Date.now().toString(36)}_${idSeq.toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function textFrameCount(elements: BookElement[]): number {
  return elements.filter((e) => groupOfFrame(e) !== null).length;
}

/**
 * The layouts a new page can be made from (book-rules accepts each from a Content editor): every master page, by name;
 * a copy of the given page; and, for Designers, an empty page with that page's background.
 */
export function pageLayoutChoices(
  project: BookProject,
  currentPage: BookPage | null | undefined,
  opts: { includeBlank?: boolean } = {}
): PageLayoutChoice[] {
  const out: PageLayoutChoice[] = [];
  for (const m of project.masterPages || []) {
    const n = m.elements.length;
    const t = textFrameCount(m.elements);
    out.push({
      id: `master:${m.id}`,
      kind: 'master',
      sourceId: m.id,
      label: m.name || 'Master page',
      detail: t
        ? `${n} frame${n === 1 ? '' : 's'}, ${t} for text, with the master page's sample words`
        : `${n} frame${n === 1 ? '' : 's'}, none for text`,
    });
  }
  if (currentPage) {
    const idx = project.pages.findIndex((p) => p.id === currentPage.id);
    const n = currentPage.elements.length;
    out.push({
      id: `page:${currentPage.id}`,
      kind: 'page',
      sourceId: currentPage.id,
      label: `A copy of page ${idx + 1}${currentPage.label ? ` (${currentPage.label})` : ''}`,
      detail: `the same ${n} frame${n === 1 ? '' : 's'}, with its words and photos left out (running heads, page numbers and charts stay)`,
    });
    if (opts.includeBlank) {
      out.push({
        id: `blank:${currentPage.id}`,
        kind: 'blank',
        sourceId: currentPage.id,
        label: `An empty page like page ${idx + 1}`,
        detail: 'its background and page settings, with no frames',
      });
    }
  }
  return out;
}

/** the kinds of text frame a layout's page has (what a pour can put on it) */
export function layoutKinds(project: BookProject, choiceId: string): Set<FrameGroup> {
  const page = pageFromLayout(project, choiceId, { newId: () => 'probe' });
  return new Set((page ? page.elements.map(groupOfFrame) : []).filter(Boolean) as FrameGroup[]);
}

/**
 * The layout to offer first for the pages a pour adds (design team QA, 30 Nov 2026: it offered "Master: C — Section
 * opener"). When body text or headings are left over: a plain body-text layout, the one that holds the most body text
 * (plainBodyCapacity; one with every kind still needed first among equals, a master page before a copy), never an
 * opener, a timeline or a chart page. When only quotes or captions are left over: one with every kind needed. Else one
 * with body frames, else one with any text frame, else the first.
 */
export function suggestedLayout(project: BookProject, choices: PageLayoutChoice[], needed: FrameGroup[]): string {
  const kinds = choices.map((c, i) => {
    const page = pageFromLayout(project, c.id, { newId: () => 'probe' });
    return {
      id: c.id,
      i,
      master: c.kind === 'master',
      k: new Set((page ? page.elements.map(groupOfFrame) : []).filter(Boolean) as FrameGroup[]),
      cap: page ? plainBodyCapacity(page) : 0,
    };
  });
  const hasAll = (x: (typeof kinds)[number]) => needed.length > 0 && needed.every((g) => x.k.has(g));
  const wantsBody = needed.length === 0 || needed.includes('body') || needed.includes('heading');
  if (wantsBody) {
    const plain = kinds
      .filter((x) => x.cap > 0)
      .sort((a, b) => b.cap - a.cap || Number(hasAll(b)) - Number(hasAll(a)) || Number(b.master) - Number(a.master) || a.i - b.i);
    if (plain.length) return plain[0].id;
  }
  const all = kinds.find(hasAll);
  const body = kinds.find((x) => x.k.has('body'));
  const any = kinds.find((x) => x.k.size > 0);
  return (all || body || any || kinds[0] || { id: '' }).id;
}

/** the page settings a copy of a page keeps: everything but its id, place, label, chapter, type and frames */
function pageSettingsOf(page: BookPage): Partial<BookPage> {
  const { id, orderIndex, label, chapterId, role, elements, ...look } = page;
  void id; void orderIndex; void label; void chapterId; void role; void elements;
  return JSON.parse(JSON.stringify(look));
}

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v));
}

/**
 * A new page made from a layout of the book (see pageLayoutChoices): its frames are copies with new ids, and its
 * settings (background, master link, size) are the layout's.
 *   - from a master page: linked to it, its frames with the words the master has (the template's own words);
 *   - a copy of a page: its frames, with the words of its text frames and its photos left out; running heads, page
 *     numbers and infographics (charts) stay as they are;
 *   - an empty page: the page's settings and no frames.
 */
export function pageFromLayout(
  project: BookProject,
  choiceId: string,
  opts: { label?: string; chapterId?: string; newId?: (prefix: string) => string } = {}
): BookPage | null {
  const newId = opts.newId || defaultId;
  const [kind, ...rest] = String(choiceId || '').split(':');
  const sourceId = rest.join(':');
  const base = { id: newId('pg'), orderIndex: 0, label: opts.label || 'New page', ...(opts.chapterId ? { chapterId: opts.chapterId } : {}) };
  if (kind === 'master') {
    const m = (project.masterPages || []).find((x) => x.id === sourceId);
    if (!m) return null;
    return {
      ...base,
      role: m.role as PageRole,
      masterPageId: m.id,
      backgroundColor: m.backgroundColor,
      elements: m.elements.map((el) => {
        const copy = clone(el);
        delete copy.contentSectionId;
        return { ...copy, id: newId('el'), masterElementId: el.id, overriddenFromMaster: false };
      }),
    };
  }
  const src = project.pages.find((p) => p.id === sourceId);
  if (!src) return null;
  const settings = pageSettingsOf(src);
  if (kind === 'blank') {
    return { ...settings, ...base, role: src.role, elements: [] } as BookPage;
  }
  if (kind !== 'page') return null;
  const groups = new Map<string, string>();
  return {
    ...settings,
    ...base,
    role: src.role,
    elements: src.elements.map((el) => {
      const copy = clone(el);
      copy.id = newId('el');
      if (copy.groupId) {
        if (!groups.has(copy.groupId)) groups.set(copy.groupId, newId('grp'));
        copy.groupId = groups.get(copy.groupId);
      }
      delete copy.contentSectionId;
      if (copy.type === 'text' && copy.textRole !== 'folio' && copy.textRole !== 'running_head') copy.text = '';
      if (copy.type === 'image' && copy.image) {
        copy.image = {
          ...copy.image,
          src: '',
          assetId: undefined,
          alt: 'Empty image frame',
          naturalWidth: undefined,
          naturalHeight: undefined,
          captionText: undefined,
          zoom: 1,
          focalX: 50,
          focalY: 50,
          originalCrop: { zoom: 1, focalX: 50, focalY: 50, fit: copy.image.fit || 'cover' },
        };
      }
      return copy;
    }),
  } as BookPage;
}

/** the book with `pages` put in after the page `afterPageId` (at the end when it is not found), page order renumbered */
export function insertPagesAfter(project: BookProject, afterPageId: string | null, pages: BookPage[]): BookProject {
  const list = [...project.pages];
  const at = afterPageId ? list.findIndex((p) => p.id === afterPageId) : -1;
  list.splice(at >= 0 ? at + 1 : list.length, 0, ...pages);
  return { ...project, pages: list.map((p, i) => ({ ...p, orderIndex: i })) };
}

/* ---------- the pour ---------- */

export interface FitResult {
  fits: boolean;
  fittingText: string;
  rest: string;
  overflowWords: number;
}
/** textEngine.fitTextToFrame: how much of `text` fits `el`, measured with the real font */
export type FitFn = (el: BookElement, text: string) => FitResult;

export interface PourOptions {
  /** the sections to place; they go in manuscript order whatever order this lists them in */
  sectionIds: string[];
  /** the page the pour starts on */
  startPageId?: string;
  /** "Replace text in frames that already have words": off, only empty frames and placeholders are filled */
  replaceExisting?: boolean;
  /** the template's own words (collectPlaceholderTexts): a frame holding them counts as empty */
  placeholders?: Set<string>;
  fit: FitFn;
  /** when the book's frames run out: add pages made from this layout (a PageLayoutChoice id); none = stop */
  addPagesFrom?: string | null;
  /** a Designer's pour marks a master page's frame as changed on this page, as typing in it does (Content editors: no) */
  markOverridden?: boolean;
  /** the most pages one pour may add */
  maxAddedPages?: number;
  newId?: (prefix: string) => string;
}

export interface PourPiece {
  pageId: string;
  pageNumber: number;
  elementId: string;
  elementName: string;
  words: number;
  isNewPage: boolean;
}

export interface PourPlacement {
  sectionId: string;
  title: string;
  kind: ContentSection['kind'];
  words: number;
  pieces: PourPiece[];
  /** a subheading set as its own paragraph in the body text */
  inBody?: boolean;
}

export interface PourLeftover {
  sectionId: string;
  title: string;
  kind: ContentSection['kind'];
  words: number;
  /** why it was not placed, in plain words */
  why: string;
}

export interface PourPlan {
  /** the book after the pour (apply it as one change) */
  project: BookProject;
  placements: PourPlacement[];
  leftovers: PourLeftover[];
  sectionsPlaced: number;
  framesUsed: number;
  /** the page numbers (in the poured book) that receive words */
  pageNumbers: number[];
  pagesAdded: number;
  /** where the added pages go: after this page number (0 = none added) */
  addedAfterPageNumber: number;
  wordsPlaced: number;
  wordsLeftOver: number;
  /** frames of a matching kind left alone because they already have words (the replace box was not ticked) */
  framesKeptWithWords: number;
  /** selected sections that were already on a page: they will be on the pages twice */
  alreadyPlaced: string[];
  /** the last of the book's own pages that gets words; '' when none */
  lastExistingPageId: string;
  /** heading and body frames the pour passed over that held a template's sample words: they are left empty, so no
      sample words print between the poured text */
  framesCleared: number;
  /** subheadings set as their own paragraph in the body text, because no free heading frame came before the next free
      body frame (see planPour) */
  subheadingsInBody: number;
  /** heading frames left empty because the heading the pour came to was too long for them (a heading goes whole into
      one frame): which page, and which heading went on to a later frame (small fixes, 4 Dec 2026: before, the gap was
      not named) */
  headingFramesPassedOver: Array<{ pageNumber: number; heading: string }>;
  /** pages that are not the book's body (a cover, the title, copyright or contents page, the back matter) the pour
      writes on: only ever the page it was told to start on */
  nonBodyPagesWritten: Array<{ pageNumber: number; label: string }>;
  summary: string;
}

interface Slot {
  /** the page's index in the book; an added page counts on from the book's last page */
  pageIdx: number;
  isNew: boolean;
  el: BookElement;
  group: FrameGroup;
  /** reading position across the whole sequence */
  pos: number;
  /** may the pour write here */
  usable: boolean;
  /** the words the pour puts here (null: untouched) */
  text: string | null;
  sectionId?: string;
  /** too small for one word: passed over */
  skipped?: boolean;
  /** passed over because this heading was too long for it */
  tooLongFor?: string;
}

interface Item {
  section: ContentSection;
  group: FrameGroup;
  text: string;
  words: number;
}

interface FlowState {
  /** the reading position of the last heading or body frame used */
  flowPos: number;
  /** the body frame the last body section ended in, still open for the next body section */
  openBody: Slot | null;
  /** the page the flow is on (quotes and captions go here or later) */
  curPage: number;
}

const FLOW: Record<FrameGroup, boolean> = { heading: true, body: true, quote: false, caption: false };

/** does the book lay its pages out in facing pairs (spreads): pages are then added two at a time */
export function addsPagesInPairs(project: Pick<BookProject, 'dimensions'>): boolean {
  return project.dimensions?.spreadMode !== 'single';
}

/** the page index new pages go after so a spread is not split: a left-hand page (odd index; the cover, index 0, stands
    alone) is followed by its facing right-hand page first, unless that is the back cover */
export function spreadEndIndex(pages: Pick<BookPage, 'role'>[], idx: number, pairs: boolean): number {
  if (!pairs || idx < 0 || idx % 2 === 0) return idx;
  return idx + 1 < pages.length && pages[idx + 1].role !== 'back_cover' ? idx + 1 : idx;
}

/* ---------- the book's body: where a pour writes, where new pages go, what they are made from ---------- */

/** pages that are never the book's body: the covers, the title, copyright and contents pages */
export const NOT_BODY_ROLES: ReadonlySet<PageRole> = new Set<PageRole>([
  'front_cover',
  'inside_front_cover',
  'title_page',
  'copyright',
  'table_of_contents',
  'back_cover',
]);
/** the pages that close a book, before its back cover */
export const BACK_MATTER_ROLES: ReadonlySet<PageRole> = new Set<PageRole>(['acknowledgements', 'closing_page']);
/** front matter a template may give another type: said by the page's label */
const NOT_BODY_LABEL = /\b(half[- ]?title|colophon|imprint|inside (front|back) cover|endpapers?)\b/i;
/** back matter a template may give another type ("Index of plates" as a gallery page): said by the page's label */
const BACK_MATTER_LABEL =
  /\b(index|colophon|credits|acknowledg\w*|bibliography|glossary|references|sources|(end)?notes|inside back cover|list of (works|plates|illustrations)|about the (authors?|artists?|photographers?))\b/i;
/** a text frame that belongs to the book's furniture, whatever its kind: never poured into, never a photo's caption */
export const FURNITURE_FRAME_NAME = /\b(barcode|isbn|publisher|imprint|credits?|copyright|colophon|page numbers?|folio|running head)\b/i;

/* an empty blank page at the end of the book: where the back cover was before the cover had its own section */
function isEndBlank(p: Pick<BookPage, 'role'> & { elements?: unknown[] }): boolean {
  return p.role === 'blank' && !(Array.isArray(p.elements) && p.elements.length > 0);
}

function isBackMatter(p: Pick<BookPage, 'role' | 'label'>): boolean {
  return BACK_MATTER_ROLES.has(p.role) || BACK_MATTER_LABEL.test(p.label || '');
}

/** where pages a flow adds go (Auto-Flow and the pour alike): before the back cover, and before the back matter
    (acknowledgements, a closing page, an index, credits, a list of works) just before it; with no back cover, before
    the empty blank pages that end the book (the back cover's place in a book with a softcover, Books batch 2) and the
    back matter before them; else at the end */
export function insertionIndex(pages: Array<Pick<BookPage, 'role'> & { label?: string }>): number {
  let at = pages.findIndex((p) => p.role === 'back_cover');
  if (at < 0) {
    at = pages.length;
    while (at > 1 && isEndBlank(pages[at - 1])) at -= 1;
  }
  while (at > 1 && isBackMatter(pages[at - 1] as Pick<BookPage, 'role' | 'label'>)) at -= 1;
  return Math.max(Math.min(1, pages.length), at);
}

/** is page `idx` part of the book's body: not a cover, title, copyright or contents page (nor one labelled as front
    matter), and before the back matter and the back cover */
export function isBodyPage(pages: Array<Pick<BookPage, 'role'> & { label?: string }>, idx: number, at = insertionIndex(pages)): boolean {
  const p = pages[idx];
  return !!p && idx < at && !NOT_BODY_ROLES.has(p.role) && !NOT_BODY_LABEL.test(p.label || '');
}

/** may a pour write in this frame: a text frame of a kind it fills, not the book's furniture */
export function isPourableFrame(el: BookElement): boolean {
  return groupOfFrame(el) !== null && !FURNITURE_FRAME_NAME.test(el.name || '');
}

/** layouts that are not plain body text: openers, dividers, one-off front matter, timelines, charts, galleries, full-bleed
    photos, quote pages, and every page that is not the body */
const NOT_PLAIN_ROLES = new Set<PageRole>([
  ...NOT_BODY_ROLES,
  ...BACK_MATTER_ROLES,
  'chapter_opener',
  'section_divider',
  'foreword',
  'introduction',
  'timeline',
  'infographic',
  'image_gallery',
  'full_bleed_image',
  'quote_page',
  'blank',
]);

/**
 * How much body text a layout holds when it is a plain body-text layout, else 0: the area (mm²) of its largest body
 * frame. Never an opener, a divider, a foreword, a timeline, a chart page, a gallery, a full-bleed photo or a quote page
 * (by its type), nor a layout with a chart on it. New pages a flow adds are made from these (design team QA, 30 Nov
 * 2026: the pour chose "Master: C — Section opener" and Auto-Flow copied chapter openers, the Foreword and the
 * Milestones timeline).
 */
export function plainBodyCapacity(layout: { role?: string; label?: string; elements: BookElement[] }): number {
  if (!layout || NOT_PLAIN_ROLES.has(layout.role as PageRole) || NOT_BODY_LABEL.test(layout.label || '')) return 0;
  if (layout.elements.some((e) => e.type === 'infographic' && !e.hidden)) return 0;
  let best = 0;
  for (const e of layout.elements) {
    if (isPourableFrame(e) && groupOfFrame(e) === 'body') best = Math.max(best, Math.max(0, e.widthMm) * Math.max(0, e.heightMm));
  }
  return Math.round(best);
}

function isRunningHead(e: BookElement): boolean {
  if (e.type === 'pageNumber' || e.textRole === 'folio') return false;
  return e.type === 'header' || e.type === 'footer' || (e.type === 'text' && e.textRole === 'running_head');
}

/**
 * The words that name a chapter, as a running head may repeat them: the book's chapters' titles, and the titles
 * (display and heading frames) of its body pages before pages[at], never a cover's, the title, copyright or contents
 * page's, nor the book's own name (normText).
 */
export function chapterNamesBefore(pages: BookPage[], at: number, bookName: string, chapters?: Array<{ title?: string }>): Set<string> {
  const out = new Set<string>();
  (chapters || []).forEach((c) => {
    if (c && wordsIn(c.title)) out.add(normText(c.title));
  });
  const end = Math.min(at, pages.length);
  for (let k = 0; k < end; k++) {
    if (!isBodyPage(pages, k, pages.length)) continue;
    for (const e of pages[k].elements) {
      if (e.type === 'text' && !e.hidden && (e.textRole === 'display' || e.textRole === 'heading') && wordsIn(e.text)) out.add(normText(e.text));
    }
  }
  out.delete(normText(bookName));
  out.delete('');
  return out;
}

/** the chapter a new page is in: the last heading on it or before it, and the words that name a chapter */
export interface PageChapter {
  title: string;
  names: Set<string>;
}

/**
 * A new page put in before pages[at], its running heads saying what the running heads of the pages before it say (the
 * chapter it is in), not what its layout's say: each matched by its master frame, else by its name, on the nearest
 * page before that has it (in the same chapter first). One with no match keeps its words. Page numbers are left alone.
 * With `chapter` (small fixes, 4 Dec 2026): a running head that names a chapter (chapter.names) says the chapter the
 * page is in, the last heading on it or before it, when that is a later one; before, a page holding chapter six said
 * chapter three, as the page before it did (QA, 30 Nov). A running head with other words (the book's name) or only a
 * number keeps them.
 */
export function withRunningHeadsBefore(pages: BookPage[], at: number, page: BookPage, chapter?: PageChapter): BookPage {
  const heads = page.elements.filter(isRunningHead);
  if (!heads.length) return page;
  const title = chapter ? String(chapter.title || '').replace(/\s+/g, ' ').trim() : '';
  const same = (a: BookElement, b: BookElement) =>
    (!!a.masterElementId && a.masterElementId === b.masterElementId) || (!!a.name && normText(a.name) === normText(b.name));
  const find = (el: BookElement, sameChapter: boolean): BookElement | null => {
    for (let k = Math.min(at, pages.length) - 1; k >= 0; k--) {
      const p = pages[k];
      if (sameChapter && (p.chapterId || '') !== (page.chapterId || '')) continue;
      const hit = p.elements.find((e) => isRunningHead(e) && same(el, e));
      if (hit) return hit;
    }
    return null;
  };
  let changed = false;
  const elements = page.elements.map((el) => {
    if (!isRunningHead(el)) return el;
    const src = find(el, !!page.chapterId) || find(el, false);
    let text = src ? src.text : el.text;
    /* a number alone ("2", "IV": a section's numeral) is never swapped for a chapter's title */
    if (title && chapter!.names.has(normText(text)) && normText(text) !== normText(title) && !/^[0-9ivxlcdm.\s]+$/i.test(normText(text))) text = title;
    if (text === el.text) return el;
    changed = true;
    return { ...el, text };
  });
  return changed ? { ...page, elements } : page;
}

/** pages labelled "Page N" by the editor keep saying their own number after pages are put in before them */
export function renumberPageLabels(before: BookProject, after: BookProject, newIds: Set<string>): BookProject {
  const was = new Map(before.pages.map((p, i) => [p.id, i]));
  let changed = false;
  const pages = after.pages.map((p, i) => {
    if (newIds.has(p.id)) {
      const label = `Page ${i + 1}`;
      if (p.label === label) return p;
      changed = true;
      return { ...p, label };
    }
    const old = was.get(p.id);
    const m = /^Page (\d+)(.*)$/.exec(p.label || '');
    if (old === undefined || old === i || !m || Number(m[1]) !== old + 1) return p;
    changed = true;
    return { ...p, label: `Page ${i + 1}${m[2]}` };
  });
  return changed ? { ...after, pages } : after;
}

/**
 * Plans pouring manuscript sections into the book's text frames, without changing any frame's place, size or style.
 *
 * Order: frames are read in page order from the start page, and on a page top to bottom, then left to right. Only the
 * book's body is poured into (isBodyPage): the start page, then the body pages after it; covers, the title, copyright
 * and contents pages, the back matter and the back cover are passed by (design team QA, 30 Nov 2026), and so are
 * running heads, page numbers and barcode, publisher and credit frames (isPourableFrame). A start page that is not the
 * body is written only because the pour was told to start there, and the plan says so (nonBodyPagesWritten).
 * Kinds: a heading goes to a heading, title or subheading frame; body text and interviews to body frames; a quote to a
 * quote frame; a caption to a caption frame.
 * Headings and body text keep strict reading order (a section never goes into a frame read before the previous one);
 * consecutive body sections share a frame, a paragraph break between them, as far as it fits. Quotes and captions go
 * into the first free frame of their kind on the page the text has reached, or the next page that has one.
 * Subheadings (design team feedback, 30 Nov 2026): a subheading goes into the next free heading frame only when no free
 * body frame comes before it; otherwise it is set as its own paragraph in the body text where it falls, so a page's
 * body frames are never left half empty while it waits for the next page's heading frame. A chapter heading (kind
 * "heading") always starts at the next free heading frame.
 * Heading and body frames the pour passes over that still hold a template's sample words are emptied, so no sample
 * words print between the poured text.
 * Each frame is filled only as far as `fit` says fits; the rest goes on into the next frame of its kind.
 * Frames that already have words are left alone unless `replaceExisting`; empty frames and template words count as free.
 * When the frames run out, either pages from the chosen layout are added after the last page that has received words
 * (after its facing page when it is a left-hand page, so a spread is not split; never after the back matter or the back
 * cover: insertionIndex) and the text reads on there, or the pour stops. Their running heads say the chapter they are
 * in (withRunningHeadsBefore). Pages are added two at a time in a book of facing pages, so every later page stays on its side; a page the
 * pour added is labelled "Page N", and pages already labelled with their number are renumbered. A section is placed whole or not at all; when heading or body text
 * cannot be placed, everything after it is kept back too, so nothing is placed out of order; what was not placed is
 * listed with its words and why. A manuscript section's own text is never changed.
 */
export function planPour(project: BookProject, options: PourOptions): PourPlan {
  const fit = options.fit;
  const newId = options.newId || defaultId;
  const maxAdded = Math.max(0, options.maxAddedPages ?? 200);
  const replace = !!options.replaceExisting;
  const pages = project.pages;
  const startIdx = Math.max(0, pages.findIndex((p) => p.id === options.startPageId));

  const wanted = new Set(options.sectionIds);
  const where = sectionPlacement(project);
  const items: Item[] = manuscriptOrder(project.contentSections)
    .filter((s) => wanted.has(s.id))
    .map((s) => {
      const text = String(s.body || '').trim();
      return { section: s, group: groupOfSection(s.kind), text, words: wordsIn(text) };
    })
    .filter((it) => it.words > 0);
  const alreadyPlaced = items.filter((it) => where[it.section.id]?.placed).map((it) => it.section.id);
  const groupsWanted = new Set(items.map((it) => it.group));

  /* the existing frames, in reading order from the start page: the start page, then the body pages after it (never a
     cover, title, copyright or contents page, nor the back matter and back cover: design team QA, 30 Nov 2026), and
     never a running head, page number, barcode, publisher or credit frame */
  const at = insertionIndex(pages);
  const startIsBody = isBodyPage(pages, startIdx, at);
  let framesKeptWithWords = 0;
  const seq: Slot[] = [];
  for (let i = startIdx; i < pages.length; i++) {
    if (i !== startIdx && !isBodyPage(pages, i, at)) continue;
    for (const el of readingOrder(pages[i].elements.filter(isPourableFrame))) {
      const group = groupOfFrame(el)!;
      const usable = replace || (!isBookLabel(el, pages[i]) && isPlaceholderText(el.text, options.placeholders, el));
      if (!usable && groupsWanted.has(group)) framesKeptWithWords += 1;
      seq.push({ pageIdx: i, isNew: false, el, group, pos: seq.length, usable, text: null });
    }
  }
  const existingCount = seq.length;
  const kindsInBook = new Set(seq.map((s) => s.group));

  /* pages from the chosen layout, made one at a time as the words need them. They go in after the last page that has
     received words when the first one is made; from then on, the book's pages after that one are not used, so the
     text reads on into the new pages without a jump */
  const layoutId = options.addPagesFrom || null;
  const probe = layoutId ? pageFromLayout(project, layoutId, { newId: () => 'probe' }) : null;
  const pairs = addsPagesInPairs(project);
  const step = pairs ? 2 : 1;
  const layoutKinds = new Set((probe ? probe.elements.map(groupOfFrame) : []).filter(Boolean) as FrameGroup[]);
  const newPages: BookPage[] = [];
  let insertAfterIdx: number | null = null;
  let limitHit = false;
  const lastUsedIdx = () => {
    let m = -1;
    for (let k = 0; k < existingCount; k++) if (seq[k].text !== null && seq[k].pageIdx > m) m = seq[k].pageIdx;
    return m;
  };
  const grow = (): Slot[] | null => {
    if (!probe) return null;
    if (newPages.length + step > maxAdded) {
      limitHit = true;
      return null;
    }
    if (insertAfterIdx === null) {
      /* after the last page that has received words (and its facing page), never past the body: before the back matter
         and the back cover (Auto-Flow's insertionIndex), or, for a pour started there, before the back cover */
      const m = lastUsedIdx();
      const back = pages.findIndex((p) => p.role === 'back_cover');
      const limit = startIdx < at ? at - 1 : (back >= 0 ? back : pages.length) - 1;
      insertAfterIdx = Math.max(0, Math.min(spreadEndIndex(pages, m >= 0 ? m : startIdx, pairs), limit));
    }
    const made: BookPage[] = [];
    for (let k = 0; k < step; k++) {
      const page = pageFromLayout(project, layoutId!, { chapterId: pages[insertAfterIdx]?.chapterId, newId });
      if (!page) return null;
      made.push(page);
    }
    const added: Slot[] = [];
    for (const page of made) {
      newPages.push(page);
      const pageIdx = pages.length + newPages.length - 1;
      for (const el of readingOrder(page.elements.filter(isPourableFrame))) {
        added.push({ pageIdx, isNew: true, el, group: groupOfFrame(el)!, pos: seq.length + added.length, usable: true, text: null });
      }
    }
    seq.push(...added);
    return added;
  };
  const ungrow = (added: Slot[]) => {
    seq.splice(seq.length - added.length, added.length);
    newPages.splice(newPages.length - step, step);
    if (!newPages.length) insertAfterIdx = null;
  };
  /* may the pour write in this frame now */
  const open = (x: Slot) => x.usable && x.text === null && !x.skipped && (x.isNew || insertAfterIdx === null || x.pageIdx <= insertAfterIdx);

  /* one section into the frames, whole or not at all */
  const placeItem = (item: Item, st: FlowState): { used: Slot[] } | { fail: 'none' | 'limit' | 'small' } => {
    const undo: Array<() => void> = [];
    const used: Slot[] = [];
    const flow = FLOW[item.group];
    const minPage = st.curPage;
    const canGrow = !!probe && layoutKinds.has(item.group);
    let cursor = flow ? st.flowPos : -1;
    let rest = item.text;
    let grewWithoutProgress = 0;
    let failure: 'none' | 'limit' | 'small' = 'none';

    const write = (s: Slot, text: string) => {
      const prevText = s.text;
      const prevSec = s.sectionId;
      undo.push(() => {
        s.text = prevText;
        s.sectionId = prevSec;
      });
      s.text = text;
      if (!s.sectionId) s.sectionId = item.section.id;
      used.push(s);
    };

    /* a body section goes on in the body frame the previous one ended in, as far as it fits */
    const ob = st.openBody;
    if (item.group === 'body' && ob && ob.pos === st.flowPos && ob.text) {
      const existing = ob.text;
      const combined = existing + SECTION_BREAK + rest;
      const r = fit(ob.el, combined);
      if (r.fits) {
        write(ob, combined);
        rest = '';
      } else if (wordsIn(r.fittingText) > wordsIn(existing) && startsWithWords(r.fittingText, existing)) {
        write(ob, r.fittingText.trim());
        rest = String(r.rest || '').trim();
      }
    }

    while (rest) {
      const s = seq.find((x) => x.group === item.group && open(x) && x.pos > cursor && (flow || x.pageIdx >= minPage));
      if (!s) {
        if (!canGrow) break;
        if (grewWithoutProgress >= 2) {
          failure = 'small';
          break;
        }
        const added = grow();
        if (!added) {
          failure = limitHit ? 'limit' : 'none';
          break;
        }
        undo.push(() => ungrow(added));
        grewWithoutProgress += 1;
        continue;
      }
      const r = fit(s.el, rest);
      /* a heading goes whole into one frame, never split across small ones: a frame it doesn't fit is passed over */
      const piece = r.fits ? rest : item.group === 'heading' ? '' : String(r.fittingText || '').trim();
      if (!wordsIn(piece)) {
        /* too small for one word (or for the whole heading): passed over, in reading order */
        undo.push(() => {
          s.skipped = false;
          s.tooLongFor = undefined;
        });
        s.skipped = true;
        if (item.group === 'heading' && !r.fits) s.tooLongFor = item.section.title;
        cursor = s.pos;
        continue;
      }
      write(s, piece);
      grewWithoutProgress = 0;
      cursor = s.pos;
      rest = r.fits ? '' : String(r.rest || '').trim();
    }

    if (rest) {
      for (let k = undo.length - 1; k >= 0; k--) undo[k]();
      return { fail: failure };
    }
    const last = used[used.length - 1];
    if (flow && last) {
      st.flowPos = last.pos;
      st.openBody = item.group === 'body' ? last : null;
      st.curPage = last.pageIdx;
    }
    return { used };
  };

  /* the pour, in manuscript order. When heading or body text cannot be placed, it stops there: what follows is kept
     back, so nothing is placed out of order */
  const framesOf = new Map<string, Slot[]>();
  const leftovers: PourLeftover[] = [];
  const st: FlowState = { flowPos: -1, openBody: null, curPage: startIdx };
  let flowStopped = false;
  /* a subheading waits for a heading frame only when no free body frame comes first (see above) */
  const subheadingInBody = (item: Item): boolean => {
    if (item.section.kind !== 'subheading' || !st.openBody) return false;
    for (const x of seq) {
      if (x.pos <= st.flowPos || !open(x)) continue;
      if (x.group === 'heading') return false;
      if (x.group === 'body') return true;
    }
    return true;
  };
  const inBody = new Set<string>();
  for (const item0 of items) {
    if (flowStopped) {
      leftovers.push(leftoverOf(item0, 'it comes after text that did not fit, so it was kept back to keep the order'));
      continue;
    }
    const item: Item = subheadingInBody(item0) ? { ...item0, group: 'body' } : item0;
    if (item !== item0) inBody.add(item.section.id);
    const r = placeItem(item, st);
    if ('used' in r) {
      framesOf.set(item.section.id, r.used);
      continue;
    }
    const kind = GROUP_LABEL[item.group];
    let why: string;
    if (r.fail === 'limit') why = `the pour stops at ${plural(maxAdded, 'added page')}`;
    else if (r.fail === 'small') why = `the ${kind} frames of the layout you chose are too small for it`;
    else if (probe && !layoutKinds.has(item.group)) why = `the free ${kind} frames ran out, and the layout you chose has no ${kind} frame`;
    else if (!kindsInBook.has(item.group)) why = `there is no ${kind} frame from the start page on`;
    else why = `the free ${kind} frames ran out`;
    leftovers.push(leftoverOf(item, why));
    if (FLOW[item.group]) flowStopped = true;
  }

  /* the poured book: only words and the section each frame carries change. A page the pour added keeps every frame of
     its layout; the text frames it did not fill are left empty, so no sample words print */
  const textFor = new Map<string, Slot>();
  seq.forEach((s) => {
    if (s.text !== null) textFor.set(s.el.id, s);
  });
  /* heading and body frames of the book's own pages that the flow passed over, still holding sample words: emptied */
  const cleared = new Set<string>();
  for (const s of seq) {
    if (s.isNew || s.text !== null || !FLOW[s.group] || s.pos >= st.flowPos) continue;
    if (insertAfterIdx !== null && s.pageIdx > insertAfterIdx) continue;
    if (!wordsIn(s.el.text) || isBookLabel(s.el, pages[s.pageIdx]) || !isPlaceholderText(s.el.text, options.placeholders, s.el)) continue;
    cleared.add(s.el.id);
  }
  const markOverridden = !!options.markOverridden;
  const applyTo = (el: BookElement): BookElement => {
    const s = textFor.get(el.id);
    if (!s) return cleared.has(el.id) ? { ...el, text: '' } : el;
    const next: BookElement = { ...el, text: s.text!, contentSectionId: s.sectionId };
    if (markOverridden && el.masterElementId) next.overriddenFromMaster = true;
    return next;
  };
  /* the added pages up to the last one that got words, and in a book of facing pages an even number of them */
  let keepCount = 0;
  newPages.forEach((p, i) => {
    if (p.elements.some((el) => textFor.has(el.id))) keepCount = i + 1;
  });
  if (pairs && keepCount % 2 === 1 && keepCount < newPages.length) keepCount += 1;
  const afterIdx = insertAfterIdx ?? startIdx;
  const afterPage = pages[afterIdx];
  /* the chapter each added page is in: the last chapter heading the pour put on it or before it */
  const kindOf = new Map(items.map((it) => [it.section.id, it.section.kind]));
  const chapterOfNew: string[] = [];
  let chapterNow = '';
  for (const s of seq) {
    if (s.text !== null && s.sectionId && kindOf.get(s.sectionId) === 'heading' && wordsIn(s.text)) chapterNow = s.text;
    if (s.isNew) chapterOfNew[s.pageIdx - pages.length] = chapterNow;
  }
  for (let i = 0; i < newPages.length; i++) if (chapterOfNew[i] === undefined) chapterOfNew[i] = i > 0 ? chapterOfNew[i - 1] : '';
  const chapterNames = chapterNamesBefore(pages, afterIdx + 1, project.name, project.chapters);
  items.forEach((it) => {
    if (it.section.kind === 'heading' && wordsIn(it.section.title)) chapterNames.add(normText(it.section.title));
  });
  /* their running heads say the chapter they are in (the pages before them, or a later chapter's heading on them or
     an added page before them), not their layout's */
  const keptNew = newPages.slice(0, keepCount).map((p, i) =>
    withRunningHeadsBefore(
      pages,
      afterIdx + 1,
      {
        ...p,
        elements: p.elements.map((el) => (textFor.has(el.id) ? applyTo(el) : groupOfFrame(el) ? { ...el, text: '' } : el)),
      },
      { title: chapterOfNew[i] || '', names: chapterNames }
    )
  );
  let poured: BookProject = { ...project, pages: pages.map((p) => ({ ...p, elements: p.elements.map(applyTo) })) };
  const newIds = new Set(keptNew.map((p) => p.id));
  if (keptNew.length) poured = renumberPageLabels(project, insertPagesAfter(poured, afterPage ? afterPage.id : null, keptNew), newIds);
  const numberOf = new Map<string, number>();
  poured.pages.forEach((p, i) => numberOf.set(p.id, i + 1));
  const pageOfEl = new Map<string, BookPage>();
  poured.pages.forEach((p) => p.elements.forEach((el) => pageOfEl.set(el.id, p)));

  /* placements, in manuscript order, each with the frames it went into */
  const placements: PourPlacement[] = [];
  for (const item of items) {
    const used = framesOf.get(item.section.id);
    if (!used || !used.length) continue;
    placements.push({
      sectionId: item.section.id,
      title: item.section.title,
      kind: item.section.kind,
      ...(inBody.has(item.section.id) ? { inBody: true } : {}),
      words: item.words,
      pieces: used.map((s) => {
        const pg = pageOfEl.get(s.el.id)!;
        return {
          pageId: pg.id,
          pageNumber: numberOf.get(pg.id) || 0,
          elementId: s.el.id,
          elementName: s.el.name,
          words: wordsIn(s.text),
          isNewPage: s.isNew,
        };
      }),
    });
  }

  /* each placed section marked with where it starts; a section whose frame was written over loses that mark (or takes
     another frame that still carries it) */
  const startOf = new Map(placements.map((p) => [p.sectionId, p.pieces[0]]));
  const carried = new Map<string, { pageId: string; elementId: string }>();
  poured.pages.forEach((p) =>
    p.elements.forEach((el) => {
      if (el.contentSectionId && wordsIn(el.text) > 0 && !carried.has(el.contentSectionId)) carried.set(el.contentSectionId, { pageId: p.id, elementId: el.id });
    })
  );
  poured.contentSections = project.contentSections.map((s) => {
    const start = startOf.get(s.id);
    if (start) return { ...s, assignedPageId: start.pageId, assignedElementId: start.elementId };
    if (s.assignedElementId && textFor.has(s.assignedElementId)) {
      const still = carried.get(s.id);
      return still
        ? { ...s, assignedPageId: still.pageId, assignedElementId: still.elementId }
        : { ...s, assignedPageId: undefined, assignedElementId: undefined };
    }
    return s;
  });

  const plan: PourPlan = {
    project: poured,
    placements,
    leftovers,
    sectionsPlaced: placements.length,
    framesUsed: textFor.size,
    pageNumbers: [...new Set(placements.flatMap((p) => p.pieces.map((x) => x.pageNumber)))].sort((a, b) => a - b),
    pagesAdded: keptNew.length,
    addedAfterPageNumber: keptNew.length ? afterIdx + 1 : 0,
    wordsPlaced: placements.reduce((a, p) => a + p.words, 0),
    wordsLeftOver: leftovers.reduce((a, l) => a + l.words, 0),
    framesKeptWithWords,
    alreadyPlaced,
    lastExistingPageId: (() => {
      const m = lastUsedIdx();
      return m >= 0 ? pages[m].id : '';
    })(),
    framesCleared: cleared.size,
    subheadingsInBody: placements.filter((p) => p.inBody).length,
    headingFramesPassedOver: seq
      .filter((s) => s.skipped && s.tooLongFor && (!s.isNew || s.pageIdx - pages.length < keptNew.length))
      .map((s) => ({
        pageNumber: numberOf.get(s.isNew ? newPages[s.pageIdx - pages.length].id : pages[s.pageIdx].id) || 0,
        heading: String(s.tooLongFor),
      }))
      .filter((x) => x.pageNumber > 0),
    nonBodyPagesWritten:
      !startIsBody && seq.some((s) => !s.isNew && s.pageIdx === startIdx && (s.text !== null || cleared.has(s.el.id)))
        ? [{ pageNumber: startIdx + 1, label: pages[startIdx].label || '' }]
        : [],
    summary: '',
  };
  plan.summary = pourSummary(plan);
  return plan;
}

/** do `text`'s first words read as `prefix`'s words (whitespace aside) */
function startsWithWords(text: string, prefix: string): boolean {
  const a = String(text || '').trim().split(/\s+/);
  const b = String(prefix || '').trim().split(/\s+/);
  if (b.length > a.length) return false;
  for (let i = 0; i < b.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

function leftoverOf(item: Item, why: string): PourLeftover {
  return { sectionId: item.section.id, title: item.section.title, kind: item.section.kind, words: item.words, why };
}

function plural(n: number, one: string, many?: string): string {
  return `${n.toLocaleString()} ${n === 1 ? one : many || one + 's'}`;
}

/** "12 sections into 9 frames on pages 3–8; 2 pages will be added; 0 words left over" */
export function pourSummary(
  plan: Pick<PourPlan, 'sectionsPlaced' | 'framesUsed' | 'pageNumbers' | 'pagesAdded' | 'wordsLeftOver'> & Partial<Pick<PourPlan, 'framesCleared'>>
): string {
  const nums = plan.pageNumbers;
  const where = !nums.length ? '' : nums.length === 1 ? ` on page ${nums[0]}` : ` on pages ${nums[0]}–${nums[nums.length - 1]}`;
  const parts = [
    `${plural(plan.sectionsPlaced, 'section')} into ${plural(plan.framesUsed, 'frame')}${where}`,
    plan.pagesAdded ? `${plural(plan.pagesAdded, 'page')} will be added` : 'no pages added',
    `${plural(plan.wordsLeftOver, 'word')} left over`,
  ];
  if (plan.framesCleared) parts.push(`sample words taken out of ${plural(plan.framesCleared, 'frame')} passed over`);
  return parts.join('; ');
}

/* ---------- the editorial word counts ---------- */

export type OverflowMeasure = (el: BookElement) => { isOverflowing: boolean; overflowWords: number };

export interface FrameRef {
  pageId: string;
  pageNumber: number;
  elementId: string;
  elementName: string;
  words: number;
  overflowWords?: number;
}

export interface CountRow {
  key: string;
  label: string;
  words: number;
  characters: number;
  pageIds: string[];
  pageCount: number;
}

export interface PageCountRow extends CountRow {
  pageNumber: number;
  chapterTitle: string;
  textFrames: number;
  overflowing: number;
  empty: number;
  sample: number;
}

export interface EditorialCounts {
  totalWords: number;
  totalCharacters: number;
  pages: PageCountRow[];
  spreads: CountRow[];
  chapters: CountRow[];
  overflowing: FrameRef[];
  empty: FrameRef[];
  /** frames still holding a template's sample words: they print as they are */
  sample: FrameRef[];
  /** manuscript sections on no page */
  notPlaced: Array<{ id: string; title: string; kind: ContentSection['kind']; words: number }>;
  sectionsPlaced: number;
}

function charsIn(text?: string): number {
  return text ? text.length : 0;
}

/**
 * The book's words and characters per page, per spread (the cover alone, then facing pairs) and per chapter; the text
 * frames whose words don't fit, the empty ones and those still holding sample words; and the manuscript sections on
 * no page. Hidden frames are left out (they do not print). Editorial data only: never drawn on a page or exported.
 */
export function editorialCounts(project: BookProject, measure: OverflowMeasure, placeholders?: Set<string>): EditorialCounts {
  const chapterTitle = new Map(project.chapters.map((c) => [c.id, c.title]));
  const pages: PageCountRow[] = [];
  const overflowing: FrameRef[] = [];
  const empty: FrameRef[] = [];
  const sample: FrameRef[] = [];
  let totalWords = 0;
  let totalCharacters = 0;

  project.pages.forEach((page, i) => {
    let words = 0;
    let characters = 0;
    let textFrames = 0;
    let ov = 0;
    let em = 0;
    let sa = 0;
    for (const el of readingOrder(page.elements)) {
      if (el.type !== 'text' || el.hidden) continue;
      textFrames += 1;
      const w = wordsIn(el.text);
      words += w;
      characters += charsIn(el.text);
      const ref = { pageId: page.id, pageNumber: i + 1, elementId: el.id, elementName: el.name || 'Text frame', words: w };
      if (w === 0) {
        em += 1;
        empty.push(ref);
        continue;
      }
      if (groupOfFrame(el) && !isBookLabel(el, page) && isPlaceholderText(el.text, placeholders, el)) {
        sa += 1;
        sample.push(ref);
      }
      const m = measure(el);
      if (m.isOverflowing) {
        ov += 1;
        overflowing.push({ ...ref, overflowWords: m.overflowWords });
      }
    }
    totalWords += words;
    totalCharacters += characters;
    pages.push({
      key: page.id,
      label: page.label || `Page ${i + 1}`,
      pageNumber: i + 1,
      chapterTitle: page.chapterId ? chapterTitle.get(page.chapterId) || '' : '',
      words,
      characters,
      pageIds: [page.id],
      pageCount: 1,
      textFrames,
      overflowing: ov,
      empty: em,
      sample: sa,
    });
  });

  const spreads: CountRow[] = [];
  if (pages.length) {
    spreads.push({ key: 'cover', label: 'Page 1 (cover)', words: pages[0].words, characters: pages[0].characters, pageIds: [pages[0].key], pageCount: 1 });
    for (let i = 1; i < pages.length; i += 2) {
      const a = pages[i];
      const b = pages[i + 1];
      spreads.push({
        key: a.key,
        label: b ? `Pages ${a.pageNumber}–${b.pageNumber}` : `Page ${a.pageNumber}`,
        words: a.words + (b ? b.words : 0),
        characters: a.characters + (b ? b.characters : 0),
        pageIds: b ? [a.key, b.key] : [a.key],
        pageCount: b ? 2 : 1,
      });
    }
  }

  const chapters: CountRow[] = project.chapters.map((ch) => {
    const rows = pages.filter((p) => project.pages[p.pageNumber - 1].chapterId === ch.id);
    return {
      key: ch.id,
      label: ch.title,
      words: rows.reduce((a, r) => a + r.words, 0),
      characters: rows.reduce((a, r) => a + r.characters, 0),
      pageIds: rows.map((r) => r.key),
      pageCount: rows.length,
    };
  });
  const known = new Set(project.chapters.map((c) => c.id));
  const loose = pages.filter((p) => {
    const c = project.pages[p.pageNumber - 1].chapterId;
    return !c || !known.has(c);
  });
  if (loose.length) {
    chapters.push({
      key: '__none',
      label: 'Not in a chapter',
      words: loose.reduce((a, r) => a + r.words, 0),
      characters: loose.reduce((a, r) => a + r.characters, 0),
      pageIds: loose.map((r) => r.key),
      pageCount: loose.length,
    });
  }

  const where = sectionPlacement(project);
  const ordered = manuscriptOrder(project.contentSections);
  const notPlaced = ordered
    .filter((s) => !where[s.id]?.placed)
    .map((s) => ({ id: s.id, title: s.title, kind: s.kind, words: wordsIn(s.body) }));

  return {
    totalWords,
    totalCharacters,
    pages,
    spreads,
    chapters,
    overflowing,
    empty,
    sample,
    notPlaced,
    sectionsPlaced: ordered.length - notPlaced.length,
  };
}
