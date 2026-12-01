/* The pages as they are drawn (Books batch 2, docs/bookstudio/BATCH2-PLAN.md phase 0): the one place every page drawer
   asks what to draw on a page, and where a page is found or changed by its id.

   Every drawer goes through drawnPage(): the canvas (BookCanvas: its pages and the turning leaf's faces, CleanPage),
   the template previews (PagePreview, SpreadPreview, TemplateShowcase), the page and spread images
   (exportEngine.renderPageToCanvas) and the PDF (pdfEngine's sheets). A page's frames are drawn from its DrawnPage's
   `frames`, never straight from page.elements, so two features add to what a page shows without touching each other:
     - the cover (engines/coverWrap.ts): the outside wrap and the inside cover pages, and the reading sequence's cover
       faces (front cover, inside front … inside back, back cover);
     - one photo across a spread (engines/spreadFrames.ts): a left-hand page's spread frame drawn on the right-hand page
       too, at x − W.
   Today both add nothing: drawnPage gives each page its own frames, and the reading sequence is the book's pages.

   A frame drawn on a page that does not hold it (DrawnFrame.ghost) still belongs to its own page (ownerPageId), in that
   page's millimetres: it is drawn `dxMm` further right (left when negative), and a change made to it on this page is
   made on its owner, moved back by dxMm. App.tsx changes a page by its id through mapPage() and finds one with
   findPage(), so a cover page is changed the same way as an inner page.

   Pure functions of the book (no React, no DOM): functions/lib/books-seams.test.js runs them. */
import type { BookElement, BookPage, BookProject, PageDimensions } from '../types/bookstudio';
import { getEffectivePageDimensions } from './dimensionEngine';
import { coverFacesAfter, coverFacesBefore, drawnCoverPage, findCoverPage, mapCoverPage } from './coverWrap';
import { spreadFrames } from './spreadFrames';

/** One panel of the cover's outside wrap, shown alone as the reader meets it (the reading sequence's front and back
    cover; the spine for a spine view). */
export type CoverPanel = 'front' | 'spine' | 'back';

/** A page of the book: an inner page by its id, or (the cover) one of the cover's pages by its id; `panel` asks for one
    panel of the outside wrap on its own. */
export interface PageRef {
  pageId: string;
  panel?: CoverPanel;
}

/** One frame as a page draws it. */
export interface DrawnFrame {
  /** the frame: its owner's own element (a seam may hand a copy placed for this page) */
  el: BookElement;
  /** the page that holds the frame: its changes go there */
  ownerPageId: string;
  /** how far right of its place on its owner the frame is drawn on this page, mm (0 for a page's own frames; a left
      page's spread frame on the right page: −W). A point on this page is x − dxMm on the owner. */
  dxMm: number;
  /** drawn here, held by another page (ownerPageId is not this page's) */
  ghost: boolean;
}

/** A page as it is drawn. */
export interface DrawnPage {
  ref: PageRef;
  /** the page whose box, background and size are drawn */
  page: BookPage;
  /** its size, bleed, margins and guides (an inner page: its own size, else the book's) */
  dim: PageDimensions;
  /** its page number (1 = the first inner page); null for the cover's pages, which have none */
  number: number | null;
  /** where the reader meets it: its place in readingSequence() (−1: a page the book does not have) */
  readingIndex: number;
  /** its side of the spine in the open book: the first page and every even reading index on the right */
  side: 'left' | 'right';
  /** what is drawn on it, in its own millimetres (each frame's dxMm added) */
  frames: DrawnFrame[];
}

/** What drawing needs of a book: its pages, and its page size, cover and print settings where it has them (a
    template's pages are drawn the same way, with no more than their pages). */
export type BookFaces = { pages: BookPage[] } & Partial<Pick<BookProject, 'dimensions' | 'cover' | 'printSettings'>>;

/** A page by its id. */
export function pageRef(pageId: string): PageRef {
  return { pageId };
}

/** the side of the spine a page at this reading index is on (the first page alone on the right, then pairs) */
export function sideOfReadingIndex(readingIndex: number): 'left' | 'right' {
  return readingIndex % 2 === 0 ? 'right' : 'left';
}

