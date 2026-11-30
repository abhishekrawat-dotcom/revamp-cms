import type { BookElement } from '../types/bookstudio';

/* =====================================================================================================================
   The order frames are stacked in on a page (design team feedback, 30 Nov 2026: "each element can be overlap and
   reorder of the layers"). Frames may overlap freely; each has a layer (zIndex), drawn from back to front everywhere
   (the page, Preview, thumbnails, exports). Layer order is part of the design (lib/book-rules.js: a Content editor's
   change to it is refused, on the server too).

   - A group's frames move as one: they stay together in the order, where the group's front-most frame was.
   - Bring to Front / Bring Forward / Send Backward / Send to Back work on every selected frame (and their groups) at
     once: forward and backward move each one past the next frame (or group) above or below it that is not moving.
   - Dragging a layer in the Layers panel puts it (and its group) in front of or behind another one.
   - After any change the page's layers are numbered 1..N again (back to front); a change that would not change the
     order is no change at all (no undo step).
   - Cmd/Ctrl+click selects the next frame underneath the pointer, round and round (framesAtPoint, nextFrameBehind).
   ===================================================================================================================== */

export type ArrangeAction = 'front' | 'forward' | 'backward' | 'back';

/** the Object menu's and the right-click menu's names and keys, written the Windows way (shown ⇧⌘] on a Mac by
    engines/keyLabels shortcutLabel) */
export const ARRANGE_ITEMS: Array<{ action: ArrangeAction; label: string; shortcut: string }> = [
  { action: 'front', label: 'Bring to Front', shortcut: 'Shift+Ctrl+]' },
  { action: 'forward', label: 'Bring Forward', shortcut: 'Ctrl+]' },
  { action: 'backward', label: 'Send Backward', shortcut: 'Ctrl+[' },
  { action: 'back', label: 'Send to Back', shortcut: 'Shift+Ctrl+[' },
];

/** what a Content editor is told instead (the order is the design) */
export const LAYER_ORDER_REASON = 'Layer order is part of the design: a Designer changes it.';

type Layered = Pick<BookElement, 'id' | 'zIndex'> & { groupId?: string };

/** the frames from back to front (their layer; the page's own list order where two share one) */
export function stackOf<T extends Layered>(elements: T[]): T[] {
  return elements
    .map((el, i) => ({ el, i }))
    .sort((a, b) => (Number(a.el.zIndex) || 0) - (Number(b.el.zIndex) || 0) || a.i - b.i)
    .map((x) => x.el);
}

/* the stack as units, back to front: a group's frames together (in their own order) where its front-most frame is;
   every other frame on its own */
function unitsOf<T extends Layered>(stack: T[]): T[][] {
  const lastOfGroup = new Map<string, number>();
  stack.forEach((el, i) => {
    if (el.groupId) lastOfGroup.set(el.groupId, i);
  });
  const units: T[][] = [];
  stack.forEach((el, i) => {
    if (!el.groupId) units.push([el]);
    else if (lastOfGroup.get(el.groupId) === i) units.push(stack.filter((o) => o.groupId === el.groupId));
  });
  return units;
}

/* the frames with their layers numbered 1..N in this order, in the page's own list order; null when nothing changes */
function numbered<T extends Layered>(elements: T[], before: T[], after: T[]): T[] | null {
  if (after.length === before.length && after.every((el, i) => el === before[i])) return null;
  const z = new Map<string, number>();
  after.forEach((el, i) => z.set(el.id, i + 1));
  return elements.map((el) => (el.zIndex === z.get(el.id) ? el : { ...el, zIndex: z.get(el.id) as number }));
}

/**
 * The page's frames after an Arrange command on the frames `ids` (and every frame grouped with one of them), or null
 * when the order would stay as it is.
 */
export function arrangeFrames<T extends Layered>(elements: T[], ids: string[], action: ArrangeAction): T[] | null {
  const want = new Set(ids);
  if (!elements.some((el) => want.has(el.id))) return null;
  const stack = stackOf(elements);
  const units = unitsOf(stack);
  const moving = units.map((u) => u.some((el) => want.has(el.id)));
  let order = units.map((u, i) => ({ u, m: moving[i] }));
  if (action === 'front') order = [...order.filter((x) => !x.m), ...order.filter((x) => x.m)];
  else if (action === 'back') order = [...order.filter((x) => x.m), ...order.filter((x) => !x.m)];
  else if (action === 'forward') {
    for (let i = order.length - 2; i >= 0; i--) {
      if (order[i].m && !order[i + 1].m) [order[i], order[i + 1]] = [order[i + 1], order[i]];
    }
  } else {
    for (let i = 1; i < order.length; i++) {
      if (order[i].m && !order[i - 1].m) [order[i], order[i - 1]] = [order[i - 1], order[i]];
    }
  }
  return numbered(elements, stack, order.flatMap((x) => x.u));
}

/**
 * The page's frames after the frame `id` (and its group) is put directly in front of (`above`) or behind (`below`)
 * the frame `targetId` (and its group): the Layers panel's drag. null when nothing changes.
 */
export function moveFrameTo<T extends Layered>(
  elements: T[],
  id: string,
  targetId: string,
  place: 'above' | 'below'
): T[] | null {
  const stack = stackOf(elements);
  const units = unitsOf(stack);
  const from = units.findIndex((u) => u.some((el) => el.id === id));
  const target = units.findIndex((u) => u.some((el) => el.id === targetId));
  if (from < 0 || target < 0 || from === target) return null;
  const rest = units.filter((_, i) => i !== from);
  const at = rest.indexOf(units[target]) + (place === 'above' ? 1 : 0);
  rest.splice(at, 0, units[from]);
  return numbered(elements, stack, rest.flat());
}

