import type {
  BookChapter,
  BookElement,
  BookPage,
  BookProject,
  BookTemplate,
  BookTemplateCategory,
  DesignSystem,
  ImageAsset,
  InfographicData,
  InfographicVisualVariant,
  MasterPage,
  PageDimensions,
  PageRole,
  PrintSettings,
  TextRole,
  TextStyle,
} from '../../types/bookstudio';
import { fitPlacement, imagePlacement } from '../../engines/pdf/images';

/* The kit every premium template is built with (Books Phase 5, 30 Nov 2026: moved out of premiumTemplates.ts so each
   group of templates lives in its own file — templates/luxury.ts, templates/place.ts, templates/heritage.ts — and
   premiumTemplates.ts lists them all). The sample photos with their true sizes, the frame helpers (T, RH, FOLIO, IMG,
   EMPTY, PORTRAIT, RECT, DOT, RULE, CHART), master pages and pages (makeMaster, makePages), page sizes (dims), the design
   system (designSystem) and a template's spec (PremiumSpec). */
export const PREMIUM_CATEGORY: BookTemplateCategory = 'Premium Editorial';
export const PREMIUM_SAMPLE_NOTE = 'Sample figures — replace with your own data before printing.';
export const PORTRAIT_FRAME_NAME = 'Portrait — drop a photo here';
export const DRAWING_FRAME_NAME = 'Drawing — drop a plan or section here';

/* ---------- sample photos (books/samples/: the owner's own export, unchanged) ---------- */

export type PremiumPhotoKey =
  | 'courtyard'
  | 'interior'
  | 'craft'
  | 'panorama'
  | 'sculpture'
  | 'sanctuary'
  | 'stair'
  | 'doorway'
  | 'alpine'
  | 'pavilion';

export interface PremiumPhoto {
  assetId: string;
  url: string;
  widthPx: number;
  heightPx: number;
  sizeBytes: number;
  name: string;
  category: string;
  tags: string[];
}

/** every photo the premium templates may use, with its true pixel size (read with sharp) */
export const PREMIUM_PHOTOS: Record<PremiumPhotoKey, PremiumPhoto> = {
  courtyard: {
    assetId: 'asset_courtyard',
    url: '/books/samples/editorial_arch_courtyard_1795191081985.jpg',
    widthPx: 1200,
    heightPx: 896,
    sizeBytes: 847557,
    name: 'Board-Formed Concrete Courtyard & Pool.jpg',
    category: 'Architecture',
    tags: ['concrete', 'courtyard', 'pool'],
  },
  interior: {
    assetId: 'asset_interior',
    url: '/books/samples/editorial_interior_atelier_1795191082338.jpg',
    widthPx: 896,
    heightPx: 1200,
    sizeBytes: 821270,
    name: 'Travertine Salon & Arched Linen Windows.jpg',
    category: 'Interiors',
    tags: ['salon', 'interior', 'daylight'],
  },
  craft: {
    assetId: 'asset_craft',
    url: '/books/samples/editorial_heritage_craft_1795191081929.jpg',
    widthPx: 1200,
    heightPx: 896,
    sizeBytes: 934175,
    name: 'Master Ceramicist Atelier Vessels.jpg',
    category: 'Craft & Heritage',
    tags: ['workshop', 'ceramics', 'craft'],
  },
  panorama: {
    assetId: 'asset_panorama',
    url: '/books/samples/editorial_coastal_monolith_1795191083844.jpg',
    widthPx: 1376,
    heightPx: 768,
    sizeBytes: 601499,
    name: 'Volcanic Basalt Sea Cliffs Spread.jpg',
    category: 'Landscape',
    tags: ['coast', 'cliffs', 'book'],
  },
  sculpture: {
    assetId: 'asset_sculpture',
    url: '/books/samples/editorial_gallery_sculpture_1795191081975.jpg',
    widthPx: 896,
    heightPx: 1200,
    sizeBytes: 684454,
    name: 'Alabaster Monolith Museum Gallery.jpg',
    category: 'Art & Museum',
    tags: ['sculpture', 'gallery', 'plinth'],
  },
  sanctuary: {
    assetId: 'asset_premium_sanctuary',
    url: '/books/samples/book_cover_sanctuary_1795189626879.jpg',
    widthPx: 896,
    heightPx: 1200,
    sizeBytes: 971980,
    name: 'Forest Pavilion in Morning Mist.jpg',
    category: 'Architecture',
    tags: ['pavilion', 'forest', 'mist', 'timber'],
  },
  stair: {
    assetId: 'asset_premium_stair',
    url: '/books/samples/detail_concrete_stair_1795189625809.jpg',
    widthPx: 1200,
    heightPx: 896,
    sizeBytes: 697527,
    name: 'Spiral Concrete Stair & Oculus.jpg',
    category: 'Architecture',
    tags: ['stair', 'concrete', 'oculus', 'detail'],
  },
  doorway: {
    assetId: 'asset_premium_doorway',
    url: '/books/samples/detail_courtyard_stone_1795189626521.jpg',
    widthPx: 896,
    heightPx: 1200,
    sizeBytes: 961981,
    name: 'Garden Doorway & Stone Path.jpg',
    category: 'Landscape',
    tags: ['garden', 'doorway', 'stone', 'moss'],
  },
  alpine: {
    assetId: 'asset_premium_alpine',
    url: '/books/samples/spread_alpine_monolith_1795189627150.jpg',
    widthPx: 1376,
    heightPx: 768,
    sizeBytes: 830299,
    name: 'Stone Hut Above the Clouds.jpg',
    category: 'Landscape',
    tags: ['mountain', 'hut', 'clouds', 'panorama'],
  },
  pavilion: {
    assetId: 'asset_premium_pavilion',
    url: '/books/samples/spread_timber_pavilion_1795189625503.jpg',
    widthPx: 1200,
    heightPx: 896,
    sizeBytes: 851717,
    name: 'Travertine & Timber Corridor.jpg',
    category: 'Interiors',
    tags: ['corridor', 'travertine', 'timber', 'light'],
  },
};

