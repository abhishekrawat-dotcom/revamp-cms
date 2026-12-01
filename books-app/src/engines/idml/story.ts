/* Stories/Story_*.xml: a text frame's words (IDML spec §10.4).
   The editor's words are cut into paragraphs exactly as BookCanvas draws them (textEngine paragraphsForDrawing): a
   paragraph break is a run of two returns or more; a single return is a line break inside its paragraph.
     - each paragraph is a ParagraphStyleRange with one CharacterStyleRange; <Br/> ends every paragraph but the last;
     - a line break inside a paragraph is U+2028 (InDesign's forced line break);
     - the space between paragraphs is Space Before: the editor draws one empty line, and the Paragraph Gap beyond it,
       so Space Before is the larger of the leading and the gap, plus a line for each return past two (InDesign leaves
       Space Before out at the top of a frame or column, as the editor leaves the gap out there);
     - empty lines before the first words stay as line breaks (the editor draws them as lines);
     - whitespace after the last word is left out (the editor draws nothing for it);
     - a page number frame's {{page}} (its first one, as the editor replaces it) is InDesign's auto page number,
       <?ACE 18?>, so every page, and a master page's frame, shows its own number. */
import type { BookElement, TextStyle } from '../../types/bookstudio';
import { layoutTextLines } from '../textEngine';
import { PT_TO_MM } from '../textMeasure';
import {
  characterOverrides,
  NO_CHARACTER_STYLE,
  paragraphOverrides,
  roleOf,
  roleStyleSelf,
  type TextLook,
  type TypeBook,
} from './typeStyles';
import { attrs, escText } from './xml';

/** stands in for the auto page number until the text is escaped (a private-use character no one types) */
const PAGE_MARK = '\uE018';
const LINE_SEPARATOR = '\u2028';

export interface StoryParagraph {
  /** the paragraph's words, its line breaks as "\n" */
  text: string;
  /** returns before it (0 for the first paragraph; 2 or more after) */
  returnsBefore: number;
}

/** the words cut into paragraphs as BookCanvas draws them */
export function storyParagraphs(text: string): StoryParagraph[] {
  const t = String(text ?? '').replace(/\r\n?/g, '\n');
  const out: StoryParagraph[] = [];
  const re = /[ \t\r\f]*\n(?:[ \t\r\f]*\n)+/g;
  let at = 0;
  let before = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(t))) {
    // empty lines before the first words are that paragraph's own (drawn as lines, never as a gap)
    if (!out.length && !t.slice(0, m.index).trim()) continue;
    out.push({ text: t.slice(at, m.index), returnsBefore: before });
    before = (m[0].match(/\n/g) || []).length;
    at = m.index + m[0].length;
  }
  out.push({ text: t.slice(at), returnsBefore: before });
  while (out.length > 1 && !out[out.length - 1].text.trim()) out.pop();
  out[out.length - 1].text = out[out.length - 1].text.replace(/[ \t\n\r\f]+$/, '');
  return out;
}

/** a frame's words as its story holds them: a page number frame's first {{page}} is the auto page number */
export function storySource(el: BookElement): { text: string; pageNumber: boolean } {
  const raw = String(el.text ?? '').replace(new RegExp(PAGE_MARK, 'g'), '');
  if (el.type !== 'pageNumber') return { text: raw, pageNumber: false };
  const t = raw || '{{page}}';
  const i = t.indexOf('{{page}}');
  if (i < 0) return { text: t, pageNumber: false };
  return { text: t.slice(0, i) + PAGE_MARK + t.slice(i + '{{page}}'.length), pageNumber: true };
}

function contentXml(text: string): string {
  return escText(text.replace(/\n/g, LINE_SEPARATOR))
    .replace(/\u2028/g, '&#x2028;')
    .replace(new RegExp(PAGE_MARK, 'g'), '<?ACE 18?>');
}

