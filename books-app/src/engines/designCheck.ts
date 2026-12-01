import type { BookElement, BookPage, BookProject, MasterPage, PageDimensions, TextRole, TextStyle, TypographySystem } from '../types/bookstudio';
import { getEffectivePageDimensions } from './dimensionEngine';
import { coverDesignChecks } from './coverWrap';
import { spreadDesignChecks } from './spreadFrames';

/* The design check (Books Phase 6, 30 Nov 2026; no AI). The owner's brief asks for "a design consistency checker
   identifying inconsistent fonts, incorrect font sizes, unapproved colours, misaligned elements, irregular margins,
   inconsistent spacing, unintended design variations", and to "never override intentional design differences".

   checkDesign(project) lists what looks like a slip, each with the page and frame to go to and, where a right answer
   is clear, a fix: a pure function of the book that changes only that frame's design (never its words or its photo).
   It is the editor's own check: nothing here is printed, exported or sent anywhere. The print checks (missing photos,
   fonts that can't load, text that doesn't fit, bleed, safe margin, resolution) stay in preflightEngine.ts.

   What is checked, and the lines between a slip and a choice (THRESHOLDS):
     fonts      a font that is none of the design system's fonts (a note; fix: the design system's font for its role);
     sizes      a size less than half a point from a design-system size but not on it (a slip; fix: that size), and a
                body text or caption size that differs, by 2 pt or less, from the size most pages use for that role (a note);
     colours    a colour that is not in the palette, after writing it the same way (#abc = #AABBCC); one a small colour
                distance from a palette colour (ΔE ≤ 5) is a slip, with the fix "Use <palette colour>";
     alignment  a frame edge within 2 mm of a margin or column line but not on it (fix: snap to it), and a frame meant to
                sit in the same place across pages (one master frame, or the same name on the same layout) that is
                less than 3 mm from where the others sit (fix: put it there);
     furniture  running heads and page numbers whose place or style differs from their master's (fix: match the master);
     spacing    gaps between frames stacked in one column that differ, by under 2 mm, from the gap they mostly use
                (fix: even them).
   Never flagged, because they look meant: differences larger than these lines; covers (only near-miss colours are
   checked there); photos and panels that run to the trim (full-bleed); rotated, locked and hidden frames; pages of
   another size; a frame moved away from its master (overridden) when the difference is large; frames that already
   sit exactly where the rest of the book has them (the master's layout is the master's, and is not checked frame by
   frame on every page). */

export type DesignFindingKind = 'fonts' | 'sizes' | 'colours' | 'alignment' | 'furniture' | 'spacing' | 'cover' | 'spread';

export interface DesignFix {
  /** the button's words, e.g. "Use #1C1917" */
  label: string;
  /** the book with this one thing fixed (a new book; the one handed in is never changed) */
  apply: (project: BookProject) => BookProject;
}

export interface DesignFinding {
  id: string;
  kind: DesignFindingKind;
  /** 'look': most likely a slip; 'note': worth a look, may well be meant */
  severity: 'note' | 'look';
  pageId: string;
  /** 1-based, for the list */
  pageNumber: number;
  elementId?: string;
  title: string;
  detail: string;
  fix?: DesignFix;
}

export const DESIGN_CHECK_KINDS: Array<{ kind: DesignFindingKind; label: string; about: string }> = [
  { kind: 'fonts', label: 'Fonts outside the design system', about: "Fonts that are not one of the book's design system fonts." },
  { kind: 'sizes', label: 'Text sizes', about: 'Sizes a fraction away from the type scale, and body text or captions sized differently from most pages.' },
  { kind: 'colours', label: 'Colours outside the palette', about: "Colours that are not in the design system's palette, and ones a shade away from a palette colour." },
  { kind: 'alignment', label: 'Alignment', about: 'Frames just off a margin or column line, and frames just off where the same frame sits on other pages.' },
  { kind: 'furniture', label: 'Running heads and page numbers', about: "Running heads and page numbers placed or styled differently from their master page." },
  { kind: 'spacing', label: 'Spacing', about: 'Frames stacked in a column with gaps that are nearly, but not quite, the same.' },
];

/** A design check that lives with its own feature (Books batch 2: the cover, coverWrap.ts; spread frames,
    spreadFrames.ts): its findings are listed with the rest, each of its kinds under its own heading after the six
    built-in ones (DESIGN_CHECK_KINDS). The same rules hold: a pure function of the book, and a fix changes only design. */
export interface DesignCheckModule {
  kinds: Array<{ kind: DesignFindingKind; label: string; about: string }>;
  check: (project: BookProject) => DesignFinding[];
}

/** The extra check modules, in the order they are listed: the cover's, then spread frames'. Read each time the check
    runs (never while the files load), so a module may use this file's own helpers. */
export function extraDesignChecks(): DesignCheckModule[] {
  return [coverDesignChecks, spreadDesignChecks].filter(Boolean);
}

export const THRESHOLDS = {
  /** a size closer than this to a design-system size, but not on it, is a slip */
  sizeNearPt: 0.5,
  /** body text and captions within this of the book's usual size for the role are listed; further is meant */
  sizeDriftPt: 2,
  /** a colour within this CIE76 ΔE of a palette colour is a near miss */
  colourNearDeltaE: 5,
  /** a frame edge within this of a margin or column line is meant to be on it */
  guideNearMm: 2,
  /** closer than this counts as on the line (or in the same place) */
  sameMm: 0.05,
  /** a frame within this of where it sits on other pages is meant to be in the same place */
  crossPageMm: 3,
  /** running heads and page numbers: a size within this of the master's, on a frame moved from its master, is a slip */
  furnitureSizePt: 1,
  /** stacked frames: a gap within this of the usual gap is meant to be the same */
  spacingMm: 2,
  /** stacked frames further apart than this are not one stack */
  stackMaxGapMm: 40,
  /** frames whose left edges are this close are in one column */
  columnEdgeMm: 0.5,
} as const;

const T = THRESHOLDS;
const COVER_ROLES = new Set(['front_cover', 'back_cover']);
const TEXT_TYPES = new Set(['text', 'header', 'footer', 'pageNumber']);
const r2 = (v: number) => Math.round(v * 100) / 100;
const mmText = (v: number) => `${Math.round(v * 10) / 10}`;
const ptText = (v: number) => `${Math.round(v * 100) / 100}`;
const nameOf = (el: BookElement) => `"${String(el.name || el.type || 'frame').slice(0, 60)}"`;
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

