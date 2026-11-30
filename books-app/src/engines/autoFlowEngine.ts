/* Auto-Flow Data (the toolbar's "Auto-Flow Data", both roles): ETB2B AI reads the person's text once and says which of
   the book's frames each part goes into (functions/lib/books-ai.js, step auto-flow-data); this file sends it the book's
   frames and applies its answer. Rebuilt after the design team's feedback (30 Nov 2026: "Data Flow is not working
   properly"):
     - photos: a photo the answer did not name is never touched; by default photos stay. "Clear the photos it names"
       empties only those frames, the photo and its library link together;
     - the manuscript: every frame Auto-Flow fills is linked to a manuscript section made from its words; the book's
       sections and chapters stay; the template's sample words never become manuscript;
     - new pages go before the back cover (and the back matter before it), two at a time in a book of facing pages, as
       copies of the book's own body pages (never the cover, title, copyright or contents pages), taken in turn; every
       text frame on them is filled or emptied, and they keep their master page links;
     - running heads, headers, footers and page numbers are never sent and never written;
     - the words placed are compared with the words given: what was not placed is reported and kept in the manuscript
       as a "not placed" section; text frames whose words don't fit are measured with the real font before Apply.
   Pure: no network, no React. The editor passes the real-font fit (textEngine.fitTextToFrame) and the template's
   sample words (pourEngine.collectPlaceholderTexts); a test passes its own. */
import type {
  BookElement,
  BookPage,
  BookProject,
  ContentSection,
  InfographicData,
  InfographicItem,
  InfographicVisualVariant,
  PageRole,
} from '../types/bookstudio';
import { getEffectivePageDimensions } from './dimensionEngine';
import { newPageLook } from './masterPageEngine';
import { frameCapacityWords } from './textEngine';
import {
  addsPagesInPairs,
  groupOfFrame,
  isBookLabel,
  isPlaceholderText,
  pageFromLayout,
  readingOrder,
  renumberPageLabels,
  wordsIn,
  type FitFn,
} from './pourEngine';

/* ---------- what ETB2B AI is sent ---------- */

export interface AutoFlowPageSchema {
  pageId: string;
  pageNumber: number;
  label: string;
  role: string;
  textFrames: Array<{
    elementId: string;
    name: string;
    textRole: string;
    approxWords: number;
    currentSnippet: string;
    /** the frame holds a template's sample words (or nothing) */
    sample?: boolean;
    /** the frame holds someone's own words */
    hasWords?: boolean;
  }>;
  imageFrames: Array<{
    elementId: string;
    name: string;
    sizeMm: string;
    hasPhoto?: boolean;
  }>;
  infographicFrames: Array<{
    elementId: string;
    name: string;
    variant: string;
    currentTitle: string;
  }>;
}

/** the most of the book's frames one Auto-Flow sends, in characters (books-ai.js keeps whole pages up to the same) */
export const SCHEMA_BUDGET = 110000;
/** about the most words one Auto-Flow places: ETB2B AI writes every word back in its answer, and an answer is about
    32,000 tokens at most (lib/llm.js books-auto-flow), frame ids and JSON included */
export const ONE_PASS_WORDS = 12000;

/** a text frame Auto-Flow may write: visible, a text frame, not a running head or page number */
export function isFlowableText(el: BookElement): boolean {
  return el.type === 'text' && !el.hidden && groupOfFrame(el) !== null;
}

/* how many words the frame holds, measured with its real font (textEngine.frameCapacityWords) */
function estimateFrameWordCapacity(el: BookElement): number {
  if (!el.textStyle) return 40;
  return Math.max(1, frameCapacityWords(el));
}

/**
 * The book's frames as ETB2B AI is sent them: per page, its text frames (not running heads, headers, footers or page
 * numbers), photo frames and charts. A text frame says how many words it holds and whether it holds sample words.
 */
export function extractLayoutSchemaForAutoFlow(project: BookProject, opts: { placeholders?: Set<string> } = {}): AutoFlowPageSchema[] {
  return project.pages.map((page, idx) => {
    const textFrames = readingOrder(page.elements.filter(isFlowableText)).map((el) => {
      const sample = isPlaceholderText(el.text, opts.placeholders, el) && !isBookLabel(el, page);
      return {
        elementId: el.id,
        name: el.name,
        textRole: el.textRole || 'body',
        approxWords: estimateFrameWordCapacity(el),
        currentSnippet: (el.text || '').slice(0, 90),
        ...(sample ? { sample: true } : wordsIn(el.text) > 0 ? { hasWords: true } : {}),
      };
    });
    const imageFrames = page.elements
      .filter((el) => !el.hidden && el.type === 'image')
      .map((el) => ({
        elementId: el.id,
        name: el.name,
        sizeMm: `${Math.round(el.widthMm)}×${Math.round(el.heightMm)}mm`,
        ...(String(el.image?.src || '').trim() ? { hasPhoto: true } : {}),
      }));
    const infographicFrames = page.elements
      .filter((el) => !el.hidden && el.type === 'infographic' && el.infographic)
      .map((el) => ({
        elementId: el.id,
        name: el.name,
        variant: el.infographic!.variant,
        currentTitle: el.infographic!.title,
      }));
    return { pageId: page.id, pageNumber: idx + 1, label: page.label, role: page.role, textFrames, imageFrames, infographicFrames };
  });
}