/** the frames under a point of the page (millimetres), front-most first; turned frames by their own outline */
export function framesAtPoint<T extends Layered & Pick<BookElement, 'xMm' | 'yMm' | 'widthMm' | 'heightMm'> & { rotation?: number; hidden?: boolean }>(
  elements: T[],
  xMm: number,
  yMm: number
): string[] {
  return stackOf(elements.filter((el) => !el.hidden))
    .reverse()
    .filter((el) => {
      const cx = el.xMm + el.widthMm / 2;
      const cy = el.yMm + el.heightMm / 2;
      const a = (-(Number(el.rotation) || 0) * Math.PI) / 180;
      const dx = xMm - cx;
      const dy = yMm - cy;
      const lx = dx * Math.cos(a) - dy * Math.sin(a);
      const ly = dx * Math.sin(a) + dy * Math.cos(a);
      return Math.abs(lx) <= el.widthMm / 2 + 1e-9 && Math.abs(ly) <= el.heightMm / 2 + 1e-9;
    })
    .map((el) => el.id);
}

/**
 * Cmd/Ctrl+click: the frame to select among those under the pointer (front-most first) — the one behind the deepest
 * selected one there, or, with none of them selected, the one behind the front-most; after the back-most, the
 * front-most again. null when nothing is there.
 */
export function nextFrameBehind(hitsFrontFirst: string[], selectedIds: string[]): string | null {
  if (!hitsFrontFirst.length) return null;
  let base = 0;
  hitsFrontFirst.forEach((id, i) => {
    if (selectedIds.includes(id)) base = i;
  });
  return hitsFrontFirst[(base + 1) % hitsFrontFirst.length];
}

/** the Arrange command a key press asks for (Cmd on a Mac, Ctrl elsewhere; the bracket keys wherever they are) */
export function arrangeShortcutOf(e: {
  key: string;
  code?: string;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}): ArrangeAction | null {
  if (!(e.metaKey || e.ctrlKey) || e.altKey) return null;
  if (e.code === 'BracketRight' || e.key === ']' || e.key === '}') return e.shiftKey ? 'front' : 'forward';
  if (e.code === 'BracketLeft' || e.key === '[' || e.key === '{') return e.shiftKey ? 'back' : 'backward';
  return null;
}

/**
 * An Arrange key pressed anywhere in the editor (App.tsx's window listener): the command on the selected frames
 * (`arrange`), but never while typing (a text box, a list, the words on the page). Either way the browser never gets
 * Cmd/Ctrl + [ or ] (its Back and Forward: QA, 30 Nov 2026, in a Properties box they went Back). True when the key was
 * an Arrange key.
 */
export function handleArrangeKey(
  e: Parameters<typeof arrangeShortcutOf>[0] & { target: EventTarget | null; preventDefault(): void },
  arrange: (action: ArrangeAction) => void
): boolean {
  const action = arrangeShortcutOf(e);
  if (!action) return false;
  e.preventDefault();
  const t = e.target as { isContentEditable?: boolean; tagName?: string } | null;
  if (t && (t.isContentEditable || t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return true;
  arrange(action);
  return true;
}

/* ---------- groups (QA, 30 Nov 2026: ungrouping one member left its partner as a group of one) ----------
   A group is two frames or more: whatever leaves one frame alone in its group (an ungroup, a delete, a new group taking
   some of its frames, a copy of one member) leaves that frame ungrouped. */

/** the frames with every group of one dropped (null: nothing to drop) */
export function withoutLoneGroups<T extends { groupId?: string }>(elements: T[]): T[] | null {
  const count = new Map<string, number>();
  for (const el of elements) if (el.groupId) count.set(el.groupId, (count.get(el.groupId) || 0) + 1);
  if (![...count.values()].some((n) => n < 2)) return null;
  return elements.map((el) => {
    if (!el.groupId || (count.get(el.groupId) || 0) > 1) return el;
    const out = { ...el };
    delete out.groupId;
    return out;
  });
}

/** the frames as they are, or without their groups of one */
export function tidyGroups<T extends { groupId?: string }>(elements: T[]): T[] {
  return withoutLoneGroups(elements) || elements;
}

/** Group: the frames `ids` (two or more) as one new group `groupId`; a group they leave with one frame is dropped */
export function groupFrames<T extends { id: string; groupId?: string }>(elements: T[], ids: string[], groupId: string): T[] | null {
  const want = new Set(ids);
  if (elements.filter((el) => want.has(el.id)).length < 2) return null;
  return tidyGroups(elements.map((el) => (want.has(el.id) ? { ...el, groupId } : el)));
}

/** Ungroup: every group one of the frames `ids` is in, whole (one member chosen ungroups its group); null: no group */
export function ungroupFrames<T extends { id: string; groupId?: string }>(elements: T[], ids: string[]): T[] | null {
  const want = new Set(ids);
  const groups = new Set(elements.filter((el) => want.has(el.id) && el.groupId).map((el) => el.groupId as string));
  if (!groups.size) return null;
  return tidyGroups(
    elements.map((el) => {
      if (!el.groupId || !groups.has(el.groupId)) return el;
      const out = { ...el };
      delete out.groupId;
      return out;
    })
  );
}

/** copies of frames (Duplicate, Paste): copies of one group make a new group of their own (`newGroupId`); a copy of one
    member alone is not grouped */
export function regroupCopies<T extends { groupId?: string }>(copies: T[], newGroupId: () => string): T[] {
  const fresh = new Map<string, string>();
  const out = copies.map((el) => {
    if (!el.groupId) return el;
    if (!fresh.has(el.groupId)) fresh.set(el.groupId, newGroupId());
    return { ...el, groupId: fresh.get(el.groupId) };
  });
  return tidyGroups(out);
}