/** a story's XML for a text frame */
export function storyXml(self: string, el: BookElement, look: TextLook, types: TypeBook): string {
  const role = roleOf(el);
  const base = types.base(role, look);
  types.addFont(look);
  const pOver = paragraphOverrides(look, base);
  const cOver = characterOverrides(look, base);
  const lh = look.leadingPt;
  const gap = look.spaceBeforePt;
  const baseGap = base.spaceBeforePt;
  const src = storySource(el);
  const paras = storyParagraphs(src.text);
  const ranges = paras
    .map((p, i) => {
      const sb = i === 0 ? baseGap : gap + Math.max(0, p.returnsBefore - 2) * lh;
      const pa: Record<string, string | number> = { AppliedParagraphStyle: roleStyleSelf(role), ...pOver };
      if (Math.abs(sb - baseGap) > 1e-6) pa.SpaceBefore = sb;
      const props = cOver.props ? `<Properties>${cOver.props}</Properties>` : '';
      const content = p.text ? `<Content>${contentXml(p.text)}</Content>` : '';
      const br = i < paras.length - 1 ? '<Br/>' : '';
      return (
        `\t\t<ParagraphStyleRange${attrs(pa)}>\n` +
        `\t\t\t<CharacterStyleRange${attrs({ AppliedCharacterStyle: NO_CHARACTER_STYLE, ...cOver.attrs })}>${props}${content}${br}</CharacterStyleRange>\n` +
        `\t\t</ParagraphStyleRange>\n`
      );
    })
    .join('');
  return (
    `\t<Story Self="${self}" AppliedTOCStyle="n" TrackChanges="false" StoryTitle="$ID/" AppliedNamedGrid="n">\n` +
    `\t\t<StoryPreference OpticalMarginAlignment="false" OpticalMarginSize="12" FrameType="TextFrameType" StoryOrientation="Horizontal" StoryDirection="LeftToRightDirection"/>\n` +
    ranges +
    `\t</Story>\n`
  );
}

/** where the editor draws a line's baseline below its line box's top, in mm: CSS half-leading, then the font's
    ascent (the metrics the canvas lays out with) */
export function baselineInLineMm(style: TextStyle): number {
  const probe: BookElement = {
    id: '__idml_probe',
    name: '',
    type: 'text',
    xMm: 0,
    yMm: 0,
    widthMm: 2000,
    heightMm: 2000,
    rotation: 0,
    opacity: 1,
    locked: false,
    hidden: false,
    zIndex: 0,
    text: 'Hg',
    textStyle: { ...style, columns: 1, insetMm: 0, verticalAlign: 'top', paragraphSpacingMm: 0, textAlign: 'left', letterSpacingEm: 0, textTransform: 'none' },
  };
  try {
    const laid = layoutTextLines(probe);
    if (laid.lines.length) return laid.lines[0].baselineMm - laid.lines[0].yMm;
  } catch {
    /* no measure: the usual metrics below */
  }
  const size = (Number(style.fontSizePt) || 0) * PT_TO_MM;
  const lh = size * (Number(style.lineHeight) || 1.4);
  return (lh - size) / 2 + 0.8 * size;
}

/** the story's words as InDesign reads them back: <Br/> a paragraph break ("\n\n"), U+2028 a line break ("\n"),
    the auto page number as "{{page}}" (for the package's own checks) */
export function plainOfStoryXml(xml: string): string {
  const paras: string[] = [];
  let cur = '';
  const re = /<Content>([\s\S]*?)<\/Content>|<Br\/>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) {
    if (m[0] === '<Br/>') {
      paras.push(cur);
      cur = '';
    } else {
      cur += m[1]
        .replace(/<\?ACE 18\?>/g, '{{page}}')
        .replace(/&#x2028;/g, '\n')
        .replace(/\u2028/g, '\n')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
        .replace(/&amp;/g, '&');
    }
  }
  paras.push(cur);
  return paras.join('\n\n');
}