export function photoAsset(p: PremiumPhoto): ImageAsset {
  return {
    id: p.assetId,
    name: p.name,
    url: p.url,
    widthPx: p.widthPx,
    heightPx: p.heightPx,
    sizeBytes: p.sizeBytes,
    mimeType: 'image/jpeg',
    category: p.category,
    tags: [...p.tags],
    uploadedAt: '2026-11-27T09:00:00Z',
    source: 'curated',
  };
}

/* ---------- frames ---------- */

export type Box = [number, number, number, number];

export interface TextOpts {
  font: string;
  size: number;
  color: string;
  weight?: number;
  italic?: boolean;
  lh?: number;
  ls?: number;
  align?: TextStyle['textAlign'];
  valign?: TextStyle['verticalAlign'];
  cols?: number;
  gap?: number;
  upper?: boolean;
}

export function textStyle(o: TextOpts): TextStyle {
  return {
    fontFamily: o.font,
    fontSizePt: o.size,
    fontWeight: o.weight ?? 400,
    fontStyle: o.italic ? 'italic' : 'normal',
    color: o.color,
    lineHeight: o.lh ?? 1.3,
    letterSpacingEm: o.ls ?? 0,
    textAlign: o.align ?? 'left',
    verticalAlign: o.valign ?? 'top',
    paragraphSpacingMm: 0,
    columns: o.cols ?? 1,
    columnGapMm: o.gap ?? 0,
    insetMm: 0,
    textTransform: o.upper ? 'uppercase' : 'none',
  };
}

/* a frame; its id is the key until makePage/makeMaster gives it its full id and layer */
export function frame(key: string, name: string, type: BookElement['type'], box: Box, extra: Partial<BookElement>): BookElement {
  return {
    id: key,
    name,
    type,
    xMm: box[0],
    yMm: box[1],
    widthMm: box[2],
    heightMm: box[3],
    rotation: 0,
    opacity: 1,
    locked: false,
    hidden: false,
    zIndex: 0,
    ...extra,
  };
}

