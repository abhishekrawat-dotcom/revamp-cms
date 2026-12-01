/* The IDML document writer (IDML File Format Specification 8.0; InDesign 2024, DOMVersion 19.0). It knows nothing of
   books: it is given pages, master spreads and spreads (book.ts makes them from a BookProject, cover.ts from the cover
   wrap) and writes every part of the package:
     mimetype (first, stored; idmlZip), META-INF/container.xml and metadata.xml, designmap.xml (the aid processing
     instruction; Graphic, Fonts, Styles, Preferences, Tags, the layer, master spreads, spreads, the section, the
     backing story and the stories, in the schema's order), Resources/Graphic.xml, Fonts.xml, Styles.xml,
     Preferences.xml, MasterSpreads/, Spreads/, Stories/, XML/BackingStory.xml and XML/Tags.xml.
   Page items:
     - text frames (TextFrame + its Story): columns, gutter, inset, vertical alignment and the first baseline where the
       editor draws it (FixedHeight: the line's half-leading and the font's ascent);
     - photos: a graphic frame (Rectangle) with its Image placed exactly as imagePlacement places it (the link file is
       written at 72 ppi, so one pixel is one point), rounded corners as live corners; an empty photo frame is an
       empty graphic frame;
     - charts: a graphic frame with the chart's one-page PDF placed at its size;
     - shapes: Rectangle (rounded corners), Oval, Polygon (a triangle); the border inside the frame, as CSS draws it;
       lines and rules: a GraphicLine across the frame's middle, as thick as its stroke;
     - opacity: TransparencySetting; a colour's own alpha: FillTransparencySetting, StrokeTransparencySetting, or
       ContentTransparencySetting for the words;
     - a group whose frames are stacked together: a Group; stacking order is item order (the back first);
     - hidden frames are kept, hidden; locked ones locked. */
import type { BookElement, PageMargins, TextStyle } from '../../types/bookstudio';
import { imagePlacement } from '../pdf/images';
import { measureTextOverflow, textBoxOf } from '../textEngine';
import {
  frameTransform,
  matrixAttr,
  midLinePathXml,
  ovalPathXml,
  pageOriginPt,
  pageTransform,
  rectPathXml,
  trianglePathXml,
  type PageSide,
} from './geometry';
import type { SpreadFrame } from './spreadItems';
import { baselineInLineMm, storyXml } from './story';
import { SWATCH_NONE, SwatchBook } from './swatches';
import { isTextFrame, lookOf, OBJECT_STYLE_NONE, TypeBook } from './typeStyles';
import { attrs, escAttr, escText, Ids, IDPKG_NS, DOM_VERSION, matrixNums, num, nums, partFile, pt, XML_DECL } from './xml';

export const IDML_MIMETYPE = 'application/vnd.adobe.indesign-idml-package';

/* ---------- what the writer is given ---------- */

export interface IdmlPage {
  self: string;
  /** the page's name in InDesign's Pages panel */
  name: string;
  side: PageSide;
  widthMm: number;
  heightMm: number;
  margins: PageMargins;
  columns: number;
  columnGapMm: number;
  /** the master spread applied (its Self), or "n" for none */
  appliedMaster: string;
  /** master page items this page does not show (their Selfs): InDesign's override list */
  overrideList: string[];
  /** the page's paper colour, drawn as a locked rectangle at the back (null: white paper, nothing drawn) */
  backgroundColor: string | null;
  /** the bleed the background reaches into: each outer edge (every edge for a page alone on its spread) */
  bleedMm: number;
  /** alone on its spread (no facing page): its paper reaches into the bleed on every side */
  alone?: boolean;
  /** its frames, back first, positioned from this page's trim top-left (cut at the spine where spreadItems says) */
  frames: SpreadFrame[];
  /** the number its page number frames show (InDesign's own auto page number does the same) */
  pageNumber: number;
  /** ruler guides, mm from the page's trim left (vertical) or top (horizontal) */
  guides?: Array<{ orientation: 'Vertical' | 'Horizontal'; locationMm: number }>;
}

export interface IdmlSpread {
  self: string;
  pages: IdmlPage[];
  /** the items' stacking order across the spread, back first: which page's frame, by its place in that page's frames
      (spreadItems.spreadItemOrder); by default each page's frames in turn */
  order?: Array<{ slot: number; at: number }>;
  /** InDesign's BindingLocation: the page index the binding is before (0: a right page alone; 1: after the first) */
  bindingLocation: number;
}

export interface IdmlMasterSpread {
  self: string;
  prefix: string;
  baseName: string;
  pages: IdmlPage[];
}

