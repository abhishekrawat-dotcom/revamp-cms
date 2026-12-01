import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ArrangeAction } from '../engines/layerOrder';
import { ARRANGE_ITEMS } from '../engines/layerOrder';
import { shortcutLabel } from '../engines/keyLabels';

/* The menu a right-click on a frame opens (design team feedback, 30 Nov 2026: "each element can be overlap and reorder
   of the layers"): type its words, Arrange (front, forward, backward, back), "Span the spread" for a photo, shape or
   line (one frame across both pages, engines/spreadFrames.ts), and the frame's own actions (duplicate, delete, lock or
   unlock, hide, group or ungroup), on the selected frames. Everything but typing is the design: a
   Content editor sees those items switched off, with the reason in one line. Closes on a click elsewhere, Escape,
   a scroll or the window losing focus; the arrow keys move through it. */

export type FrameMenuAction = 'edit_text' | ArrangeAction | 'span' | 'unspan' | 'duplicate' | 'delete' | 'lock' | 'unlock' | 'hide' | 'group' | 'ungroup';

export const FRAME_MENU_DESIGN_REASON =
  'Arranging, duplicating, deleting, locking, hiding and grouping frames is part of the design: a Designer does it.';

interface FrameContextMenuProps {
  x: number;
  y: number;
  canDesign: boolean;
  /** how many frames the menu acts on (the selection, or the frame right-clicked) */
  count: number;
  /** the frame right-clicked has words that can be typed on the page */
  canEditText: boolean;
  /** every frame it acts on is locked (the item unlocks them) */
  allLocked: boolean;
  canGroup: boolean;
  canUngroup: boolean;
  /** one photo, shape or line: whether it spans the spread, and whether its page has a facing page to span (null: the
      item is not shown) */
  spread?: { on: boolean; available: boolean } | null;
  onAction: (action: FrameMenuAction) => void;
  onClose: () => void;
}

type Row = { action: FrameMenuAction; label: string; shortcut?: string; disabled?: boolean; checked?: boolean; title?: string } | 'divider';

export const FrameContextMenu: React.FC<FrameContextMenuProps> = ({
  x,
  y,
  canDesign,
  count,
  canEditText,
  allLocked,
  canGroup,
  canUngroup,
  spread,
  onAction,
  onClose,
}) => {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: x, top: y });
  const plural = count > 1 ? `${count} frames` : 'frame';

  const rows: Row[] = [
    ...(canEditText ? ([{ action: 'edit_text', label: 'Edit text on the page' }, 'divider'] as Row[]) : []),
    ...ARRANGE_ITEMS.map((a) => ({ action: a.action, label: a.label, shortcut: a.shortcut, disabled: !canDesign })),
    'divider',
    ...(spread
      ? ([
          {
            action: spread.on ? 'unspan' : 'span',
            label: 'Span the spread',
            checked: spread.on,
            disabled: !canDesign || (!spread.on && !spread.available),
            title: !spread.on && !spread.available ? 'This page has no page facing it to span.' : undefined,
          },
          'divider',
        ] as Row[])
      : []),
    { action: 'duplicate', label: count > 1 ? `Duplicate ${plural}` : 'Duplicate', disabled: !canDesign },
    { action: 'delete', label: count > 1 ? `Delete ${plural}` : 'Delete', shortcut: 'Del', disabled: !canDesign },
    { action: allLocked ? 'unlock' : 'lock', label: allLocked ? 'Unlock' : 'Lock', disabled: !canDesign },
    { action: 'hide', label: 'Hide', disabled: !canDesign },
    'divider',
    { action: 'group', label: 'Group', disabled: !canDesign || !canGroup },
    { action: 'ungroup', label: 'Ungroup', disabled: !canDesign || !canUngroup },
  ];

  /* kept inside the window */
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    const r = m.getBoundingClientRect();
    setPos({
      left: Math.max(4, Math.min(x, window.innerWidth - r.width - 4)),
      top: Math.max(4, Math.min(y, window.innerHeight - r.height - 4)),
    });
  }, [x, y]);

  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const first = ref.current?.querySelector<HTMLButtonElement>('button:not(:disabled)');
    (first || ref.current)?.focus({ preventScroll: true });
    const close = () => closeRef.current();
    const away = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) close();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        close();
      }
    };
    window.addEventListener('mousedown', away, true);
    window.addEventListener('keydown', key, true);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    window.addEventListener('blur', close);
    return () => {
      window.removeEventListener('mousedown', away, true);
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
      window.removeEventListener('blur', close);
    };
  }, []);

  const move = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Home' && e.key !== 'End') return;
    e.preventDefault();
    const items = Array.from(ref.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') || []);
    if (!items.length) return;
    const at = items.indexOf(document.activeElement as HTMLButtonElement);
    const next =
      e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : e.key === 'ArrowDown' ? (at + 1) % items.length : (at - 1 + items.length) % items.length;
    items[next].focus();
  };

  return (
    <div
      ref={ref}
      role="menu"
      aria-label="Frame"
      tabIndex={-1}
      onKeyDown={(e) => {
        move(e);
        // the menu's keys are its own (never the editor's shortcuts)
        e.stopPropagation();
      }}
      onContextMenu={(e) => e.preventDefault()}
      style={{ left: pos.left, top: pos.top }}
      className="fixed z-[60] w-60 bg-[#1D1D22] border border-white/[0.12] rounded shadow-2xl py-1 outline-none select-none"
    >
      {rows.map((row, i) =>
        row === 'divider' ? (
          <div key={`d${i}`} role="separator" className="my-1 border-t border-white/[0.08]" />
        ) : (
          <button
            key={row.action}
            type="button"
            role={row.checked === undefined ? 'menuitem' : 'menuitemcheckbox'}
            aria-checked={row.checked === undefined ? undefined : row.checked}
            title={row.title}
            disabled={row.disabled}
            onClick={() => {
              onClose();
              onAction(row.action);
            }}
            className="w-full px-3 py-1.5 text-left text-[11px] text-[#ECEAE4] hover:bg-[#C6A26B] hover:text-[#121214] focus-visible:bg-[#C6A26B] focus-visible:text-[#121214] focus:outline-none disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:text-[#ECEAE4] flex items-center justify-between gap-2 cursor-pointer disabled:cursor-default"
          >
            <span className="flex items-center gap-1.5">
              {row.checked !== undefined && (
                <span aria-hidden="true" className="w-3 text-center">
                  {row.checked ? '✓' : ''}
                </span>
              )}
              <span>{row.label}</span>
            </span>
            {/* ⇧⌘] on a Mac, Shift+Ctrl+] elsewhere (engines/keyLabels) */}
            {row.shortcut && <span className="font-mono-tabular text-[11px] opacity-60">{shortcutLabel(row.shortcut)}</span>}
          </button>
        )
      )}
      {!canDesign && (
        <p className="px-3 pt-1.5 pb-1 mt-1 border-t border-white/[0.08] text-[11px] leading-snug text-[#A19E95]">
          {FRAME_MENU_DESIGN_REASON}
        </p>
      )}
    </div>
  );
};
