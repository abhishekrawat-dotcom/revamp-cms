/* Books Phase 6 — matching a reference design (the owner, 30 Nov 2026). An approved reference design system (an ETB2B AI
   analysis of uploaded reference pages, or the book's own templateReport) is put onto the OPEN book: its colours and
   its fonts, and — only when the Designer asks — its margins, grid and page size. Pure functions, no browser, no
   network: the modal (components/MatchReferenceModal.tsx) shows the plan and the caller commits `project` as one
   undoable step.

   It never touches content: the words in a frame, a photo and where it sits in its frame, an infographic's data,
   labels and chart type (lib/book-rules.js names what is content). That is why a chart item's own colour is left as
   it is: the items are the chart's data.

     planDesignMatch(project, report, options) -> DesignMatchPlan { changes: [sentence], project, colours, fonts, ... }
     defaultMatchOptions()                     -> colours and fonts on; margins and page size off
     normaliseHex(value)                       -> '#RRGGBB' | ''  */
import type {
  BookElement,
  BookPage,
  BookProject,
  DesignSystem,
  MasterPage,
  PageDimensions,
  ResizeStrategy,
  TemplateAnalysisReport,
  TextRole,
} from '../types/bookstudio';
import { inferOrientation, transformPageElementsForResize } from './dimensionEngine';

export interface DesignMatchOptions {
  /** every element using an old palette colour gets the new one; the design system's colours become the reference's */
  colours: boolean;
  /** each role's old font family becomes the reference's; sizes, weights, leading and frames are kept */
  fonts: boolean;
  /** the page margins, columns, column gap and baseline grid */
  margins: boolean;
  /** the page width and height */
  pageSize: boolean;
  /** how frames follow new margins or a new page size: the book's own resize strategies */
  resizeStrategy: ResizeStrategy;
}

export function defaultMatchOptions(): DesignMatchOptions {
  return { colours: true, fonts: true, margins: false, pageSize: false, resizeStrategy: 'reflow' };
}

export type ColourRole = 'paper' | 'surface' | 'ink' | 'mutedInk' | 'primaryAccent' | 'secondaryAccent' | 'swatch';
export type FontRole = 'display' | 'heading' | 'body' | 'caption' | 'quote' | 'numerical';

export interface ColourPair {
  role: ColourRole;
  label: string;
  from: string;
  to: string;
  /** how many colour settings in the book change from `from` to `to` */
  uses: number;
}

export interface FontPair {
  role: FontRole;
  label: string;
  from: string;
  to: string;
  uses: number;
}

export interface DesignMatchPlan {
  /** what will change, in plain sentences ([] = nothing changes) */
  changes: string[];
  /** things kept as they are, said plainly (other fonts, a chart item's own colour) */
  notes: string[];
  /** the book with the reference design on it; the same object when nothing changes */
  project: BookProject;
  colours: ColourPair[];
  fonts: FontPair[];
  layout: {
    before: PageDimensions;
    after: PageDimensions;
    marginsChange: boolean;
    sizeChange: boolean;
  } | null;
  /** what each part would change if its box were ticked (for the boxes' labels) */
  available: { colours: number; fonts: number; margins: boolean; pageSize: boolean };
}

export const COLOUR_LABELS: Record<Exclude<ColourRole, 'swatch'>, string> = {
  paper: 'Paper',
  surface: 'Surface',
  ink: 'Text ink',
  mutedInk: 'Muted ink',
  primaryAccent: 'Main accent',
  secondaryAccent: 'Second accent',
};
const NAMED_COLOURS = Object.keys(COLOUR_LABELS) as Array<Exclude<ColourRole, 'swatch'>>;

export const FONT_ROLES: Array<{
  role: FontRole;
  label: string;
  system: 'displayFont' | 'headingFont' | 'bodyFont' | 'captionFont' | 'quoteFont' | 'numericalFont';
}> = [
  { role: 'display', label: 'Display', system: 'displayFont' },
  { role: 'heading', label: 'Heading', system: 'headingFont' },
  { role: 'body', label: 'Body', system: 'bodyFont' },
  { role: 'caption', label: 'Caption', system: 'captionFont' },
  { role: 'quote', label: 'Quote', system: 'quoteFont' },
  { role: 'numerical', label: 'Numbers and folios', system: 'numericalFont' },
];