/** a top-level page item and the editor frames it holds (one, or a group's) */
export interface ItemUnit {
  self: string;
  elementIds: string[];
  /** the page colour rectangle */
  background?: boolean;
}

/** the files the frames' pictures are placed from */
export interface IdmlAssets {
  /** a photo's link: its file in Links/ and its pixel size (EXIF rotation applied); null when it isn't included */
  photo(el: BookElement): { file: string; widthPx: number; heightPx: number } | null;
  /** a chart's one-page PDF in Links/; null when it couldn't be made */
  chart(el: BookElement): { file: string } | null;
}

/** what the writer noticed, for README.txt */
export interface WriterNotes {
  textFrames: number;
  photoFrames: number;
  chartFrames: number;
  emptyPhotoPages: Set<number>;
  overflowPages: Set<number>;
  caseStylePages: Set<number>;
  missingPhotoPages: Set<number>;
  missingChartPages: Set<number>;
}

/* ---------- small XML pieces ---------- */

function transparency(tag: string, alpha: number): string {
  const a = Math.max(0, Math.min(1, Number(alpha)));
  if (!(a < 0.9995)) return '';
  return `<${tag}><BlendingSetting Opacity="${num(a * 100)}"/></${tag}>`;
}

/* rounded corners (live corners); a side cut at the spine keeps square corners, as the editor's cut shows them */
function corners(radiusMm: number, wMm: number, hMm: number, cut?: { left: boolean; right: boolean }): Record<string, string | number> {
  const r = Math.min(Math.max(0, Number(radiusMm) || 0), Math.min(wMm, hMm) / 2);
  if (!(r > 0)) return {};
  const rp = pt(r);
  const left = cut?.left ? 'None' : 'RoundedCorner';
  const right = cut?.right ? 'None' : 'RoundedCorner';
  return {
    TopLeftCornerOption: left,
    TopRightCornerOption: right,
    BottomLeftCornerOption: left,
    BottomRightCornerOption: right,
    TopLeftCornerRadius: rp,
    TopRightCornerRadius: rp,
    BottomLeftCornerRadius: rp,
    BottomRightCornerRadius: rp,
  };
}

function dash(style: string | undefined, weightPt: number): Record<string, string | number> {
  if (style === 'dashed') return { StrokeType: 'StrokeStyle/$ID/Dashed', StrokeDashAndGap: `${num(3 * weightPt)} ${num(3 * weightPt)}`, EndCap: 'ButtEndCap' };
  if (style === 'dotted') return { StrokeType: 'StrokeStyle/$ID/Canned Dotted' };
  return { StrokeType: 'StrokeStyle/$ID/Solid' };
}

function linkXml(self: string, file: string): string {
  return `<Link${attrs({ Self: self, LinkResourceURI: `file:${file.split('/').map(encodeURIComponent).join('/')}`, StoredState: 'Normal', LinkResourceModified: 'false', LinkObjectModified: 'false' })}/>`;
}

/* ---------- the writer ---------- */

export class IdmlWriter {
  readonly ids: Ids;
  readonly swatches: SwatchBook;
  readonly types: TypeBook;
  readonly layer: string;
  readonly stories: Array<{ self: string; xml: string }> = [];
  readonly notes: WriterNotes = {
    textFrames: 0,
    photoFrames: 0,
    chartFrames: 0,
    emptyPhotoPages: new Set(),
    overflowPages: new Set(),
    caseStylePages: new Set(),
    missingPhotoPages: new Set(),
    missingChartPages: new Set(),
  };
  private readonly masters: Array<{ file: string; xml: string }> = [];
  private readonly spreads: Array<{ file: string; xml: string }> = [];

  constructor(
    readonly assets: IdmlAssets,
    swatches: SwatchBook,
    types: TypeBook,
    ids?: Ids
  ) {
    this.ids = ids || new Ids();
    this.swatches = swatches;
    this.types = types;
    this.layer = this.ids.next();
  }

  /* the attributes every page item carries */
  private common(el: BookElement, self: string): Record<string, string | number> {
    return {
      Self: self,
      ItemLayer: this.layer,
      Locked: el.locked ? 'true' : 'false',
      Visible: el.hidden ? 'false' : 'true',
      Name: String(el.name || '').trim() || '$ID/',
      AppliedObjectStyle: OBJECT_STYLE_NONE,
    };
  }

