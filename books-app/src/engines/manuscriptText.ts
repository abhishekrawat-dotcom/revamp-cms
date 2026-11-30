/* A manuscript's words (design team feedback, 30 Nov 2026).

   A PDF's words: services/api.ts pdfText reads each page's text items with EventSphere's PDF reader and passes them
   here. Pure, so a test can bundle it alone.
     - lines are the items at one height. An empty or blank item is never a line and never counts for a gap: PDF.js puts
       one ({ str: '', hasEOL: true }) at the next line's height between every two lines, and reading it as an empty
       line made every line a paragraph of its own (browser QA, 30 Nov 2026: a 3-page PDF of 14 paragraphs came in as 65
       sections, many lines taken for headings);
     - a paragraph starts only where the gap to the line before is clearly larger than the page's usual line spacing
       (its median gap), or where a line is indented (a first-line indent, the lines around it back at the margin), not
       at a fixed 18 pt, so loosely set text is not cut at every line;
     - running heads and page numbers (the same words at the top or bottom of page after page, the number aside) are
       left out;
     - a paragraph that runs over a page break is joined again when the next page's first line is not indented and the
       last line does not end a sentence (or, in a text whose paragraphs open with an indent, the last line is full).

   A text's paragraphs and their kinds (manuscriptBlocks): the manuscript import's own rules, from the one copy the
   server uses (functions/lib/book-manuscript.js), so Auto-Flow and the import read a text the same way. */
import manuscript from '../../../functions/lib/book-manuscript.js';

export interface PdfTextItem {
  str: string;
  /** the item's baseline, from the bottom of the page (pdf.js transform[5]) */
  y: number | null;
  /** where the item starts, from the left of the page (pdf.js transform[4]) */
  x?: number | null;
  /** the text's height (pdf.js height, or transform[3]) */
  height?: number;
  hasEOL?: boolean;
}

interface Line {
  text: string;
  y: number | null;
  /** the line's left edge (its leftmost item) */
  x: number | null;
  h: number;
}

function finite(v: unknown): v is number {
  return typeof v === 'number' && isFinite(v);
}

function linesOf(items: PdfTextItem[]): Line[] {
  const raw: Line[] = [];
  let cur: Line | null = null;
  let eol = false;
  for (const it of items) {
    const s = String(it.str || '');
    const y = finite(it.y) ? it.y : null;
    const x = finite(it.x) ? it.x : null;
    const h = Math.abs(Number(it.height) || 0);
    const near = (l: Line) => Math.abs((l.y as number) - (y as number)) <= Math.max(1, (h || l.h || 10) * 0.3);
    /* the same line: by height when both are known, else until an item says its line ended */
    const sameLine = !!cur && (y !== null && cur.y !== null ? near(cur) : !eol);
    if (!s.trim()) {
      /* an empty or blank item only says where a line ends or a space falls: a space between two words of this line
         is kept; nothing else of it counts */
      if (s && cur && sameLine && !/\s$/.test(cur.text)) cur.text += ' ';
      if (it.hasEOL) eol = true;
      continue;
    }
    if (!sameLine) {
      if (cur) raw.push(cur);
      cur = { text: '', y, x, h };
    }
    const line = cur as Line;
    line.text += s;
    if (h > line.h) line.h = h;
    if (line.y === null && y !== null) line.y = y;
    if (x !== null && (line.x === null || x < line.x)) line.x = x;
    eol = !!it.hasEOL;
  }
  if (cur) raw.push(cur);
  return raw.map((l) => ({ ...l, text: l.text.replace(/[ \t ]+/g, ' ').trim() })).filter((l) => l.text);
}