/** a frame's text role -> the design system's font role it is set in */
const TEXT_ROLE_FONT: Record<TextRole, FontRole> = {
  display: 'display',
  heading: 'heading',
  subheading: 'heading',
  body: 'body',
  caption: 'caption',
  quote: 'quote',
  folio: 'numerical',
  running_head: 'caption',
};

/** '#abc' | '#AABBCC' | '#aabbccff' -> '#AABBCC'; anything else -> '' */
export function normaliseHex(value: unknown): string {
  const s = String(value ?? '').trim();
  let m = /^#?([0-9a-f]{3})$/i.exec(s);
  if (m) return ('#' + m[1].split('').map((c) => c + c).join('')).toUpperCase();
  m = /^#?([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(s);
  if (m) return ('#' + m[1]).toUpperCase();
  return '';
}

function cleanFamily(value: unknown): string {
  return String(value ?? '').trim();
}
function sameFamily(a: string, b: string): boolean {
  return cleanFamily(a).toLowerCase() === cleanFamily(b).toLowerCase();
}
function num(value: unknown): number | null {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}
function plural(n: number, one: string, many = one + 's'): string {
  return `${n} ${n === 1 ? one : many}`;
}

/* ---------- colours ---------- */

/** the old palette -> new palette pairs: the six named colours by name, then the other swatches in order */
function colourPairsFor(ds: DesignSystem, report: TemplateAnalysisReport): ColourPair[] {
  const oldColours = (ds && ds.colors) || ({} as DesignSystem['colors']);
  const ref = (report && report.colourPalette) || ({} as TemplateAnalysisReport['colourPalette']);
  const pairs: ColourPair[] = [];
  const taken = new Set<string>();
  const usedNew = new Set<string>();
  NAMED_COLOURS.forEach((role) => {
    const from = normaliseHex(oldColours[role]);
    const to = normaliseHex(ref[role]);
    if (to) usedNew.add(to);
    if (!from || !to || taken.has(from)) return;
    taken.add(from);
    pairs.push({ role, label: COLOUR_LABELS[role], from, to, uses: 0 });
  });
  const oldRest = (Array.isArray(oldColours.palette) ? oldColours.palette : []).map(normaliseHex).filter((c) => c && !taken.has(c));
  const newRest = (Array.isArray(ref.swatches) ? ref.swatches : []).map(normaliseHex).filter((c) => c && !usedNew.has(c));
  const seenOld = new Set<string>();
  let j = 0;
  oldRest.forEach((from) => {
    if (seenOld.has(from)) return;
    seenOld.add(from);
    const to = newRest[j++];
    if (!to) return;
    taken.add(from);
    pairs.push({ role: 'swatch', label: `Swatch ${pairs.filter((p) => p.role === 'swatch').length + 1}`, from, to, uses: 0 });
  });
  return pairs.filter((p) => p.from !== p.to);
}

/** the design system's colours as the reference has them (a blank reference colour keeps the book's) */
function nextColours(ds: DesignSystem, report: TemplateAnalysisReport): DesignSystem['colors'] {
  const old = ds.colors;
  const ref = report.colourPalette || ({} as TemplateAnalysisReport['colourPalette']);
  const out = { ...old };
  NAMED_COLOURS.forEach((role) => {
    const to = normaliseHex(ref[role]);
    if (to && normaliseHex(old[role]) !== to) out[role] = to;
  });
  const swatches = (Array.isArray(ref.swatches) ? ref.swatches : []).map(normaliseHex).filter(Boolean);
  if (swatches.length) {
    const same =
      Array.isArray(old.palette) &&
      old.palette.length === swatches.length &&
      old.palette.every((c, i) => normaliseHex(c) === swatches[i]);
    if (!same) out.palette = swatches;
  }
  return out;
}

/* ---------- the walk over every frame ---------- */

interface Counters {
  colour: Map<string, number>;
  font: Map<FontRole, number>;
  otherFonts: Set<string>;
  chartItemColours: number;
}

