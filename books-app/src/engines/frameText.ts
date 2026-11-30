import type React from 'react';
import type { BookElement, TextStyle } from '../types/bookstudio';
import { drawnTextFill, drawnTextOf, paragraphExtraMm, paragraphsForDrawing } from './textEngine';
import { PT_TO_MM } from './textMeasure';

/* =====================================================================================================================
   A text frame's words on screen: ONE way of drawing them, used by the page (BookCanvas FrameArt, Preview, the turning
   leaf), the template previews (PagePreview) and the on-page text editor (TextFrameEditor), so the words being typed
   sit exactly where the drawn words sit — same font, size, weight, style, leading, tracking, colour, alignment,
   columns and gap, paragraph gaps, inset, vertical alignment, text rendering and wrapping, at any zoom and rotation
   (design team feedback, 30 Nov 2026: "text editor should appear same as preview while editing").

   How the words are drawn (textEngine measures exactly this):
   - each paragraph is a block; a paragraph break is an empty line in the words (two returns or more, textEngine's
     paragraphsForDrawing); every paragraph after the first opens with that empty line, drawn by the stylesheet
     (index.css, .bs-frame-text: never a character the caret can stop on), and the Paragraph Gap beyond it (a margin);
     further empty lines are kept as lines;
   - whitespace after the last word draws nothing and is not drawn;
   - the box is clipped, never scrolled (overflow: clip), so typing past the end never moves the words;
   - words that fit: the block is as tall as its words, its columns balanced, at the top, middle or bottom;
   - words that don't fit (QA, 30 Nov 2026: an overflowing two-column frame hid words in the middle, and a middle- or
     bottom-aligned one lost its first lines): exactly what the PDF prints (textEngine drawnTextFill, layoutTextLines).
     The block is the frame's height, laid from the top, its columns filled one after another (column-fill: auto, no
     orphan or widow rule, as the fit measures them); the lines that don't fit go to a column past the last one, never
     drawn (clip-path), and typing there never scrolls the canvas (TextFrameEditor).
     The box's vertical alignment is "safe", so a block taller than the frame always keeps its first line.

   The editor maps what is on the page back to the frame's plain words exactly (editStateOf / applyEditorText): the
   words not typed over keep every character they had, a new paragraph is the words' own empty line ("\n\n"), and a
   line break (Shift+Enter) is one return.
   ===================================================================================================================== */

/** the class the stylesheet's paragraph rule hangs on (index.css) */
export const FRAME_TEXT_CLASS = 'bs-frame-text';

/* "safe" alignment where the browser has it (Chrome 115, Safari 17.6, Firefox): without it the plain value, which only
   differs for a block taller than the frame by the fit's tolerance (a hair) */
const SAFE =
  typeof CSS === 'undefined' || typeof CSS.supports !== 'function' || CSS.supports('justify-content', 'safe center') ? 'safe ' : '';

/** the box a frame's words sit in: the inset on every side, the words at its top, middle or bottom; clipped */
export function frameTextBoxStyle(style: TextStyle, pxPerMm: number): React.CSSProperties {
  return {
    width: '100%',
    height: '100%',
    display: 'flex',
    flexDirection: 'column',
    // clip, not hidden: a box that can be scrolled is scrolled by the browser to show the caret
    overflow: 'clip',
    padding: `${(style.insetMm || 0) * pxPerMm}px`,
    // safe: a block taller than the box keeps its first line at the top (as the PDF lays it), never cut off above
    justifyContent:
      style.verticalAlign === 'middle' ? `${SAFE}center` : style.verticalAlign === 'bottom' ? `${SAFE}flex-end` : 'flex-start',
  };
}

/** the words' own style (drawn or being typed): the frame's type, columns and paragraph gap at this zoom, and how its
    block is filled (`pageNumber`: a page number frame's own number, as drawn) */