  /** one editor frame as a page item (null: a frame the editor draws nothing for). `clip`: the part drawn, mm across
      the frame (a frame cut at the spine): only the frame's path is cut; it is placed, and its photo or chart is
      placed in it, exactly as without the cut */
  frameXml(el: BookElement, origin: { x: number; y: number }, pageNumber: number, clip?: { x0: number; x1: number }): { self: string; xml: string } | null {
    const w = Number(el.widthMm) || 0;
    const h = Number(el.heightMm) || 0;
    if (!(w > 0) || !(h > 0)) return null;
    const wp = pt(w);
    const hp = pt(h);
    const x0 = clip ? pt(Math.max(0, Math.min(w, clip.x0))) : 0;
    const x1 = clip ? pt(Math.max(0, Math.min(w, clip.x1))) : wp;
    const cut = clip ? { left: clip.x0 > 1e-6, right: clip.x1 < w - 1e-6 } : undefined;
    const notes = pageNumber > 0;
    const it = matrixAttr(frameTransform(el, origin));
    const op = transparency('TransparencySetting', el.opacity ?? 1);
    const self = this.ids.next();

    if (isTextFrame(el)) {
      const st = el.textStyle as TextStyle;
      const look = lookOf(st, this.swatches);
      const story = this.ids.next();
      this.stories.push({ self: story, xml: storyXml(story, el, look, this.types) });
      this.notes.textFrames += 1;
      if (notes && !el.hidden && (st.textTransform === 'lowercase' || st.textTransform === 'capitalize')) this.notes.caseStylePages.add(pageNumber);
      try {
        if (notes && !el.hidden && measureTextOverflow(el).isOverflowing) this.notes.overflowPages.add(pageNumber);
      } catch {
        /* no measure here: nothing to say */
      }
      const box = textBoxOf(st, w, h);
      const inset = pt(Math.max(0, Number(st.insetMm) || 0));
      const vj = st.verticalAlign === 'middle' ? 'CenterAlign' : st.verticalAlign === 'bottom' ? 'BottomAlign' : 'TopAlign';
      const pref =
        `<TextFramePreference${attrs({
          TextColumnCount: box.columns,
          TextColumnGutter: pt(box.columnGapMm),
          TextColumnFixedWidth: pt(box.columnWidthMm),
          UseFixedColumnWidth: 'false',
          FirstBaselineOffset: 'FixedHeight',
          MinimumFirstBaselineOffset: Math.max(0, pt(baselineInLineMm(st))),
          VerticalJustification: vj,
          VerticalBalanceColumns: box.columns > 1 ? 'true' : 'false',
          IgnoreWrap: 'false',
        })}><Properties><InsetSpacing type="list">` +
        `<ListItem type="unit">${num(inset)}</ListItem><ListItem type="unit">${num(inset)}</ListItem><ListItem type="unit">${num(inset)}</ListItem><ListItem type="unit">${num(inset)}</ListItem>` +
        `</InsetSpacing></Properties></TextFramePreference>`;
      const xml =
        `<TextFrame${attrs({
          ...this.common(el, self),
          ParentStory: story,
          PreviousTextFrame: 'n',
          NextTextFrame: 'n',
          ContentType: 'TextType',
          FillColor: SWATCH_NONE,
          StrokeColor: SWATCH_NONE,
          StrokeWeight: 0,
          ItemTransform: it,
        })}>` +
        rectPathXml(wp, hp) +
        op +
        transparency('ContentTransparencySetting', look.fill.alpha) +
        pref +
        `</TextFrame>`;
      return { self, xml };
    }

    if (el.type === 'image') {
      const im = el.image;
      const frameAttrs = {
        ...this.common(el, self),
        ContentType: 'GraphicType',
        FillColor: SWATCH_NONE,
        StrokeColor: SWATCH_NONE,
        StrokeWeight: 0,
        ...corners(Number(im?.borderRadiusMm) || 0, w, h, cut),
        ItemTransform: it,
      };
      let inner = '';
      if (im && String(im.src || '').trim()) {
        const link = this.assets.photo(el);
        if (link && link.widthPx > 0 && link.heightPx > 0) {
          const place = imagePlacement(w, h, link.widthPx, link.heightPx, im.fit, im.zoom, im.focalX, im.focalY);
          const s = pt(place.w) / link.widthPx;
          const ppi = 72 / s;
          inner =
            `<Image${attrs({
              Self: this.ids.next(),
              ItemTransform: matrixNums([s, 0, 0, s, pt(place.x), pt(place.y)]),
              ActualPpi: '72 72',
              EffectivePpi: `${num(ppi)} ${num(ppi)}`,
              Visible: 'true',
              Name: '$ID/',
              AppliedObjectStyle: OBJECT_STYLE_NONE,
            })}><Properties><GraphicBounds Left="0" Top="0" Right="${num(link.widthPx)}" Bottom="${num(link.heightPx)}"/></Properties>` +
            linkXml(this.ids.next(), link.file) +
            `</Image>`;
          this.notes.photoFrames += 1;
        } else if (notes && !el.hidden) this.notes.missingPhotoPages.add(pageNumber);
      } else if (notes && !el.hidden) this.notes.emptyPhotoPages.add(pageNumber);
      return { self, xml: `<Rectangle${attrs(frameAttrs)}>${rectPathXml(wp, hp, x0, x1)}${op}${inner}</Rectangle>` };
    }

    if (el.type === 'infographic' && el.infographic) {
      const chart = this.assets.chart(el);
      let inner = '';
      if (chart) {
        inner =
          `<PDF${attrs({ Self: this.ids.next(), ItemTransform: '1 0 0 1 0 0', Visible: 'true', Name: '$ID/', AppliedObjectStyle: OBJECT_STYLE_NONE })}>` +
          `<Properties><GraphicBounds Left="0" Top="0" Right="${num(wp)}" Bottom="${num(hp)}"/></Properties>` +
          `<PDFAttribute PageNumber="1" PDFCrop="CropTrim" TransparentBackground="true"/>` +
          linkXml(this.ids.next(), chart.file) +
          `</PDF>`;
        this.notes.chartFrames += 1;
      } else if (notes && !el.hidden) this.notes.missingChartPages.add(pageNumber);
      return {
        self,
        xml: `<Rectangle${attrs({ ...this.common(el, self), ContentType: 'GraphicType', FillColor: SWATCH_NONE, StrokeColor: SWATCH_NONE, StrokeWeight: 0, ItemTransform: it })}>${rectPathXml(wp, hp, x0, x1)}${op}${inner}</Rectangle>`,
      };
    }

    if ((el.type === 'shape' || el.type === 'line' || el.type === 'decorative') && el.shape) {
      const sh = el.shape;
      if (el.type === 'line' || sh.shapeKind === 'rule') {
        /* BookCanvas: a border across the frame's middle, as thick as the stroke (0.4 mm when none is set) */
        const t = pt(Number(sh.strokeWidthMm) || 0.4);
        const stroke = this.swatches.use(sh.stroke || '#C6A26B');
        return {
          self,
          xml:
            `<GraphicLine${attrs({
              ...this.common(el, self),
              ContentType: 'Unassigned',
              FillColor: SWATCH_NONE,
              StrokeColor: stroke.self,
              StrokeWeight: t,
              StrokeAlignment: 'CenterAlignment',
              EndCap: 'ButtEndCap',
              ...dash(sh.dashStyle, t),
              ItemTransform: it,
            })}>` +
            midLinePathXml(wp, hp, x0, x1) +
            op +
            transparency('StrokeTransparencySetting', stroke.alpha) +
            `</GraphicLine>`,
        };
      }
      const fill = this.swatches.use(sh.fill);
      const bw = Math.max(0, Number(sh.strokeWidthMm) || 0);
      const stroke = bw > 0 ? this.swatches.use(sh.stroke) : { self: SWATCH_NONE, alpha: 1 };
      const kind = sh.shapeKind;
      const tag = kind === 'ellipse' ? 'Oval' : kind === 'triangle' ? 'Polygon' : 'Rectangle';
      const path = kind === 'ellipse' ? ovalPathXml(wp, hp) : kind === 'triangle' ? trianglePathXml(wp, hp) : rectPathXml(wp, hp, x0, x1);
      const a = {
        ...this.common(el, self),
        ContentType: 'Unassigned',
        FillColor: fill.self,
        StrokeColor: stroke.self,
        StrokeWeight: stroke.self === SWATCH_NONE ? 0 : pt(bw),
        StrokeAlignment: 'InsideAlignment',
        ...(stroke.self === SWATCH_NONE ? {} : dash(sh.dashStyle, pt(bw))),
        ...(tag === 'Rectangle' ? corners(Number(sh.cornerRadiusMm) || 0, w, h, cut) : {}),
        ItemTransform: it,
      };
      return {
        self,
        xml:
          `<${tag}${attrs(a)}>${path}${op}` +
          (stroke.self === SWATCH_NONE ? '' : transparency('StrokeTransparencySetting', stroke.alpha)) +
          (fill.self === SWATCH_NONE ? '' : transparency('FillTransparencySetting', fill.alpha)) +
          `</${tag}>`,
      };
    }
    return null;
  }

