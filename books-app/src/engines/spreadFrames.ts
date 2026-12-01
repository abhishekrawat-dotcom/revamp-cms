/* One photo across a spread, as it is drawn (Books batch 2, docs/bookstudio/BATCH2-PLAN.md B).

   PHASE 0: the seam only. spreadFrames() gives each page exactly its own frames, and there are no spread snap lines or
   checks. pageFaces.ts asks it for every inner page, so every drawer shows what it returns without changing again.

   What comes here next (B): a spread frame (BookElement.spread) is kept on the left-hand page, its xMm from that page's
   trim-left (it may run to 2W + bleed); the right-hand page draws the left page's spread frames too, at x − W, as
   ghosts held by the left page (DrawnFrame { el, ownerPageId: the left page, dxMm: −W, ghost: true }). Only photo,
   shape and line frames span. */
import type { BookPage } from '../types/bookstudio';
import type { BookFaces, DrawnFrame } from './pageFaces';
import type { DesignCheckModule } from './designCheck';
import type { PreflightModule } from './preflightEngine';
import type { SnapLine } from './snap';

/** The frames the inner page at `index` (`page`) draws, given its own (`own`): today `own` itself, unchanged. */
export function spreadFrames(book: BookFaces, index: number, page: BookPage, own: DrawnFrame[]): DrawnFrame[] {
  void book;
  void index;
  void page;
  return own;
}

/** More lines a frame on this page snaps to (snap.ts extraLines), in the page's mm: the spine and the edges of the
    spread frames that cross it. Today none. */
export function spreadSnapLines(book: BookFaces, pageId: string): SnapLine[] {
  void book;
  void pageId;
  return [];
}

/** The spread frames' design checks (listed by designCheck.ts after its own). Today none. */
export const spreadDesignChecks: DesignCheckModule = { kinds: [], check: () => [] };

/** The spread frames' pre-export checks (listed by preflightEngine.ts after its own). Today none. */
export const spreadPreflightChecks: PreflightModule = { check: () => [] };