export function frameTextStyle(el: BookElement, pxPerMm: number, pageNumber?: number): React.CSSProperties {
  const ts = el.textStyle as TextStyle;
  const fill = drawnTextFill(el, pageNumber);
  const gapMm = Number(ts.columnGapMm) || 5;
  return {
    width: '100%',
    fontFamily: `"${ts.fontFamily}", serif`,
    fontSize: `${(ts.fontSizePt / 72) * 25.4 * pxPerMm}px`,
    fontWeight: ts.fontWeight,
    fontStyle: ts.fontStyle || 'normal',
    color: ts.color,
    lineHeight: ts.lineHeight,
    letterSpacing: `${ts.letterSpacingEm}em`,
    textAlign: ts.textAlign,
    textTransform: ts.textTransform || 'none',
    columnCount: Math.max(1, Math.round(Number(ts.columns) || 1)),
    columnGap: `${gapMm * pxPerMm}px`,
    whiteSpace: 'pre-wrap',
    // the font's own widths at every zoom, as the fit is measured (no rounding to screen pixels)
    textRendering: 'geometricPrecision',
    // an editable box is given break-word and after-white-space by the browser: the page has neither
    overflowWrap: 'normal',
    lineBreak: 'auto',
    // what a paragraph gap adds beyond the empty line between paragraphs (index.css .bs-frame-text)
    ['--bs-para-gap' as string]: `${paragraphExtraMm(el.textStyle) * pxPerMm}px`,
    // words that don't fit: the frame's height, the columns filled in order; the lines that don't fit go to a column
    // past the last one, which is never drawn (cut off across, half a gap out: the glyphs of the lines that fit are
    // drawn whole, above and below, as the PDF draws them up to the frame's edge)
    ...(fill.overflow
      ? {
          height: `${fill.blockHeightMm * pxPerMm}px`,
          flexShrink: 0,
          columnFill: 'auto',
          orphans: 1,
          widows: 1,
          clipPath: `inset(-${lineGlyphRoomPx(ts, pxPerMm)}px -${(gapMm / 2) * pxPerMm}px)`,
        }
      : {}),
  } as React.CSSProperties;
}

/* how far a line's glyphs may reach above or below its line box (a tight leading, accents): one type size */
function lineGlyphRoomPx(ts: TextStyle, pxPerMm: number): number {
  return Math.max(1, (Number(ts.fontSizePt) || 0) * PT_TO_MM * pxPerMm);
}

/** the words a frame shows: a page number frame its page's number (textEngine's drawnTextOf) */
export function shownTextOf(el: BookElement, pageNumber: number): string {
  return drawnTextOf(el, pageNumber);
}

/* the whitespace a line ends in (CSS collapses or hangs it; never a no-break space) */
const TRAILING_SPACE = /[ \t\n\r\f]+$/;

/**
 * The words as the blocks drawn (and typed into): one per paragraph, as textEngine's paragraphsForDrawing cuts them;
 * every block after the first without the empty line it opens with (the stylesheet draws it); the last block without
 * the whitespace after its last word. There is always at least one block.
 */
export function textBlocksOf(shown: string): string[] {
  const blocks = paragraphsForDrawing(shown);
  blocks[blocks.length - 1] = blocks[blocks.length - 1].replace(TRAILING_SPACE, '');
  return blocks.map((b, i) => (i > 0 && b.charCodeAt(0) === 10 ? b.slice(1) : b));
}

/* ---------- the editor's words and the frame's words ---------- */

/** what the editor shows (`canon`, its blocks joined by an empty line) and where each of its characters is in the
    frame's words (`map`, rising): the editor's text is the words with only invisible whitespace left out */
export interface EditState {
  model: string;
  canon: string;
  map: number[];
}

/** the editor's text for these words: its blocks joined by the paragraph break they stand for */
export function canonOf(model: string): string {
  return textBlocksOf(model).join('\n\n');
}

export function editStateOf(model: string): EditState {
  const canon = canonOf(model);
  const map = new Array<number>(canon.length);
  // the editor's text is the words with whitespace left out: each of its characters is found in order
  let j = 0;
  for (let i = 0; i < canon.length; i++) {
    const c = canon.charCodeAt(i);
    while (j < model.length && model.charCodeAt(j) !== c) j++;
    map[i] = j++;
  }
  return { model, canon, map };
}

/**
 * The frame's words after the editor's text became `next`: the one changed stretch (what differs between the two,
 * from the first and the last character that differ) is replaced in the words; everything else, whitespace the editor
 * does not show included, stays as it was. `next` equal to the editor's text gives the same state (the same words).
 */
