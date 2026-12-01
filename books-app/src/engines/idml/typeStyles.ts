/* Type: Resources/Styles.xml and Resources/Fonts.xml (IDML spec §6.1, §6.4).
   - One paragraph style per type role (Display, Heading, Subheading, Body, Caption, Quote, Folio, Running head). Each
     is the look most of that role's frames have in this book (so most text carries no overrides); a role no frame
     uses takes the design system's size, in its family when the text uses that family, else in the Body style's font
     (never a font style no text uses: InDesign would ask for it as a missing font).
   - A frame whose look differs from its role's style gets local overrides: paragraph ones on the
     ParagraphStyleRange, character ones on the CharacterStyleRange (the font and leading as <Properties>).
   - Mapping: the Google family is the AppliedFont; the weight and italic become InDesign's style name ("SemiBold
     Italic", the names Google's own font files carry); leading = line height × size; tracking = letter spacing in em
     × 1000; capitals = AllCaps; alignment; no ligatures where letters are spaced (Chrome sets none then).
   - Every style sets the Adobe Single-line Composer and no hyphenation: the editor breaks lines one at a time and never
     hyphenates, so this is InDesign's closest setting (README.txt says the type can still reflow). */
import type { BookElement, DesignSystem, TextStyle } from '../../types/bookstudio';
import { fontStyleName } from '../exportGate';
import { SwatchBook, type SwatchUse } from './swatches';
import { attrs, escAttr, escText, num, pt } from './xml';

export type RoleKey = 'display' | 'heading' | 'subheading' | 'body' | 'caption' | 'quote' | 'folio' | 'running_head';

export const ROLE_ORDER: RoleKey[] = ['display', 'heading', 'subheading', 'body', 'caption', 'quote', 'folio', 'running_head'];

const ROLE_NAME: Record<RoleKey, string> = {
  display: 'Display',
  heading: 'Heading',
  subheading: 'Subheading',
  body: 'Body',
  caption: 'Caption',
  quote: 'Quote',
  folio: 'Folio',
  running_head: 'Running head',
};

/** a paragraph style's Self */
export function roleStyleSelf(role: RoleKey): string {
  return `ParagraphStyle/${ROLE_NAME[role]}`;
}

export const NO_CHARACTER_STYLE = 'CharacterStyle/$ID/[No character style]';
export const NO_PARAGRAPH_STYLE = 'ParagraphStyle/$ID/[No paragraph style]';
export const NORMAL_PARAGRAPH_STYLE = 'ParagraphStyle/$ID/NormalParagraphStyle';
export const OBJECT_STYLE_NONE = 'ObjectStyle/$ID/[None]';

/** the frames whose words are drawn (BookCanvas: text, header, footer, page number and logo frames with a style) */
export function isTextFrame(el: BookElement): boolean {
  return (el.type === 'text' || el.type === 'header' || el.type === 'footer' || el.type === 'pageNumber' || el.type === 'logo') && !!el.textStyle;
}

/** a frame's type role: its own, else what its kind of frame is */
export function roleOf(el: BookElement): RoleKey {
  const r = el.textRole;
  if (r && (ROLE_ORDER as string[]).includes(r)) return r as RoleKey;
  if (el.type === 'pageNumber') return 'folio';
  if (el.type === 'header' || el.type === 'footer') return 'running_head';
  return 'body';
}

/** InDesign's style name for a Google weight and style: "Regular", "Bold", "SemiBold Italic", "Italic" (a weight
    between the named ones takes the nearest hundred: InDesign lists a variable font's named styles only) */
export function inDesignFontStyle(weight: number, italic: boolean): string {
  const w = Math.max(100, Math.min(900, Math.round((Number(weight) || 400) / 100) * 100));
  return fontStyleName({ family: '', weight: w, italic }).trim();
}

/* ---------- the faces a family really has ----------
   A template can ask a family for a weight it doesn't have (DM Serif Display has Regular only; the luxury template's
   headings ask 500 and 600). The browser and the PDF draw the nearest weight it has; InDesign would show the style
   as a missing font. While an export builds its files (withRealFaces, set from the server's list of each family's
   weights) every look is written with the face the family really has, chosen as a browser chooses it. */
export type RealFace = (family: string, weight: number, italic: boolean) => { weight: number; italic: boolean };
let realFace: RealFace | null = null;
export function withRealFaces<T>(resolve: RealFace | null, build: () => T): T {
  const was = realFace;
  realFace = resolve;
  try {
    return build();
  } finally {
    realFace = was;
  }
}