/* a page's own frames, kept per page while its frames are the same ones (so a page drawn again gives the same list,
   and a memoised drawer is not drawn again for nothing) */
const OWN = new WeakMap<BookPage, DrawnFrame[]>();

/** A page's own frames as drawn frames (each its own, not moved). */
export function ownFrames(page: BookPage): DrawnFrame[] {
  const els = Array.isArray(page.elements) ? page.elements : [];
  const kept = OWN.get(page);
  if (kept && kept.length === els.length && kept.every((f, i) => f.el === els[i] && f.ownerPageId === page.id)) return kept;
  const frames = els.map((el) => ({ el, ownerPageId: page.id, dxMm: 0, ghost: false }));
  OWN.set(page, frames);
  return frames;
}

function innerIndex(book: BookFaces, pageId: string): number {
  const pages = Array.isArray(book.pages) ? book.pages : [];
  for (let i = 0; i < pages.length; i++) if (pages[i] && pages[i].id === pageId) return i;
  return -1;
}

/**
 * A page as it is drawn: its box, size and side, and the frames to draw on it. `held`: the page as the caller holds it
 * (a turning leaf's face, as it was when the turn began) — drawn as held, with what the book adds to it; a page the book
 * no longer has is drawn alone. Null when the book has no such page and none is held.
 */
export function drawnPage(book: BookFaces, ref: PageRef, held?: BookPage): DrawnPage | null {
  const cover = drawnCoverPage(book, ref);
  if (cover) return cover;
  const index = ref.panel ? -1 : innerIndex(book, ref.pageId);
  if (index < 0) {
    if (!held) return null;
    return { ref, page: held, dim: getEffectivePageDimensions(held, book.dimensions as PageDimensions), number: null, readingIndex: -1, side: 'right', frames: ownFrames(held) };
  }
  const page = held && held.id === ref.pageId ? held : book.pages[index];
  const readingIndex = coverFacesBefore(book).length + index;
  return {
    ref,
    page,
    dim: getEffectivePageDimensions(page, book.dimensions as PageDimensions),
    number: index + 1,
    readingIndex,
    side: sideOfReadingIndex(readingIndex),
    frames: spreadFrames(book, index, page, ownFrames(page)),
  };
}

/** The order a reader meets the pages: today the book's pages; the cover adds its faces before and after them, so every
    inner page keeps its side (its reading index has the parity of its page index). */
export function readingSequence(book: BookFaces): PageRef[] {
  const inner = (Array.isArray(book.pages) ? book.pages : []).map((p) => pageRef(p.id));
  const before = coverFacesBefore(book);
  const after = coverFacesAfter(book);
  return before.length || after.length ? [...before, ...inner, ...after] : inner;
}

/** Where the reader meets the page with this id: its place in readingSequence() (an inner page: the cover's faces
    before page 1, plus its page index); −1 when the book has no such page. */
export function readingIndexOf(book: BookFaces, pageId: string): number {
  const index = innerIndex(book, pageId);
  if (index >= 0) return coverFacesBefore(book).length + index;
  return readingSequence(book).findIndex((r) => r.pageId === pageId);
}

/** A page by its id: an inner page, or one of the cover's pages. */
export function findPage(book: BookFaces, pageId: string): BookPage | undefined {
  const index = innerIndex(book, pageId);
  if (index >= 0) return book.pages[index];
  return findCoverPage(book, pageId) || undefined;
}

/** The book with one page changed (`change` gets the page and gives it back changed): an inner page, or one of the
    cover's pages; always a new book object (a page the book does not have: nothing else changes). */
export function mapPage<B extends BookFaces>(book: B, pageId: string, change: (page: BookPage) => BookPage): B {
  if (innerIndex(book, pageId) < 0) {
    const covered = mapCoverPage(book, pageId, change);
    if (covered) return covered;
  }
  return { ...book, pages: book.pages.map((p) => (p.id === pageId ? change(p) : p)) } as B;
}
