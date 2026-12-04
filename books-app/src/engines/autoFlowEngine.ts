/* Auto-Flow Data (the toolbar's "Auto-Flow Data", both roles): ETB2B AI reads the person's text once and says which of
   the book's frames each part goes into (functions/lib/books-ai.js, step auto-flow-data); this file sends it the book's
   frames and applies its answer. Rebuilt after the design team's feedback (30 Nov 2026: "Data Flow is not working
   properly") and its browser QA:
     - BY REFERENCE ("Keep my exact words", the default): the text is cut into numbered blocks (paragraphs, headings,
       subheadings, captions and quotes: the manuscript import's own rules, engines/manuscriptText.ts; a paragraph over
       LONG_PARAGRAPH_WORDS words in parts at sentence ends) and ETB2B AI answers only which blocks go where, by id. Each
       frame's words are its blocks' own words, exactly, a paragraph break between two blocks. The answer is small and
       fast (a 2,281-word flow that had ETB2B AI write every word back timed out at 200 s), and the words not placed
       are exactly the blocks not placed. When ETB2B AI may tighten or rewrite, it writes the words, a pass of about
       TEXT_PASS_WORDS words at a time;
     - photos: a photo the answer did not name is never touched; by default photos stay. "Clear the photos it names"
       empties only those frames, the photo and its library link together. A caption goes only into a free caption
       frame beside its photo on the same page, never on a cover, title or contents page;
     - the manuscript: every frame Auto-Flow fills is linked to a manuscript section made from its words; the book's
       sections and chapters stay; the template's sample words never become manuscript;
     - new pages go before the back cover (and the back matter before it), two at a time in a book of facing pages, as
       copies of the book's own plain body-text pages (never an opener, the foreword, a timeline, a chart page or a
       gallery: pourEngine.plainBodyCapacity), with their master page links; every text frame on them is filled or
       emptied, and their running heads say the chapter they are in (the pages before them), not their layout's;
     - running heads, headers, footers and page numbers are never sent and never written;
     - the cover (Books batch 2) is never sent and never written, unless the person ticks "Also fill the cover text"
       (off by default): then only its text frames are sent (no photos, no charts), and only their words are written,
       the cover's frames kept where they are;
     - text frames whose words don't fit are measured with the real font before Apply.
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
} from '../types/bookstudio';
import { getEffectivePageDimensions } from './dimensionEngine';
import { newPageLook } from './masterPageEngine';
import { frameCapacityWords } from './textEngine';
import { manuscriptBlocks, type ManuscriptKind } from './manuscriptText';
import { coverPagesOf } from './coverWrap';
import { mapPage } from './pageFaces';
import {
  BACK_MATTER_ROLES,
  FURNITURE_FRAME_NAME,
  NOT_BODY_ROLES,
  SECTION_BREAK,
  addsPagesInPairs,
  chapterNamesBefore,
  groupOfFrame,
  normText,
  insertionIndex,
  isBodyPage,
  isBookLabel,
  isPlaceholderText,
  pageFromLayout,
  plainBodyCapacity,
  readingOrder,
  renumberPageLabels,
  withRunningHeadsBefore,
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
/** about the most words one Auto-Flow places by reference ("Keep my exact words"): ETB2B AI reads them all and answers
    block ids only (about 4,000 tokens for 12,000 words; lib/llm.js books-auto-flow allows 8,000) */
export const ONE_PASS_WORDS = 12000;
/** about the most words one Auto-Flow places when ETB2B AI may rewrite: it writes every word back, and a pass of more
    than this is too slow (lib/llm.js books-auto-flow-text) */
