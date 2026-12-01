/* The cover a book made from a template starts with (Books batch 2, docs/bookstudio/BATCH2-PLAN.md A: templates).
   Every function that makes a book from a template runs migrateBook (functions/lib/book-cover.js: the template's front
   and back cover pages become the softcover's outside wrap, a blank page 1 in the front cover's place), then
   dressTemplateCover, which dresses only what is bare:
     - the spine: a background the colour of the cover, edge to edge between the folds (it widens and narrows with the
       spine), and the book's title on it, reading top to bottom, sized to the spine's safe width. A spine narrower than
       MIN_SPINE_TEXT_MM keeps the title hidden (a Designer shows it once the book has the pages);
     - page 1, when it is the blank page the migration left: a half-title (the book's title, centred, in the design
       system's display font).
   The template page files stay as they are. "Add a cover" (a Designer, Document Setup › Cover) is withCover: an empty
   softcover with its spine dressed the same way. */
import type { BookCover, BookElement, BookPage, BookProject } from '../types/bookstudio';
import { BLANK_PAGE_IDS, COVER_PAGE_IDS, coverGeometryOf, newCover } from '../services/bookCover';
import { frameBox, MIN_SPINE_TEXT_MM } from './coverWrap';

const PT_MM = 25.4 / 72;
const round = (v: number) => Math.round(v * 100) / 100;

/* the book's name as its half-title and spine title show it */
const HALF_TITLE_MAX = 160;
const SPINE_TITLE_MAX = 120;
const shownName = (name: string, max: number) => String(name || 'Title').slice(0, max);
const HALF_TITLE_NAME = 'Half-title';
const SPINE_TITLE_NAME = 'Spine title';

/* the relative luminance of a #RGB / #RRGGBB colour (0 dark … 1 light); unknown colours count as light */
function luminance(hex: string): number {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(hex || '').trim());
  if (!m) return 1;
  const h = m[1].length === 3 ? m[1].split('').map((c) => c + c).join('') : m[1];
  const ch = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

/* the spine's background and title, placed as the cover's frames are kept (for the spine it was laid out for); the title
   hidden while the spine as it is now is too narrow for words */
function spineFrames(book: BookProject, cover: NonNullable<BookProject['cover']>, startZ: number): BookElement[] {
  const g = coverGeometryOf({ ...book, cover: { ...cover, spineOverrideMm: Math.max(0, Number(cover.layoutSpineMm) || 0) } });
  const now = coverGeometryOf({ ...book, cover }).spineMm;
  const W = g.panels.back.w, S = g.spineMm, H = g.heightMm, b = g.bleedMm;
  const ds = book.designSystem;
  const bg = cover.outside.backgroundColor || ds?.colors?.surface || '#FFFFFF';
  const dark = luminance(bg) < 0.35;
  const ink = dark ? ds?.colors?.paper || '#FFFFFF' : ds?.colors?.ink || '#1C1917';
  const room = Math.max(0, S - 2 * g.spineSafeMm);
  const sizePt = Math.max(6, Math.min(14, Math.floor(((room * 0.7) / PT_MM) * 2) / 2));
  const length = Math.max(20, H - 2 * Math.max(g.safeMm, 18));
  const thick = Math.max(1, room);
  const els: BookElement[] = [
    {
      id: 'cover_spine_background',
      name: 'Spine background',
      type: 'shape',
      xMm: W,
      yMm: -b,
      widthMm: S,
      heightMm: H + 2 * b,
      rotation: 0,
      opacity: 1,
      locked: false,
      hidden: false,
      zIndex: startZ,
      shape: { shapeKind: 'rectangle', fill: bg, stroke: 'transparent', strokeWidthMm: 0, cornerRadiusMm: 0 },
    },
    {
      id: 'cover_spine_title',
      name: SPINE_TITLE_NAME,
      type: 'text',
      xMm: round(W + S / 2 - length / 2),
      yMm: round(H / 2 - thick / 2),
      widthMm: round(length),
      heightMm: round(thick),
      rotation: 90,
      opacity: 1,
      locked: false,
      hidden: now < MIN_SPINE_TEXT_MM,
      zIndex: startZ + 1,
      textRole: 'heading',
      text: shownName(book.name, SPINE_TITLE_MAX),
      textStyle: {
        fontFamily: ds?.typography?.displayFont || ds?.typography?.headingFont || 'Playfair Display',
        fontSizePt: sizePt,
        fontWeight: 600,
        color: ink,
        lineHeight: 1,
        letterSpacingEm: 0.08,
        textAlign: 'center',
        verticalAlign: 'middle',
        paragraphSpacingMm: 0,
        columns: 1,
        columnGapMm: 0,
        insetMm: 0,
        textTransform: 'uppercase',
      },
    },
  ];
  return els;
}