/** a running head or a page number's words, the numbers aside */
function furnitureKey(text: string): string {
  return text.toLowerCase().replace(/\d+/g, '#').replace(/\s+/g, ' ').trim();
}
const FOLIO = /^(page\s*)?(#|[ivxlcdm]+)(\s*(of|\/)\s*#)?$/i;

function median(v: number[]): number {
  if (!v.length) return 0;
  const s = [...v].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

const ENDS_SENTENCE = /[.!?:;"”’)\]…]$/;

/**
 * Is line i a paragraph's indented first line: it starts between 0.8 and 6 of the type's heights right of the column's
 * margin (the leftmost line near it in its column), and it does not go on from a line at the same indent that left its
 * sentence open (the lines of an indented block quote).
 */
function indentedAt(lines: Line[], i: number): boolean {
  const l = lines[i];
  if (l.x === null) return false;
  const em = l.h || 10;
  let margin = l.x;
  for (let k = Math.max(0, i - 4); k <= Math.min(lines.length - 1, i + 4); k++) {
    const o = lines[k];
    if (o.x !== null && Math.abs(o.x - l.x) < em * 8 && o.x < margin) margin = o.x;
  }
  const d = l.x - margin;
  if (d < em * 0.8 || d > em * 6) return false;
  const prev = lines[i - 1];
  if (prev && prev.x !== null && Math.abs(prev.x - l.x) < em * 0.3 && !ENDS_SENTENCE.test(prev.text)) return false;
  return true;
}

/** the text of a PDF's pages: paragraphs separated by an empty line */
export function pdfItemsToText(pages: PdfTextItem[][]): string {
  const pageLines = pages.map(linesOf);

  /* running heads and page numbers: the first two and last two lines of each page, the same on several pages */
  const edgeCount = new Map<string, number>();
  pageLines.forEach((lines) => {
    const seen = new Set<string>();
    [...lines.slice(0, 2), ...lines.slice(-2)].forEach((l) => {
      const k = furnitureKey(l.text);
      if (!seen.has(k)) {
        seen.add(k);
        edgeCount.set(k, (edgeCount.get(k) || 0) + 1);
      }
    });
  });
  const repeatsOn = pageLines.length >= 3 ? 3 : 2;
  const isFurniture = (l: Line, i: number, lines: Line[]) => {
    const atEdge = i < 2 || i >= lines.length - 2;
    if (!atEdge) return false;
    const k = furnitureKey(l.text);
    if (FOLIO.test(k)) return true;
    return pageLines.length > 1 && (edgeCount.get(k) || 0) >= repeatsOn && l.text.split(/\s+/).length <= 12;
  };

  /* paragraphs on each page */
  const pageParas: Array<{ paras: string[][]; lastLine: string; typicalLen: number; startsIndented: boolean; indents: number }> = pageLines.map((all) => {
    const lines = all.filter((l, i) => !isFurniture(l, i, all));
    const gaps: number[] = [];
    for (let i = 1; i < lines.length; i++) {
      const a = lines[i - 1].y;
      const b = lines[i].y;
      if (a !== null && b !== null && Math.abs(a - b) > 0.5) gaps.push(Math.abs(a - b));
    }
    /* the page's line spacing: the smallest gaps between lines (a paragraph's own lines); when even those are far more
       than the type's height, every line is a paragraph of its own and the spacing is taken from the type */
    const h = median(lines.map((l) => l.h).filter((x) => x > 0)) || 10;
    const g0 = gaps.length ? Math.min(...gaps) : 0;
    let usual = g0 ? median(gaps.filter((g) => g <= g0 * 1.3)) : h * 1.2;
    if (usual > h * 2.4) usual = h * 1.25;
    const paras: string[][] = [];
    let indents = 0;
    lines.forEach((l, i) => {
      const prev = lines[i - 1];
      let breakHere = i === 0;
      if (!breakHere && prev && prev.y !== null && l.y !== null) {
        const gap = Math.abs(prev.y - l.y);
        if (gap > usual * 1.4 + 0.5 || l.y > prev.y + usual * 0.5) breakHere = true; // a clear gap, or a new column
      }
      if (!breakHere && indentedAt(lines, i)) {
        breakHere = true;
        indents += 1;
      }
      if (breakHere) paras.push([l.text]);
      else paras[paras.length - 1].push(l.text);
    });
    const lens = lines.map((l) => l.text.length);
    return {
      paras,
      lastLine: lines.length ? lines[lines.length - 1].text : '',
      typicalLen: median(lens),
      startsIndented: lines.length > 1 && indentedAt(lines, 0),
      indents,
    };
  });
  /* a text whose paragraphs open with an indent: a page that opens with a line at the margin goes on with the paragraph
     before, even after a full stop at the foot of the page (unless that line stands alone, short, as a heading does) */
  const byIndent = pageParas.some((pg) => pg.indents > 0);
  /* how long a full line is, across the whole text */
  const fullLine = median(pageLines.flat().map((l) => l.text.length));

  /* across page breaks: a paragraph whose last line does not end a sentence goes on, unless the next page opens with an
     indented line (a new paragraph) */
  const out: string[][] = [];
  pageParas.forEach((pg, pi) => {
    pg.paras.forEach((p, k) => {
      const prevPage = pageParas[pi - 1];
      if (k === 0 && pi > 0 && out.length && prevPage && prevPage.lastLine && !pg.startsIndented) {
        const last = prevPage.lastLine;
        const first = p[0] || '';
        const standsAlone = p.length === 1 && first.length < fullLine * 0.7 && !ENDS_SENTENCE.test(first);
        const runsOn =
          (!ENDS_SENTENCE.test(last) && (/^[a-z]/.test(first) || last.length >= prevPage.typicalLen * 0.6)) ||
          (byIndent && !standsAlone && last.length >= fullLine * 0.85);
        if (runsOn) {
          out[out.length - 1].push(...p);
          return;
        }
      }
      out.push([...p]);
    });
  });

  return out
    .map((lines) =>
      lines.reduce((acc, line) => {
        if (!acc) return line;
        /* a word broken at a line end keeps its hyphen and joins the next line without a space */
        return /\p{L}-$/u.test(acc) && /^\p{Ll}/u.test(line) ? acc + line : `${acc} ${line}`;
      }, '')
    )
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n\n');
}

/* ---------- a text's paragraphs and their kinds ---------- */

export type ManuscriptKind = 'heading' | 'subheading' | 'body' | 'caption' | 'quote';

export interface ManuscriptBlock {
  /** the paragraph's words exactly as in the text (only the whitespace around it left out) */
  text: string;
  kind: ManuscriptKind;
}

interface ManuscriptRules {
  KINDS: ManuscriptKind[];
  paragraphsOf(text: string): string[];
  guessKind(block: string, prevKind: string, isFirst: boolean): ManuscriptKind;
  styledKind(text: string, kind: string): ManuscriptKind;
}
const M = manuscript as unknown as ManuscriptRules;

/** the key a paragraph's kind is kept under (its words, whitespace aside) */
export function kindKey(text: string): string {
  return String(text || '').replace(/\s+/g, ' ').trim();
}

/**
 * A text's paragraphs with their kinds, as the manuscript import reads them (lib/book-manuscript.js): cut at empty
 * lines (a block whose lines are paragraphs themselves at each line); a kind a file gave (a Word file's styles, in
 * `known` by kindKey) wins over a guess from the words.
 */
export function manuscriptBlocks(raw: string, known?: Map<string, ManuscriptKind>): ManuscriptBlock[] {
  let prev = '';
  return M.paragraphsOf(raw).map((text, i) => {
    const given = known?.get(kindKey(text));
    const kind = given ? M.styledKind(text, given) : M.guessKind(text, prev, i === 0);
    prev = kind;
    return { text, kind };
  });
}