  /** a page's paper colour: a locked rectangle over the page and its bleed (the inside edge only for a page alone) */
  backgroundXml(page: IdmlPage): { self: string; xml: string } | null {
    const fill = this.swatches.use(page.backgroundColor);
    if (!page.backgroundColor || fill.self === SWATCH_NONE) return null;
    const b = Math.max(0, Number(page.bleedMm) || 0);
    const left = page.side === 'right' ? 0 : b;
    const right = page.side === 'left' ? 0 : b;
    const alone = page.side === 'single' || !!page.alone;
    const box = {
      xMm: -(alone ? b : left),
      yMm: -b,
      widthMm: page.widthMm + (alone ? 2 * b : left + right),
      heightMm: page.heightMm + 2 * b,
      rotation: 0,
    };
    const self = this.ids.next();
    const origin = pageOriginPt(page.side, page.widthMm, page.heightMm);
    const xml =
      `<Rectangle${attrs({
        Self: self,
        ItemLayer: this.layer,
        Locked: 'true',
        Visible: 'true',
        Name: 'Page colour',
        AppliedObjectStyle: OBJECT_STYLE_NONE,
        ContentType: 'Unassigned',
        FillColor: fill.self,
        StrokeColor: SWATCH_NONE,
        StrokeWeight: 0,
        ItemTransform: matrixAttr(frameTransform(box, origin)),
      })}>` +
      rectPathXml(pt(box.widthMm), pt(box.heightMm)) +
      transparency('FillTransparencySetting', fill.alpha) +
      `</Rectangle>`;
    return { self, xml };
  }