export function T(key: string, name: string, role: TextRole, box: Box, text: string, o: TextOpts): BookElement {
  return frame(key, name, 'text', box, { textRole: role, text, textStyle: textStyle(o) });
}

/** a running head, or a piece of page furniture the manuscript is never poured into (a plate number) */
export function RH(key: string, box: Box, text: string, o: TextOpts, name = 'Running head'): BookElement {
  return frame(key, name, 'header', box, { textRole: 'running_head', text, textStyle: textStyle(o) });
}

export function FOLIO(box: Box, o: TextOpts): BookElement {
  return frame('folio', 'Page number', 'pageNumber', box, { textRole: 'folio', text: '{{page}}', textStyle: textStyle(o) });
}

export interface PhotoOpts {
  alt: string;
  fx?: number;
  fy?: number;
  zoom?: number;
  gray?: boolean;
}

export function IMG(key: string, name: string, box: Box, photo: PremiumPhotoKey, o: PhotoOpts): BookElement {
  const p = PREMIUM_PHOTOS[photo];
  const fx = o.fx ?? 50;
  const fy = o.fy ?? 50;
  const zoom = o.zoom ?? 1;
  return frame(key, name, 'image', box, {
    image: {
      src: p.url,
      assetId: p.assetId,
      alt: o.alt,
      fit: 'cover',
      zoom,
      focalX: fx,
      focalY: fy,
      naturalWidth: p.widthPx,
      naturalHeight: p.heightPx,
      ...(o.gray ? { grayscale: 100, contrast: 106 } : {}),
      originalCrop: { zoom, focalX: fx, focalY: fy, fit: 'cover' },
    },
  });
}

/**
 * One photograph across a spread (Books batch 2, engines/spreadFrames.ts): ONE frame, `spread: true`, for the left page
 * of a spread of two W × H pages, covering both and their bleed (−B to 2W + B). Its photo sits where the templates' two
 * halves had it (they were one frame per page, each covering its page and bleed, the right half's crop one page width
 * to the right of the left half's): the zoom is the least that let the crop move that far, at least `zoom`; the spread's
 * middle (`centre`, per cent of the photo's width) is kept where it can be, and `fy` places it up and down. The one
 * frame's fit, zoom and focal point are then worked out to put the photo exactly where the left half had it (to a
 * tenth of a photo pixel; pdf/images.ts fitPlacement): cover where that can, else contain, zoomed so it still covers
 * the spread. The right page draws the other half (drawnPage), meeting it exactly at the spine.
 */
export function SPREAD_IMG(
  key: string,
  name: string,
  W: number,
  H: number,
  B: number,
  photo: PremiumPhotoKey,
  o: { zoom: number; centre: number; fy: number; alt: string }
): BookElement {
  const p = PREMIUM_PHOTOS[photo];
  /* the halves' composition: each half's frame, its cover scale, and how far the crop could move */
  const fw = W + 2 * B;
  const fh = H + 2 * B;
  const s = Math.max(fw / p.widthPx, fh / p.heightPx);
  const dw = p.widthPx * s;
  const slack = dw - fw;
  const zoom = Math.max(o.zoom, Math.ceil((W / slack) * 100) / 100);
  const shift = W / zoom;
  const ox = Math.min(slack - shift, Math.max(0, (dw * o.centre) / 100 - fw / 2 - shift / 2));
  const fx = Math.min(100, Math.max(0, Math.round((ox / slack) * 10000) / 100));
  /* where the left half had the whole photo, from the frame's top-left (the one frame starts where it did) */
  const at = imagePlacement(fw, fh, p.widthPx, p.heightPx, 'cover', zoom, fx, o.fy);
  const FW = 2 * W + 2 * B;
  const fit = fitPlacement(FW, fh, p.widthPx, p.heightPx, at, (0.1 * at.w) / p.widthPx);
  if (!fit) throw new Error(`SPREAD_IMG: "${name}" can't be one photo across the spread`);
  const el = IMG(key, name, [-B, -B, FW, fh], photo, { alt: o.alt, fx: fit.focalX, fy: fit.focalY, zoom: fit.zoom });
  el.image = { ...el.image!, fit: fit.fit, originalCrop: { zoom: fit.zoom, focalX: fit.focalX, focalY: fit.focalY, fit: fit.fit } };
  el.spread = true;
  return el;
}

