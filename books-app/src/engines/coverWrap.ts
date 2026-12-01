/* The cover as it is drawn and found (Books batch 2, docs/bookstudio/BATCH2-PLAN.md A: the softcover wrap).

   PHASE 0: the seam only. Every function here answers "the book has no cover": no cover pages to find, change or draw,
   no cover faces in the reading sequence, no snap lines, no checks. pageFaces.ts asks these first, so the cover is
   drawn, found and changed by every drawer and by App.tsx without their code changing again.

   What comes here next (A): BookProject.cover (types/bookstudio.ts BookCover) — the outside wrap page (back | spine |
   front, frames in mm from the back panel's trim-left, (2W + S) × H) and the inside front and back pages (W × H);
   the wrap's geometry is functions/lib/book-cover.js coverGeometry, never stored; the frames move with the spine as
   it is now (layoutSpineMm: back 0, spine ΔS/2, front ΔS). The reading sequence: front cover, inside front cover,
   page 1 …, inside back cover, back cover, keeping every inner page's side. */
import type { BookPage } from '../types/bookstudio';
import type { BookFaces, DrawnPage, PageRef } from './pageFaces';
import type { DesignCheckModule } from './designCheck';
import type { PreflightModule } from './preflightEngine';
import type { SnapLine } from './snap';

/** The cover's faces a reader meets before page 1 (front cover, inside front cover). Today none. */
export function coverFacesBefore(book: BookFaces): PageRef[] {
  void book;
  return [];
}

/** The cover's faces a reader meets after the last page (inside back cover, back cover). Today none. */
export function coverFacesAfter(book: BookFaces): PageRef[] {
  void book;
  return [];
}

/** One of the cover's pages (the outside wrap, or an inside page) by its id; null: not a cover page. Today null. */
export function findCoverPage(book: BookFaces, pageId: string): BookPage | null {
  void book;
  void pageId;
  return null;
}

/** The book with one of the cover's pages changed; null: `pageId` is not a cover page (pageFaces.mapPage then looks in
    the inner pages). Today null. */
export function mapCoverPage<B extends BookFaces>(book: B, pageId: string, change: (page: BookPage) => BookPage): B | null {
  void book;
  void pageId;
  void change;
  return null;
}

/** A cover page or panel as it is drawn (the wrap with its frames moved to the spine as it is now; a panel alone; an
    inside page); null: `ref` is not the cover's. Today null. */
export function drawnCoverPage(book: BookFaces, ref: PageRef): DrawnPage | null {
  void book;
  void ref;
  return null;
}

/** More lines a frame on this page snaps to (snap.ts extraLines), in the page's mm: the folds, the hinge, the glue and
    safe zones of the wrap. Today none. */
export function coverSnapLines(book: BookFaces, pageId: string): SnapLine[] {
  void book;
  void pageId;
  return [];
}

/** The cover's design checks (listed by designCheck.ts after its own). Today none. */
export const coverDesignChecks: DesignCheckModule = { kinds: [], check: () => [] };

/** The cover's pre-export checks (listed by preflightEngine.ts after its own). Today none. */
export const coverPreflightChecks: PreflightModule = { check: () => [] };