function mapElement(
  el: BookElement,
  colourMap: Map<string, string> | null,
  fontFor: ((family: string, role: FontRole | null) => { to: string; role: FontRole } | null) | null,
  c: Counters
): BookElement {
  let next = el;
  const recolour = (value: string | undefined): string | undefined => {
    if (!colourMap || typeof value !== 'string') return value;
    const key = normaliseHex(value);
    const to = key ? colourMap.get(key) : undefined;
    if (!to) return value;
    c.colour.set(key, (c.colour.get(key) || 0) + 1);
    return to;
  };

  if (el.textStyle) {
    let ts = el.textStyle;
    const color = recolour(ts.color);
    if (color !== ts.color) ts = { ...ts, color: color as string };
    if (fontFor && ts.fontFamily) {
      const role: FontRole | null = el.textRole
        ? TEXT_ROLE_FONT[el.textRole] || null
        : el.type === 'pageNumber'
          ? 'numerical'
          : el.type === 'header' || el.type === 'footer'
            ? 'caption'
            : null;
      const hit = fontFor(ts.fontFamily, role);
      if (hit && !sameFamily(hit.to, ts.fontFamily)) {
        ts = { ...ts, fontFamily: hit.to };
        c.font.set(hit.role, (c.font.get(hit.role) || 0) + 1);
      } else if (!hit) {
        c.otherFonts.add(cleanFamily(ts.fontFamily));
      }
    }
    if (ts !== el.textStyle) next = { ...next, textStyle: ts };
  }

  if (el.shape) {
    const fill = recolour(el.shape.fill);
    const stroke = recolour(el.shape.stroke);
    if (fill !== el.shape.fill || stroke !== el.shape.stroke) {
      next = { ...next, shape: { ...el.shape, fill: fill as string, stroke: stroke as string } };
    }
  }

  if (el.infographic) {
    const ig = el.infographic;
    const patch: Partial<typeof ig> = {};
    (['backgroundColor', 'textColor', 'accentColor', 'secondaryColor'] as const).forEach((k) => {
      const v = recolour(ig[k]);
      if (v !== ig[k]) patch[k] = v as string;
    });
    if (fontFor && ig.fontFamily) {
      const hit = fontFor(ig.fontFamily, null);
      if (hit && !sameFamily(hit.to, ig.fontFamily)) {
        patch.fontFamily = hit.to;
        c.font.set(hit.role, (c.font.get(hit.role) || 0) + 1);
      } else if (!hit) {
        c.otherFonts.add(cleanFamily(ig.fontFamily));
      }
    }
    /* the items are the chart's data (content): their own colours stay */
    if (colourMap) {
      (ig.items || []).forEach((it) => {
        const key = normaliseHex(it && it.color);
        if (key && colourMap.has(key)) c.chartItemColours++;
      });
    }
    if (Object.keys(patch).length) next = { ...next, infographic: { ...ig, ...patch } };
  }

  return next;
}

function mapFrames<T extends BookPage | MasterPage>(
  page: T,
  colourMap: Map<string, string> | null,
  fontFor: Parameters<typeof mapElement>[2],
  c: Counters
): T {
  let next = page;
  if (colourMap && typeof page.backgroundColor === 'string') {
    const key = normaliseHex(page.backgroundColor);
    const to = key ? colourMap.get(key) : undefined;
    if (to) {
      c.colour.set(key, (c.colour.get(key) || 0) + 1);
      next = { ...next, backgroundColor: to };
    }
  }
  const els = Array.isArray(page.elements) ? page.elements : [];
  let changed = false;
  const mapped = els.map((el) => {
    if (!el) return el;
    const m = mapElement(el, colourMap, fontFor, c);
    if (m !== el) changed = true;
    return m;
  });
  if (changed) next = { ...next, elements: mapped };
  return next;
}

/* ---------- the plan ---------- */