/** the weight a browser draws for `want` from the weights a family has (CSS Fonts 4, font matching: 400 looks up to
    500 first, 500 down to 400 first, lighter than 400 looks lighter first, heavier than 500 heavier first) */
export function nearestWeight(want: number, have: number[]): number {
  const list = Array.from(new Set(have.filter((w) => Number.isFinite(w) && w > 0))).sort((a, b) => a - b);
  if (!list.length || list.includes(want)) return want;
  const below = list.filter((w) => w < want).reverse();
  const above = list.filter((w) => w > want);
  if (want >= 400 && want <= 500) {
    const upTo500 = above.filter((w) => w <= 500);
    if (upTo500.length) return upTo500[0];
    if (below.length) return below[0];
    return above[0];
  }
  if (want < 400) return below.length ? below[0] : above[0];
  return above.length ? above[0] : below[0];
}

/** a text frame's look, as InDesign sets it */
export interface TextLook {
  font: string;
  fontStyle: string;
  sizePt: number;
  leadingPt: number;
  tracking: number;
  fill: SwatchUse;
  justification: 'LeftAlign' | 'CenterAlign' | 'RightAlign' | 'LeftJustified';
  capitalization: 'Normal' | 'AllCaps';
  ligatures: boolean;
  /** Space Before a paragraph after one paragraph break: the larger of the leading and the paragraph gap */
  spaceBeforePt: number;
}

const JUSTIFY: Record<string, TextLook['justification']> = {
  left: 'LeftAlign',
  center: 'CenterAlign',
  right: 'RightAlign',
  justify: 'LeftJustified',
};

export function lookOf(style: TextStyle, swatches: SwatchBook): TextLook {
  const size = Math.max(0, Number(style.fontSizePt) || 0);
  const lh = Number(style.lineHeight) || 1.4;
  const tracking = (Number(style.letterSpacingEm) || 0) * 1000;
  const font = String(style.fontFamily || '').trim() || 'Minion Pro';
  const asked = { weight: Number(style.fontWeight) || 400, italic: style.fontStyle === 'italic' };
  const face = realFace ? realFace(font, asked.weight, asked.italic) : asked;
  return {
    font,
    fontStyle: inDesignFontStyle(face.weight, face.italic),
    sizePt: size,
    leadingPt: size * lh,
    tracking,
    fill: swatches.use(style.color || '#1C1917'),
    justification: JUSTIFY[style.textAlign] || 'LeftAlign',
    capitalization: style.textTransform === 'uppercase' ? 'AllCaps' : 'Normal',
    ligatures: Math.abs(tracking) < 1e-9,
    spaceBeforePt: Math.max(size * lh, pt(Number(style.paragraphSpacingMm) || 0)),
  };
}

function sameNum(a: number, b: number): boolean {
  return Math.abs(a - b) < 1e-6;
}

/** paragraph-level attributes that differ from the role's style */
export function paragraphOverrides(look: TextLook, base: TextLook): Record<string, string | number> {
  const o: Record<string, string | number> = {};
  if (look.justification !== base.justification) o.Justification = look.justification;
  return o;
}

/** character-level attributes (and <Properties>) that differ from the role's style */
export function characterOverrides(look: TextLook, base: TextLook): { attrs: Record<string, string | number>; props: string } {
  const a: Record<string, string | number> = {};
  let props = '';
  if (look.fontStyle !== base.fontStyle) a.FontStyle = look.fontStyle;
  if (!sameNum(look.sizePt, base.sizePt)) a.PointSize = look.sizePt;
  if (!sameNum(look.tracking, base.tracking)) a.Tracking = look.tracking;
  if (look.fill.self !== base.fill.self) a.FillColor = look.fill.self;
  if (look.capitalization !== base.capitalization) a.Capitalization = look.capitalization;
  if (look.ligatures !== base.ligatures) a.Ligatures = look.ligatures ? 'true' : 'false';
  if (!sameNum(look.leadingPt, base.leadingPt)) props += `<Leading type="unit">${num(look.leadingPt)}</Leading>`;
  if (look.font !== base.font) props += `<AppliedFont type="string">${escText(look.font)}</AppliedFont>`;
  return { attrs: a, props };
}

function lookKey(l: TextLook): string {
  return [l.font, l.fontStyle, num(l.sizePt), num(l.leadingPt), num(l.tracking), l.fill.self, l.justification, l.capitalization, num(l.spaceBeforePt)].join('|');
}