export function applyEditorText(state: EditState, next: string): EditState {
  const a = state.canon;
  if (a === next) return state;
  const max = Math.min(a.length, next.length);
  let p = 0;
  while (p < max && a.charCodeAt(p) === next.charCodeAt(p)) p++;
  let s = 0;
  while (s < max - p && a.charCodeAt(a.length - 1 - s) === next.charCodeAt(next.length - 1 - s)) s++;
  const aEnd = a.length - s;
  const inserted = next.slice(p, next.length - s);
  let from: number;
  let to: number;
  if (aEnd > p) {
    from = state.map[p];
    to = state.map[aEnd - 1] + 1;
  } else {
    // typed in: straight after the character before (before any whitespace the editor does not show)
    from = to = p > 0 ? state.map[p - 1] + 1 : 0;
  }
  const model = state.model.slice(0, from) + inserted + state.model.slice(to);
  const delta = inserted.length - (to - from);
  const map = state.map.slice(0, p);
  for (let i = 0; i < inserted.length; i++) map.push(from + i);
  for (let i = aEnd; i < a.length; i++) map.push(state.map[i] + delta);
  return { model, canon: next, map };
}

/** a node of the editor's page (the DOM's, or a test's stand-in) */
export interface EditorNode {
  nodeType: number;
  nodeName: string;
  data?: string | null;
  childNodes: ArrayLike<EditorNode>;
}

const BLOCK_TAGS = new Set(['DIV', 'P', 'LI', 'BLOCKQUOTE', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'PRE']);
function isBlock(n: EditorNode): boolean {
  return n.nodeType === 1 && BLOCK_TAGS.has(n.nodeName.toUpperCase());
}

/* a block's characters: its text, a <br> a return, a block inside it on a line of its own */
function charsOf(n: EditorNode): string {
  if (n.nodeType === 3) return n.data || '';
  if (n.nodeType !== 1) return '';
  if (n.nodeName.toUpperCase() === 'BR') return '\n';
  let out = '';
  const kids = n.childNodes;
  for (let i = 0; i < kids.length; i++) {
    const k = kids[i];
    const t = charsOf(k);
    out += isBlock(k) && out && !out.endsWith('\n') ? '\n' + t : t;
  }
  return out;
}

/* a return at the very end of a block draws no line (the browser keeps one there so the caret has a line to sit on) */
function shownOfBlock(chars: string): string {
  return chars.endsWith('\n') ? chars.slice(0, -1) : chars;
}

/**
 * The editor's text from what is on the page: its blocks (a run of text straight in the editor counts as one) joined
 * by the paragraph break they stand for.
 */
export function textFromEditor(root: EditorNode): string {
  const blocks: string[] = [];
  let run: string | null = null;
  const kids = root.childNodes;
  for (let i = 0; i < kids.length; i++) {
    const k = kids[i];
    if (isBlock(k)) {
      if (run !== null) blocks.push(shownOfBlock(run));
      run = null;
      blocks.push(shownOfBlock(charsOf(k)));
    } else {
      run = (run ?? '') + charsOf(k);
    }
  }
  if (run !== null) blocks.push(shownOfBlock(run));
  return blocks.join('\n\n');
}

/** pasted or dropped words as editing steps: text, a line break (one return) or a new paragraph (an empty line, two
    returns or more: each return beyond two is an empty line at the new paragraph's start) */
export type PasteStep = { kind: 'text'; text: string } | { kind: 'lineBreak' } | { kind: 'paragraph' };

export function pasteStepsOf(text: string): PasteStep[] {
  const t = String(text || '').replace(/\r\n?/g, '\n');
  const steps: PasteStep[] = [];
  const re = /[ \t\f]*\n(?:[ \t\f]*\n)*/g;
  let at = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(t))) {
    const returns = (m[0].match(/\n/g) || []).length;
    const before = t.slice(at, m.index);
    if (returns === 1) {
      // a line break keeps the spaces before it, as typed
      const run = before + m[0].slice(0, m[0].indexOf('\n'));
      if (run) steps.push({ kind: 'text', text: run });
      steps.push({ kind: 'lineBreak' });
    } else {
      if (before) steps.push({ kind: 'text', text: before });
      steps.push({ kind: 'paragraph' });
      for (let i = 2; i < returns; i++) steps.push({ kind: 'lineBreak' });
    }
    at = m.index + m[0].length;
  }
  if (at < t.length) steps.push({ kind: 'text', text: t.slice(at) });
  return steps;
}