/* the wrap's spine holds nothing yet (no frame centred between the folds) */
function bareSpine(book: BookProject): boolean {
  const cover = book.cover;
  if (!cover) return false;
  const g = coverGeometryOf(book);
  const [f0, f1] = [g.panels.back.w, g.panels.back.w + Number(cover.layoutSpineMm || 0)];
  return !cover.outside.elements.some((el) => {
    const bx = frameBox(el);
    const cx = bx.x + bx.w / 2;
    return cx > f0 && cx < f1;
  });
}

/* page 1 as the half-title: the book's title, centred a third of the way down */
function halfTitle(book: BookProject, page: BookPage): BookPage {
  const d = book.dimensions;
  const ds = book.designSystem;
  const left = d.margins.outer, right = d.margins.inner;
  const w = Math.max(20, d.widthMm - left - right);
  const size = ds?.typography?.scale?.headingPt || 24;
  const h = Math.max(12, round((size * PT_MM * 1.25 * 2) + 4));
  return {
    ...page,
    label: 'Half-title',
    role: 'title_page',
    elements: [
      {
        id: `${page.id}_title`,
        name: HALF_TITLE_NAME,
        type: 'text',
        xMm: round(left),
        yMm: round(d.heightMm * 0.3),
        widthMm: round(w),
        heightMm: h,
        rotation: 0,
        opacity: 1,
        locked: false,
        hidden: false,
        zIndex: 1,
        textRole: 'display',
        text: shownName(book.name, HALF_TITLE_MAX),
        textStyle: {
          fontFamily: ds?.typography?.displayFont || ds?.typography?.headingFont || 'Playfair Display',
          fontSizePt: size,
          fontWeight: 500,
          color: ds?.colors?.ink || '#1C1917',
          lineHeight: 1.2,
          letterSpacingEm: 0.02,
          textAlign: 'center',
          verticalAlign: 'middle',
          paragraphSpacingMm: 0,
          columns: 1,
          columnGapMm: 0,
          insetMm: 0,
        },
      },
    ],
  };
}

/** A new book from a template that will get a softcover (it has a front cover page and no cover yet) starts
    perfect-bound: the cover section is softcover only (owner, 30 Nov 2026), and a softcover wraps a perfect-bound
    book. Run it before migrateBook, so the cover is laid out for that spine. A book with no front cover, one already
    in the cover format, or one already perfect-bound is returned as it is (the same object). Stored books are never
    changed: their Designer sees the pre-export check instead (coverWrap.ts pf_cover_binding). */
export function softcoverBinding<B extends BookProject>(book: B): B {
  if (!book || book.cover !== undefined || book.pages?.[0]?.role !== 'front_cover') return book;
  const print = book.printSettings;
  if (!print || print.bindingType === 'perfect') return book;
  return { ...book, printSettings: { ...print, bindingType: 'perfect' } };
}

/** A book made from a template, its cover dressed where it is bare: the spine's background and title, and page 1 as a
    half-title when it is the blank page the migration left. A book with no cover, or one already dressed, is returned
    as it is (the same object). */