/** an empty photo frame on a quiet tint: the tint is what prints until a photo is dropped in */
export function EMPTY(key: string, name: string, box: Box, tint: string, alt: string): BookElement[] {
  return [
    frame(`${key}_tint`, `${name.split(' — ')[0]} tint`, 'shape', box, {
      shape: { shapeKind: 'rectangle', fill: tint, stroke: 'transparent', strokeWidthMm: 0, cornerRadiusMm: 0 },
    }),
    frame(key, name, 'image', box, {
      image: {
        src: '',
        alt,
        fit: 'cover',
        zoom: 1,
        focalX: 50,
        focalY: 50,
        originalCrop: { zoom: 1, focalX: 50, focalY: 50, fit: 'cover' },
      },
    }),
  ];
}

export function PORTRAIT(key: string, box: Box, tint: string, alt: string): BookElement[] {
  return EMPTY(key, PORTRAIT_FRAME_NAME, box, tint, alt);
}

export function RECT(key: string, name: string, box: Box, fill: string): BookElement {
  return frame(key, name, 'shape', box, {
    shape: { shapeKind: 'rectangle', fill, stroke: 'transparent', strokeWidthMm: 0, cornerRadiusMm: 0 },
  });
}

export function DOT(key: string, name: string, box: Box, fill: string): BookElement {
  return frame(key, name, 'shape', box, {
    shape: { shapeKind: 'ellipse', fill, stroke: 'transparent', strokeWidthMm: 0, cornerRadiusMm: 0 },
  });
}

/** a hairline: [x, y, width]; the stroke runs through the middle of its 1 mm frame */
export function RULE(key: string, name: string, at: [number, number, number], stroke: string, weightMm = 0.25, opacity = 1): BookElement {
  return frame(key, name, 'line', [at[0], at[1], at[2], 1], {
    opacity,
    shape: { shapeKind: 'rule', fill: 'transparent', stroke, strokeWidthMm: weightMm, cornerRadiusMm: 0 },
  });
}

export interface ChartOpts {
  id: string;
  variant: InfographicVisualVariant;
  title: string;
  subtitle: string;
  category: string;
  font: string;
  bg: string;
  ink: string;
  accent: string;
  secondary: string;
  items: Array<{
    label: string;
    value: number;
    unit?: string;
    category?: string;
    yearOrStep?: string;
    description?: string;
    color?: string;
  }>;
}

export function CHART(key: string, name: string, box: Box, o: ChartOpts): BookElement {
  const data: InfographicData = {
    templateId: o.id,
    variant: o.variant,
    title: o.title,
    subtitle: o.subtitle,
    categoryLabel: o.category,
    sourceNote: PREMIUM_SAMPLE_NOTE,
    fontFamily: o.font,
    backgroundColor: o.bg,
    textColor: o.ink,
    accentColor: o.accent,
    secondaryColor: o.secondary,
    items: o.items.map((it, i) => ({ id: String(i + 1), ...it })),
    showLegend: true,
    showValues: true,
  };
  return frame(key, name, 'infographic', box, { infographic: data });
}

/* ---------- pages and master pages ---------- */

/** what a frame looks like and holds, without the ids a page gives it */
export function frameBody(el: BookElement): string {
  const { id, zIndex, masterElementId, overriddenFromMaster, ...rest } = el;
  void id; void zIndex; void masterElementId; void overriddenFromMaster;
  return JSON.stringify(rest);
}

export function makeMaster(tid: string, key: string, name: string, role: PageRole, description: string, bg: string, els: BookElement[]): MasterPage {
  const id = `${tid}_${key}`;
  return {
    id,
    name,
    role,
    description,
    backgroundColor: bg,
    isBuiltIn: true,
    elements: els.map((e, i) => ({ ...e, id: `${id}_${e.id}`, zIndex: i + 1 })),
  };
}