export const TEXT_PASS_WORDS = 3000;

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
export function extractLayoutSchemaForAutoFlow(project: BookProject, opts: { placeholders?: Set<string>; includeCover?: boolean } = {}): AutoFlowPageSchema[] {
  /* the closing pages (back matter and the back cover) are never filled: new pages go in before them, so words written
     there would print after the pages added for the text before them (browser re-test, 30 Nov 2026: the end of chapter
     three printed after chapters four to six) */
  const closingAt = insertionIndex(project.pages);
  /* the cover's text frames, only when asked for ("Also fill the cover text"): first, as a reader meets them */
  const cover: AutoFlowPageSchema[] = opts.includeCover
    ? coverPagesOf(project).map(({ slot, page }) => ({
        pageId: page.id,
        pageNumber: 0,
        label: slot === 'outside' ? 'Cover (back, spine and front)' : slot === 'insideFront' ? 'Inside front cover' : 'Inside back cover',
        role: page.role,
        textFrames: readingOrder(page.elements.filter((el) => isFlowableText(el))).map((el) => {
          const sample = isPlaceholderText(el.text, opts.placeholders, el) && !isBookLabel(el, page);
          return {
            elementId: el.id,
            name: el.name,
            textRole: el.textRole || 'body',
            approxWords: estimateFrameWordCapacity(el),
            currentSnippet: (el.text || '').slice(0, 90),
            ...(sample ? { sample: true } : wordsIn(el.text) > 0 ? { hasWords: true } : {}),
          };
        }),
        imageFrames: [],
        infographicFrames: [],
      })).filter((p) => p.textFrames.length > 0)
    : [];
  return [...cover, ...project.pages.map((page, idx) => {
    const closing = idx >= closingAt;
    const textFrames = readingOrder(page.elements.filter((el) => !closing && isFlowableText(el))).map((el) => {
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
      .filter((el) => !closing && !el.hidden && el.type === 'image')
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
  })];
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

/* ---------- the text as numbered blocks (by reference) ---------- */

export type BlockKind = ManuscriptKind;

/** one block of the person's text, as ETB2B AI is sent it and the editor puts it in */
export interface FlowBlock {
  /** b1, b2… in the order of the text */
  id: string;
  kind: BlockKind;
  words: number;
  /** the words exactly as in the text (the whitespace around a paragraph aside) */
  text: string;
  /** goes on the paragraph of the block before it: a long paragraph cut at a sentence end */
  cont?: boolean;
  /** the whitespace between it and the block before it in the text (a cont block's) */
  glue?: string;
}

/** a paragraph longer than this is sent in parts, cut at sentence ends, so it can run on from one frame to the next */
export const LONG_PARAGRAPH_WORDS = 180;
/** about how long each part is */
export const PART_WORDS = 120;
/** a part is never shorter than this at the end of a paragraph */
const MIN_TAIL_WORDS = 30;

/* a long paragraph in parts at sentence ends ("…end. Next…"), each with the whitespace before it; joined again with
   that whitespace they are the paragraph exactly */
function paragraphParts(text: string): Array<{ text: string; glue: string }> {
  const parts: Array<{ text: string; glue: string }> = [];
  const re = /[.!?…]["”’)\]]*([ \t\n]+)(?=\S)/gu;
  let start = 0;
  let glue = '';
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const wsStart = m.index + m[0].length - m[1].length;
    const wsEnd = m.index + m[0].length;
    if (wordsIn(text.slice(start, wsStart)) >= PART_WORDS && wordsIn(text.slice(wsEnd)) >= MIN_TAIL_WORDS) {
      parts.push({ text: text.slice(start, wsStart), glue });
      glue = text.slice(wsStart, wsEnd);
      start = wsEnd;
    }
  }
  parts.push({ text: text.slice(start), glue });
  return parts;
}

/**
 * The person's text as numbered blocks: its paragraphs with their kinds, as the manuscript import reads them
 * (manuscriptText.manuscriptBlocks: headings, subheadings, captions and quotes marked; a kind a Word file gave, in
 * `known`, wins), a paragraph over LONG_PARAGRAPH_WORDS words in parts at sentence ends.
 */
export function flowBlocksOf(raw: string, known?: Map<string, BlockKind>): FlowBlock[] {
  const out: FlowBlock[] = [];
  for (const b of manuscriptBlocks(raw, known)) {
    const parts = wordsIn(b.text) > LONG_PARAGRAPH_WORDS ? paragraphParts(b.text) : [{ text: b.text, glue: '' }];
    parts.forEach((p, k) => {
      out.push({ id: `b${out.length + 1}`, kind: b.kind, words: wordsIn(p.text), text: p.text, ...(k > 0 ? { cont: true, glue: p.glue } : {}) });
    });
  }
  return out;
}

function blockNo(id: string): number {
  return Number(String(id).slice(1)) || 0;
}

/** the words of blocks (in the order of the text) as a frame holds them: a paragraph break between two paragraphs
    (pourEngine.SECTION_BREAK, an empty line: textEngine's paragraphs), and the parts of one paragraph joined again with
    the whitespace that was between them */
export function textOfBlocks(list: FlowBlock[]): string {
  let out = '';
  list.forEach((b, i) => {
    if (i === 0) {
      out = b.text;
      return;
    }
    const follows = !!b.cont && blockNo(b.id) === blockNo(list[i - 1].id) + 1;
    out += (follows ? b.glue ?? ' ' : SECTION_BREAK) + b.text;
  });
  return out;
}

/** the blocks one Auto-Flow sends: all of them when they are short enough, else up to maxWords, ended with a whole
    paragraph, and the rest, which stays in the manuscript as not placed */
export function blocksPass(blocks: FlowBlock[], maxWords = ONE_PASS_WORDS): { blocks: FlowBlock[]; rest: FlowBlock[]; words: number; restWords: number } {
  let n = 0;
  let i = 0;
  for (; i < blocks.length; i++) {
    if (i > 0 && n + blocks[i].words > maxWords) break;
    n += blocks[i].words;
  }
  /* never end a pass in the middle of a paragraph, unless the paragraph is all of it */
  if (i < blocks.length && blocks[i].cont) {
    let j = i - 1;
    while (j > 0 && blocks[j].cont) j -= 1;
    if (j > 0) i = j;
  }
  const sent = blocks.slice(0, i);
  const rest = blocks.slice(i);
  return { blocks: sent, rest, words: sent.reduce((a, b) => a + b.words, 0), restWords: rest.reduce((a, b) => a + b.words, 0) };
}

/** the blocks as the request carries them (books-ai.js flowBlocks checks them again) */
export function blocksForRequest(blocks: FlowBlock[]): Array<{ id: string; kind: BlockKind; words: number; text: string; cont?: true }> {
  return blocks.map((b) => ({ id: b.id, kind: b.kind, words: b.words, text: b.text, ...(b.cont ? { cont: true as const } : {}) }));
}

/** what an Auto-Flow that failed says: when it ran out of time, plainly what to do */
export const AUTO_FLOW_TIMEOUT_TEXT =
  'ETB2B AI took too long to place this much text, and nothing in the book was changed. Flow fewer words at a time: paste one or two chapters, apply them, then flow the next part.';
export function autoFlowErrorText(err: unknown, fallback: string): string {
  const e = (err || {}) as { status?: number; code?: string; message?: string };
  if (e.code === 'ai-timeout' || e.status === 504) return AUTO_FLOW_TIMEOUT_TEXT;
  return typeof e.message === 'string' && e.message ? e.message : fallback;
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

/**
 * ETB2B AI's answer. By reference (ApplyAutoFlowOptions.blocks), a text frame, a photo's caption and a new page name the
 * blocks that go there (blockIds, captionBlockId), and the title is a block (titleBlockId); otherwise they carry the
 * words (text, caption, heading, body…).
 */
export interface AutoFlowPlan {
  documentTitle?: string;
  documentSubtitle?: string;
  titleBlockId?: string;
  subtitleBlockId?: string;
  summary: string;
  textUpdates: Array<{ pageId: string; elementId: string; text?: string; blockIds?: string[] }>;
  imageUpdates: Array<{
    pageId: string;
    elementId: string;
    placeholderTitle: string;
    suggestedPhotoBrief: string;
    /** the photo's caption, word for word from the content (never written by ETB2B AI) */
    caption?: string;
    captionBlockId?: string;
  }>;
  infographicUpdates: Array<AutoFlowInfographicPayload & { pageId: string; elementId: string }>;
  additionalPages: Array<{
    label: string;
    kicker?: string;
    heading?: string;
    body?: string;
    quote?: string;
    /** by reference: the page's blocks in the order of the text, its heading first */
    blockIds?: string[];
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
  /** "Also fill the cover text" (off by default): the words the plan names for the cover's text frames are written, and
      nothing else on the cover; without it the cover is never written */
  includeCover?: boolean;
  /** by reference ("Keep my exact words"): the blocks sent. The plan names them by id; each frame's words are its
      blocks' own words, exactly, and the words not placed are the blocks the flow did not place */
  blocks?: FlowBlock[];
  /** the words sent to ETB2B AI when it wrote them back: compared with the words placed */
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
/**
 * The book's pages a new text page may copy: its plain body-text pages (pourEngine.plainBodyCapacity: never an opener,
 * the foreword, a timeline, a chart page, a gallery, a quote page, nor a cover, title, copyright, contents or back matter
 * page), those holding the most body text first, and only those holding at least 60% of the most (design team QA, 30 Nov
 * 2026: copies of openers, the Foreword and the Milestones timeline overflowed). A book with none: its body pages with a
 * body-text frame, those without a chart first.
 */
export function bodyPagePrototypes(project: BookProject): BookPage[] {
  const at = insertionIndex(project.pages);
  const plain = project.pages
    .map((p, i) => ({ p, i, cap: isBodyPage(project.pages, i, at) ? plainBodyCapacity(p) : 0 }))
    .filter((x) => x.cap > 0);
  if (plain.length) {
    const most = Math.max(...plain.map((x) => x.cap));
    return plain
      .filter((x) => x.cap >= most * 0.6)
      .sort((a, b) => b.cap - a.cap || a.i - b.i)
      .map((x) => x.p);
  }
  const ok = project.pages.filter(
    (p) =>
      !NOT_BODY_ROLES.has(p.role) &&
      !BACK_MATTER_ROLES.has(p.role) &&
      p.role !== 'infographic' &&
      p.elements.some((e) => isFlowableText(e) && groupOfFrame(e) === 'body')
  );
  const noChart = ok.filter((p) => !p.elements.some((e) => e.type === 'infographic'));
  return noChart.length ? noChart : ok;
}

function chartPagePrototype(project: BookProject): BookPage | undefined {
  return project.pages.find((p) => !NOT_BODY_ROLES.has(p.role) && p.elements.some((e) => e.type === 'infographic' && !e.hidden));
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

/**
 * The caption frame for a photo (design team QA, 30 Nov 2026: captions went into the cover's "Kind of book" and the
 * contents page's page numbers): on the photo's own page, never a cover, title, copyright or contents page; a text frame
 * whose role or name says caption, never the book's furniture (page numbers, publisher, credits); below the photo (or
 * over its lower half) or beside it, within 25 mm; free (empty, or the template's sample words). The nearest.
 */
function captionFrameNear(page: BookPage, photo: BookElement, taken: Set<string>, placeholders?: Set<string>): BookElement | null {
  if (NOT_BODY_ROLES.has(page.role)) return null;
  const right = photo.xMm + photo.widthMm;
  const bottom = photo.yMm + photo.heightMm;
  let best: BookElement | null = null;
  let bestGap = Infinity;
  for (const el of page.elements) {
    if (!isFlowableText(el) || taken.has(el.id)) continue;
    if (el.textRole !== 'caption' && !/caption/i.test(el.name || '')) continue;
    if (FURNITURE_FRAME_NAME.test(el.name || '')) continue;
    if (wordsIn(el.text) > 0 && !isPlaceholderText(el.text, placeholders, el)) continue;
    const overlapX = Math.min(el.xMm + el.widthMm, right) - Math.max(el.xMm, photo.xMm);
    const overlapY = Math.min(el.yMm + el.heightMm, bottom) - Math.max(el.yMm, photo.yMm);
    let gap = Infinity;
    if (overlapX > 0 && el.yMm >= photo.yMm + photo.heightMm / 2) gap = Math.max(0, el.yMm - bottom);
    else if (overlapY > 0 && (el.xMm >= right - 1 || el.xMm + el.widthMm <= photo.xMm + 1)) gap = Math.max(0, el.xMm - right, photo.xMm - (el.xMm + el.widthMm));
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

/** words for a frame; by reference, with the blocks they are */
interface Piece {
  text: string;
  blocks?: FlowBlock[];
}
function pieceOf(blocks: FlowBlock[]): Piece {
  return { text: textOfBlocks(blocks), blocks };
}
function firstNo(p: Piece): number {
  return p.blocks && p.blocks.length ? blockNo(p.blocks[0].id) : 0;
}

/** what one new page gets, by the kind of frame */
interface PageContent {
  label: string;
  byRef: boolean;
  heading: Piece | null;
  kicker: Piece | null;
  quote: Piece | null;
  captions: Piece[];
  /** the body text: one text, or (by reference) each block on its own, in the order of the text */
  body: Piece[];
  imagePlaceholderTitle?: string;
  imagePlaceholderBrief?: string;
  isInfographicPage?: boolean;
  infographic?: AutoFlowInfographicPayload;
}

type PageSpec = AutoFlowPlan['additionalPages'][number];

/** a new page's content from one entry of an answer that wrote the words */
function contentOfSpec(spec: PageSpec): PageContent {
  const heading = String(spec.heading || (spec.isInfographicPage ? spec.infographic?.title || '' : '')).trim();
  const body = String(spec.body || '').trim();
  return {
    label: spec.label || heading || spec.infographic?.title || 'New page',
    byRef: false,
    heading: heading ? { text: heading } : null,
    kicker: String(spec.kicker || '').trim() ? { text: String(spec.kicker).trim() } : null,
    quote: String(spec.quote || '').trim() ? { text: String(spec.quote).trim() } : null,
    captions: [],
    body: body ? [{ text: body }] : [],
    imagePlaceholderTitle: spec.imagePlaceholderTitle,
    imagePlaceholderBrief: spec.imagePlaceholderBrief,
    isInfographicPage: spec.isInfographicPage,
    infographic: spec.infographic,
  };
}

/** a new page's content from its blocks (by reference): a heading block that opens the page goes to its heading frame,
    a subheading before the body to its kicker, its first quote to its quote frame, its captions to its caption frames;
    the rest is its body text, in the order of the text */
function contentOfBlocks(spec: PageSpec, blocks: FlowBlock[]): PageContent {
  let heading: Piece | null = null;
  let kicker: Piece | null = null;
  let quote: Piece | null = null;
  const captions: Piece[] = [];
  const body: Piece[] = [];
  for (const b of blocks) {
    const opening = !body.length && !quote;
    if (b.kind === 'heading' && !heading && opening && !b.cont) heading = pieceOf([b]);
    else if (b.kind === 'subheading' && !kicker && opening && !b.cont) kicker = pieceOf([b]);
    else if (b.kind === 'quote' && !quote && !b.cont && !blocks.some((x) => x.cont && blockNo(x.id) === blockNo(b.id) + 1)) quote = pieceOf([b]);
    else if (b.kind === 'caption') captions.push(pieceOf([b]));
    else body.push(pieceOf([b]));
  }
  const title = heading ? clip(heading.text, 80) : '';
  return {
    label: spec.label || title || spec.infographic?.title || 'New page',
    byRef: true,
    heading,
    kicker,
    quote,
    captions,
    body,
    imagePlaceholderTitle: spec.imagePlaceholderTitle,
    imagePlaceholderBrief: spec.imagePlaceholderBrief,
    isInfographicPage: spec.isInfographicPage,
    infographic: spec.infographic,
  };
}

interface NewPageOut {
  page: BookPage;
  /** frames written on it */
  written: Set<string>;
  /** chart frames filled on it */
  charts: string[];
  briefs: number;
  /** by reference: the blocks placed on it */
  placed: Set<string>;
}

/** the body text a page puts in its body frames: heading, kicker and quote with no frame of their own go in it too (by
    reference where they fall in the text; else the heading and kicker first, the quote last) */
function bodyPiecesOf(content: PageContent, unframed: { lead: Piece[]; tail: Piece[] }): Piece[] {
  const all = [...unframed.lead, ...content.body, ...unframed.tail];
  return content.byRef ? all.sort((a, b) => firstNo(a) - firstNo(b)) : all;
}

/** a new page made from a copy of one of the book's pages (pourEngine.pageFromLayout: new ids, words and photos left
    out, master page links kept), filled from one entry of the answer */
function newPageFrom(
  project: BookProject,
  prototype: BookPage,
  content: PageContent | null,
  opts: { chapterId?: string; label: string; fit?: FitFn; keepFrameNames?: boolean; newId: (p: string) => string }
): NewPageOut {
  const page = pageFromLayout(project, `page:${prototype.id}`, { label: opts.label, chapterId: opts.chapterId, newId: opts.newId })!;
  const written = new Set<string>();
  const placed = new Set<string>();
  const charts: string[] = [];
  let briefs = 0;
  if (!content) return { page, written, charts, briefs, placed };
  const texts = new Map<string, Piece>();
  const frames = readingOrder(page.elements.filter(isFlowableText));
  const main =
    frames.find((f) => f.textRole === 'heading') || frames.find((f) => f.textRole === 'display') || frames.find((f) => groupOfFrame(f) === 'heading');
  const kickerFrame = frames.find((f) => f !== main && f.textRole === 'subheading');
  const quoteFrame = frames.find((f) => groupOfFrame(f) === 'quote');
  const captionFrames = frames.filter((f) => groupOfFrame(f) === 'caption' && !FURNITURE_FRAME_NAME.test(f.name || ''));
  /* a heading, kicker or quote with no frame of its own opens (or closes) the body text as its own paragraph, never
     dropped; a caption with no caption frame is not placed (it is not body text) */
  const lead: Piece[] = [];
  const tail: Piece[] = [];
  if (content.heading) {
    if (main) texts.set(main.id, content.heading);
    else lead.push(content.heading);
  }
  if (content.kicker) {
    if (kickerFrame) texts.set(kickerFrame.id, content.kicker);
    else lead.push(content.kicker);
  }
  if (content.quote) {
    if (quoteFrame) texts.set(quoteFrame.id, content.quote);
    else tail.push(content.quote);
  }
  content.captions.forEach((c, i) => {
    if (captionFrames[i]) texts.set(captionFrames[i].id, c);
  });
  const pieces = bodyPiecesOf(content, { lead, tail });
  const bodies = frames.filter((f) => groupOfFrame(f) === 'body');
  let leftover: Piece | null = null;
  if (content.byRef) {
    /* whole blocks into the body frames in turn, each frame as many as fit (at least one); the last takes the rest */
    const blocks = pieces.flatMap((p) => p.blocks || []);
    let k = 0;
    bodies.forEach((f, i) => {
      if (k >= blocks.length) return;
      let take = 1;
      if (i === bodies.length - 1 || !opts.fit) take = blocks.length - k;
      else while (k + take < blocks.length && opts.fit(f, textOfBlocks(blocks.slice(k, k + take + 1))).fits) take += 1;
      texts.set(f.id, pieceOf(blocks.slice(k, k + take)));
      k += take;
    });
    if (k < blocks.length) leftover = pieceOf(blocks.slice(k));
  } else {
    /* the words split across the body frames where they stop fitting */
    let rest = pieces
      .map((p) => p.text)
      .filter(Boolean)
      .join(SECTION_BREAK);
    bodies.forEach((f, i) => {
      if (!rest) return;
      if (i === bodies.length - 1 || !opts.fit) {
        texts.set(f.id, { text: rest });
        rest = '';
        return;
      }
      const r = opts.fit(f, rest);
      const piece = r.fits ? rest : String(r.fittingText || '').trim();
      if (!piece) return;
      texts.set(f.id, { text: piece });
      rest = r.fits ? '' : String(r.rest || '').trim();
    });
    if (rest) leftover = { text: rest };
  }
  const elements = page.elements.map((el) => {
    const t = texts.get(el.id);
    if (t) {
      written.add(el.id);
      (t.blocks || []).forEach((b) => placed.add(b.id));
      return { ...el, text: t.text };
    }
    if (el.type === 'infographic' && el.infographic && content.infographic && !charts.length) {
      charts.push(el.id);
      return {
        ...el,
        name: opts.keepFrameNames ? el.name : content.infographic.title || el.name,
        infographic: buildStyledInfographicData(content.infographic, project, el.infographic),
      };
    }
    if (el.type === 'image' && el.image && !briefs && (content.imagePlaceholderBrief || content.imagePlaceholderTitle)) {
      briefs += 1;
      return {
        ...el,
        name: opts.keepFrameNames ? el.name : content.imagePlaceholderTitle || el.name,
        image: { ...el.image, alt: content.imagePlaceholderBrief || content.imagePlaceholderTitle || el.image.alt },
      };
    }
    return el;
  });
  /* body text and no body frame left for it on the layout: a Designer's flow adds one inside the margins (a Content
     editor's is stopped by the design check, which says why) */
  if (leftover) {
    const ds = project.designSystem;
    const pDim = getEffectivePageDimensions(page, project.dimensions);
    const id = opts.newId('el');
    written.add(id);
    (leftover.blocks || []).forEach((b) => placed.add(b.id));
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
      text: leftover.text,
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
  return { page: { ...page, elements }, written, charts, briefs, placed };
}

/** a Designer's page when the book has no page to copy: a heading, a photo frame and body text inside the margins */
function plainNewPage(project: BookProject, content: PageContent, newId: (p: string) => string, label: string, chapterId?: string): NewPageOut {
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
  const bodyPieces = bodyPiecesOf(content, { lead: content.kicker ? [content.kicker] : [], tail: content.quote ? [content.quote] : [] });
  const bodyText = content.byRef ? textOfBlocks(bodyPieces.flatMap((p) => p.blocks || [])) : bodyPieces.map((p) => p.text).filter(Boolean).join(SECTION_BREAK);
  const chart = content.isInfographicPage && content.infographic ? content.infographic : null;
  const page: BookPage = {
    id: newId('pg'),
    orderIndex: 0,
    label,
    role: chart ? 'infographic' : 'editorial_text',
    ...(chapterId ? { chapterId } : {}),
    ...newPageLook(project),
    elements: [
      { ...base, id: ids.h, name: 'Section Heading', type: 'text', xMm: m.inner, yMm: m.top + 6, widthMm: contentW, heightMm: 22, zIndex: 2, textRole: 'heading', text: content.heading?.text || chart?.title || '', textStyle: style(ds.typography.headingFont, ds.typography.scale.headingPt, 500, 1.15) },
      chart
        ? { ...base, id: ids.i, name: chart.title || 'Chart', type: 'infographic', xMm: m.inner, yMm: m.top + 32, widthMm: contentW, heightMm: Math.min(138, H - m.top - m.bottom - 60), zIndex: 1, infographic: buildStyledInfographicData(chart, project) }
        : { ...base, id: ids.i, name: content.imagePlaceholderTitle || 'Photo', type: 'image', xMm: m.inner, yMm: m.top + 32, widthMm: contentW, heightMm: Math.round((H - m.top - m.bottom) * 0.36), zIndex: 1,
            image: { src: '', alt: content.imagePlaceholderBrief || content.imagePlaceholderTitle || 'Empty image frame', fit: 'cover', zoom: 1, focalX: 50, focalY: 50, originalCrop: { zoom: 1, focalX: 50, focalY: 50, fit: 'cover' } } },
      { ...base, id: ids.b, name: 'Editorial Body', type: 'text', xMm: m.inner, yMm: m.top + 38 + Math.round((H - m.top - m.bottom) * 0.36), widthMm: contentW, heightMm: Math.max(54, Math.round((H - m.top - m.bottom) * 0.44)), zIndex: 3, textRole: 'body', text: bodyText, textStyle: style(ds.typography.bodyFont, ds.typography.scale.bodyPt, 400, 1.55) },
    ],
  };
  const written = new Set([ids.h, ids.b].filter((id) => !!page.elements.find((e) => e.id === id && wordsIn(e.text) > 0)));
  const placed = new Set<string>();
  if (content.byRef) [content.heading, ...bodyPieces].forEach((p) => (p?.blocks || []).forEach((b) => placed.add(b.id)));
  return { page, written, charts: chart ? [ids.i] : [], briefs: chart ? 0 : 1, placed };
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
  /* the cover's text frames, only when asked for: words only (its photos and charts are never named here) */
  const coverPages = options.includeCover ? coverPagesOf(project) : [];
  const coverFrame = new Set<string>();
  coverPages.forEach(({ page }) =>
    page.elements.forEach((el) => {
      if (!isFlowableText(el)) return;
      byKey.set(`${page.id}::${el.id}`, { page, el });
      coverFrame.add(`${page.id}::${el.id}`);
    })
  );

  /* by reference: the blocks sent, each placed at most once (the server's answer is already so; checked again here) */
  const byRef = Array.isArray(options.blocks);
  const blockById = new Map((options.blocks || []).map((b) => [b.id, b]));
  const blockAt = new Map((options.blocks || []).map((b, i) => [b.id, i]));
  const claimed = new Set<string>();
  const inTextOrder = (a: FlowBlock, b: FlowBlock) => (blockAt.get(a.id) ?? 0) - (blockAt.get(b.id) ?? 0);
  const free = (ids: unknown): FlowBlock[] => {
    const seen = new Set<string>();
    const out: FlowBlock[] = [];
    for (const v of Array.isArray(ids) ? ids : []) {
      const id = String(v ?? '').trim();
      const b = blockById.get(id);
      if (b && !claimed.has(id) && !seen.has(id)) {
        seen.add(id);
        out.push(b);
      }
    }
    return out.sort(inTextOrder);
  };
  const claim = (ids: unknown): FlowBlock[] => {
    const out = free(ids);
    out.forEach((b) => claimed.add(b.id));
    return out;
  };
  const blockText = (id: unknown): string => {
    const b = blockById.get(String(id ?? '').trim());
    return b ? b.text : '';
  };
  /* the book's frames in reading order: page by page, and on a page as it is read */
  const readAt = new Map<string, number>();
  project.pages.forEach((page, pi) => readingOrder(page.elements).forEach((el, k) => readAt.set(`${page.id}::${el.id}`, pi * 100000 + k)));
  /* the cover is read first */
  coverPages.forEach(({ page }, ci) => readingOrder(page.elements).forEach((el, k) => readAt.set(`${page.id}::${el.id}`, -1e9 + ci * 100000 + k)));
  const reading = <T extends { pageId: string; elementId: string }>(list: T[]): T[] =>
    list
      .map((u, k) => ({ u, k }))
      .sort((a, b) => (readAt.get(`${a.u.pageId}::${a.u.elementId}`) ?? Infinity) - (readAt.get(`${b.u.pageId}::${b.u.elementId}`) ?? Infinity) || a.k - b.k)
      .map((x) => x.u);

  /* 1 the words for the book's own frames (two updates for one frame: both, in order). By reference a frame's words are
     its blocks' own words, in the order of the text */
  const textFor = new Map<string, string>();
  const blocksIn = new Map<string, FlowBlock[]>();
  let furnitureSkipped = 0;
  for (const u of byRef ? reading(plan.textUpdates || []) : plan.textUpdates || []) {
    const hit = byKey.get(`${u.pageId}::${u.elementId}`);
    if (!hit) continue;
    if (!isFlowableText(hit.el)) {
      furnitureSkipped += 1;
      continue;
    }
    if (byRef) {
      /* a caption goes only into a caption frame (else it stays not placed): never a caption in a body frame */
      const asked = groupOfFrame(hit.el) === 'caption' ? u.blockIds : (Array.isArray(u.blockIds) ? u.blockIds : []).filter((id) => blockById.get(String(id ?? '').trim())?.kind !== 'caption');
      const got = claim(asked);
      if (!got.length) continue;
      const list = [...(blocksIn.get(hit.el.id) || []), ...got].sort(inTextOrder);
      blocksIn.set(hit.el.id, list);
      textFor.set(hit.el.id, textOfBlocks(list));
      continue;
    }
    const t = String(u.text || '').trim();
    if (!t) continue;
    const prev = textFor.get(hit.el.id);
    textFor.set(hit.el.id, prev ? `${prev}\n\n${t}` : t);
  }

  /* 2 photos the answer named, and their captions into the free caption frame beside them */
  const imageFor = new Map<string, AutoFlowPlan['imageUpdates'][number]>();
  let captionsPlaced = 0;
  let captionsNotPlaced = 0;
  const captionTaken = new Set<string>(textFor.keys());
  for (const u of byRef ? reading(plan.imageUpdates || []) : plan.imageUpdates || []) {
    const hit = byKey.get(`${u.pageId}::${u.elementId}`);
    if (!hit || hit.el.type !== 'image' || !hit.el.image) continue;
    imageFor.set(hit.el.id, u);
    const capBlocks = byRef ? free([u.captionBlockId]) : [];
    const caption = byRef ? (capBlocks[0]?.text || '').trim() : String(u.caption || '').trim();
    if (!caption) continue;
    const frame = captionFrameNear(hit.page, hit.el, captionTaken, ph);
    if (frame) {
      textFor.set(frame.id, byRef ? capBlocks[0].text : caption);
      if (byRef) {
        claim([capBlocks[0].id]);
        blocksIn.set(frame.id, capBlocks);
      }
      captionTaken.add(frame.id);
      captionsPlaced += 1;
    } else captionsNotPlaced += 1;
  }
  const chartFor = new Map<string, AutoFlowInfographicPayload>();
  for (const u of plan.infographicUpdates || []) {
    if (coverFrame.has(`${u.pageId}::${u.elementId}`)) continue;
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

  /* 4 new pages: copies of the book's plain body pages, before the back cover, in pairs */
  const contents: PageContent[] = [];
  for (const spec of plan.additionalPages || []) {
    if (!spec) continue;
    if (byRef) {
      const blocks = claim(spec.blockIds);
      if (blocks.length || spec.infographic) contents.push(contentOfBlocks(spec, blocks));
    } else if (wordsIn(spec.heading) || wordsIn(spec.body) || wordsIn(spec.quote) || spec.infographic) contents.push(contentOfSpec(spec));
  }
  const at = insertionIndex(project.pages);
  const chapterId = at > 0 ? project.pages[at - 1]?.chapterId : undefined;
  const protos = bodyPagePrototypes(project);
  const chartProto = chartPagePrototype(project);
  const added: NewPageOut[] = [];
  let protoTurn = 0;
  /* the book's plain body pages in turn, for variety; a page whose layout has a heading frame when the entry has one */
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
  /* the chapter each new page is in: the last heading on it or on a new page before it (withRunningHeadsBefore) */
  const chapterNames = chapterNamesBefore(project.pages, at, project.name, project.chapters);
  contents.forEach((c) => {
    if (c.heading && wordsIn(c.heading.text)) chapterNames.add(normText(c.heading.text));
  });
  let chapterNow = '';
  contents.forEach((content) => {
    const label = content.label;
    if (content.heading && wordsIn(content.heading.text)) chapterNow = content.heading.text;
    const proto = content.isInfographicPage && content.infographic ? chartProto || nextProto(!!content.heading) : nextProto(!!content.heading);
    const out = proto
      ? newPageFrom(project, proto, content, { chapterId, label, fit: options.fit, keepFrameNames: options.keepFrameNames, newId })
      : plainNewPage(project, content, newId, label, chapterId);
    /* its running heads say the chapter it is in (the pages before it), not its layout's */
    added.push({ ...out, page: withRunningHeadsBefore(project.pages, at, out.page, { title: chapterNow, names: chapterNames }) });
  });
  /* in a book of facing pages an odd count gets one more page: the last new page's running heads and page number only,
     so it is a quiet empty page (no empty photo frame to fill, no sample words) and every later page keeps its side */
  let emptyPagesAdded = 0;
  if (pairs && added.length % 2 === 1) {
    const last = added[added.length - 1].page;
    const quiet = last.elements
      .filter((e) => e.type === 'header' || e.type === 'footer' || e.type === 'pageNumber' || (e.type === 'text' && (e.textRole === 'running_head' || e.textRole === 'folio')))
      .map((e) => ({ ...e, id: newId('el') }));
    added.push({ page: { ...last, id: newId('pg'), label: '', elements: quiet }, written: new Set<string>(), charts: [], briefs: 0, placed: new Set<string>() });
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
  /* the cover's words, when asked for: written into its text frames by id (engines/pageFaces.ts mapPage; the cover keeps
     its frames' places) */
  const coverWritten: BookElement[] = [];
  for (const { page } of coverPages) {
    if (!page.elements.some((el) => coverFrame.has(`${page.id}::${el.id}`) && textFor.has(el.id))) continue;
    next = mapPage(next, page.id, (p) => ({
      ...p,
      elements: p.elements.map((el) => {
        if (!coverFrame.has(`${page.id}::${el.id}`) || !textFor.has(el.id)) return el;
        const now = { ...el, text: textFor.get(el.id)! };
        written.add(el.id);
        coverWritten.push(now);
        return now;
      }),
    }));
  }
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

  /* 6 the words given and the words placed. By reference exactly: the blocks on no page */
  const placedTexts: string[] = coverWritten.map((el) => String(el.text || '')).filter(Boolean);
  allPages.forEach((p) =>
    p.elements.forEach((el) => {
      if (written.has(el.id) && el.text) placedTexts.push(el.text);
      if (el.type === 'infographic' && chartIds.has(el.id)) placedTexts.push(...chartWords(el.infographic));
    })
  );
  let cmp: { notPlacedText: string; wordsNotPlaced: number; smallDifferences: number };
  let wordsGivenHere: number;
  if (byRef) {
    const placedIds = new Set<string>();
    blocksIn.forEach((list) => list.forEach((b) => placedIds.add(b.id)));
    added.forEach((a) => a.placed.forEach((id) => placedIds.add(id)));
    const missing = (options.blocks || []).filter((b) => !placedIds.has(b.id));
    cmp = { notPlacedText: textOfBlocks(missing), wordsNotPlaced: missing.reduce((a, b) => a + b.words, 0), smallDifferences: 0 };
    wordsGivenHere = (options.blocks || []).reduce((a, b) => a + b.words, 0);
  } else {
    const source = String(options.sourceText || '');
    cmp = source.trim() ? compareWords(source, placedTexts) : { notPlacedText: '', wordsNotPlaced: 0, smallDifferences: 0 };
    wordsGivenHere = wordsIn(source);
  }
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
  const wordsGiven = wordsGivenHere + wordsIn(unsent);
  const oneLine = (t: string | undefined) => String(t || '').replace(/\s+/g, ' ').trim();
  const title = oneLine(byRef ? blockText(plan.titleBlockId) : plan.documentTitle);
  const subtitle = oneLine(byRef ? blockText(plan.subtitleBlockId) : plan.documentSubtitle);

  next = {
    ...next,
    pages: allPages,
    contentSections: [...kept, ...fresh],
    name: options.updateDocumentTitle && title ? title : project.name,
    subtitle: options.updateDocumentTitle && subtitle ? subtitle : project.subtitle,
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