export function dressTemplateCover(book: BookProject): BookProject {
  if (!book || !book.cover || !book.cover.outside) return book;
  let next = book;
  if (bareSpine(book)) {
    const cover = book.cover;
    const top = cover.outside.elements.reduce((m, el) => Math.max(m, Number(el.zIndex) || 0), 0);
    const spine = spineFrames(book, cover, top + 1);
    const taken = new Set(cover.outside.elements.map((el) => el.id));
    const fresh = spine.map((el) => {
      let id = el.id;
      for (let n = 2; taken.has(id); n++) id = `${el.id}_${n}`;
      taken.add(id);
      return { ...el, id };
    });
    /* the spine's background goes under everything; its title over it */
    const [bgEl, title] = fresh;
    const els = [{ ...bgEl, zIndex: 1 }, ...cover.outside.elements.map((el) => ({ ...el, zIndex: (Number(el.zIndex) || 0) + 1 })), { ...title, zIndex: top + 2 }];
    next = { ...next, cover: { ...cover, outside: { ...cover.outside, elements: els } } };
  }
  const first = next.pages[0];
  if (first && first.id.startsWith(BLANK_PAGE_IDS.frontCover) && first.role === 'blank' && first.elements.length === 0) {
    next = { ...next, pages: [halfTitle(next, first), ...next.pages.slice(1)] };
  }
  return next;
}

/** The book renamed (the editor's title box, minor gaps 1 Dec 2026: a book made from a template is named after the
    template until it is renamed, and its half-title and spine title kept the template's name). The half-title and the
    spine title this file made follow the name while they still show the old one; once someone has written their own
    words in them, they are left as they are. The same book when the name is the same. */
export function renameBook(book: BookProject, name: string): BookProject {
  if (book.name === name) return book;
  const follow = (el: BookElement, label: string, max: number): BookElement =>
    el.type === 'text' && el.name === label && el.text === shownName(book.name, max) ? { ...el, text: shownName(name, max) } : el;
  let changed = false;
  const pages = book.pages.map((p) => {
    if (p.role !== 'title_page') return p;
    const els = p.elements.map((el) => (el.id === `${p.id}_title` ? follow(el, HALF_TITLE_NAME, HALF_TITLE_MAX) : el));
    if (els.every((el, i) => el === p.elements[i])) return p;
    changed = true;
    return { ...p, elements: els };
  });
  let cover = book.cover;
  if (cover && cover.outside) {
    const els = cover.outside.elements.map((el) => (el.id.startsWith('cover_spine_title') ? follow(el, SPINE_TITLE_NAME, SPINE_TITLE_MAX) : el));
    if (!els.every((el, i) => el === cover!.outside.elements[i])) cover = { ...cover, outside: { ...cover.outside, elements: els } };
  }
  return { ...book, name, ...(changed ? { pages } : {}), ...(cover !== book.cover ? { cover } : {}) };
}

/** The book with a new, empty softcover (a Designer's "Add a cover"), its spine dressed. A book that has a cover is
    returned as it is. */
export function withCover(book: BookProject): BookProject {
  if (book.cover) return book;
  const cover = newCover(book);
  const made = { ...book, cover };
  return dressTemplateCover(made);
}

/** The cover's settings as Document Setup › Cover edits them (a Designer's): applied with the dialog's Apply. */
export interface CoverSettingsDraft {
  /** "Add a cover" ticked on a book with none */
  add: boolean;
  /** "Remove the cover" confirmed on a book with one (minor gaps, 1 Dec 2026): the book has no cover once applied */
  remove: boolean;
  /** the printer's spine width, mm ('' = worked out from the pages) */
  spineOverride: string;
  /** the hinge score's distance from each fold, mm ('' = the default) */
  hinge: string;
  /** the glue's reach past each fold inside, mm ('' = the default) */
  glue: string;
  insideFront: boolean;
  insideBack: boolean;
}