/** the pages that fit the budget, whole (a page is never cut in two), and how many were left out */
export function schemaWithinBudget(schema: AutoFlowPageSchema[], maxChars = SCHEMA_BUDGET): { pages: AutoFlowPageSchema[]; omitted: number } {
  const pages: AutoFlowPageSchema[] = [];
  let used = 2;
  for (const p of schema) {
    const one = JSON.stringify(p).length;
    if (used + one + 1 > maxChars) break;
    pages.push(p);
    used += one + 1;
  }
  return { pages, omitted: schema.length - pages.length };
}

/** the text one Auto-Flow sends: all of it when it is short enough, else up to ONE_PASS_WORDS, cut at the end of a
    paragraph (or a line), and the rest, which stays in the manuscript as not placed */
export function firstPass(raw: string, maxWords = ONE_PASS_WORDS): { text: string; rest: string; words: number; restWords: number } {
  const all = String(raw || '').trim();
  const total = wordsIn(all);
  if (total <= maxWords) return { text: all, rest: '', words: total, restWords: 0 };
  const re = /\S+/g;
  let m: RegExpExecArray | null;
  let n = 0;
  let limit = all.length;
  while ((m = re.exec(all))) {
    n += 1;
    if (n > maxWords) {
      limit = m.index;
      break;
    }
  }
  let cut = all.lastIndexOf('\n\n', limit);
  if (cut < limit * 0.5) cut = all.lastIndexOf('\n', limit);
  if (cut < limit * 0.5) cut = limit;
  const text = all.slice(0, cut).trim();
  const rest = all.slice(cut).trim();
  return { text, rest, words: wordsIn(text), restWords: wordsIn(rest) };
}

/* ---------- ETB2B AI's answer ---------- */

export interface AutoFlowInfographicPayload {
  variant: InfographicVisualVariant;
  title: string;
  subtitle: string;
  categoryLabel?: string;
  sourceNote?: string;
  items: Array<{
    label: string;
    value: number;
    secondaryValue?: number;
    unit?: string;
    yearOrStep?: string;
    description?: string;
  }>;
}

export interface AutoFlowPlan {
  documentTitle: string;
  documentSubtitle?: string;
  summary: string;
  textUpdates: Array<{ pageId: string; elementId: string; text: string }>;
  imageUpdates: Array<{
    pageId: string;
    elementId: string;
    placeholderTitle: string;
    suggestedPhotoBrief: string;
    /** the photo's caption, word for word from the content (never written by ETB2B AI) */
    caption?: string;
  }>;
  infographicUpdates: Array<AutoFlowInfographicPayload & { pageId: string; elementId: string }>;
  additionalPages: Array<{
    label: string;
    kicker?: string;
    heading: string;
    body: string;
    quote?: string;
    imagePlaceholderTitle?: string;
    imagePlaceholderBrief?: string;
    isInfographicPage?: boolean;
    infographic?: AutoFlowInfographicPayload;
  }>;
}

export interface ApplyAutoFlowOptions {
  /** 'keep_photos' (the default): no photo is touched; an empty photo frame the answer named gets its photo brief.
      'placeholders': the photos the answer named are taken out (photo and library link together) and the frame shows
      the brief; photos it did not name stay */
  imageMode: 'placeholders' | 'keep_photos';
  updateDocumentTitle: boolean;
  /** a Content editor's flow: frames keep their names (a frame's name is part of the design) */
  keepFrameNames?: boolean;
  /** the words sent to ETB2B AI: compared with the words placed */
  sourceText?: string;
  /** words given but not sent in this pass (more than one pass places): kept in the manuscript as not placed */
  unsentText?: string;
  /** the template's sample words (pourEngine.collectPlaceholderTexts) */
  placeholders?: Set<string>;
  /** the real-font fit (textEngine.fitTextToFrame): body text is split across a new page's body frames by it, and every
      changed text frame is measured with it */
  fit?: FitFn;
  newId?: (prefix: string) => string;
}

export interface AutoFlowOverflow {
  pageId: string;
  pageNumber: number;
  elementId: string;
  elementName: string;
  overflowWords: number;
}

export interface AutoFlowResult {
  /** the book after the flow (apply it as one change) */
  project: BookProject;
  framesFilled: number;
  /** text frames on the pages Auto-Flow wrote on that held a template's sample words and were not filled: emptied */
  framesCleared: number;
  photosCleared: number;
  /** empty photo frames that were given the photo brief */
  photoBriefs: number;
  chartsFilled: number;
  captionsPlaced: number;
  /** captions the content gave for a photo with no caption frame beside it */
  captionsNotPlaced: number;
  pagesAdded: number;
  /** of the pages added, how many hold nothing (the second of a pair) */
  emptyPagesAdded: number;
  /** the page number the added pages start at (0: none) */
  firstAddedPageNumber: number;
  /** photo frames on the added pages, waiting for photos */
  photoFramesToFill: number;
  overflows: AutoFlowOverflow[];
  wordsGiven: number;
  wordsPlaced: number;
  /** the words given that are on no page: kept in the manuscript as a "not placed" section */
  wordsNotPlaced: number;
  notPlacedText: string;
  /** single words changed or left out here and there (punctuation, a word joined), not counted as not placed */
  smallDifferences: number;
  sectionsAdded: number;
  /** updates for running heads, headers, footers or page numbers, set aside */
  furnitureSkipped: number;
  summary: string;
}

/* ---------- small helpers ---------- */