export function planDesignMatch(
  project: BookProject,
  report: TemplateAnalysisReport | null | undefined,
  options: Partial<DesignMatchOptions> = {}
): DesignMatchPlan {
  const opts: DesignMatchOptions = { ...defaultMatchOptions(), ...options };
  const rep = (report || {}) as TemplateAnalysisReport;
  const ds = project.designSystem;
  const changes: string[] = [];
  const notes: string[] = [];

  /* colours */
  const allColourPairs = colourPairsFor(ds, rep);
  const colourMap = opts.colours && allColourPairs.length ? new Map(allColourPairs.map((p) => [p.from, p.to])) : null;

  /* fonts: each role's old family -> the reference's (a blank reference font keeps the book's) */
  const typo = ds.typography;
  const refTypo = (rep.typography || {}) as Partial<TemplateAnalysisReport['typography']>;
  const roleFonts = FONT_ROLES.map((r) => {
    const from = cleanFamily(typo[r.system]);
    const to = cleanFamily(refTypo[r.system]) || from;
    return { ...r, from, to };
  });
  const allFontPairs: FontPair[] = roleFonts
    .filter((r) => r.from && r.to && !sameFamily(r.from, r.to))
    .map((r) => ({ role: r.role, label: r.label, from: r.from, to: r.to, uses: 0 }));
  const fontsOn = opts.fonts && allFontPairs.length > 0;
  /* a frame in its own role's font takes that role's new font; any other frame in one of the system's fonts takes the
     new font of the first role set in it; a font the system does not have is kept */
  const fontFor = fontsOn
    ? (family: string, role: FontRole | null) => {
        if (role) {
          const own = roleFonts.find((r) => r.role === role);
          if (own && own.from && sameFamily(own.from, family)) return { to: own.to, role: own.role };
        }
        const any = roleFonts.find((r) => r.from && sameFamily(r.from, family));
        return any ? { to: any.to, role: any.role } : null;
      }
    : null;

  const c: Counters = { colour: new Map(), font: new Map(), otherFonts: new Set(), chartItemColours: 0 };
  let pages = project.pages;
  let masters = project.masterPages;
  if (colourMap || fontFor) {
    pages = (project.pages || []).map((p) => (p ? mapFrames(p, colourMap, fontFor, c) : p));
    masters = (project.masterPages || []).map((m) => (m ? mapFrames(m, colourMap, fontFor, c) : m));
    if (pages.every((p, i) => p === project.pages[i])) pages = project.pages;
    if (masters.every((m, i) => m === project.masterPages[i])) masters = project.masterPages;
  }

  let designSystem = ds;
  const colours = allColourPairs.map((p) => ({ ...p, uses: c.colour.get(p.from) || 0 }));
  if (colourMap) {
    const nc = nextColours(ds, rep);
    if (JSON.stringify(nc) !== JSON.stringify(ds.colors)) designSystem = { ...designSystem, colors: nc };
    colours.forEach((p) => {
      changes.push(
        `${p.label} colour ${p.from} becomes ${p.to}` +
          (p.uses ? ` (${plural(p.uses, 'place')} in the book)` : ' (in the design system; no frame uses it yet)')
      );
    });
    if (c.chartItemColours) {
      notes.push(
        c.chartItemColours === 1
          ? "1 chart bar or slice has a colour of its own and keeps it: that colour is part of the chart's data. Change it in the chart if you want."
          : `${c.chartItemColours} chart bars or slices have a colour of their own and keep it: those colours are part of the chart's data. Change them in the chart if you want.`
      );
    }
  }

  const fonts = allFontPairs.map((p) => ({ ...p, uses: c.font.get(p.role) || 0 }));
  if (fontsOn) {
    const nt = { ...typo };
    roleFonts.forEach((r) => {
      if (r.to && !sameFamily(r.from, r.to)) nt[r.system] = r.to;
    });
    const mapFamily = (f: string) => {
      const hit = roleFonts.find((r) => r.from && sameFamily(r.from, f));
      return hit ? hit.to : f;
    };
    nt.primaryFont = mapFamily(typo.primaryFont);
    nt.secondaryFont = mapFamily(typo.secondaryFont);
    designSystem = { ...designSystem, typography: nt };
    fonts.forEach((p) => {
      changes.push(
        `${p.label} font ${p.from} becomes ${p.to}` +
          (p.uses ? ` (${plural(p.uses, 'frame')}; sizes, weights and line spacing stay)` : ' (in the design system; no frame uses it yet)')
      );
    });
    const others = Array.from(c.otherFonts).filter(Boolean);
    if (others.length) {
      notes.push(
        `Frames set in ${others.slice(0, 4).join(', ')}${others.length > 4 ? ' and others' : ''} keep their font: it is not one of the book's design system fonts.`
      );
    }
  }

  /* margins, grid and page size: only when asked */
  const before = project.dimensions;
  const ps = (rep.pageSize || {}) as Partial<TemplateAnalysisReport['pageSize']>;
  const grid = (rep.gridSystem || {}) as Partial<TemplateAnalysisReport['gridSystem']>;
  const after: PageDimensions = { ...before, margins: { ...before.margins } };
  const rm = grid.margins || ({} as Partial<TemplateAnalysisReport['gridSystem']['margins']>);
  (['top', 'bottom', 'inner', 'outer'] as const).forEach((k) => {
    const v = num(rm[k]);
    if (v !== null && v >= 0 && v < 200) after.margins[k] = v;
  });
  const cols = num(grid.columns);
  if (cols !== null && cols >= 1 && cols <= 12) after.columns = Math.round(cols);
  const gap = num(grid.columnGapMm);
  if (gap !== null && gap >= 0 && gap < 100) after.columnGapMm = gap;
  const base = num(grid.baselineMm);
  if (base !== null && base > 0 && base < 50) after.baselineGridMm = base;
  const marginsChange =
    JSON.stringify(after.margins) !== JSON.stringify(before.margins) ||
    after.columns !== before.columns ||
    after.columnGapMm !== before.columnGapMm ||
    after.baselineGridMm !== before.baselineGridMm;
  const w = num(ps.widthMm);
  const h = num(ps.heightMm);
  const sizeChange = w !== null && h !== null && w >= 60 && h >= 60 && w <= 2000 && h <= 2000 && (w !== before.widthMm || h !== before.heightMm);

  const target: PageDimensions = { ...before };
  if (opts.margins && marginsChange) {
    Object.assign(target, {
      margins: after.margins,
      columns: after.columns,
      columnGapMm: after.columnGapMm,
      baselineGridMm: after.baselineGridMm,
    });
  }
  if (opts.pageSize && sizeChange) {
    target.widthMm = w as number;
    target.heightMm = h as number;
    target.orientation = inferOrientation(target.widthMm, target.heightMm);
    if (ps.recommendedPreset) target.presetName = String(ps.recommendedPreset);
  }
  const layoutOn = (opts.margins && marginsChange) || (opts.pageSize && sizeChange);
  let dimensions = before;
  if (layoutOn) {
    dimensions = target;
    const strategy = opts.resizeStrategy;
    /* every page that follows the book's size, and every master page; a page with a size of its own is kept as it is */
    pages = pages.map((p) =>
      p && !p.dimensionsOverride ? { ...p, elements: transformPageElementsForResize(p.elements || [], before, target, strategy) } : p
    );
    masters = masters.map((m) => (m ? { ...m, elements: transformPageElementsForResize(m.elements || [], before, target, strategy) } : m));
    designSystem = {
      ...designSystem,
      grid: { columns: target.columns, gutterMm: target.columnGapMm, margins: target.margins },
      spacing: { ...designSystem.spacing, baselineMm: target.baselineGridMm },
    };
    const how =
      strategy === 'scale'
        ? 'frames and text sizes are scaled to fit'
        : strategy === 'reflow'
          ? 'frames are moved into the new margins'
          : 'frames keep their positions';
    if (opts.margins && marginsChange) {
      const m0 = before.margins;
      const m1 = target.margins;
      changes.push(
        `Margins ${m0.top}/${m0.bottom}/${m0.inner}/${m0.outer} mm become ${m1.top}/${m1.bottom}/${m1.inner}/${m1.outer} mm (top/bottom/inner/outer); ` +
          `${plural(before.columns, 'column')} with a ${before.columnGapMm} mm gap become ${plural(target.columns, 'column')} with a ${target.columnGapMm} mm gap; ` +
          `the baseline grid ${before.baselineGridMm} mm becomes ${target.baselineGridMm} mm — ${how}`
      );
    }
    if (opts.pageSize && sizeChange) {
      changes.push(`The page size ${before.widthMm} × ${before.heightMm} mm becomes ${target.widthMm} × ${target.heightMm} mm — ${how}`);
      const own = (project.pages || []).filter((p) => p && p.dimensionsOverride).length;
      if (own) notes.push(`${plural(own, 'page')} with a size of its own ${own === 1 ? 'keeps' : 'keep'} it.`);
    }
  }

  const available = {
    colours: allColourPairs.length,
    fonts: allFontPairs.length,
    margins: marginsChange,
    pageSize: sizeChange,
  };

  if (!changes.length) {
    return { changes, notes, project, colours, fonts, layout: null, available };
  }

  const next: BookProject = {
    ...project,
    designSystem: designSystem === ds ? ds : { ...designSystem, approved: true, sourceTemplateName: sourceName(rep) || ds.sourceTemplateName },
    pages,
    masterPages: masters,
    dimensions,
    templateReport: { ...rep, approved: true },
  };
  return {
    changes,
    notes,
    project: next,
    colours,
    fonts,
    layout: layoutOn ? { before, after: target, marginsChange: opts.margins && marginsChange, sizeChange: opts.pageSize && sizeChange } : null,
    available,
  };
}

function sourceName(rep: TemplateAnalysisReport): string {
  return Array.isArray(rep.sourceFiles) && rep.sourceFiles.length ? rep.sourceFiles.join(', ') : '';
}