/** The draft for a book's cover as it is. */
export function coverSettingsOf(book: BookProject): CoverSettingsDraft {
  const c = book.cover;
  const s = (v: number | undefined) => (v === undefined || v === null || !Number.isFinite(Number(v)) ? '' : String(v));
  return { add: false, remove: false, spineOverride: s(c?.spineOverrideMm), hinge: s(c?.hingeMm), glue: s(c?.glueMm), insideFront: !!c?.insideFront, insideBack: !!c?.insideBack };
}

/* a size typed in: a number of mm from 0 to 100, or nothing ('' or not a number) */
function mmOrNone(text: string): number | undefined {
  const t = String(text ?? '').trim().replace(',', '.');
  if (!t) return undefined;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 && n <= 100 ? Math.round(n * 100) / 100 : undefined;
}

/* an inside page with nothing on it: white (or no) background and no frames */
function blankInside(page: BookPage): boolean {
  const bg = String(page.backgroundColor || '').trim().toLowerCase();
  return page.elements.length === 0 && (!bg || ['#fff', '#ffffff', 'white', 'transparent', '#ffffff00'].includes(bg));
}

/** The book with the cover's settings applied: a cover added when asked for, or removed (the book then has no cover:
    cover null, as a book never given one); the printer's spine width, the hinge and glue widths, and the inside pages
    turned on or off. An inside page turned off is kept, with what is on it, in cover.turnedOff, and turning it back on
    brings it back (a blank one is simply taken away); turned on for the first time it is blank, unprinted card. The
    same book when nothing changes. */
export function applyCoverSettings(book: BookProject, draft: CoverSettingsDraft): BookProject {
  let next = book;
  if (draft.remove) return next.cover ? { ...next, cover: null } : next;
  if (!next.cover && draft.add) next = withCover(next);
  const cover = next.cover;
  if (!cover) return next;
  const c = { ...cover };
  const set = (key: 'spineOverrideMm' | 'hingeMm' | 'glueMm', text: string) => {
    const v = mmOrNone(text);
    if (v === undefined) delete c[key];
    else c[key] = v;
  };
  set('spineOverrideMm', draft.spineOverride);
  set('hingeMm', draft.hinge);
  set('glueMm', draft.glue);
  const taken = new Set(
    [...next.pages.map((p) => p.id), cover.outside.id, cover.insideFront?.id, cover.insideBack?.id, cover.turnedOff?.insideFront?.id, cover.turnedOff?.insideBack?.id].filter(
      Boolean
    ) as string[]
  );
  const fresh = (base: string) => {
    let id = base;
    for (let n = 2; taken.has(id); n++) id = `${base}_${n}`;
    taken.add(id);
    return id;
  };
  const parked: NonNullable<BookCover['turnedOff']> = { ...(cover.turnedOff || {}) };
  const inside = (slot: 'insideFront' | 'insideBack', on: boolean) => {
    if (on && !c[slot] && parked[slot]) {
      c[slot] = parked[slot];
      delete parked[slot];
    } else if (on && !c[slot]) {
      c[slot] = {
        id: fresh(slot === 'insideFront' ? COVER_PAGE_IDS.insideFront : COVER_PAGE_IDS.insideBack),
        orderIndex: 0,
        label: slot === 'insideFront' ? 'Inside front cover' : 'Inside back cover',
        role: slot === 'insideFront' ? 'inside_front_cover' : 'inside_back_cover',
        backgroundColor: '#FFFFFF',
        elements: [],
      };
    } else if (!on && c[slot]) {
      const page = c[slot] as BookPage;
      if (!blankInside(page)) parked[slot] = page;
      delete c[slot];
    }
  };
  inside('insideFront', draft.insideFront);
  inside('insideBack', draft.insideBack);
  if (parked.insideFront || parked.insideBack) c.turnedOff = parked;
  else delete c.turnedOff;
  const same =
    (['spineOverrideMm', 'hingeMm', 'glueMm', 'insideFront', 'insideBack'] as const).every((k) => c[k] === cover[k]) &&
    c.turnedOff?.insideFront === cover.turnedOff?.insideFront &&
    c.turnedOff?.insideBack === cover.turnedOff?.insideBack;
  return same ? next : { ...next, cover: c };
}