let idSeq = 0;
function makeId(prefix: string): string {
  idSeq = (idSeq + 1) % 1e6;
  return `${prefix}_af_${Date.now().toString(36)}_${idSeq.toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}
function plural(n: number, one: string, many?: string): string {
  return `${n.toLocaleString('en-IN')} ${n === 1 ? one : many || `${one}s`}`;
}
function clip(t: string, n: number): string {
  const s = String(t || '').replace(/\s+/g, ' ').trim();
  return s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s;
}
/** two pieces of one text: a paragraph break after a finished sentence, else a space (a paragraph split across frames) */
function joinPieces(a: string, b: string): string {
  if (!a) return b;
  if (!b) return a;
  return /[.!?:;"”’)\]]\s*$/.test(a) ? `${a}\n\n${b}` : `${a} ${b}`;
}
const NOT_A_BODY_PAGE = new Set<PageRole>(['front_cover', 'inside_front_cover', 'title_page', 'copyright', 'table_of_contents', 'back_cover']);
const BACK_MATTER = new Set<PageRole>(['acknowledgements', 'closing_page']);

/** where pages Auto-Flow adds go: before the back cover, and before the back matter (acknowledgements, a closing page)
    just before it; with no back cover, before the back matter at the end; else at the end */
export function insertionIndex(pages: Pick<BookPage, 'role'>[]): number {
  let at = pages.findIndex((p) => p.role === 'back_cover');
  if (at < 0) at = pages.length;
  while (at > 1 && BACK_MATTER.has(pages[at - 1].role)) at -= 1;
  return Math.max(Math.min(1, pages.length), at);
}

/** the book's pages a new text page may copy: body pages with a body-text frame (never the covers, title, copyright or
    contents pages, nor the back matter), those without a chart first */
export function bodyPagePrototypes(project: BookProject): BookPage[] {
  const ok = project.pages.filter(
    (p) =>
      !NOT_A_BODY_PAGE.has(p.role) &&
      !BACK_MATTER.has(p.role) &&
      p.role !== 'infographic' &&
      p.elements.some((e) => isFlowableText(e) && groupOfFrame(e) === 'body')
  );
  const noChart = ok.filter((p) => !p.elements.some((e) => e.type === 'infographic'));
  return noChart.length ? noChart : ok;
}

function chartPagePrototype(project: BookProject): BookPage | undefined {
  return project.pages.find((p) => !NOT_A_BODY_PAGE.has(p.role) && p.elements.some((e) => e.type === 'infographic' && !e.hidden));
}

function buildStyledInfographicData(payload: AutoFlowInfographicPayload, project: BookProject, existing?: InfographicData): InfographicData {
  const ds = project.designSystem;
  const items: InfographicItem[] = (payload.items || []).map((it, idx) => ({
    id: `af_item_${idx + 1}`,
    label: String(it.label || `Item ${idx + 1}`),
    value: Number(it.value) || 0,
    secondaryValue: it.secondaryValue !== undefined ? Number(it.secondaryValue) : undefined,
    unit: it.unit || '',
    yearOrStep: it.yearOrStep || undefined,
    description: it.description || undefined,
  }));
  const fresh = items.length > 0;
  return {
    templateId: existing?.templateId || `af_inf_${Date.now()}`,
    variant: payload.variant || existing?.variant || 'horizontal_bars',
    title: payload.title || existing?.title || '',
    subtitle: payload.subtitle || (fresh ? '' : existing?.subtitle || ''),
    categoryLabel: payload.categoryLabel || existing?.categoryLabel || '',
    /* new figures never keep a template's "Sample figures" note, nor get an invented one */
    sourceNote: payload.sourceNote || (fresh ? '' : existing?.sourceNote || ''),
    fontFamily: existing?.fontFamily || ds.typography.captionFont,
    backgroundColor: existing?.backgroundColor || ds.colors.surface,
    textColor: existing?.textColor || ds.colors.ink,
    accentColor: existing?.accentColor || ds.colors.primaryAccent,
    secondaryColor: existing?.secondaryColor || ds.colors.secondaryAccent,
    items: fresh ? items : existing?.items || [],
    showLegend: existing?.showLegend ?? true,
    showValues: existing?.showValues ?? true,
  };
}

/** a photo frame emptied: the photo and its library link go together, with its crop and its caption */
function clearedPhoto(el: BookElement, brief: string): BookElement['image'] {
  const img = el.image!;
  return {
    ...img,
    src: '',
    assetId: undefined,
    naturalWidth: undefined,
    naturalHeight: undefined,
    captionText: undefined,
    alt: brief || 'Empty image frame',
    zoom: 1,
    focalX: 50,
    focalY: 50,
    originalCrop: { zoom: 1, focalX: 50, focalY: 50, fit: img.fit || 'cover' },
  };
}

/** the caption frame beside a photo frame on its page: the nearest caption frame within 25 mm that touches the photo's
    column or row */
function captionFrameNear(page: BookPage, photo: BookElement, taken: Set<string>): BookElement | null {
  let best: BookElement | null = null;
  let bestGap = Infinity;
  for (const el of page.elements) {
    if (!isFlowableText(el) || groupOfFrame(el) !== 'caption' || taken.has(el.id)) continue;
    const overlapX = Math.min(el.xMm + el.widthMm, photo.xMm + photo.widthMm) - Math.max(el.xMm, photo.xMm);
    const overlapY = Math.min(el.yMm + el.heightMm, photo.yMm + photo.heightMm) - Math.max(el.yMm, photo.yMm);
    const gapY = Math.max(el.yMm - (photo.yMm + photo.heightMm), photo.yMm - (el.yMm + el.heightMm), 0);
    const gapX = Math.max(el.xMm - (photo.xMm + photo.widthMm), photo.xMm - (el.xMm + el.widthMm), 0);
    const gap = overlapX > 0 ? gapY : overlapY > 0 ? gapX : Infinity;
    if (gap <= 25 && gap < bestGap) {
      best = el;
      bestGap = gap;
    }
  }
  return best;
}

/* ---------- the words given and the words placed ---------- */

const WORD = /[\p{L}\p{N}]+/gu;
function tokens(text: string): Array<{ w: string; s: number; e: number }> {
  const out: Array<{ w: string; s: number; e: number }> = [];
  const t = String(text || '');
  WORD.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = WORD.exec(t))) out.push({ w: m[0].toLowerCase(), s: m.index, e: m.index + m[0].length });
  return out;
}

/**
 * Which of the words given are on no page. Each line of the text is checked against the words placed, by pairs of
 * neighbouring words (so a common word placed elsewhere does not count): a line with fewer than half its words placed
 * is not placed as a whole; in a line that is placed, a run of 4 or more words not placed is not placed. Words missing
 * one or two at a time (punctuation, a joined word, a label such as "TITLE:") are small differences.
 */
export function compareWords(source: string, placed: string[]): { notPlacedText: string; wordsNotPlaced: number; smallDifferences: number } {
  const pairs = new Set<string>();
  const singles = new Map<string, number>();
  for (const text of placed) {
    const t = tokens(text);
    t.forEach((x, i) => {
      singles.set(x.w, (singles.get(x.w) || 0) + 1);
      if (i > 0) pairs.add(`${t[i - 1].w} ${x.w}`);
    });
  }
  const missing: string[] = [];
  let wordsNotPlaced = 0;
  let smallDifferences = 0;
  for (const line of String(source || '').split(/\n+/)) {
    const t = tokens(line);
    if (!t.length) continue;
    if (t.length === 1) {
      const n = singles.get(t[0].w) || 0;
      if (n > 0) singles.set(t[0].w, n - 1);
      else smallDifferences += 1;
      continue;
    }
    const covered = t.map(() => false);
    for (let i = 1; i < t.length; i++) {
      if (pairs.has(`${t[i - 1].w} ${t[i].w}`)) covered[i - 1] = covered[i] = true;
    }
    const n = covered.filter(Boolean).length;
    if (n < t.length / 2) {
      missing.push(line.trim());
      wordsNotPlaced += wordsIn(line);
      continue;
    }
    for (let i = 0; i < t.length; ) {
      if (covered[i]) {
        i += 1;
        continue;
      }
      let j = i;
      while (j + 1 < t.length && !covered[j + 1]) j += 1;
      const run = j - i + 1;
      if (run >= 4) {
        const text = line.slice(t[i].s, t[j].e);
        missing.push(text);
        wordsNotPlaced += wordsIn(text);
      } else smallDifferences += run;
      i = j + 1;
    }
  }
  return { notPlacedText: missing.join('\n\n'), wordsNotPlaced, smallDifferences };
}

function chartWords(g: InfographicData | AutoFlowInfographicPayload | undefined): string[] {
  if (!g) return [];
  return [
    g.title,
    g.subtitle,
    g.categoryLabel || '',
    g.sourceNote || '',
    ...(g.items || []).map((it) => `${it.label} ${it.value}${it.unit || ''} ${it.secondaryValue ?? ''} ${it.yearOrStep || ''} ${it.description || ''}`),
  ].filter(Boolean);
}

/* ---------- a new page from the answer ---------- */

interface NewPageOut {
  page: BookPage;
  /** frames written on it */
  written: Set<string>;
  /** chart frames filled on it */
  charts: string[];
  briefs: number;
}

/** a new page made from a copy of one of the book's pages (pourEngine.pageFromLayout: new ids, words and photos left
    out, master page links kept), filled from one entry of the answer */
function newPageFrom(
  project: BookProject,
  prototype: BookPage,
  spec: AutoFlowPlan['additionalPages'][number] | null,
  opts: { chapterId?: string; label: string; fit?: FitFn; keepFrameNames?: boolean; newId: (p: string) => string }
): NewPageOut {
  const page = pageFromLayout(project, `page:${prototype.id}`, { label: opts.label, chapterId: opts.chapterId, newId: opts.newId })!;
  const written = new Set<string>();
  const charts: string[] = [];
  let briefs = 0;
  if (!spec) return { page, written, charts, briefs };
  const texts = new Map<string, string>();
  const frames = readingOrder(page.elements.filter(isFlowableText));
  const main =
    frames.find((f) => f.textRole === 'heading') || frames.find((f) => f.textRole === 'display') || frames.find((f) => groupOfFrame(f) === 'heading');
  const kicker = frames.find((f) => f !== main && f.textRole === 'subheading');
  const heading = spec.heading || (spec.isInfographicPage ? spec.infographic?.title || '' : '');
  if (main && heading) texts.set(main.id, heading);
  if (kicker && spec.kicker) texts.set(kicker.id, spec.kicker);
  let body = String(spec.body || '').trim();
  /* a layout with no heading frame: the heading opens the body text as its own paragraph (never dropped) */
  if (heading && !main) body = body ? `${heading}\n\n${body}` : heading;
  const quote = frames.find((f) => groupOfFrame(f) === 'quote');
  if (spec.quote) {
    if (quote) texts.set(quote.id, spec.quote);
    else body = body ? `${body}\n\n${spec.quote}` : spec.quote;
  }
  const bodies = frames.filter((f) => groupOfFrame(f) === 'body');
  let rest = body;
  bodies.forEach((f, i) => {
    if (!rest) return;
    if (i === bodies.length - 1 || !opts.fit) {
      texts.set(f.id, rest);
      rest = '';
      return;
    }
    const r = opts.fit(f, rest);
    const piece = r.fits ? rest : String(r.fittingText || '').trim();
    if (!piece) return;
    texts.set(f.id, piece);
    rest = r.fits ? '' : String(r.rest || '').trim();
  });
  const elements = page.elements.map((el) => {
    if (texts.has(el.id)) {
      written.add(el.id);
      return { ...el, text: texts.get(el.id)! };
    }
    if (el.type === 'infographic' && el.infographic && spec.infographic && !charts.length) {
      charts.push(el.id);
      return {
        ...el,
        name: opts.keepFrameNames ? el.name : spec.infographic.title || el.name,
        infographic: buildStyledInfographicData(spec.infographic, project, el.infographic),
      };
    }
    if (el.type === 'image' && el.image && !briefs && (spec.imagePlaceholderBrief || spec.imagePlaceholderTitle)) {
      briefs += 1;
      return {
        ...el,
        name: opts.keepFrameNames ? el.name : spec.imagePlaceholderTitle || el.name,
        image: { ...el.image, alt: spec.imagePlaceholderBrief || spec.imagePlaceholderTitle || el.image.alt },
      };
    }
    return el;
  });
  /* body text and no body frame on the layout: a Designer's flow adds one inside the margins (a Content editor's is
     stopped by the design check, which says why) */
  if (rest || (body && !bodies.length)) {
    const ds = project.designSystem;
    const pDim = getEffectivePageDimensions(page, project.dimensions);
    const id = opts.newId('el');
    written.add(id);
    elements.push({
      id,
      name: 'Editorial Copy',
      type: 'text',
      xMm: pDim.margins.inner,
      yMm: pDim.margins.top + 32,
      widthMm: Math.max(60, pDim.widthMm - pDim.margins.inner - pDim.margins.outer),
      heightMm: Math.max(60, pDim.heightMm - pDim.margins.top - pDim.margins.bottom - 44),
      rotation: 0,
      opacity: 1,
      locked: false,
      hidden: false,
      zIndex: elements.length + 2,
      textRole: 'body',
      text: bodies.length ? rest : body,
      textStyle: {
        fontFamily: ds.typography.bodyFont,
        fontSizePt: ds.typography.scale.bodyPt,
        fontWeight: 400,
        color: ds.colors.ink,
        lineHeight: 1.55,
        letterSpacingEm: 0,
        textAlign: 'left',
        verticalAlign: 'top',
        paragraphSpacingMm: ds.spacing.paragraphGapMm,
        columns: Math.min(2, pDim.columns),
        columnGapMm: pDim.columnGapMm,
        insetMm: 0,
      },
    });
  }
  return { page: { ...page, elements }, written, charts, briefs };
}

/** a Designer's page when the book has no page to copy: a heading, a photo frame and body text inside the margins */
function plainNewPage(project: BookProject, spec: AutoFlowPlan['additionalPages'][number], newId: (p: string) => string, label: string, chapterId?: string): NewPageOut {
  const ds = project.designSystem;
  const dim = project.dimensions;
  const m = dim.margins;
  const W = dim.widthMm;
  const H = dim.heightMm;
  const contentW = Math.max(60, W - m.inner - m.outer);
  const base = { rotation: 0, opacity: 1, locked: false, hidden: false };
  const style = (font: string, size: number, weight: number, lh: number) => ({
    fontFamily: font,
    fontSizePt: size,
    fontWeight: weight,
    color: ds.colors.ink,
    lineHeight: lh,
    letterSpacingEm: 0,
    textAlign: 'left' as const,
    verticalAlign: 'top' as const,
    paragraphSpacingMm: ds.spacing.paragraphGapMm,
    columns: 1,
    columnGapMm: dim.columnGapMm,
    insetMm: 0,
  });
  const ids = { h: newId('el'), i: newId('el'), b: newId('el') };
  const page: BookPage = {
    id: newId('pg'),
    orderIndex: 0,
    label,
    role: spec.isInfographicPage ? 'infographic' : 'editorial_text',
    ...(chapterId ? { chapterId } : {}),
    ...newPageLook(project),
    elements: [
      { ...base, id: ids.h, name: 'Section Heading', type: 'text', xMm: m.inner, yMm: m.top + 6, widthMm: contentW, heightMm: 22, zIndex: 2, textRole: 'heading', text: spec.heading || spec.infographic?.title || '', textStyle: style(ds.typography.headingFont, ds.typography.scale.headingPt, 500, 1.15) },
      spec.isInfographicPage && spec.infographic
        ? { ...base, id: ids.i, name: spec.infographic.title || 'Chart', type: 'infographic', xMm: m.inner, yMm: m.top + 32, widthMm: contentW, heightMm: Math.min(138, H - m.top - m.bottom - 60), zIndex: 1, infographic: buildStyledInfographicData(spec.infographic, project) }
        : { ...base, id: ids.i, name: spec.imagePlaceholderTitle || 'Photo', type: 'image', xMm: m.inner, yMm: m.top + 32, widthMm: contentW, heightMm: Math.round((H - m.top - m.bottom) * 0.36), zIndex: 1,
            image: { src: '', alt: spec.imagePlaceholderBrief || spec.imagePlaceholderTitle || 'Empty image frame', fit: 'cover', zoom: 1, focalX: 50, focalY: 50, originalCrop: { zoom: 1, focalX: 50, focalY: 50, fit: 'cover' } } },
      { ...base, id: ids.b, name: 'Editorial Body', type: 'text', xMm: m.inner, yMm: m.top + 38 + Math.round((H - m.top - m.bottom) * 0.36), widthMm: contentW, heightMm: Math.max(54, Math.round((H - m.top - m.bottom) * 0.44)), zIndex: 3, textRole: 'body', text: [spec.body, spec.quote].filter(Boolean).join('\n\n'), textStyle: style(ds.typography.bodyFont, ds.typography.scale.bodyPt, 400, 1.55) },
    ],
  };
  const written = new Set([ids.h, ids.b].filter((id) => !!page.elements.find((e) => e.id === id && wordsIn(e.text) > 0)));
  return { page, written, charts: spec.isInfographicPage && spec.infographic ? [ids.i] : [], briefs: spec.isInfographicPage ? 0 : 1 };
}

/* ---------- the flow ---------- */

/**
 * The book after ETB2B AI's answer, and what it did, for the preview. Nothing is changed in the book handed in.
 */
export function planAutoFlow(project: BookProject, plan: AutoFlowPlan, options: ApplyAutoFlowOptions): AutoFlowResult {
  const newId = options.newId || makeId;
  const ph = options.placeholders;
  const pairs = addsPagesInPairs(project);
  const imageMode = options.imageMode || 'keep_photos';

  const byKey = new Map<string, { page: BookPage; el: BookElement }>();
  project.pages.forEach((page) => page.elements.forEach((el) => byKey.set(`${page.id}::${el.id}`, { page, el })));

  /* 1 the words for the book's own frames (two updates for one frame: both, in order) */
  const textFor = new Map<string, string>();
  let furnitureSkipped = 0;
  for (const u of plan.textUpdates || []) {
    const hit = byKey.get(`${u.pageId}::${u.elementId}`);
    if (!hit) continue;
    if (!isFlowableText(hit.el)) {
      furnitureSkipped += 1;
      continue;
    }
    const t = String(u.text || '').trim();
    if (!t) continue;
    const prev = textFor.get(hit.el.id);
    textFor.set(hit.el.id, prev ? `${prev}\n\n${t}` : t);
  }

  /* 2 photos the answer named, and their captions into the caption frame beside them */
  const imageFor = new Map<string, AutoFlowPlan['imageUpdates'][number]>();
  let captionsPlaced = 0;
  let captionsNotPlaced = 0;
  const captionTaken = new Set<string>(textFor.keys());
  for (const u of plan.imageUpdates || []) {
    const hit = byKey.get(`${u.pageId}::${u.elementId}`);
    if (!hit || hit.el.type !== 'image' || !hit.el.image) continue;
    imageFor.set(hit.el.id, u);
    const caption = String(u.caption || '').trim();
    if (!caption) continue;
    const frame = captionFrameNear(hit.page, hit.el, captionTaken);
    if (frame && (isPlaceholderText(frame.text, ph, frame) || !wordsIn(frame.text))) {
      textFor.set(frame.id, caption);
      captionTaken.add(frame.id);
      captionsPlaced += 1;
    } else captionsNotPlaced += 1;
  }
  const chartFor = new Map<string, AutoFlowInfographicPayload>();
  for (const u of plan.infographicUpdates || []) {
    const hit = byKey.get(`${u.pageId}::${u.elementId}`);
    if (hit && hit.el.type === 'infographic') chartFor.set(hit.el.id, u);
  }

  /* 3 the book's own pages */
  const touched = new Set<string>();
  project.pages.forEach((p) => {
    if (p.elements.some((el) => textFor.has(el.id))) touched.add(p.id);
  });
  const written = new Set<string>();
  const chartIds = new Set<string>();
  let framesCleared = 0;
  let photosCleared = 0;
  let photoBriefs = 0;
  let chartsFilled = 0;
  const pages: BookPage[] = project.pages.map((page) => {
    let changed = false;
    const elements = page.elements.map((el) => {
      if (textFor.has(el.id)) {
        changed = true;
        written.add(el.id);
        return { ...el, text: textFor.get(el.id)! };
      }
      if (touched.has(page.id) && isFlowableText(el) && wordsIn(el.text) > 0 && !isBookLabel(el, page) && isPlaceholderText(el.text, ph, el)) {
        changed = true;
        framesCleared += 1;
        const next = { ...el, text: '' };
        delete next.contentSectionId;
        return next;
      }
      const img = imageFor.get(el.id);
      if (img && el.type === 'image' && el.image) {
        const brief = img.suggestedPhotoBrief || img.placeholderTitle || '';
        const name = options.keepFrameNames ? el.name : img.placeholderTitle || el.name;
        const hasPhoto = !!String(el.image.src || '').trim();
        if (imageMode === 'placeholders' && hasPhoto) {
          changed = true;
          photosCleared += 1;
          return { ...el, name, image: clearedPhoto(el, brief) };
        }
        if (!hasPhoto && brief) {
          changed = true;
          photoBriefs += 1;
          return { ...el, name, image: { ...el.image, alt: brief } };
        }
        return el;
      }
      const chart = chartFor.get(el.id);
      if (chart && el.type === 'infographic') {
        changed = true;
        chartsFilled += 1;
        chartIds.add(el.id);
        return { ...el, name: options.keepFrameNames ? el.name : chart.title || el.name, infographic: buildStyledInfographicData(chart, project, el.infographic) };
      }
      return el;
    });
    return changed ? { ...page, elements } : page;
  });

  /* 4 new pages: copies of the book's body pages, in turn, before the back cover, in pairs */
  const specs = (plan.additionalPages || []).filter((s) => s && (wordsIn(s.heading) || wordsIn(s.body) || wordsIn(s.quote) || s.infographic));
  const at = insertionIndex(project.pages);
  const chapterId = at > 0 ? project.pages[at - 1]?.chapterId : undefined;
  const protos = bodyPagePrototypes(project);
  const chartProto = chartPagePrototype(project);
  const added: NewPageOut[] = [];
  let protoTurn = 0;
  /* the book's body pages in turn, for variety; a page whose layout has a heading frame when the entry has a heading */
  const nextProto = (wantsHeading: boolean): BookPage | undefined => {
    if (!protos.length) return undefined;
    for (let k = 0; k < protos.length; k++) {
      const p = protos[(protoTurn + k) % protos.length];
      if (!wantsHeading || p.elements.some((e) => isFlowableText(e) && groupOfFrame(e) === 'heading')) {
        protoTurn += k + 1;
        return p;
      }
    }
    return protos[protoTurn++ % protos.length];
  };
  specs.forEach((spec) => {
    const label = spec.label || spec.heading || (spec.infographic?.title ?? '') || 'New page';
    const proto = spec.isInfographicPage && spec.infographic ? chartProto || nextProto(!!spec.heading) : nextProto(!!spec.heading);
    added.push(
      proto
        ? newPageFrom(project, proto, spec, { chapterId, label, fit: options.fit, keepFrameNames: options.keepFrameNames, newId })
        : plainNewPage(project, spec, newId, label, chapterId)
    );
  });
  /* in a book of facing pages an odd count gets one more page: the last new page's running heads and page number only,
     so it is a quiet empty page (no empty photo frame to fill, no sample words) and every later page keeps its side */
  let emptyPagesAdded = 0;
  if (pairs && added.length % 2 === 1) {
    const last = added[added.length - 1].page;
    const quiet = last.elements
      .filter((e) => e.type === 'header' || e.type === 'footer' || e.type === 'pageNumber' || (e.type === 'text' && (e.textRole === 'running_head' || e.textRole === 'folio')))
      .map((e) => ({ ...e, id: newId('el') }));
    added.push({ page: { ...last, id: newId('pg'), label: '', elements: quiet }, written: new Set<string>(), charts: [], briefs: 0 });
    emptyPagesAdded = 1;
  }
  added.forEach((a) => {
    a.written.forEach((id) => written.add(id));
    a.charts.forEach((id) => chartIds.add(id));
    chartsFilled += a.charts.length;
    photoBriefs += a.briefs;
  });
  const newPages = added.map((a) => a.page);
  const newIds = new Set(newPages.map((p) => p.id));
  let allPages = [...pages.slice(0, at), ...newPages, ...pages.slice(at)].map((p, i) => (p.orderIndex === i ? p : { ...p, orderIndex: i }));
  allPages = allPages.map((p, i) => (newIds.has(p.id) && !p.label ? { ...p, label: `Page ${i + 1}` } : p));
  let next: BookProject = renumberPageLabels(project, { ...project, pages: allPages }, new Set());
  allPages = next.pages;
  const photoFramesToFill = newPages.reduce((a, p) => a + p.elements.filter((e) => e.type === 'image' && !e.hidden && !String(e.image?.src || '').trim()).length, 0);

  /* 5 the manuscript: a section for what each filled frame (or run of body frames) holds, linked to its frames */
  const firstOrder = project.contentSections.reduce((m, s, i) => Math.max(m, (s.orderIndex ?? i) + 1), 0);
  const fresh: ContentSection[] = [];
  const sectionOf = new Map<string, string>();
  /* body text read on across frames and pages is one section, until a heading starts the next */
  let openBody: ContentSection | null = null;
  let lastHeading = '';
  allPages.forEach((page, pi) => {
    for (const el of readingOrder(page.elements.filter((e) => written.has(e.id)))) {
      const g = groupOfFrame(el);
      const text = String(el.text || '').trim();
      if (!g || !text) continue;
      if (g === 'body' && openBody) {
        openBody.body = joinPieces(openBody.body, text);
        sectionOf.set(el.id, openBody.id);
        continue;
      }
      const kind: ContentSection['kind'] =
        g === 'heading' ? (el.textRole === 'subheading' ? 'subheading' : 'heading') : g === 'quote' ? 'quote' : g === 'caption' ? 'caption' : 'body';
      const title =
        kind === 'heading' || kind === 'subheading'
          ? clip(text, 80)
          : kind === 'body'
            ? lastHeading
              ? clip(lastHeading, 60)
              : `Text on page ${pi + 1}`
            : `${kind === 'quote' ? 'Quote' : 'Caption'} on page ${pi + 1}`;
      const sec: ContentSection = {
        id: newId('sec'),
        ...(page.chapterId ? { chapterId: page.chapterId } : {}),
        title,
        kind,
        body: text,
        assignedPageId: page.id,
        assignedElementId: el.id,
        orderIndex: firstOrder + fresh.length,
      };
      fresh.push(sec);
      sectionOf.set(el.id, sec.id);
      if (g === 'heading') {
        lastHeading = text;
        openBody = null;
      } else if (g === 'body') openBody = sec;
    }
  });
  allPages = allPages.map((p) =>
    p.elements.some((e) => sectionOf.has(e.id))
      ? { ...p, elements: p.elements.map((e) => (sectionOf.has(e.id) ? { ...e, contentSectionId: sectionOf.get(e.id) } : e)) }
      : p
  );

  /* the book's own sections: one whose frame was written over is marked where another frame still carries it, or as
     not placed */
  const carried = new Map<string, { pageId: string; elementId: string }>();
  allPages.forEach((p) =>
    p.elements.forEach((el) => {
      if (el.contentSectionId && wordsIn(el.text) > 0 && !carried.has(el.contentSectionId)) carried.set(el.contentSectionId, { pageId: p.id, elementId: el.id });
    })
  );
  const kept = project.contentSections.map((s) => {
    if (!s.assignedElementId || !written.has(s.assignedElementId)) return s;
    const still = carried.get(s.id);
    return still ? { ...s, assignedPageId: still.pageId, assignedElementId: still.elementId } : { ...s, assignedPageId: undefined, assignedElementId: undefined };
  });

  /* 6 the words given and the words placed */
  const placedTexts: string[] = [];
  allPages.forEach((p) =>
    p.elements.forEach((el) => {
      if (written.has(el.id) && el.text) placedTexts.push(el.text);
      if (el.type === 'infographic' && chartIds.has(el.id)) placedTexts.push(...chartWords(el.infographic));
    })
  );
  const source = String(options.sourceText || '');
  const cmp = source.trim() ? compareWords(source, placedTexts) : { notPlacedText: '', wordsNotPlaced: 0, smallDifferences: 0 };
  const unsent = String(options.unsentText || '').trim();
  const notPlacedText = [cmp.notPlacedText, unsent].filter(Boolean).join('\n\n');
  const wordsNotPlaced = cmp.wordsNotPlaced + wordsIn(unsent);
  if (wordsNotPlaced > 0) {
    fresh.push({
      id: newId('sec'),
      title: `Not placed by Auto-Flow (${plural(wordsNotPlaced, 'word')})`,
      kind: 'body',
      body: notPlacedText,
      orderIndex: firstOrder + fresh.length,
    });
  }
  const wordsGiven = wordsIn(source) + wordsIn(unsent);

  next = {
    ...next,
    pages: allPages,
    contentSections: [...kept, ...fresh],
    name: options.updateDocumentTitle && plan.documentTitle?.trim() ? plan.documentTitle.trim() : project.name,
    subtitle: options.updateDocumentTitle && plan.documentSubtitle?.trim() ? plan.documentSubtitle.trim() : project.subtitle,
  };

  /* 7 text that does not fit, measured with the real font */
  const overflows: AutoFlowOverflow[] = [];
  if (options.fit) {
    allPages.forEach((p, i) =>
      p.elements.forEach((el) => {
        if (!written.has(el.id) || !el.text || !el.textStyle) return;
        const r = options.fit!(el, el.text);
        if (!r.fits) overflows.push({ pageId: p.id, pageNumber: i + 1, elementId: el.id, elementName: el.name || 'Text frame', overflowWords: r.overflowWords });
      })
    );
  }

  const result: AutoFlowResult = {
    project: next,
    framesFilled: written.size,
    framesCleared,
    photosCleared,
    photoBriefs,
    chartsFilled,
    captionsPlaced,
    captionsNotPlaced,
    pagesAdded: newPages.length,
    emptyPagesAdded,
    firstAddedPageNumber: newPages.length ? at + 1 : 0,
    photoFramesToFill,
    overflows,
    wordsGiven,
    wordsPlaced: placedTexts.reduce((a, t) => a + wordsIn(t), 0),
    wordsNotPlaced,
    notPlacedText,
    smallDifferences: cmp.smallDifferences,
    sectionsAdded: fresh.length,
    furnitureSkipped,
    summary: '',
  };
  result.summary = autoFlowSummary(result);
  return result;
}

/** "14 text frames filled; 4 pages added (pages 9–12); 37 words not placed, kept in the manuscript; 2 frames too full" */
export function autoFlowSummary(r: Omit<AutoFlowResult, 'project' | 'summary'>): string {
  const parts = [`${plural(r.framesFilled, 'text frame')} filled`];
  if (r.chartsFilled) parts.push(`${plural(r.chartsFilled, 'chart')} filled`);
  if (r.pagesAdded) {
    const last = r.firstAddedPageNumber + r.pagesAdded - 1;
    parts.push(`${plural(r.pagesAdded, 'page')} added (page${r.pagesAdded === 1 ? ` ${r.firstAddedPageNumber}` : `s ${r.firstAddedPageNumber}–${last}`})`);
  }
  if (r.framesCleared) parts.push(`sample words taken out of ${plural(r.framesCleared, 'frame')}`);
  if (r.photosCleared) parts.push(`${plural(r.photosCleared, 'photo')} taken out`);
  parts.push(r.wordsNotPlaced ? `${plural(r.wordsNotPlaced, 'word')} not placed, kept in the manuscript` : 'every word placed');
  if (r.overflows.length) parts.push(`${plural(r.overflows.length, 'frame')} with words that don't fit`);
  return parts.join('; ');
}

/** the book after the answer (planAutoFlow's book) */
export function applyAutoFlowPlanToProject(project: BookProject, plan: AutoFlowPlan, options: ApplyAutoFlowOptions): BookProject {
  return planAutoFlow(project, plan, options).project;
}
