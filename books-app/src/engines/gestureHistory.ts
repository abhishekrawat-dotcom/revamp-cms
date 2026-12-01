/* One undo step per gesture on the canvas (design team feedback, 30 Nov 2026).

   A drag, a resize, a turn, moving a photo inside its frame, a typing session in a frame and a burst of arrow-key
   nudges change the book many times without each change being recorded (App.tsx commitProjectUpdate with
   recordHistory false and gesture true). The book as it was before the first of those changes is kept (the gesture's
   base); when the gesture ends (BookCanvas's onGestureEnd, or a pause after the arrow keys) the base becomes ONE
   undo step. A gesture that changed nothing records nothing.

   Pure functions: functions/lib/books-snap.test.js (section "undo") runs them. */
import type { BookProject } from '../types/bookstudio';

/** the most undo steps kept (App.tsx's stacks keep the last 40) */
export const UNDO_LIMIT = 40;

/** The book's content is the same in both (its updatedAt aside). Cheap for a gesture: the pages a change didn't touch
    are the same objects (the editor never changes a page in place), so only changed pages are compared in full. */
export function sameBookContent(a: BookProject | null | undefined, b: BookProject | null | undefined): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) {
    if (k === 'updatedAt') continue;
    const va = (a as unknown as Record<string, unknown>)[k];
    const vb = (b as unknown as Record<string, unknown>)[k];
    if (va === vb) continue;
    if (k === 'pages' && Array.isArray(va) && Array.isArray(vb)) {
      if (va.length !== vb.length) return false;
      for (let i = 0; i < va.length; i++) {
        if (va[i] !== vb[i] && JSON.stringify(va[i]) !== JSON.stringify(vb[i])) return false;
      }
      continue;
    }
    if (JSON.stringify(va) !== JSON.stringify(vb)) return false;
  }
  return true;
}

/** The undo stack once a gesture has ended: its base pushed as one step, or null when there is nothing to record (no
    gesture, another book, or the gesture changed nothing). */
export function finishGesture(
  base: BookProject | null,
  current: BookProject | null | undefined,
  undoStack: BookProject[],
  limit = UNDO_LIMIT
): BookProject[] | null {
  if (!base || !current || base.id !== current.id) return null;
  if (sameBookContent(base, current)) return null;
  return [...undoStack.slice(-(limit - 1)), base];
}

/** The gesture's base after an unrecorded change of a gesture: the first change keeps the book as it was before it;
    later ones keep that. A base of another book is replaced. */
export function gestureBaseAfter(base: BookProject | null, before: BookProject): BookProject {
  return base && base.id === before.id ? base : before;
}

/* a second press on the same frame this soon and this near is a double-click (isDoublePress) */
export const DOUBLE_PRESS_MS = 500;
export const DOUBLE_PRESS_PX = 6;

/** Is this press the second of a double-click on the same frame? Worked out from the presses themselves, so a photo's
    recrop never waits on the browser's dblclick event (minor gaps, 1 Dec 2026: a Content editor's double-click on a
    photo never reached crop mode; the A tool, which starts in the same press, did). */
export function isDoublePress(
  prev: { id: string; x: number; y: number; at: number } | null,
  now: { id: string; x: number; y: number; at: number }
): boolean {
  return (
    !!prev &&
    prev.id === now.id &&
    now.at - prev.at >= 0 &&
    now.at - prev.at <= DOUBLE_PRESS_MS &&
    Math.hypot(now.x - prev.x, now.y - prev.y) <= DOUBLE_PRESS_PX
  );
}