/* a role no frame uses: the design system's font and size for it */
function designLook(role: RoleKey, ds: DesignSystem | undefined, swatches: SwatchBook): TextLook | null {
  const t = ds?.typography;
  if (!t) return null;
  const s = t.scale || ({} as DesignSystem['typography']['scale']);
  const spec: Record<RoleKey, [string, number]> = {
    display: [t.displayFont, s.displayPt],
    heading: [t.headingFont, s.headingPt],
    subheading: [t.headingFont, s.subheadingPt],
    body: [t.bodyFont, s.bodyPt],
    caption: [t.captionFont, s.captionPt],
    quote: [t.quoteFont, s.quotePt],
    folio: [t.numericalFont || t.captionFont, s.folioPt],
    running_head: [t.captionFont, s.captionPt],
  };
  const [font, size] = spec[role];
  if (!font || !(Number(size) > 0)) return null;
  return lookOf(
    {
      fontFamily: font,
      fontSizePt: Number(size),
      fontWeight: 400,
      color: ds?.colors?.ink || '#1C1917',
      lineHeight: role === 'body' || role === 'quote' ? 1.45 : 1.2,
      letterSpacingEm: 0,
      textAlign: 'left',
      verticalAlign: 'top',
      paragraphSpacingMm: 0,
      columns: 1,
      columnGapMm: 5,
      insetMm: 0,
    },
    swatches
  );
}

/** the book's paragraph styles (one per role) and the fonts its text uses */
export class TypeBook {
  readonly styles = new Map<RoleKey, TextLook>();
  /** family -> InDesign style names used */
  private fonts = new Map<string, Set<string>>();

  constructor(frames: BookElement[], ds: DesignSystem | undefined, swatches: SwatchBook) {
    const counts = new Map<RoleKey, Map<string, { look: TextLook; n: number }>>();
    for (const el of frames) {
      if (!isTextFrame(el)) continue;
      const role = roleOf(el);
      const look = lookOf(el.textStyle as TextStyle, swatches);
      const byKey = counts.get(role) || new Map();
      const k = lookKey(look);
      const hit = byKey.get(k) || { look, n: 0 };
      hit.n += 1;
      byKey.set(k, hit);
      counts.set(role, byKey);
    }
    /* the roles the frames use: the look most of them have */
    for (const role of ROLE_ORDER) {
      const byKey = counts.get(role);
      if (!byKey) continue;
      let best: TextLook | null = null;
      let n = -1;
      byKey.forEach((v) => {
        if (v.n > n) {
          n = v.n;
          best = v.look;
        }
      });
      if (best) this.styles.set(role, best);
    }
    /* the others: the design system's family and size, in a font the text already uses (a style of its own would be
       one more font for InDesign to find missing) */
    const usedStyles = new Map<string, Set<string>>();
    for (const el of frames) {
      if (!isTextFrame(el)) continue;
      const l = lookOf(el.textStyle as TextStyle, swatches);
      const set = usedStyles.get(l.font) || new Set<string>();
      set.add(l.fontStyle);
      usedStyles.set(l.font, set);
    }
    const fallback = this.styles.get('body') || Array.from(this.styles.values())[0] || null;
    for (const role of ROLE_ORDER) {
      if (this.styles.has(role) || !fallback) continue;
      const look = designLook(role, ds, swatches);
      if (!look) continue;
      const styles = usedStyles.get(look.font);
      if (styles) {
        if (!styles.has(look.fontStyle)) look.fontStyle = styles.has('Regular') ? 'Regular' : Array.from(styles)[0];
      } else {
        look.font = fallback.font;
        look.fontStyle = fallback.fontStyle;
      }
      this.styles.set(role, look);
    }
    this.styles.forEach((look) => this.addFont(look));
  }

  addFont(look: TextLook): void {
    const set = this.fonts.get(look.font) || new Set<string>();
    set.add(look.fontStyle);
    this.fonts.set(look.font, set);
  }

  /** the role's style, or (a role with no style) the look itself, so nothing is overridden */
  base(role: RoleKey, look: TextLook): TextLook {
    return this.styles.get(role) || look;
  }

  /** every family and style the package's text uses: what README.txt lists and Document fonts holds */
  usedFonts(): Array<{ family: string; styles: string[] }> {
    return Array.from(this.fonts.entries())
      .map(([family, set]) => ({ family, styles: Array.from(set).sort(styleOrder) }))
      .sort((a, b) => a.family.localeCompare(b.family));
  }