export interface PageSpec {
  key: string;
  label: string;
  role: PageRole;
  bg: string;
  chapterId?: string;
  master?: MasterPage;
  els: BookElement[];
}

export function makePages(tid: string, specs: PageSpec[]): BookPage[] {
  return specs.map((s, index) => {
    const pid = `${tid}_${s.key}`;
    const elements = s.els.map((e, i) => {
      const out: BookElement = { ...e, id: `${pid}_${e.id}`, zIndex: i + 1 };
      const m = s.master?.elements.find((me) => me.id === `${s.master!.id}_${e.id}`);
      if (m) {
        out.masterElementId = m.id;
        out.overriddenFromMaster = frameBody(m) !== frameBody(out);
      }
      return out;
    });
    return {
      id: pid,
      orderIndex: index,
      label: s.label,
      role: s.role,
      ...(s.chapterId ? { chapterId: s.chapterId } : {}),
      ...(s.master ? { masterPageId: s.master.id } : {}),
      backgroundColor: s.bg,
      elements,
    };
  });
}

export function dims(
  W: number,
  H: number,
  margins: PageDimensions['margins'],
  columns: number,
  gutterMm: number,
  baselineGridMm: number,
  presetName: string
): PageDimensions {
  return {
    widthMm: W,
    heightMm: H,
    orientation: Math.abs(W - H) < 1 ? 'square' : W > H ? 'landscape' : 'portrait',
    rotation: 0,
    margins,
    gutterMm,
    bleedMm: 3,
    safeAreaMm: 8,
    columns,
    columnGapMm: gutterMm,
    baselineGridMm,
    spreadMode: 'facing',
    presetName,
  };
}

export interface DsSpec {
  name: string;
  paper: string;
  surface: string;
  ink: string;
  mutedInk: string;
  accent: string;
  secondary: string;
  extra: string[];
  display: string;
  heading: string;
  body: string;
  caption: string;
  quote: string;
  numerical: string;
  scale: DesignSystem['typography']['scale'];
  minBodyPt: number;
  baselineMm: number;
  margins: PageDimensions['margins'];
  columns: number;
  gutterMm: number;
}

export function designSystem(s: DsSpec): DesignSystem {
  return {
    name: `${s.name} Design System`,
    approved: true,
    sourceTemplateName: s.name,
    colors: {
      paper: s.paper,
      surface: s.surface,
      ink: s.ink,
      mutedInk: s.mutedInk,
      primaryAccent: s.accent,
      secondaryAccent: s.secondary,
      palette: [s.paper, s.surface, s.ink, s.mutedInk, s.accent, s.secondary, ...s.extra],
    },
    typography: {
      primaryFont: s.display,
      secondaryFont: s.body,
      displayFont: s.display,
      headingFont: s.heading,
      bodyFont: s.body,
      captionFont: s.caption,
      quoteFont: s.quote,
      numericalFont: s.numerical,
      scale: s.scale,
      minApprovedBodyPt: s.minBodyPt,
    },
    spacing: {
      baselineMm: s.baselineMm,
      paragraphGapMm: s.baselineMm,
      sectionGapMm: s.baselineMm * 3,
      imageCaptionGapMm: s.baselineMm,
    },
    grid: { columns: s.columns, gutterMm: s.gutterMm, margins: s.margins },
  };
}

export interface PremiumSpec {
  id: string;
  name: string;
  /** the library group it is shown in (the owner's brief: four groups); Premium Editorial when left out */
  category?: BookTemplateCategory;
  description: string;
  /** one line for the library card */
  tagline: string;
  /** the move that makes this book itself */
  signature: string;
  tags: string[];
  documentKind: 'book' | 'report';
  coverImage: string;
  dimensions: PageDimensions;
  designSystem: DesignSystem;
  chapters: BookChapter[];
  print: Partial<PrintSettings>;
  /** page indexes the library shows: the cover, then spreads */
  showcase: number[][];
  build: () => { pages: BookPage[]; masters: MasterPage[] };
}

