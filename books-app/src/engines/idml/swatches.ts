/* Resources/Graphic.xml: the swatches (IDML spec §6.2). InDesign's own Black, Paper, Registration and None, the
   book's design-system colours by their roles, then every other colour the pages use. Colours are RGB process
   swatches (the book is RGB; README.txt says so). A CSS colour's alpha is not a swatch's: the page item gets it as
   its fill, stroke or text transparency instead. */
import type { DesignSystem } from '../../types/bookstudio';
import { parseColor } from '../pdf/color';
import { attrs } from './xml';

export const SWATCH_NONE = 'Swatch/None';
export const COLOR_BLACK = 'Color/Black';
export const COLOR_PAPER = 'Color/Paper';

export interface SwatchUse {
  /** the swatch's Self ("Color/…", or Swatch/None for a colour that paints nothing) */
  self: string;
  /** the colour's own opacity, 0..1 (1 for a solid colour) */
  alpha: number;
}

interface Entry {
  self: string;
  name: string;
  rgb: [number, number, number];
}

const RESERVED = new Set(['black', 'paper', 'registration', 'none', 'cyan', 'magenta', 'yellow']);

function hex(rgb: [number, number, number]): string {
  return rgb.map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase();
}

export class SwatchBook {
  private byHex = new Map<string, Entry>();
  private names = new Set<string>();

  /** the design system's colours first, named by their roles */
  constructor(ds?: DesignSystem | null) {
    const c = ds?.colors;
    if (!c) return;
    const named: Array<[string, string | undefined]> = [
      ['Page', c.paper],
      ['Surface', c.surface],
      ['Ink', c.ink],
      ['Muted ink', c.mutedInk],
      ['Accent', c.primaryAccent],
      ['Second accent', c.secondaryAccent],
    ];
    (Array.isArray(c.palette) ? c.palette : []).forEach((p, i) => named.push([`Palette ${i + 1}`, p]));
    for (const [name, css] of named) this.add(css, name);
  }

  private uniqueName(name: string): string {
    let n = name;
    for (let i = 2; RESERVED.has(n.toLowerCase()) || this.names.has(n.toLowerCase()); i++) n = `${name} ${i}`;
    this.names.add(n.toLowerCase());
    return n;
  }

  private add(css: string | undefined | null, name?: string): SwatchUse {
    const c = parseColor(css);
    if (!c || c.a <= 0) return { self: SWATCH_NONE, alpha: 1 };
    const rgb: [number, number, number] = [Math.round(c.r * 255), Math.round(c.g * 255), Math.round(c.b * 255)];
    const h = hex(rgb);
    let e = this.byHex.get(h);
    if (!e) {
      const self = `Color/c${h}`;
      e = { self, name: this.uniqueName(name || `R=${rgb[0]} G=${rgb[1]} B=${rgb[2]}`), rgb };
      this.byHex.set(h, e);
    }
    return { self: e.self, alpha: c.a };
  }

  /** the swatch a CSS colour is painted with (Swatch/None for none or transparent) */
  use(css: string | undefined | null): SwatchUse {
    return this.add(css);
  }

  /** every swatch Self the book defines (for the package's own checks) */
  selves(): string[] {
    return [COLOR_BLACK, COLOR_PAPER, 'Color/Registration', SWATCH_NONE, ...Array.from(this.byHex.values()).map((e) => e.self)];
  }

  /** the body of Resources/Graphic.xml */
  xml(): string {
    const fixed = [
      `<Color${attrs({ Self: COLOR_BLACK, Model: 'Process', Space: 'CMYK', ColorValue: '0 0 0 100', ColorOverride: 'Specialblack', AlternateSpace: 'NoAlternateColor', AlternateColorValue: '', Name: 'Black', ColorEditable: 'false', ColorRemovable: 'false', Visible: 'true', SwatchCreatorID: 7937 })}/>`,
      `<Color${attrs({ Self: COLOR_PAPER, Model: 'Process', Space: 'CMYK', ColorValue: '0 0 0 0', ColorOverride: 'Specialpaper', AlternateSpace: 'NoAlternateColor', AlternateColorValue: '', Name: 'Paper', ColorEditable: 'true', ColorRemovable: 'false', Visible: 'true', SwatchCreatorID: 7937 })}/>`,
      `<Color${attrs({ Self: 'Color/Registration', Model: 'Registration', Space: 'CMYK', ColorValue: '100 100 100 100', ColorOverride: 'Specialregistration', AlternateSpace: 'NoAlternateColor', AlternateColorValue: '', Name: 'Registration', ColorEditable: 'false', ColorRemovable: 'false', Visible: 'true', SwatchCreatorID: 7937 })}/>`,
    ];
    const own = Array.from(this.byHex.values()).map(
      (e) =>
        `<Color${attrs({ Self: e.self, Model: 'Process', Space: 'RGB', ColorValue: e.rgb.join(' '), ColorOverride: 'Normal', AlternateSpace: 'NoAlternateColor', AlternateColorValue: '', Name: e.name, ColorEditable: 'true', ColorRemovable: 'true', Visible: 'true', SwatchCreatorID: 7937 })}/>`
    );
    const rest = [
      `<Swatch${attrs({ Self: SWATCH_NONE, Name: 'None', ColorEditable: 'false', ColorRemovable: 'false', Visible: 'true', SwatchCreatorID: 7937 })}/>`,
      `<StrokeStyle Self="StrokeStyle/$ID/Solid" Name="$ID/Solid"/>`,
      `<StrokeStyle Self="StrokeStyle/$ID/Dashed" Name="$ID/Dashed"/>`,
      `<StrokeStyle Self="StrokeStyle/$ID/Canned Dotted" Name="$ID/Canned Dotted"/>`,
    ];
    return [...fixed, ...own, ...rest].map((l) => `\t${l}\n`).join('');
  }
}

/** the stroke styles Graphic.xml defines */
export const STROKE_STYLES = ['StrokeStyle/$ID/Solid', 'StrokeStyle/$ID/Dashed', 'StrokeStyle/$ID/Canned Dotted'];