  /** the body of Resources/Styles.xml */
  stylesXml(ids: { root: () => string }): string {
    const roles = ROLE_ORDER.filter((r) => this.styles.has(r))
      .map((r) => {
        const l = this.styles.get(r) as TextLook;
        return (
          `\t\t<ParagraphStyle${attrs({
            Self: roleStyleSelf(r),
            Name: ROLE_NAME[r],
            Imported: 'false',
            NextStyle: roleStyleSelf(r),
            FontStyle: l.fontStyle,
            PointSize: l.sizePt,
            Tracking: l.tracking,
            FillColor: l.fill.self,
            Capitalization: l.capitalization,
            Justification: l.justification,
            Ligatures: l.ligatures ? 'true' : 'false',
            KerningMethod: '$ID/Metrics',
            Hyphenation: 'false',
            Composer: 'HL Single',
            SpaceBefore: l.spaceBeforePt,
            SpaceAfter: 0,
            FirstLineIndent: 0,
            LeftIndent: 0,
            RightIndent: 0,
          })}>` +
          `<Properties><BasedOn type="string">$ID/[No paragraph style]</BasedOn><Leading type="unit">${num(l.leadingPt)}</Leading>` +
          `<AppliedFont type="string">${escText(l.font)}</AppliedFont></Properties></ParagraphStyle>\n`
        );
      })
      .join('');
    return (
      `\t<RootCharacterStyleGroup Self="${ids.root()}">\n` +
      `\t\t<CharacterStyle Self="${NO_CHARACTER_STYLE}" Imported="false" Name="$ID/[No character style]"/>\n` +
      `\t</RootCharacterStyleGroup>\n` +
      `\t<RootParagraphStyleGroup Self="${ids.root()}">\n` +
      `\t\t<ParagraphStyle Self="${NO_PARAGRAPH_STYLE}" Name="$ID/[No paragraph style]" Imported="false"/>\n` +
      `\t\t<ParagraphStyle Self="${NORMAL_PARAGRAPH_STYLE}" Name="$ID/NormalParagraphStyle" Imported="false" NextStyle="${NORMAL_PARAGRAPH_STYLE}" Hyphenation="false" Composer="HL Single">` +
      `<Properties><BasedOn type="string">$ID/[No paragraph style]</BasedOn></Properties></ParagraphStyle>\n` +
      roles +
      `\t</RootParagraphStyleGroup>\n` +
      `\t<RootObjectStyleGroup Self="${ids.root()}">\n` +
      `\t\t<ObjectStyle Self="${OBJECT_STYLE_NONE}" Name="$ID/[None]"/>\n` +
      `\t</RootObjectStyleGroup>\n`
    );
  }

  /** the body of Resources/Fonts.xml */
  fontsXml(next: () => string): string {
    return this.usedFonts()
      .map(({ family, styles }) => {
        const famSelf = `di${next()}`;
        const fonts = styles
          .map((st, i) => {
            const full = `${family} ${st}`;
            return `\t\t<Font${attrs({
              Self: `${famSelf}Font${i + 1}`,
              FontFamily: family,
              Name: full,
              PostScriptName: `$ID/${postScriptGuess(family, st)}`,
              Status: 'Installed',
              FontStyleName: st,
              FontType: 'OpenTypeTT',
              WritingScript: 0,
              FullName: full,
              FullNameNative: full,
              FontStyleNameNative: st,
              PlatformName: '$ID/',
              Version: '$ID/',
            })}/>\n`;
          })
          .join('');
        return `\t<FontFamily Self="${famSelf}" Name="${escAttr(family)}">\n${fonts}\t</FontFamily>\n`;
      })
      .join('');
  }
}

/** the PostScript name Google's own font files carry ("PlayfairDisplay-BoldItalic") */
export function postScriptGuess(family: string, style: string): string {
  return `${family.replace(/[^A-Za-z0-9]/g, '')}-${style.replace(/[^A-Za-z0-9]/g, '')}`;
}

const WEIGHT_ORDER = ['Thin', 'ExtraLight', 'Light', 'Regular', 'Italic', 'Medium', 'SemiBold', 'Bold', 'ExtraBold', 'Black'];
function styleOrder(a: string, b: string): number {
  const ia = WEIGHT_ORDER.indexOf(a.split(' ')[0]);
  const ib = WEIGHT_ORDER.indexOf(b.split(' ')[0]);
  return ia - ib || a.localeCompare(b);
}

/** a style name back to the weight and italic a Google font file is asked for */
export function weightOfStyle(style: string): { weight: number; italic: boolean } {
  const italic = /\bItalic\b/.test(style);
  const w = style.replace(/\s*Italic\b/, '').trim() || 'Regular';
  const map: Record<string, number> = { Thin: 100, ExtraLight: 200, Light: 300, Regular: 400, Medium: 500, SemiBold: 600, Bold: 700, ExtraBold: 800, Black: 900 };
  return { weight: map[w] || Number(w) || 400, italic };
}