export function isPageFurniture(el: BookElement): boolean {
  return el.type === 'header' || el.type === 'footer' || el.type === 'pageNumber' || el.textRole === 'running_head' || el.textRole === 'folio';
}

/* ---------- changing one frame or one page (a new book, sharing what did not change) ---------- */

function patchElement(project: BookProject, pageId: string, elementId: string, fn: (el: BookElement) => BookElement): BookProject {
  let changed = false;
  const pages = project.pages.map((p) => {
    if (p.id !== pageId) return p;
    let here = false;
    const elements = p.elements.map((e) => {
      if (e.id !== elementId) return e;
      const next = fn(e);
      if (next !== e) here = true;
      return next;
    });
    if (!here) return p;
    changed = true;
    return { ...p, elements };
  });
  return changed ? { ...project, pages } : project;
}

function patchPage(project: BookProject, pageId: string, fn: (p: BookPage) => BookPage): BookProject {
  let changed = false;
  const pages = project.pages.map((p) => {
    if (p.id !== pageId) return p;
    const next = fn(p);
    if (next !== p) changed = true;
    return next;
  });
  return changed ? { ...project, pages } : project;
}

/** a frame's geometry set, the rest of it kept */
function setGeometry(project: BookProject, pageId: string, elementId: string, g: Partial<Pick<BookElement, 'xMm' | 'yMm' | 'widthMm' | 'heightMm'>>): BookProject {
  return patchElement(project, pageId, elementId, (el) => {
    const next = { ...el };
    let diff = false;
    (Object.keys(g) as Array<keyof typeof g>).forEach((k) => {
      const v = r2(g[k] as number);
      if (fin(v) && Math.abs((el[k] as number) - v) > 1e-9) {
        (next as BookElement)[k] = v;
        diff = true;
      }
    });
    return diff ? next : el;
  });
}

function setTextStyle(project: BookProject, pageId: string, elementId: string, patch: Partial<TextStyle>): BookProject {
  return patchElement(project, pageId, elementId, (el) => (el.textStyle ? { ...el, textStyle: { ...el.textStyle, ...patch } } : el));
}

/** every fix in `findings`, one after the other, as one new book ("Fix all of this kind") */
export function applyFixes(project: BookProject, findings: DesignFinding[]): BookProject {
  let next = project;
  for (const f of findings) if (f.fix) next = f.fix.apply(next);
  return next;
}

/* ---------- colours ---------- */

interface Colour {
  hex: string; // #rrggbb, lower case
  alpha: number; // 0..1
}

/** a colour written any of the usual ways, as #rrggbb plus its alpha; null for none, transparent or unknown */
export function normaliseColour(c: unknown): Colour | null {
  const s = String(c ?? '').trim().toLowerCase();
  if (!s || s === 'transparent' || s === 'none' || s === 'inherit' || s === 'currentcolor') return null;
  let m = /^#([0-9a-f]{3,8})$/.exec(s);
  if (m) {
    let h = m[1];
    if (h.length === 3 || h.length === 4) h = h.split('').map((x) => x + x).join('');
    if (h.length !== 6 && h.length !== 8) return null;
    const alpha = h.length === 8 ? parseInt(h.slice(6), 16) / 255 : 1;
    if (alpha === 0) return null;
    return { hex: `#${h.slice(0, 6)}`, alpha };
  }
  m = /^rgba?\(\s*([\d.]+)%?\s*[, ]\s*([\d.]+)%?\s*[, ]\s*([\d.]+)%?\s*(?:[,/]\s*([\d.]+%?)\s*)?\)$/.exec(s);
  if (m) {
    const ch = [m[1], m[2], m[3]].map((v) => Math.max(0, Math.min(255, Math.round(Number(v)))));
    let alpha = 1;
    if (m[4] !== undefined) alpha = m[4].endsWith('%') ? Number(m[4].slice(0, -1)) / 100 : Number(m[4]);
    if (!Number.isFinite(alpha) || alpha === 0) return null;
    return { hex: `#${ch.map((v) => v.toString(16).padStart(2, '0')).join('')}`, alpha: Math.min(1, alpha) };
  }
  return null;
}

/** a palette colour written the way the frame had it: its alpha kept */
function withAlpha(hex: string, alpha: number): string {
  if (alpha >= 1) return hex.toUpperCase();
  return `${hex.toUpperCase()}${Math.round(alpha * 255).toString(16).padStart(2, '0').toUpperCase()}`;
}