  /** a spread's items in their stacking order, back first (`order`: which page's frame, by its place in that page's
      frames; by default each page's frames in turn); the frames of one group on one page stacked together become one
      Group. The page items each page holds, by page (for override lists). */
  itemsXml(pages: IdmlPage[], order?: Array<{ slot: number; at: number }>): { xml: string; units: ItemUnit[][] } {
    const list = (order || pages.flatMap((p, slot) => p.frames.map((_, at) => ({ slot, at })))).filter((o) => pages[o.slot] && pages[o.slot].frames[o.at]);
    const entries = list.map((o) => ({ slot: o.slot, page: pages[o.slot], frame: pages[o.slot].frames[o.at] }));
    const origins = pages.map((p) => pageOriginPt(p.side, p.widthMm, p.heightMm));
    const key = (i: number) => (entries[i].frame.el.groupId ? `${entries[i].slot}|${entries[i].frame.el.groupId}` : '');
    const at = new Map<string, number[]>();
    entries.forEach((_, i) => {
      const k = key(i);
      if (!k) return;
      const l = at.get(k) || [];
      l.push(i);
      at.set(k, l);
    });
    const together = (k: string) => {
      const l = at.get(k) || [];
      return l.length >= 2 && l[l.length - 1] - l[0] + 1 === l.length;
    };
    const units: ItemUnit[][] = pages.map(() => []);
    let xml = '';
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      const k = key(i);
      if (k && together(k)) {
        const idx = at.get(k) as number[];
        const members = idx.map((n) => entries[n].frame.el);
        const parts = idx
          .map((n) => this.frameXml(entries[n].frame.el, origins[e.slot], e.page.pageNumber, entries[n].frame.clipMm))
          .filter(Boolean) as Array<{ self: string; xml: string }>;
        i += idx.length - 1;
        if (!parts.length) continue;
        if (parts.length === 1) {
          xml += `\t\t${parts[0].xml}\n`;
          units[e.slot].push({ self: parts[0].self, elementIds: members.map((m) => m.id) });
          continue;
        }
        const g = this.ids.next();
        const allHidden = members.every((m) => m.hidden);
        xml +=
          `\t\t<Group${attrs({ Self: g, ItemTransform: '1 0 0 1 0 0', ItemLayer: this.layer, Locked: 'false', Visible: allHidden ? 'false' : 'true', Name: '$ID/', AppliedObjectStyle: OBJECT_STYLE_NONE })}>\n` +
          parts.map((p) => `\t\t\t${p.xml}\n`).join('') +
          `\t\t</Group>\n`;
        units[e.slot].push({ self: g, elementIds: members.map((m) => m.id) });
        continue;
      }
      const one = this.frameXml(e.frame.el, origins[e.slot], e.page.pageNumber, e.frame.clipMm);
      if (!one) continue;
      xml += `\t\t${one.xml}\n`;
      units[e.slot].push({ self: one.self, elementIds: [e.frame.el.id] });
    }
    return { xml, units };
  }

  private pageXml(page: IdmlPage, master: boolean): string {
    const m = page.margins || { top: 0, bottom: 0, inner: 0, outer: 0 };
    const cols = Math.max(1, Math.round(Number(page.columns) || 1));
    const gutter = Math.max(0, Number(page.columnGapMm) || 0);
    const live = Math.max(0, page.widthMm - (Number(m.inner) || 0) - (Number(m.outer) || 0));
    const colW = Math.max(0, (live - gutter * (cols - 1)) / cols);
    const positions: number[] = [];
    for (let c = 0; c < cols; c++) positions.push(pt(c * (colW + gutter)), pt(c * (colW + gutter) + colW));
    const guides = (page.guides || [])
      .map(
        (g) =>
          `<Guide${attrs({ Self: this.ids.next(), Orientation: g.orientation, Location: pt(g.locationMm), FitToPage: 'true', ViewThreshold: 5, Locked: 'false', ItemLayer: this.layer, PageIndex: 0, GuideType: 'Ruler', GuideZone: 0 })}/>`
      )
      .join('');
    return (
      `\t\t<Page${attrs({
        Self: page.self,
        GeometricBounds: nums([0, 0, pt(page.heightMm), pt(page.widthMm)]),
        ItemTransform: matrixAttr(pageTransform(page.side, page.widthMm, page.heightMm)),
        Name: page.name,
        AppliedTrapPreset: 'TrapPreset/$ID/kDefaultTrapStyleName',
        OverrideList: master ? '' : page.overrideList.join(' '),
        AppliedMaster: master ? 'n' : page.appliedMaster || 'n',
        MasterPageTransform: '1 0 0 1 0 0',
        TabOrder: '',
        GridStartingPoint: 'TopOutside',
        UseMasterGrid: 'true',
      })}>` +
      `<MarginPreference${attrs({
        ColumnCount: cols,
        ColumnGutter: pt(gutter),
        Top: pt(Number(m.top) || 0),
        Bottom: pt(Number(m.bottom) || 0),
        Left: pt(Number(m.inner) || 0),
        Right: pt(Number(m.outer) || 0),
        ColumnDirection: 'Horizontal',
        ColumnsPositions: nums(positions),
      })}/>` +
      guides +
      `</Page>\n`
    );
  }

  /** the pages' paper, then the frames: on a spread a frame over the spine (a photo across it) is never under the
      facing page's paper */
  private spreadBody(pages: IdmlPage[], master: boolean, order?: Array<{ slot: number; at: number }>): { xml: string; units: ItemUnit[][] } {
    let xml = pages.map((p) => this.pageXml(p, master)).join('');
    const units: ItemUnit[][] = pages.map(() => []);
    pages.forEach((p, i) => {
      const bg = this.backgroundXml(p);
      if (bg) {
        xml += `\t\t${bg.xml}\n`;
        units[i].push({ self: bg.self, elementIds: [], background: true });
      }
    });
    const items = this.itemsXml(pages, order);
    xml += items.xml;
    items.units.forEach((u, i) => units[i].push(...u));
    return { xml, units };
  }

  /** a master spread; its page items by page, for the override lists of the pages it is applied to */
  addMasterSpread(ms: IdmlMasterSpread): ItemUnit[][] {
    const body = this.spreadBody(ms.pages, true);
    const xml = partFile(
      'MasterSpread',
      `\t<MasterSpread${attrs({
        Self: ms.self,
        ItemTransform: '1 0 0 1 0 0',
        OverriddenPageItemProps: '',
        Name: `${ms.prefix}-${ms.baseName}`,
        NamePrefix: ms.prefix,
        BaseName: ms.baseName,
        ShowMasterItems: 'true',
        PageCount: ms.pages.length,
      })}>\n${body.xml}\t</MasterSpread>\n`
    );
    this.masters.push({ file: `MasterSpreads/MasterSpread_${ms.self}.xml`, xml });
    return body.units;
  }

  addSpread(sp: IdmlSpread): void {
    const body = this.spreadBody(sp.pages, false, sp.order);
    const xml = partFile(
      'Spread',
      `\t<Spread${attrs({
        Self: sp.self,
        PageCount: sp.pages.length,
        BindingLocation: sp.bindingLocation,
        ShowMasterItems: 'true',
        AllowPageShuffle: 'true',
        ItemTransform: '1 0 0 1 0 0',
        FlattenerOverride: 'Default',
      })}>\n${body.xml}\t</Spread>\n`
    );
    this.spreads.push({ file: `Spreads/Spread_${sp.self}.xml`, xml });
  }

  /** every part of the package but the mimetype, in the order they are zipped */
  finish(doc: {
    title: string;
    facing: boolean;
    widthMm: number;
    heightMm: number;
    bleedMm: number;
    margins: PageMargins;
    columns: number;
    columnGapMm: number;
    baselineMm: number;
    firstPage: string;
    pageCount: number;
    now: Date;
  }): Map<string, string> {
    const parts = new Map<string, string>();
    const section = this.ids.next();
    const backing = this.ids.next();
    const tagRoot = 'XMLTag/Root';
    const designmap =
      `${XML_DECL}\n<?aid style="50" type="document" readerVersion="6.0" featureSet="257" product="19.0(48)" ?>\n` +
      `<Document xmlns:idPkg="${IDPKG_NS}" DOMVersion="${DOM_VERSION}" Self="d" Name="${escAttr(doc.title)}" ZeroPoint="0 0" ActiveLayer="${this.layer}">\n` +
      `\t<idPkg:Graphic src="Resources/Graphic.xml"/>\n` +
      `\t<idPkg:Fonts src="Resources/Fonts.xml"/>\n` +
      `\t<idPkg:Styles src="Resources/Styles.xml"/>\n` +
      `\t<idPkg:Preferences src="Resources/Preferences.xml"/>\n` +
      `\t<idPkg:Tags src="XML/Tags.xml"/>\n` +
      `\t<Layer${attrs({ Self: this.layer, Name: 'Layer 1', Visible: 'true', Locked: 'false', IgnoreWrap: 'false', ShowGuides: 'true', LockGuides: 'false', UI: 'true', Expendable: 'true', Printable: 'true' })}><Properties><LayerColor type="enumeration">LightBlue</LayerColor></Properties></Layer>\n` +
      this.masters.map((m) => `\t<idPkg:MasterSpread src="${m.file}"/>\n`).join('') +
      this.spreads.map((s) => `\t<idPkg:Spread src="${s.file}"/>\n`).join('') +
      `\t<Section${attrs({ Self: section, Length: doc.pageCount, Name: '', ContinueNumbering: 'false', IncludeSectionPrefix: 'false', PageNumberStart: 1, Marker: '', PageStart: doc.firstPage, SectionPrefix: '' })}>` +
      `<Properties><PageNumberStyle type="enumeration">SingleLeadingZeros</PageNumberStyle></Properties></Section>\n` +
      `\t<idPkg:BackingStory src="XML/BackingStory.xml"/>\n` +
      this.stories.map((s) => `\t<idPkg:Story src="Stories/Story_${s.self}.xml"/>\n`).join('') +
      `</Document>\n`;
    parts.set('designmap.xml', designmap);
    parts.set(
      'META-INF/container.xml',
      `${XML_DECL}\n<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">\n\t<rootfiles>\n\t\t<rootfile full-path="designmap.xml" media-type="text/xml"/>\n\t</rootfiles>\n</container>\n`
    );
    const when = doc.now.toISOString().replace(/\.\d{3}Z$/, 'Z');
    parts.set(
      'META-INF/metadata.xml',
      `<?xpacket begin="\uFEFF" id="W5M0MpCehiHzreSzNTczkc9d"?>\n<x:xmpmeta xmlns:x="adobe:ns:meta/">\n\t<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">\n` +
        `\t\t<rdf:Description rdf:about="" xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmlns:dc="http://purl.org/dc/elements/1.1/">\n` +
        `\t\t\t<xmp:CreatorTool>ETB2B EventSphere Books</xmp:CreatorTool>\n\t\t\t<xmp:CreateDate>${when}</xmp:CreateDate>\n\t\t\t<xmp:ModifyDate>${when}</xmp:ModifyDate>\n` +
        `\t\t\t<dc:format>application/x-indesign</dc:format>\n\t\t\t<dc:title><rdf:Alt><rdf:li xml:lang="x-default">${escText(doc.title)}</rdf:li></rdf:Alt></dc:title>\n` +
        `\t\t</rdf:Description>\n\t</rdf:RDF>\n</x:xmpmeta>\n<?xpacket end="r"?>\n`
    );
    parts.set('Resources/Graphic.xml', partFile('Graphic', this.swatches.xml()));
    parts.set('Resources/Fonts.xml', partFile('Fonts', this.types.fontsXml(() => this.ids.next())));
    parts.set('Resources/Styles.xml', partFile('Styles', this.types.stylesXml({ root: () => this.ids.next() })));
    parts.set('Resources/Preferences.xml', partFile('Preferences', this.preferencesXml(doc)));
    for (const m of this.masters) parts.set(m.file, m.xml);
    for (const s of this.spreads) parts.set(s.file, s.xml);
    for (const s of this.stories) parts.set(`Stories/Story_${s.self}.xml`, partFile('Story', s.xml));
    parts.set(
      'XML/BackingStory.xml',
      partFile(
        'BackingStory',
        `\t<XmlStory Self="${backing}" AppliedTOCStyle="n" TrackChanges="false" StoryTitle="$ID/" AppliedNamedGrid="n">\n` +
          `\t\t<ParagraphStyleRange AppliedParagraphStyle="ParagraphStyle/$ID/NormalParagraphStyle">\n` +
          `\t\t\t<CharacterStyleRange AppliedCharacterStyle="CharacterStyle/$ID/[No character style]"><XMLElement Self="di2" MarkupTag="${tagRoot}"/></CharacterStyleRange>\n` +
          `\t\t</ParagraphStyleRange>\n\t</XmlStory>\n`
      )
    );
    parts.set('XML/Tags.xml', partFile('Tags', `\t<XMLTag Self="${tagRoot}" Name="Root"><Properties><TagColor type="enumeration">LightBlue</TagColor></Properties></XMLTag>\n`));
    return parts;
  }

  private preferencesXml(doc: {
    facing: boolean;
    widthMm: number;
    heightMm: number;
    bleedMm: number;
    margins: PageMargins;
    columns: number;
    columnGapMm: number;
    baselineMm: number;
    pageCount: number;
  }): string {
    const b = pt(Math.max(0, Number(doc.bleedMm) || 0));
    const m = doc.margins || { top: 0, bottom: 0, inner: 0, outer: 0 };
    const cols = Math.max(1, Math.round(Number(doc.columns) || 1));
    const gutter = Math.max(0, Number(doc.columnGapMm) || 0);
    const live = Math.max(0, doc.widthMm - (Number(m.inner) || 0) - (Number(m.outer) || 0));
    const colW = Math.max(0, (live - gutter * (cols - 1)) / cols);
    const positions: number[] = [];
    for (let c = 0; c < cols; c++) positions.push(pt(c * (colW + gutter)), pt(c * (colW + gutter) + colW));
    const baseline = Math.max(1, pt(Number(doc.baselineMm) || 4.2333));
    return (
      `\t<DocumentPreference${attrs({
        PageHeight: pt(doc.heightMm),
        PageWidth: pt(doc.widthMm),
        PagesPerDocument: doc.pageCount,
        FacingPages: doc.facing ? 'true' : 'false',
        DocumentBleedTopOffset: b,
        DocumentBleedBottomOffset: b,
        DocumentBleedInsideOrLeftOffset: b,
        DocumentBleedOutsideOrRightOffset: b,
        DocumentBleedUniformSize: 'true',
        SlugTopOffset: 0,
        SlugBottomOffset: 0,
        SlugInsideOrLeftOffset: 0,
        SlugRightOrOutsideOffset: 0,
        DocumentSlugUniformSize: 'false',
        PreserveLayoutWhenShuffling: 'true',
        AllowPageShuffle: 'true',
        OverprintBlack: 'true',
        PageBinding: 'LeftToRight',
        ColumnDirection: 'Horizontal',
        ColumnGuideLocked: 'true',
        MasterTextFrame: 'false',
        SnippetImportUsesOriginalLocation: 'false',
        Intent: 'PrintIntent',
      })}/>\n` +
      `\t<GridPreference${attrs({
        DocumentGridShown: 'false',
        DocumentGridSnapto: 'false',
        BaselineGridShown: 'false',
        BaselineStart: Math.min(1000, pt(Number(m.top) || 0)),
        BaselineDivision: Math.min(8640, baseline),
        BaselineViewThreshold: 75,
        BaselineGridRelativeOption: 'TopOfPageOfBaselineGridRelativeOption',
      })}/>\n` +
      `\t<MarginPreference${attrs({
        ColumnCount: cols,
        ColumnGutter: pt(gutter),
        Top: pt(Number(m.top) || 0),
        Bottom: pt(Number(m.bottom) || 0),
        Left: pt(Number(m.inner) || 0),
        Right: pt(Number(m.outer) || 0),
        ColumnDirection: 'Horizontal',
        ColumnsPositions: nums(positions),
      })}/>\n` +
      `\t<ViewPreference${attrs({
        HorizontalMeasurementUnits: 'Millimeters',
        VerticalMeasurementUnits: 'Millimeters',
        TypographicMeasurementUnits: 'Points',
        TextSizeMeasurementUnits: 'Points',
        PrintDialogMeasurementUnits: 'Millimeters',
        LineMeasurementUnits: 'Points',
        StrokeMeasurementUnits: 'Points',
        RulerOrigin: 'SpreadOrigin',
        ShowRulers: 'true',
        ShowFrameEdges: 'true',
      })}/>\n`
    );
  }
}

