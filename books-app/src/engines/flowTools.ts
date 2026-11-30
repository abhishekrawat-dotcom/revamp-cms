/* Small content steps of the data flow (design team feedback, 30 Nov 2026: "Data Flow is not working properly"):
     - "Continue on the next page": the words that don't fit go on, in ONE change (one Undo, one save) for both roles;
     - "Put into a frame on this page" (the manuscript's assign): the page open on the canvas by default, never a running
       head or page number, and a question before anyone's words are written over;
     - pasting a table (CSV or tab-separated, as copied from a spreadsheet) into a chart's data rows.
   Pure functions: the caller passes the real-font measures from textEngine, so a test can bundle this file alone. */
import type { BookElement, BookPage, BookProject, ContentSection, InfographicItem } from '../types/bookstudio';
import {
  addsPagesInPairs,
  groupOfFrame,
  groupOfSection,
  isPlaceholderText,
  readingOrder,
  renumberPageLabels,
  wordsIn,
  type FitFn,
} from './pourEngine';

function plural(n: number, one: string, many?: string): string {
  return `${n.toLocaleString('en-IN')} ${n === 1 ? one : many || `${one}s`}`;
}
let idSeq = 0;
function makeId(prefix: string): string {
  idSeq = (idSeq + 1) % 1e6;
  return `${prefix}_cont_${Date.now().toString(36)}_${idSeq.toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}
function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v));
}

/* ---------- Continue on the next page ---------- */

export interface ContinueResult {
  ok: boolean;
  /** the book after the step (apply it as one change) */
  project?: BookProject;
  /** what happened or why nothing did, in plain words */
  message: string;
  /** the page the rest now continues on */
  pageId?: string;
  elementId?: string;
  pagesAdded: number;
}

/** furniture a continuation page keeps from the page it continues: running heads, page numbers, rules and shapes */
function isFurniture(el: BookElement): boolean {
  return (
    el.type === 'header' ||
    el.type === 'footer' ||
    el.type === 'pageNumber' ||
    el.type === 'shape' ||
    el.type === 'line' ||
    (el.type === 'text' && (el.textRole === 'running_head' || el.textRole === 'folio'))
  );
}

/** where the rest goes on the next page: an empty text frame of the same kind (or one holding the template's sample
    words), the largest; never a hidden or locked frame, a running head or a page number */
export function continuationFrame(next: BookPage, source: BookElement, placeholders?: Set<string>): BookElement | null {
  const g = groupOfFrame(source) || 'body';
  const free = next.elements.filter(
    (e) => e.type === 'text' && !e.hidden && !e.locked && !!e.textStyle && groupOfFrame(e) === g && (!wordsIn(e.text) || isPlaceholderText(e.text, placeholders, e))
  );
  if (!free.length) return null;
  return free.reduce((a, b) => (b.widthMm * b.heightMm > a.widthMm * a.heightMm ? b : a));
}

/**
 * The words of a text frame that don't fit, carried on, as one change:
 *   - into the empty frame of the same kind on the next page, when it has one (both roles);
 *   - else onto a new page after this one: a copy of this page with the same frame in the same place (its name, style
 *     and master link kept) and its running heads, page numbers and rules; its other frames are left out, so nothing
 *     is covered and no empty photo frame is left behind. In a book of facing pages a second page like it, with the
 *     frame empty, comes with it, so every later page stays on its side; the next "continue" fills that one.
 * A new page is made from the book's own layout, so a Content editor may add it too (lib/book-rules.js). `split` is
 * textEngine.splitOverflowTextForContinuation.
 */
export function continueOnNextPage(
  project: BookProject,
  pageId: string,
  elementId: string,
  opts: { split: (el: BookElement) => { fittingText: string; continuationText: string }; placeholders?: Set<string>; newId?: (prefix: string) => string }
): ContinueResult {
  const newId = opts.newId || makeId;
  const idx = project.pages.findIndex((p) => p.id === pageId);
  const page = project.pages[idx];
  const el = page?.elements.find((e) => e.id === elementId);
  if (!page || !el || el.type !== 'text' || !el.textStyle) return { ok: false, message: 'Select a text frame first.', pagesAdded: 0 };
  const { fittingText, continuationText } = opts.split(el);
  if (!continuationText) return { ok: false, message: 'There are not enough words to split. Shorten them or edit them yourself.', pagesAdded: 0 };
  const moved = wordsIn(continuationText);
  const carry = el.contentSectionId ? { contentSectionId: el.contentSectionId } : {};

  const next = project.pages[idx + 1];
  const frame = next ? continuationFrame(next, el, opts.placeholders) : null;
  if (next && frame) {
    const pages = project.pages.map((p, i) => {
      if (i === idx) return { ...p, elements: p.elements.map((e) => (e.id === el.id ? { ...e, text: fittingText } : e)) };
      if (i === idx + 1) return { ...p, elements: p.elements.map((e) => (e.id === frame.id ? { ...e, text: continuationText, ...carry } : e)) };
      return p;
    });
    return {
      ok: true,
      project: { ...project, pages },
      message: `The rest (${plural(moved, 'word')}) now continues on page ${idx + 2}, in "${frame.name || 'Text frame'}".`,
      pageId: next.id,
      elementId: frame.id,
      pagesAdded: 0,
    };
  }

  /* a new page (two in a book of facing pages) after this one */
  const pairs = addsPagesInPairs(project);
  const makePage = (text: string, label: string): { page: BookPage; frameId: string } => {
    const { id, orderIndex, label: _l, elements, ...look } = page;
    void id; void orderIndex; void _l;
    const groups = new Map<string, string>();
    let frameId = '';
    const els = elements
      .filter((e) => e.id === el.id || isFurniture(e))
      .map((e) => {
        const copy = clone(e);
        copy.id = newId('el');
        if (copy.groupId) {
          if (!groups.has(copy.groupId)) groups.set(copy.groupId, newId('grp'));
          copy.groupId = groups.get(copy.groupId);
        }
        delete copy.contentSectionId;
        if (e.id === el.id) {
          frameId = copy.id;
          copy.text = text;
          if (text && el.contentSectionId) copy.contentSectionId = el.contentSectionId;
        }
        return copy;
      });
    return { page: { ...clone(look), id: newId('pg'), orderIndex: 0, label, elements: els } as BookPage, frameId };
  };
  const first = makePage(continuationText, `${page.label || `Page ${idx + 1}`} (continued)`);
  const added = [first.page];
  if (pairs) added.push(makePage('', '').page);
  const list = [...project.pages];
  list[idx] = { ...page, elements: page.elements.map((e) => (e.id === el.id ? { ...e, text: fittingText } : e)) };
  list.splice(idx + 1, 0, ...added);
  let out: BookProject = { ...project, pages: list.map((p, i) => (p.orderIndex === i ? p : { ...p, orderIndex: i })) };
  out = { ...out, pages: out.pages.map((p, i) => (p.id === added[1]?.id ? { ...p, label: `Page ${i + 1}` } : p)) };
  out = renumberPageLabels(project, out, new Set());
  return {
    ok: true,
    project: out,
    message: pairs
      ? `The rest (${plural(moved, 'word')}) now continues on page ${idx + 2}, a new page after this one. A second page like it, empty, comes with it so the pages after stay on their sides: continue again to fill it.`
      : `The rest (${plural(moved, 'word')}) now continues on page ${idx + 2}, a new page after this one.`,
    pageId: first.page.id,
    elementId: first.frameId,
    pagesAdded: added.length,
  };
}

/* ---------- Put a manuscript section into a frame on a page ---------- */

export interface AssignChoice {
  /** the frame the section goes into (null: the page has none) */
  frame: BookElement | null;
  /** the words already in it that would be written over (0: empty or sample words) */
  replacesWords: number;
  /** how many of the section's words don't fit it, measured with the real font */
  overflowWords: number;
}

/** a text frame a section may go into: visible, a text frame, never a running head, page number, header or footer */
function canTakeSection(el: BookElement): boolean {
  return el.type === 'text' && !el.hidden && groupOfFrame(el) !== null;
}

/**
 * The frame a section goes into on a page: a free frame of its kind (empty, or the template's sample words), else a
 * frame of its kind with words (written over only after the person says so), else a body frame likewise; in reading
 * order. Never a running head or a page number.
 */
export function chooseAssignFrame(page: BookPage, section: Pick<ContentSection, 'kind' | 'body'>, opts: { placeholders?: Set<string>; fit?: FitFn } = {}): AssignChoice {
  const frames = readingOrder(page.elements.filter(canTakeSection));
  const free = (e: BookElement) => !wordsIn(e.text) || isPlaceholderText(e.text, opts.placeholders, e);
  const g = groupOfSection(section.kind);
  const frame =
    frames.find((e) => groupOfFrame(e) === g && free(e)) ||
    frames.find((e) => groupOfFrame(e) === g) ||
    frames.find((e) => groupOfFrame(e) === 'body' && free(e)) ||
    frames.find((e) => groupOfFrame(e) === 'body') ||
    null;
  if (!frame) return { frame: null, replacesWords: 0, overflowWords: 0 };
  const replacesWords = free(frame) ? 0 : wordsIn(frame.text);
  const r = opts.fit && frame.textStyle ? opts.fit(frame, String(section.body || '')) : null;
  return { frame, replacesWords, overflowWords: r && !r.fits ? r.overflowWords : 0 };
}

/** the book with the section's words in `frameId` on `pageId`, linked to it; a section that frame carried before is
    marked as not placed (or where another frame still carries it) */
export function assignSectionToFrame(project: BookProject, sectionId: string, pageId: string, frameId: string): BookProject {
  const section = project.contentSections.find((s) => s.id === sectionId);
  if (!section) return project;
  let before: string | undefined;
  const pages = project.pages.map((p) =>
    p.id !== pageId
      ? p
      : {
          ...p,
          elements: p.elements.map((el) => {
            if (el.id !== frameId) return el;
            before = el.contentSectionId;
            return { ...el, text: section.body, contentSectionId: section.id };
          }),
        }
  );
  const carried = new Map<string, { pageId: string; elementId: string }>();
  pages.forEach((p) =>
    p.elements.forEach((el) => {
      if (el.contentSectionId && wordsIn(el.text) > 0 && !carried.has(el.contentSectionId)) carried.set(el.contentSectionId, { pageId: p.id, elementId: el.id });
    })
  );
  const contentSections = project.contentSections.map((s) => {
    if (s.id === sectionId) return { ...s, assignedPageId: pageId, assignedElementId: frameId };
    if (s.assignedElementId === frameId || (before && s.id === before)) {
      const still = carried.get(s.id);
      return still ? { ...s, assignedPageId: still.pageId, assignedElementId: still.elementId } : { ...s, assignedPageId: undefined, assignedElementId: undefined };
    }
    return s;
  });
  return { ...project, pages, contentSections };
}

/* ---------- a table pasted into a chart's data rows ---------- */

export interface ChartTable {
  items: InfographicItem[];
  /** the header row, when the first row was one */
  header: string[] | null;
  /** rows without a number, left out */
  skipped: number;
}

/** one row of CSV (quotes, doubled quotes inside them, commas or semicolons) or of tab-separated text */
function cells(line: string, sep: string): string[] {
  if (sep === '\t') return line.split('\t').map((c) => c.trim());
  const out: string[] = [];
  let cur = '';
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) {
      if (c === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (c === '"') q = false;
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === sep) {
      out.push(cur.trim());
      cur = '';
    } else cur += c;
  }
  out.push(cur.trim());
  return out;
}

/** a cell's number and what comes with it: "74%" -> 74, "%"; "₹1,420 cr" -> 1420, "₹ cr"; "(12)" -> -12; none -> null */
export function numberIn(cell: string): { value: number; unit: string } | null {
  const m = /^\s*([^\d\-+.(]*?)\s*(\(?)\s*([-+]?\d[\d,]*(?:\.\d+)?|[-+]?\.\d+)\s*(\)?)\s*(.*?)\s*$/.exec(String(cell || ''));
  if (!m) return null;
  const raw = m[3].replace(/,/g, '');
  let value = Number(raw);
  if (!isFinite(value)) return null;
  if (m[2] && m[4]) value = -Math.abs(value);
  const unit = [m[1], m[5]].filter(Boolean).join(' ').trim();
  if (unit.length > 12) return null;
  return { value, unit };
}

/* the words a unit is made of: per cent, money and its scales, measures, time, energy, counts (a note such as "London"
   is not one) */
const UNIT_WORDS = new Set([
  '%', '‰', 'pct', 'percent', 'pts', 'pt', 'bps', 'x', '×',
  '₹', '$', '€', '£', '¥', 'rs', 'rs.', 'inr', 'usd', 'eur', 'gbp', 'cr', 'crore', 'crores', 'lakh', 'lakhs', 'lac', 'k', 'thousand', 'mn', 'million', 'bn', 'billion', 'tn', 'trillion',
  'mg', 'g', 'kg', 't', 'tonnes', 'tons', 'mm', 'cm', 'm', 'km', 'mi', 'ft', 'sq', 'sqft', 'sqm', 'm²', 'km²', 'ha', 'acre', 'acres', 'ml', 'l', 'kl', 'litres', 'liters',
  's', 'sec', 'min', 'mins', 'h', 'hr', 'hrs', 'hours', 'days', 'weeks', 'months', 'mos', 'yr', 'yrs', 'years',
  'w', 'kw', 'mw', 'gw', 'kwh', 'mwh', 'gwh', 'twh', 'v', 'kv', '°c', '°f',
  'units', 'nos', 'pcs',
]);

/** is a cell a short unit on its own ("%", "kg", "₹ cr", "MWh", "km/h", "yrs") */
export function isUnitToken(cell: string): boolean {
  const t = String(cell || '').trim();
  if (!t || t.length > 12) return false;
  return t
    .split(/[\s/]+/)
    .filter(Boolean)
    .every((w) => UNIT_WORDS.has(w.toLowerCase()));
}

/**
 * Rows of a pasted table as a chart's data: label, value (its unit taken from the value: "74%"), then either a second
 * value, a year/step, a unit or a note, and a note. Tab-separated when the text has tabs (a spreadsheet's copy), else CSV
 * with commas or semicolons. A first row without a number in its second column is the header. Rows without a number are
 * left out and counted. The third column is a unit only when its header says so (unit, units, measure) or every cell in
 * it is a short unit ("%", "kg", "₹ cr"); otherwise it is a note (design team QA, 30 Nov 2026: "1982, 3, London" under
 * Year / Exhibitions / Note was drawn "3London").
 */
export function parseChartTable(text: string, idPrefix = 'it'): ChartTable {
  const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n').filter((l) => l.trim());
  if (!lines.length) return { items: [], header: null, skipped: 0 };
  const sep = lines.some((l) => l.includes('\t')) ? '\t' : lines.every((l) => l.includes(';')) && !lines.some((l) => l.includes(',')) ? ';' : ',';
  const rows = lines.map((l) => cells(l, sep));
  let header: string[] | null = null;
  if (rows.length > 1 && rows[0].length > 1 && !numberIn(rows[0][1])) header = rows.shift()!;
  const isYearOrStep = (c: string) => /^(19|20)\d\d$|^(q[1-4]|step|phase|fy)\b/i.test(c.trim());
  const isSecond = (c: string) => !!numberIn(c) && !/^(19|20)\d\d$/.test(c.trim());
  /* the third column's words (not a second value, not a year or step): a unit column, or notes */
  const thirdWords = rows
    .filter((r) => r[0] && r.length > 1 && numberIn(r[1]) && r[2] && r[2].trim())
    .map((r) => r[2].trim())
    .filter((c) => !isSecond(c) && !isYearOrStep(c));
  const unitColumn = /\b(units?|measure|measurement|uom)\b/i.test(header?.[2] || '') || (thirdWords.length > 0 && thirdWords.every(isUnitToken));
  let skipped = 0;
  const items: InfographicItem[] = [];
  rows.forEach((r) => {
    const label = r[0] || '';
    const v = r.length > 1 ? numberIn(r[1]) : null;
    if (!label || !v) {
      skipped += 1;
      return;
    }
    const item: InfographicItem = { id: `${idPrefix}_${Date.now().toString(36)}_${items.length + 1}`, label, value: v.value, unit: v.unit };
    const third = (r[2] || '').trim();
    if (third) {
      if (isSecond(third)) item.secondaryValue = numberIn(third)!.value;
      else if (isYearOrStep(third)) item.yearOrStep = third;
      else if (unitColumn && third.length <= 12 && (!v.unit || v.unit.toLowerCase() === third.toLowerCase())) item.unit = third;
      else item.description = third;
    }
    if (r[3]) item.description = [item.description, r[3].trim()].filter(Boolean).join(' — ');
    items.push(item);
  });
  return { items, header, skipped };
}
