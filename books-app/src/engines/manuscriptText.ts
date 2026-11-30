/* A PDF's words as a manuscript (design team feedback, 30 Nov 2026): services/api.ts pdfText reads each page's text
   items with EventSphere's PDF reader and passes them here. Pure, so a test can bundle it alone.
     - lines are the items at one height; a paragraph starts where the gap to the next line is clearly larger than the
       page's usual line spacing (its median gap), not at a fixed 18 pt, so loosely set text is not cut at every line;
     - running heads and page numbers (the same words at the top or bottom of page after page, the number aside) are
       left out;
     - a paragraph that runs over a page break is joined again when its last line does not end a sentence. */

export interface PdfTextItem {
  str: string;
  /** the item's baseline, from the bottom of the page (pdf.js transform[5]) */
  y: number | null;
  /** the text's height (pdf.js height, or transform[3]) */
  height?: number;
  hasEOL?: boolean;
}

interface Line {
  text: string;
  y: number | null;
  h: number;
  /** an empty line came before it */
  afterBlank: boolean;
}

function linesOf(items: PdfTextItem[]): Line[] {
  const raw: Line[] = [];
  let cur: Line | null = null;
  let eol = false;
  for (const it of items) {
    const s = String(it.str || '');
    const y = typeof it.y === 'number' && isFinite(it.y) ? it.y : null;
    const h = Math.abs(Number(it.height) || 0);
    const sameLine = !!cur && !eol && (y === null || cur.y === null || Math.abs(cur.y - y) <= Math.max(1, (h || cur.h || 10) * 0.3));
    if (!sameLine) {
      if (cur) raw.push(cur);
      cur = { text: '', y, h, afterBlank: false };
    }
    cur!.text += s;
    if (h > cur!.h) cur!.h = h;
    if (cur!.y === null && y !== null) cur!.y = y;
    eol = !!it.hasEOL;
  }
  if (cur) raw.push(cur);
  /* an empty line between two lines of words is a paragraph break */
  const out: Line[] = [];
  let blank = false;
  for (const l of raw) {
    const text = l.text.replace(/[ \t\u00a0]+/g, ' ').trim();
    if (!text) {
      blank = out.length > 0;
      continue;
    }
    out.push({ ...l, text, afterBlank: blank });
    blank = false;
  }
  return out;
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
  const pageParas: Array<{ paras: string[][]; lastLine: string; typicalLen: number }> = pageLines.map((all) => {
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
    lines.forEach((l, i) => {
      const prev = lines[i - 1];
      let breakHere = i === 0 || l.afterBlank;
      if (!breakHere && prev && prev.y !== null && l.y !== null) {
        const gap = Math.abs(prev.y - l.y);
        if (gap > usual * 1.4 + 0.5 || l.y > prev.y + usual * 0.5) breakHere = true; // a clear gap, or a new column
      }
      if (breakHere) paras.push([l.text]);
      else paras[paras.length - 1].push(l.text);
    });
    const lens = lines.map((l) => l.text.length);
    return { paras, lastLine: lines.length ? lines[lines.length - 1].text : '', typicalLen: median(lens) };
  });

  /* across page breaks: a paragraph whose last line does not end a sentence goes on */
  const out: string[][] = [];
  pageParas.forEach((pg, pi) => {
    pg.paras.forEach((p, k) => {
      const prevPage = pageParas[pi - 1];
      if (k === 0 && pi > 0 && out.length && prevPage && prevPage.lastLine) {
        const last = prevPage.lastLine;
        const first = p[0] || '';
        const runsOn = !ENDS_SENTENCE.test(last) && (/^[a-z]/.test(first) || last.length >= prevPage.typicalLen * 0.6);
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