const labCache = new Map<string, [number, number, number]>();
function lab(hex: string): [number, number, number] {
  const hit = labCache.get(hex);
  if (hit) return hit;
  const lin = (v: number) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  const r = lin(parseInt(hex.slice(1, 3), 16));
  const g = lin(parseInt(hex.slice(3, 5), 16));
  const b = lin(parseInt(hex.slice(5, 7), 16));
  const x = (r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047;
  const y = r * 0.2126 + g * 0.7152 + b * 0.0722;
  const z = (r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883;
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const out: [number, number, number] = [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
  if (labCache.size > 5000) labCache.clear();
  labCache.set(hex, out);
  return out;
}
/** CIE76 colour distance */
export function colourDistance(a: string, b: string): number {
  const p = lab(a), q = lab(b);
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}

/* ---------- fonts and sizes ---------- */

const ROLE_FONT: Record<TextRole, keyof TypographySystem> = {
  display: 'displayFont',
  heading: 'headingFont',
  subheading: 'headingFont',
  body: 'bodyFont',
  caption: 'captionFont',
  quote: 'quoteFont',
  folio: 'numericalFont',
  running_head: 'captionFont',
};
function roleFont(typo: TypographySystem, el: BookElement): string {
  const key: keyof TypographySystem | undefined = el.textRole
    ? ROLE_FONT[el.textRole]
    : el.type === 'pageNumber'
      ? 'numericalFont'
      : el.type === 'header' || el.type === 'footer'
        ? 'captionFont'
        : el.type === 'infographic'
          ? 'numericalFont'
          : 'bodyFont';
  const v = key ? typo[key] : '';
  return String((typeof v === 'string' && v) || typo.bodyFont || typo.primaryFont || '').trim();
}

const SCALE_NAMES: Array<[keyof TypographySystem['scale'], string]> = [
  ['displayPt', 'display'],
  ['headingPt', 'heading'],
  ['subheadingPt', 'subheading'],
  ['bodyPt', 'body text'],
  ['captionPt', 'caption'],
  ['quotePt', 'quote'],
  ['folioPt', 'page number'],
];
const ROLE_SCALE: Partial<Record<TextRole, keyof TypographySystem['scale']>> = {
  display: 'displayPt',
  heading: 'headingPt',
  subheading: 'subheadingPt',
  body: 'bodyPt',
  caption: 'captionPt',
  quote: 'quotePt',
  folio: 'folioPt',
};

/* ---------- geometry ---------- */

interface Geo {
  x: number;
  y: number;
  w: number;
  h: number;
}
const geoOf = (el: BookElement): Geo => ({ x: el.xMm, y: el.yMm, w: el.widthMm, h: el.heightMm });
const geoKey = (g: Geo) => `${Math.round(g.x * 10)}:${Math.round(g.y * 10)}:${Math.round(g.w * 10)}:${Math.round(g.h * 10)}`;
const geoFinite = (el: BookElement) => fin(el.xMm) && fin(el.yMm) && fin(el.widthMm) && fin(el.heightMm);

/** how far `g` is from `ref`, as it is or mirrored across the page (a facing page's mirror image counts as the same place) */
function geoDistance(g: Geo, ref: Geo, pageW: number): { d: number; target: Geo; mirrored: boolean } {
  const dy = Math.max(Math.abs(g.y - ref.y), Math.abs(g.w - ref.w), Math.abs(g.h - ref.h));
  const direct = Math.max(Math.abs(g.x - ref.x), dy);
  const mx = pageW - ref.x - ref.w;
  const mirror = Math.max(Math.abs(g.x - mx), dy);
  return mirror + 1e-9 < direct ? { d: mirror, target: { ...ref, x: mx }, mirrored: true } : { d: direct, target: ref, mirrored: false };
}

/** frames whose place is checked: shown, not locked, not rotated, not page furniture or ornaments */
function geometryChecked(el: BookElement): boolean {
  if (el.hidden || el.locked) return false;
  if ((((el.rotation || 0) % 360) + 360) % 360 !== 0) return false;
  if (isPageFurniture(el)) return false;
  if (el.type === 'decorative' || el.type === 'logo') return false;
  if (el.type === 'shape' && el.shape?.shapeKind === 'ornament') return false;
  return geoFinite(el) && el.widthMm > 0 && el.heightMm > 0;
}

/** rules, lines, marks and small shapes are placed by eye: the margin, column and spacing checks leave them alone */
function placedByEye(el: BookElement): boolean {
  return el.type === 'line' || (el.type === 'shape' && (el.shape?.shapeKind === 'rule' || el.widthMm < 20 || el.heightMm < 20));
}

/** a frame that runs to the trim on any side (a full-bleed photo or panel): its edges are the page's, not the grid's */
function touchesTrim(el: BookElement, dim: PageDimensions): boolean {
  const e = T.sameMm;
  return el.xMm <= e || el.yMm <= e || el.xMm + el.widthMm >= dim.widthMm - e || el.yMm + el.heightMm >= dim.heightMm - e;
}

interface Guides {
  /** lines a frame edge may be snapped to */
  snapX: number[];
  snapY: number[];
  /** lines an edge may sit on without being listed (the snap lines plus the trim, the bleed and the centre) */
  onX: number[];
  onY: number[];
}
const guideCache = new WeakMap<PageDimensions, Guides>();
function guidesFor(dim: PageDimensions): Guides {
  const hit = guideCache.get(dim);
  if (hit) return hit;
  const W = dim.widthMm, H = dim.heightMm;
  const m = dim.margins || { top: 0, bottom: 0, inner: 0, outer: 0 };
  const bleed = Math.max(0, Number(dim.bleedMm) || 0);
  const xs = new Set<number>();
  const cols = Math.max(1, Math.round(Number(dim.columns) || 1));
  const gap = Math.max(0, Number(dim.columnGapMm ?? dim.gutterMm) || 0);
  /* both sides of a spread: a left page has its inner margin on the right, a right page on the left */
  for (const [left, right] of [[m.outer, m.inner], [m.inner, m.outer]] as Array<[number, number]>) {
    if (!fin(left) || !fin(right)) continue;
    xs.add(r2(left));
    xs.add(r2(W - right));
    const contentW = W - left - right;
    if (cols > 1 && cols <= 6 && contentW > 0) {
      const colW = (contentW - gap * (cols - 1)) / cols;
      for (let i = 0; i < cols; i++) {
        const a = left + i * (colW + gap);
        xs.add(r2(a));
        xs.add(r2(a + colW));
      }
    }
  }
  const ys = new Set<number>();
  if (fin(m.top)) ys.add(r2(m.top));
  if (fin(m.bottom)) ys.add(r2(H - m.bottom));
  const snapX = [...xs].filter((v) => v > 0 && v < W).sort((a, b) => a - b);
  const snapY = [...ys].filter((v) => v > 0 && v < H).sort((a, b) => a - b);
  const g: Guides = {
    snapX,
    snapY,
    onX: [...snapX, 0, W, -bleed, W + bleed, W / 2],
    onY: [...snapY, 0, H, -bleed, H + bleed, H / 2],
  };
  guideCache.set(dim, g);
  return g;
}

/** the edge's nearest snap line, when it is near one and on none */
function nearLine(v: number, snap: number[], on: number[]): number | null {
  for (const o of on) if (Math.abs(v - o) <= T.sameMm) return null;
  let best: number | null = null;
  let bestD = Infinity;
  for (const s of snap) {
    const d = Math.abs(v - s);
    if (d < T.guideNearMm && d < bestD) {
      best = s;
      bestD = d;
    }
  }
  return best;
}
const isOn = (v: number, on: number[]) => on.some((o) => Math.abs(v - o) <= T.sameMm);

/* ---------- the check ---------- */

interface Member {
  page: BookPage;
  index: number;
  el: BookElement;
  dim: PageDimensions;
}

export function checkDesign(project: BookProject): DesignFinding[] {
  const out: DesignFinding[] = [];
  const ds = project?.designSystem;
  if (!project || !Array.isArray(project.pages) || !ds) return out;
  const typo = ds.typography;
  const pages = project.pages;
  const masterEl = new Map<string, { master: MasterPage; el: BookElement }>();
  const masterById = new Map<string, MasterPage>();
  for (const m of project.masterPages || []) {
    if (!m) continue;
    masterById.set(m.id, m);
    for (const el of m.elements || []) if (el && el.id) masterEl.set(el.id, { master: m, el });
  }

  /* ---- 1 fonts ---- */
  const approvedFonts = new Set<string>();
  if (typo) {
    for (const k of ['primaryFont', 'secondaryFont', 'displayFont', 'headingFont', 'bodyFont', 'captionFont', 'quoteFont', 'numericalFont'] as const) {
      const f = String(typo[k] || '').trim().toLowerCase();
      if (f) approvedFonts.add(f);
    }
  }

  /* ---- 2 sizes ---- */
  const scale: Array<{ pt: number; name: string; key: keyof TypographySystem['scale'] }> = [];
  if (typo?.scale) for (const [key, name] of SCALE_NAMES) if (fin(typo.scale[key]) && typo.scale[key] > 0) scale.push({ pt: typo.scale[key], name, key });
  const sizeFlagged = new Set<string>();
  /* body text frames meant to be the same across pages (one master frame, or one name): their sizes */
  const bodySizes = new Map<string, Array<{ page: BookPage; index: number; el: BookElement; size: number }>>();

  /* ---- 3 colours ---- */
  const paletteHex = new Map<string, string>(); // #rrggbb -> how it was written in the design system
  const c = ds.colors;
  if (c) {
    for (const v of [c.paper, c.surface, c.ink, c.mutedInk, c.primaryAccent, c.secondaryAccent, ...(Array.isArray(c.palette) ? c.palette : [])]) {
      const n = normaliseColour(v);
      if (n && !paletteHex.has(n.hex)) paletteHex.set(n.hex, String(v).trim());
    }
  }
  const approvedHex = new Set<string>([...paletteHex.keys(), '#ffffff', '#000000']);
  const paletteList = [...paletteHex.keys()];
  const nearestPalette = new Map<string, { hex: string; d: number } | null>();
  const nearest = (hex: string) => {
    if (nearestPalette.has(hex)) return nearestPalette.get(hex)!;
    let best: { hex: string; d: number } | null = null;
    for (const p of paletteList) {
      const d = colourDistance(hex, p);
      if (!best || d < best.d) best = { hex: p, d };
    }
    nearestPalette.set(hex, best);
    return best;
  };
  const colourFinding = (
    page: BookPage,
    index: number,
    cover: boolean,
    value: unknown,
    where: string,
    idPart: string,
    el: BookElement | null,
    write: (project: BookProject, colour: string) => BookProject
  ) => {
    const n = normaliseColour(value);
    if (!n || approvedHex.has(n.hex)) return;
    const near = nearest(n.hex);
    const isNear = !!near && near.d <= T.colourNearDeltaE;
    if (cover && !isNear) return;
    const written = String(value).trim();
    const base = {
      id: `colours:${page.id}:${el ? el.id : 'page'}:${idPart}`,
      kind: 'colours' as const,
      pageId: page.id,
      pageNumber: index + 1,
      ...(el ? { elementId: el.id } : {}),
    };
    if (isNear) {
      const to = paletteHex.get(near!.hex) || near!.hex.toUpperCase();
      const target = withAlpha(near!.hex, n.alpha);
      out.push({
        ...base,
        severity: 'look',
        title: `A shade away from a palette colour on page ${index + 1}`,
        detail: `${where} uses ${written}, which is almost ${to} from the palette. It is most likely meant to be ${to}.`,
        fix: { label: `Use ${to}`, apply: (p) => write(p, target) },
      });
    } else {
      out.push({
        ...base,
        severity: 'note',
        title: `Colour outside the palette on page ${index + 1}`,
        detail: `${where} uses ${written}, which is not in the design system's palette. Keep it if it is meant; otherwise choose a palette colour.`,
      });
    }
  };

  /* ---- one pass over the pages: fonts, sizes, colours; and the frames for the place checks ---- */
  const groups = new Map<string, Member[]>(); // frames meant to sit in the same place across pages
  const furniture = new Map<string, Member[]>(); // running heads and page numbers, by master or layout
  const perPage: Array<{ page: BookPage; index: number; dim: PageDimensions; frames: BookElement[] }> = [];

  pages.forEach((page, index) => {
    if (!page || !Array.isArray(page.elements)) return;
    const cover = COVER_ROLES.has(page.role);
    const dim = getEffectivePageDimensions(page, project.dimensions);
    const ownSize = !!page.dimensionsOverride;

    colourFinding(page, index, cover, page.backgroundColor, 'The page background', 'bg', null, (p, col) =>
      patchPage(p, page.id, (pg) => ({ ...pg, backgroundColor: col }))
    );

    const frames: BookElement[] = [];
    for (const el of page.elements) {
      if (!el || el.hidden) continue;
      const ts = el.textStyle;
      const isText = TEXT_TYPES.has(el.type) && !!ts;

      /* fonts */
      if (!cover && approvedFonts.size) {
        const fam = isText ? ts!.fontFamily : el.type === 'infographic' ? el.infographic?.fontFamily : undefined;
        const clean = String(fam || '').trim();
        if (clean && !approvedFonts.has(clean.toLowerCase())) {
          const to = typo ? roleFont(typo, el) : '';
          const useTo = to && to.toLowerCase() !== clean.toLowerCase() ? to : '';
          out.push({
            id: `fonts:${page.id}:${el.id}`,
            kind: 'fonts',
            severity: 'note',
            pageId: page.id,
            pageNumber: index + 1,
            elementId: el.id,
            title: `Font outside the design system on page ${index + 1}`,
            detail: `${nameOf(el)} is set in ${clean}, which is not one of the book's design system fonts.${useTo ? ` The design system uses ${useTo} for this kind of text.` : ''} Keep it if it is meant.`,
            ...(useTo
              ? {
                  fix: {
                    label: `Use ${useTo}`,
                    apply: (p: BookProject) =>
                      el.type === 'infographic'
                        ? patchElement(p, page.id, el.id, (e) => (e.infographic ? { ...e, infographic: { ...e.infographic, fontFamily: useTo } } : e))
                        : setTextStyle(p, page.id, el.id, { fontFamily: useTo }),
                  },
                }
              : {}),
          });
        }
      }

      /* sizes */
      if (isText && !cover && fin(ts!.fontSizePt) && ts!.fontSizePt > 0 && scale.length) {
        const size = ts!.fontSizePt;
        const onScale = scale.some((s) => Math.abs(s.pt - size) < 0.01);
        if (!onScale) {
          const own = el.textRole && ROLE_SCALE[el.textRole] ? scale.find((s) => s.key === ROLE_SCALE[el.textRole!]) : undefined;
          let target = own && Math.abs(own.pt - size) < T.sizeNearPt ? own : undefined;
          if (!target) {
            for (const s of scale) {
              const d = Math.abs(s.pt - size);
              if (d < T.sizeNearPt && (!target || d < Math.abs(target.pt - size))) target = s;
            }
          }
          if (target) {
            const pt = target.pt;
            sizeFlagged.add(el.id);
            out.push({
              id: `sizes:near:${page.id}:${el.id}`,
              kind: 'sizes',
              severity: 'look',
              pageId: page.id,
              pageNumber: index + 1,
              elementId: el.id,
              title: `Size just off the type scale on page ${index + 1}`,
              detail: `${nameOf(el)} is ${ptText(size)} pt. The design system's ${target.name} size is ${ptText(pt)} pt, so this is most likely meant to be ${ptText(pt)} pt.`,
              fix: { label: `Use ${ptText(pt)} pt`, apply: (p) => setTextStyle(p, page.id, el.id, { fontSizePt: pt }) },
            });
          }
        }
        if (el.type === 'text' && el.textRole === 'body') {
          const name = String(el.name || '').trim().toLowerCase();
          const key = el.masterElementId ? `e:${el.masterElementId}` : name ? `n:${name}` : '';
          if (key) {
            let list = bodySizes.get(key);
            if (!list) bodySizes.set(key, (list = []));
            list.push({ page, index, el, size });
          }
        }
      }

      /* colours */
      if (isText) {
        colourFinding(page, index, cover, ts!.color, `The text in ${nameOf(el)}`, 'text', el, (p, col) => setTextStyle(p, page.id, el.id, { color: col }));
      }
      /* small swatches (a colour reference strip, a material chip) show colours on purpose; rules are checked */
      const swatch = el.shape && el.shape.shapeKind !== 'rule' && el.type !== 'line' && geoFinite(el) && el.widthMm * el.heightMm < 150;
      if (el.shape && !swatch && (el.type === 'shape' || el.type === 'line' || el.type === 'decorative')) {
        colourFinding(page, index, cover, el.shape.fill, `The fill of ${nameOf(el)}`, 'fill', el, (p, col) =>
          patchElement(p, page.id, el.id, (e) => (e.shape ? { ...e, shape: { ...e.shape, fill: col } } : e))
        );
        if (!(fin(el.shape.strokeWidthMm) && el.shape.strokeWidthMm <= 0)) {
          colourFinding(page, index, cover, el.shape.stroke, `The outline of ${nameOf(el)}`, 'stroke', el, (p, col) =>
            patchElement(p, page.id, el.id, (e) => (e.shape ? { ...e, shape: { ...e.shape, stroke: col } } : e))
          );
        }
      }
      if (el.type === 'infographic' && el.infographic) {
        for (const [field, label] of [
          ['backgroundColor', 'background'],
          ['textColor', 'text colour'],
          ['accentColor', 'accent colour'],
          ['secondaryColor', 'second colour'],
        ] as const) {
          colourFinding(page, index, cover, el.infographic[field], `The chart ${nameOf(el)}'s ${label}`, field, el, (p, col) =>
            patchElement(p, page.id, el.id, (e) => (e.infographic ? { ...e, infographic: { ...e.infographic, [field]: col } } : e))
          );
        }
      }

      /* the place checks: covers and pages of their own size are left alone */
      if (cover || ownSize) continue;
      if (isPageFurniture(el)) {
        if (el.locked || !geoFinite(el) || !el.textStyle) continue;
        const master = page.masterPageId && !page.detachedFromMaster ? masterById.get(page.masterPageId) : undefined;
        const key = master ? `m:${master.id}|${el.type}|${el.textRole || ''}` : `r:${page.role}|${el.type}|${el.textRole || ''}`;
        let list = furniture.get(key);
        if (!list) furniture.set(key, (list = []));
        list.push({ page, index, el, dim });
        continue;
      }
      if (!geometryChecked(el)) continue;
      frames.push(el);
      const linked = el.masterElementId && masterEl.has(el.masterElementId) ? el.masterElementId : '';
      const key = linked ? `e:${linked}` : `n:${page.masterPageId && !page.detachedFromMaster ? page.masterPageId : `r:${page.role}`}|${el.type}|${String(el.name || '').trim().toLowerCase()}`;
      if (!linked && !String(el.name || '').trim()) continue;
      let list = groups.get(key);
      if (!list) groups.set(key, (list = []));
      list.push({ page, index, el, dim });
    }
    if (!cover && !ownSize) perPage.push({ page, index, dim, frames });
  });

  /* ---- sizes: the same body text frame sized differently on some pages ---- */
  const dsBody = typo?.scale?.bodyPt;
  for (const list of bodySizes.values()) {
    if (list.length < 2) continue;
    const counts = new Map<number, { n: number; pages: Set<string> }>();
    for (const m of list) {
      const k = Math.round(m.size * 100) / 100;
      let e = counts.get(k);
      if (!e) counts.set(k, (e = { n: 0, pages: new Set() }));
      e.n++;
      e.pages.add(m.page.id);
    }
    if (counts.size < 2) continue;
    let usual: number | null = null;
    let usualN = 0;
    let tie = false;
    for (const [size, e] of counts) {
      if (e.pages.size < 2) continue;
      if (e.n > usualN) {
        usual = size;
        usualN = e.n;
        tie = false;
      } else if (e.n === usualN) tie = true;
    }
    if (usual === null || tie) continue;
    const u = usual;
    for (const { page, index, el, size } of list) {
      if (COVER_ROLES.has(page.role) || sizeFlagged.has(el.id)) continue;
      const d = Math.abs(size - u);
      if (d < 0.01 || d > T.sizeDriftPt) continue;
      if (fin(dsBody) && Math.abs(size - dsBody) < 0.01) continue; // on the design system's own body size: right as it is
      out.push({
        id: `sizes:body:${page.id}:${el.id}`,
        kind: 'sizes',
        severity: 'note',
        pageId: page.id,
        pageNumber: index + 1,
        elementId: el.id,
        title: `Body text sized differently on page ${index + 1}`,
        detail: `${nameOf(el)} is ${ptText(size)} pt here and ${ptText(u)} pt on most other pages. Keep it if it is meant.`,
        fix: { label: `Use ${ptText(u)} pt`, apply: (p) => setTextStyle(p, page.id, el.id, { fontSizePt: u }) },
      });
    }
  }

  /* ---- alignment across pages: the same frame just off where it sits elsewhere ---- */
  const pinned = new Set<string>(); // frames exactly where the rest of the book has them
  for (const [key, list] of groups) {
    let ref: Geo | null = null;
    let from = 'the master page';
    if (key.startsWith('e:')) {
      const m = masterEl.get(key.slice(2));
      if (m && geoFinite(m.el)) ref = geoOf(m.el);
    }
    if (!ref) {
      if (list.length < 2) continue;
      const counts = new Map<string, { n: number; g: Geo }>();
      for (const mb of list) {
        const k = geoKey(geoOf(mb.el));
        const e = counts.get(k);
        if (e) e.n++;
        else counts.set(k, { n: 1, g: geoOf(mb.el) });
      }
      let best: { n: number; g: Geo } | null = null;
      let tie = false;
      for (const e of counts.values()) {
        if (!best || e.n > best.n) {
          best = e;
          tie = false;
        } else if (e.n === best.n) tie = true;
      }
      if (!best || best.n < 2 || tie) continue;
      ref = best.g;
      from = 'the other pages';
    }
    for (const mb of list) {
      const { d, target } = geoDistance(geoOf(mb.el), ref, mb.dim.widthMm);
      if (d <= T.sameMm) {
        pinned.add(mb.el.id);
        continue;
      }
      if (d >= T.crossPageMm) continue; // a different place on purpose
      const pg = mb.page, el = mb.el;
      out.push({
        id: `alignment:page:${pg.id}:${el.id}`,
        kind: 'alignment',
        severity: 'look',
        pageId: pg.id,
        pageNumber: mb.index + 1,
        elementId: el.id,
        title: `Just off its usual place on page ${mb.index + 1}`,
        detail: `${nameOf(el)} is ${mmText(d)} mm from where it sits on ${from}. A difference this small is most likely a slip.`,
        fix: { label: from === 'the master page' ? 'Match the master' : 'Match the other pages', apply: (p) => setGeometry(p, pg.id, el.id, { xMm: target.x, yMm: target.y, widthMm: target.w, heightMm: target.h }) },
      });
      pinned.add(el.id); // its place is decided by the other pages, not by the margins
    }
  }

  /* ---- running heads and page numbers ---- */
  const STYLE_FIELDS = ['fontFamily', 'fontSizePt', 'fontWeight', 'fontStyle', 'letterSpacingEm', 'lineHeight', 'textTransform', 'textAlign', 'color'] as const;
  const FIELD_NAME: Record<(typeof STYLE_FIELDS)[number], string> = {
    fontFamily: 'font',
    fontSizePt: 'size',
    fontWeight: 'weight',
    fontStyle: 'italic',
    letterSpacingEm: 'letter spacing',
    lineHeight: 'line spacing',
    textTransform: 'capitals',
    textAlign: 'alignment',
    color: 'colour',
  };
  const mirrorAlign = (a?: string) => (a === 'left' ? 'right' : a === 'right' ? 'left' : a);
  for (const [key, list] of furniture) {
    const master = key.startsWith('m:') ? masterById.get(key.slice(2, key.indexOf('|'))) : undefined;
    let modeRef: Member | null = null;
    if (!master || list.some((mb) => !refInMaster(mb.el, master))) {
      /* no master frame to follow: the place and style most of these pages use */
      const counts = new Map<string, { n: number; mb: Member }>();
      for (const mb of list) {
        const k = `${geoKey(geoOf(mb.el))}|${styleKey(mb.el.textStyle!)}`;
        const e = counts.get(k);
        if (e) e.n++;
        else counts.set(k, { n: 1, mb });
      }
      let best: { n: number; mb: Member } | null = null;
      let tie = false;
      for (const e of counts.values()) {
        if (!best || e.n > best.n) {
          best = e;
          tie = false;
        } else if (e.n === best.n) tie = true;
      }
      if (best && best.n >= 2 && !tie) modeRef = best.mb;
    }
    for (const mb of list) {
      const fromMaster = master ? refInMaster(mb.el, master) : null;
      const ref = fromMaster || modeRef?.el;
      if (!ref || ref === mb.el || !ref.textStyle || !geoFinite(ref)) continue;
      const { d, target, mirrored } = geoDistance(geoOf(mb.el), geoOf(ref), mb.dim.widthMm);
      const linked = !!fromMaster && mb.el.masterElementId === fromMaster.id;
      /* not linked to the frame it is compared with: a place far from it is another running head, not this one moved */
      if (!linked && d > T.crossPageMm) continue;
      const overridden = !!mb.el.overriddenFromMaster || !linked;
      const placeOff = d > T.sameMm && (d < T.crossPageMm || !overridden);
      /* the colour is compared only on a page with the master's background (a light page number on a dark page is meant) */
      const refBg = fromMaster ? master!.backgroundColor : modeRef?.page.backgroundColor;
      const sameBg = normaliseColour(mb.page.backgroundColor)?.hex === normaliseColour(refBg)?.hex;
      const a = mb.el.textStyle!, b = ref.textStyle;
      const off: Array<(typeof STYLE_FIELDS)[number]> = [];
      let large = false;
      for (const f of STYLE_FIELDS) {
        if (f === 'color' && !sameBg) continue;
        let x: unknown = a[f], y: unknown = b[f];
        if (f === 'fontFamily') {
          x = String(x || '').trim().toLowerCase();
          y = String(y || '').trim().toLowerCase();
        }
        if (f === 'color') {
          x = normaliseColour(x)?.hex;
          y = normaliseColour(y)?.hex;
        }
        if (f === 'textAlign' && mirrored) y = mirrorAlign(y as string);
        if (f === 'fontStyle' || f === 'textTransform') {
          x = x || (f === 'fontStyle' ? 'normal' : 'none');
          y = y || (f === 'fontStyle' ? 'normal' : 'none');
        }
        const same = typeof x === 'number' && typeof y === 'number' ? Math.abs(x - y) < 0.005 : x === y;
        if (same) continue;
        off.push(f);
        if (f === 'fontSizePt' && typeof x === 'number' && typeof y === 'number' ? Math.abs(x - y) > T.furnitureSizePt : f !== 'letterSpacingEm' && f !== 'lineHeight') large = true;
      }
      const styleOff = off.length > 0 && (!overridden || !large);
      if (!placeOff && !styleOff) continue;
      const what = [...(placeOff ? ['place'] : []), ...(styleOff ? off.map((f) => FIELD_NAME[f]) : [])];
      const kindName = mb.el.type === 'pageNumber' || mb.el.textRole === 'folio' ? 'Page number' : 'Running head';
      const pg = mb.page, el = mb.el;
      const stylePatch: Partial<TextStyle> = {};
      if (styleOff) for (const f of off) (stylePatch as Record<string, unknown>)[f] = f === 'textAlign' && mirrored ? mirrorAlign(b.textAlign) : b[f];
      out.push({
        id: `furniture:${pg.id}:${el.id}`,
        kind: 'furniture',
        severity: 'look',
        pageId: pg.id,
        pageNumber: mb.index + 1,
        elementId: el.id,
        title: `${kindName} differs on page ${mb.index + 1}`,
        detail: `Its ${what.join(', ')} ${what.length === 1 ? 'differs' : 'differ'} from ${fromMaster ? `the master page "${master!.name}"` : 'the other pages of this layout'}${placeOff ? ` (${mmText(d)} mm away)` : ''}.`,
        fix: {
          label: fromMaster ? 'Match the master' : 'Match the other pages',
          apply: (p) => {
            let next = placeOff ? setGeometry(p, pg.id, el.id, { xMm: target.x, yMm: target.y, widthMm: target.w, heightMm: target.h }) : p;
            if (styleOff) next = setTextStyle(next, pg.id, el.id, stylePatch);
            return next;
          },
        },
      });
    }
  }

  /* ---- alignment on the page: an edge just off a margin or column line ---- */
  for (const { page, index, dim, frames } of perPage) {
    const g = guidesFor(dim);
    /* every shown frame's edges: an edge another frame shares is lined up with it on purpose */
    const shown = page.elements.filter((e) => e && !e.hidden && geoFinite(e));
    const xEdges: number[] = [], yEdges: number[] = [];
    for (const e of shown) {
      xEdges.push(e.xMm, e.xMm + e.widthMm);
      yEdges.push(e.yMm, e.yMm + e.heightMm);
    }
    const shared = (v: number, edges: number[]) => {
      let n = 0;
      for (const x of edges) if (Math.abs(x - v) <= T.sameMm && ++n > 1) return true; // the frame's own edge is one
      return false;
    };
    /* a top edge set just below another frame (a caption under its photo), or a bottom edge just above one, is placed
       against that frame, not the margin */
    const against = (el: BookElement, edge: 'top' | 'bottom') =>
      shown.some((o) => {
        if (o === el || o.xMm >= el.xMm + el.widthMm || o.xMm + o.widthMm <= el.xMm) return false;
        const d = edge === 'top' ? el.yMm - (o.yMm + o.heightMm) : o.yMm - (el.yMm + el.heightMm);
        return d >= -T.sameMm && d <= 12;
      });
    for (const el of frames) {
      if (pinned.has(el.id)) continue;
      if (placedByEye(el)) continue;
      const fillsArea = el.type === 'image' || el.type === 'shape';
      if (fillsArea && touchesTrim(el, dim)) continue; // full-bleed: its edges are the page's
      const L = el.xMm, R = el.xMm + el.widthMm, Tp = el.yMm, B = el.yMm + el.heightMm;
      const centred = Math.abs(L + el.widthMm / 2 - dim.widthMm / 2) <= T.sameMm;
      const nl = centred || shared(L, xEdges) ? null : nearLine(L, g.snapX, g.onX);
      const nr = centred || shared(R, xEdges) ? null : nearLine(R, g.snapX, g.onX);
      const nt = shared(Tp, yEdges) || against(el, 'top') ? null : nearLine(Tp, g.snapY, g.onY);
      const nb = shared(B, yEdges) || against(el, 'bottom') ? null : nearLine(B, g.snapY, g.onY);
      if (nl === null && nr === null && nt === null && nb === null) continue;
      const geo: Partial<Pick<BookElement, 'xMm' | 'yMm' | 'widthMm' | 'heightMm'>> = {};
      const edges: string[] = [];
      /* both edges near lines: fit between them; one edge near and the other on a line: stretch to it; else move */
      if (nl !== null && nr !== null && nr - nl > 1) {
        geo.xMm = nl;
        geo.widthMm = nr - nl;
        edges.push('left', 'right');
      } else if (nl !== null) {
        if (isOn(R, g.onX) && R - nl > 1) geo.widthMm = R - nl;
        geo.xMm = nl;
        edges.push('left');
      } else if (nr !== null) {
        if (isOn(L, g.onX) && nr - L > 1) geo.widthMm = nr - L;
        else geo.xMm = nr - el.widthMm;
        edges.push('right');
      }
      if (nt !== null && nb !== null && nb - nt > 1) {
        geo.yMm = nt;
        geo.heightMm = nb - nt;
        edges.push('top', 'bottom');
      } else if (nt !== null) {
        if (isOn(B, g.onY) && B - nt > 1) geo.heightMm = B - nt;
        geo.yMm = nt;
        edges.push('top');
      } else if (nb !== null) {
        if (isOn(Tp, g.onY) && nb - Tp > 1) geo.heightMm = nb - Tp;
        else geo.yMm = nb - el.heightMm;
        edges.push('bottom');
      }
      if (!edges.length) continue;
      const by = Math.max(
        nl !== null ? Math.abs(L - nl) : 0,
        nr !== null ? Math.abs(R - nr) : 0,
        nt !== null ? Math.abs(Tp - nt) : 0,
        nb !== null ? Math.abs(B - nb) : 0
      );
      out.push({
        id: `alignment:grid:${page.id}:${el.id}`,
        kind: 'alignment',
        severity: 'look',
        pageId: page.id,
        pageNumber: index + 1,
        elementId: el.id,
        title: `Just off a margin or column line on page ${index + 1}`,
        detail: `The ${edges.join(' and ')} edge${edges.length > 1 ? 's' : ''} of ${nameOf(el)} ${edges.length > 1 ? 'are' : 'is'} up to ${mmText(by)} mm from a margin or column line.`,
        fix: { label: 'Snap to the guides', apply: (p) => setGeometry(p, page.id, el.id, geo) },
      });
    }
  }

  /* ---- spacing: frames stacked in a column with gaps nearly the same ---- */
  for (const { page, index, dim, frames } of perPage) {
    const stackable = frames.filter((el) => !placedByEye(el));
    if (stackable.length < 3) continue;
    const g = guidesFor(dim);
    const byX = [...stackable].sort((a, b) => a.xMm - b.xMm);
    const columns: BookElement[][] = [];
    for (const el of byX) {
      const col = columns[columns.length - 1];
      if (col && Math.abs(el.xMm - col[0].xMm) <= T.columnEdgeMm) col.push(el);
      else columns.push([el]);
    }
    for (const col of columns) {
      if (col.length < 3) continue;
      col.sort((a, b) => a.yMm - b.yMm);
      /* stacks: each frame below the last, without overlapping it, and not far below */
      const stacks: BookElement[][] = [];
      let cur: BookElement[] = [col[0]];
      for (let i = 1; i < col.length; i++) {
        const prev = cur[cur.length - 1];
        const gap = col[i].yMm - (prev.yMm + prev.heightMm);
        if (gap >= -T.sameMm && gap <= T.stackMaxGapMm) cur.push(col[i]);
        else {
          stacks.push(cur);
          cur = [col[i]];
        }
      }
      stacks.push(cur);
      for (const st of stacks) {
        if (st.length < 3) continue;
        const gaps = st.slice(1).map((el, i) => Math.max(0, el.yMm - (st[i].yMm + st[i].heightMm)));
        /* gaps are compared only between the same kinds of frame (body to body, photo to caption): the space after a
           heading, or a question-and-answer rhythm, is its own */
        const kindOf = (el: BookElement) => `${el.type}:${el.textRole || ''}`;
        const byPair = new Map<string, number[]>();
        gaps.forEach((_, i) => {
          const k = `${kindOf(st[i])}>${kindOf(st[i + 1])}`;
          const list = byPair.get(k);
          if (list) list.push(i);
          else byPair.set(k, [i]);
        });
        const targets = [...gaps];
        for (const idx of byPair.values()) {
          if (idx.length < 2) continue;
          const counts = new Map<number, number>();
          for (const i of idx) {
            const k = Math.round(gaps[i] * 10) / 10;
            counts.set(k, (counts.get(k) || 0) + 1);
          }
          let common: number | null = null;
          let commonN = 0;
          let tie = false;
          for (const [k, n] of counts) {
            if (n > commonN) {
              common = k;
              commonN = n;
              tie = false;
            } else if (n === commonN) tie = true;
          }
          if (common !== null && commonN >= 2 && !tie) {
            const cv = common;
            for (const i of idx) {
              const d = Math.abs(gaps[i] - cv);
              if (d > T.sameMm && d < T.spacingMm && counts.get(Math.round(gaps[i] * 10) / 10) === 1) targets[i] = cv;
            }
          } else if (idx.length === 2) {
            const d = Math.abs(gaps[idx[0]] - gaps[idx[1]]);
            if (d > T.sameMm && d < T.spacingMm) {
              const even = (gaps[idx[0]] + gaps[idx[1]]) / 2;
              targets[idx[0]] = even;
              targets[idx[1]] = even;
            }
          }
        }
        if (!targets || targets.every((t, i) => Math.abs(t - gaps[i]) <= 1e-9)) continue;
        /* the new places: each frame after a changed gap moves by the change, so every other gap stays as it was */
        const moves: Array<{ el: BookElement; y: number }> = [];
        let shift = 0;
        for (let i = 1; i < st.length; i++) {
          shift += targets[i - 1] - gaps[i - 1];
          if (Math.abs(shift) > 1e-9) moves.push({ el: st[i], y: st[i].yMm + shift });
        }
        /* never move a frame that sits exactly where the rest of the book has it, or on a margin line */
        if (moves.some((m) => pinned.has(m.el.id) || isOn(m.el.yMm + m.el.heightMm, g.snapY) || isOn(m.el.yMm, g.snapY))) continue;
        const first = moves[0].el;
        const shown = gaps.map((gp) => `${mmText(gp)}`).join(', ');
        const pg = page;
        out.push({
          id: `spacing:${page.id}:${st.map((e) => e.id).join(',')}`,
          kind: 'spacing',
          severity: 'look',
          pageId: page.id,
          pageNumber: index + 1,
          elementId: first.id,
          title: `Uneven gaps between stacked frames on page ${index + 1}`,
          detail: `${st.length} frames from ${nameOf(st[0])} down have gaps of ${shown} mm. Gaps this close are most likely meant to be the same.`,
          fix: {
            label: 'Even the gaps',
            apply: (p) => moves.reduce((acc, m) => setGeometry(acc, pg.id, m.el.id, { yMm: m.y }), p),
          },
        });
      }
    }
  }

  /* ---- the features' own checks (the cover, spread frames) ---- */
  for (const m of extraDesignChecks()) out.push(...m.check(project));

  return out;
}

/* the master frame a running head or page number follows: its own link, else the master's frame of the same kind */
function refInMaster(el: BookElement, master: MasterPage): BookElement | null {
  const els = master.elements || [];
  if (el.masterElementId) {
    const hit = els.find((m) => m.id === el.masterElementId);
    if (hit) return hit;
  }
  const same = els.filter((m) => !m.hidden && m.type === el.type && (m.textRole || '') === (el.textRole || '') && m.textStyle);
  return same.length === 1 ? same[0] : null;
}

function styleKey(s: TextStyle): string {
  return [String(s.fontFamily || '').toLowerCase(), s.fontSizePt, s.fontWeight, s.fontStyle || 'normal', s.letterSpacingEm, s.lineHeight, s.textTransform || 'none', s.textAlign, normaliseColour(s.color)?.hex || ''].join('|');
}

/** the findings by kind, in DESIGN_CHECK_KINDS order, then the extra modules' kinds */
export function groupFindings(findings: DesignFinding[]): Array<{ kind: DesignFindingKind; label: string; about: string; findings: DesignFinding[] }> {
  return [...DESIGN_CHECK_KINDS, ...extraDesignChecks().flatMap((m) => m.kinds)].map((k) => ({
    ...k,
    findings: findings.filter((f) => f.kind === k.kind).sort((a, b) => a.pageNumber - b.pageNumber),
  }));
}
