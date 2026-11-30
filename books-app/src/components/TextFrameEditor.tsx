import React, { useLayoutEffect, useRef } from 'react';
import type { BookElement } from '../types/bookstudio';
import {
  applyEditorText,
  editStateOf,
  FRAME_TEXT_CLASS,
  frameTextStyle,
  pasteStepsOf,
  textBlocksOf,
  textFromEditor,
  type EditorNode,
  type EditState,
} from '../engines/frameText';
import { arrangeShortcutOf } from '../engines/layerOrder';
import { zoomCommandOf } from '../engines/zoom';

/* Typing a text frame's words on the page (design team feedback, 30 Nov 2026: "text editor should appear same as
   preview while editing"). The words are typed into the page itself: the same element, style and paragraph blocks
   the page draws (engines/frameText.ts), in the same place, so every line breaks where it breaks on the page and
   every column holds the words the PDF prints there; words past the frame's end are not drawn, as on the page (the
   frame's red outline says so), and typing never scrolls the canvas.
   - Enter starts a new paragraph (an empty line in the words, as the page draws paragraphs); Shift+Enter breaks the
     line; a paste is plain text only; bold, italic and the like are not offered (the frame's style is the design).
   - Undo and redo while typing are the browser's own; the editor's keys never reach the editor's shortcuts, except
     Save, Export and the zoom keys (Cmd/Ctrl + = − 0 1: zooming while typing, as in InDesign; never the browser's own
     page zoom). Cmd/Ctrl + [ and ] (Arrange, and the browser's Back and Forward) do nothing while typing. Escape,
     clicking away or Tab ends the typing: everything typed is one undo step in the book (`onGestureEnd`).
   - The words are mapped back exactly: what was not typed over keeps every character it had. */

/** the caret's place, as a character offset in the editor's text */
function caretOffsetIn(root: HTMLElement): number | null {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0 || !root.contains(sel.focusNode)) return null;
  const r = document.createRange();
  r.setStart(root, 0);
  r.setEnd(sel.focusNode as Node, sel.focusOffset);
  return textFromEditor(r.cloneContents() as unknown as EditorNode).length;
}

/** draws the words into the editor as the page draws them */
function fill(root: HTMLElement, model: string): void {
  const blocks = textBlocksOf(model).map((b) => {
    const d = document.createElement('div');
    // an empty paragraph keeps a line for the caret
    if (b) d.textContent = b;
    else d.appendChild(document.createElement('br'));
    return d;
  });
  root.replaceChildren(...blocks);
  root.removeAttribute('data-lead-inline');
}

function caretAtEnd(root: HTMLElement): void {
  const r = document.createRange();
  r.selectNodeContents(root);
  r.collapse(false);
  const sel = window.getSelection();
  sel?.removeAllRanges();
  sel?.addRange(r);
}

/** puts the caret at an offset of the editor's text (as drawn by fill: one text node or <br> per block) */
function caretAtOffset(root: HTMLElement, offset: number): void {
  let left = offset;
  const blocks = Array.from(root.childNodes);
  for (let i = 0; i < blocks.length; i++) {
    if (i > 0) left -= 2;
    const t = blocks[i].firstChild;
    const len = t && t.nodeType === 3 ? (t as Text).data.length : 0;
    if (left <= len) {
      const r = document.createRange();
      if (t && t.nodeType === 3) r.setStart(t, Math.max(0, left));
      else r.setStart(blocks[i], 0);
      r.collapse(true);
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(r);
      return;
    }
    left -= len;
  }
  caretAtEnd(root);
}

/** the caret where the person clicked (the words under the pointer), else after the last word */
function caretAtPoint(root: HTMLElement, point: { x: number; y: number } | null | undefined): void {
  if (point) {
    const d = document as Document & {
      caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
      caretRangeFromPoint?: (x: number, y: number) => Range | null;
    };
    let r: Range | null = null;
    const pos = d.caretPositionFromPoint?.(point.x, point.y);
    if (pos && pos.offsetNode) {
      r = document.createRange();
      r.setStart(pos.offsetNode, pos.offset);
    } else if (d.caretRangeFromPoint) {
      r = d.caretRangeFromPoint(point.x, point.y);
    }
    if (r && root.contains(r.startContainer)) {
      r.collapse(true);
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(r);
      return;
    }
  }
  caretAtEnd(root);
}

/* a run of text straight in the editor (after everything was deleted) is the first paragraph: the stylesheet then
   opens every block after it with the paragraph's empty line (index.css) */
function markLeadInline(root: HTMLElement): void {
  let n = root.firstChild;
  while (n && n.nodeType === 3 && !(n as Text).data) n = n.nextSibling;
  const lead = !!n && !(n.nodeType === 1 && /^(DIV|P)$/.test(n.nodeName));
  if (lead !== root.hasAttribute('data-lead-inline')) root.toggleAttribute('data-lead-inline', lead);
}

/* the browser's rich-text commands that would style words (the frame's style is the design) or move them by drag */
const REFUSED_INPUT = /^(format|insertLink$|insertOrderedList$|insertUnorderedList$|insertHorizontalRule$|insertFromDrop$|deleteByDrag$|insertFromPasteAsQuotation$)/;

export interface TextFrameEditorProps {
  el: BookElement;
  pxPerMm: number;
  /** the frame's words (el.text) */
  text: string;
  /** where the click that opened the editor was (the caret goes there), or none (after the last word) */
  caretPoint?: { x: number; y: number } | null;
  /** every change of the words, as the person types (not an undo step of its own) */
  onChange: (text: string) => void;
  /** the typing is over (when anything changed): the book records it as one undo step */
  onGestureEnd?: () => void;
  /** the person left the words (Escape, clicking away, Tab) */
  onExit: () => void;
}

export const TextFrameEditor: React.FC<TextFrameEditorProps> = ({
  el,
  pxPerMm,
  text,
  caretPoint,
  onChange,
  onGestureEnd,
  onExit,
}) => {
  const ref = useRef<HTMLDivElement>(null);
  const stateRef = useRef<EditState | null>(null);
  if (stateRef.current === null) stateRef.current = editStateOf(text);
  const dirtyRef = useRef(false);
  // the newest callbacks, for listeners set up once
  const cb = useRef({ onChange, onGestureEnd, onExit });
  cb.current = { onChange, onGestureEnd, onExit };
  const firstPoint = useRef(caretPoint);

  const commit = () => {
    if (!dirtyRef.current) return;
    dirtyRef.current = false;
    cb.current.onGestureEnd?.();
  };

  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    fill(root, (stateRef.current as EditState).model);
    root.focus({ preventScroll: true });
    try {
      document.execCommand('defaultParagraphSeparator', false, 'div');
    } catch {
      // a browser without the command makes divs already
    }
    caretAtPoint(root, firstPoint.current);
    const onBeforeInput = (e: Event) => {
      if (REFUSED_INPUT.test((e as InputEvent).inputType || '')) e.preventDefault();
    };
    root.addEventListener('beforeinput', onBeforeInput);
    return () => {
      root.removeEventListener('beforeinput', onBeforeInput);
      commit();
    };
    // once: the editor's own DOM is the browser's from here on
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* typing never scrolls the canvas to words that are not drawn (QA, 30 Nov 2026): the browser scrolls to show the
     caret, also when it is in words past the frame's end (in a column past the frame's last one, or below it). While a
     key types or moves the caret, and while an edit lands (paste, cut, drop, the browser's own), every scrolling box
     around the words is kept where it was, unless the caret is in the words drawn in the frame (zoomed in, the canvas
     follows the caret as any editor does). Cmd/Ctrl keys are left alone: the zoom keys scroll to keep their spot. */
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    const boxes: HTMLElement[] = [];
    for (let n = root.parentElement; n; n = n.parentElement) {
      const cs = getComputedStyle(n);
      if (/auto|scroll/.test(`${cs.overflowX} ${cs.overflowY}`)) boxes.push(n);
    }
    let held: Array<{ n: HTMLElement; left: number; top: number }> | null = null;
    let frame = 0;
    const hold = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      if (!held) held = boxes.map((n) => ({ n, left: n.scrollLeft, top: n.scrollTop }));
    };
    const letGo = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      held = null;
    };
    /* the caret is in the words drawn: inside the frame's text box and, across, in its own columns */
    const caretDrawn = (): boolean => {
      const sel = window.getSelection();
      if (!sel || !sel.rangeCount || !root.contains(sel.focusNode)) return true;
      const r = document.createRange();
      r.setStart(sel.focusNode as Node, sel.focusOffset);
      const at = r.getClientRects()[0];
      if (!at) return true; // not known (an empty line): the browser's own way
      const box = (root.parentElement as HTMLElement).getBoundingClientRect();
      const own = root.getBoundingClientRect();
      const y = (at.top + at.bottom) / 2;
      return at.left >= Math.max(box.left, own.left) - 1 && at.left <= Math.min(box.right, own.right) + 1 && y >= box.top && y <= box.bottom;
    };
    const keep = () => {
      if (!held) return;
      if (caretDrawn()) {
        letGo();
        return;
      }
      for (const h of held) {
        if (h.n.scrollLeft !== h.left) h.n.scrollLeft = h.left;
        if (h.n.scrollTop !== h.top) h.n.scrollTop = h.top;
      }
    };
    // after the key or the edit: kept once more, then let go two frames later (the browser's scroll comes after it)
    const settle = () => {
      keep();
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        keep();
        frame = requestAnimationFrame(() => {
          keep();
          letGo();
        });
      });
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey) letGo();
      else hold();
    };
    root.addEventListener('keydown', onKeyDown, true);
    root.addEventListener('keyup', settle, true);
    for (const t of ['beforeinput', 'paste', 'cut', 'drop']) root.addEventListener(t, hold, true);
    root.addEventListener('input', settle);
    // the person's own scrolling (the wheel, a pinch) is never held back
    for (const n of boxes) {
      n.addEventListener('scroll', keep, { passive: true });
      n.addEventListener('wheel', letGo, { passive: true });
    }
    return () => {
      cancelAnimationFrame(frame);
      root.removeEventListener('keydown', onKeyDown, true);
      root.removeEventListener('keyup', settle, true);
      for (const t of ['beforeinput', 'paste', 'cut', 'drop']) root.removeEventListener(t, hold, true);
      root.removeEventListener('input', settle);
      for (const n of boxes) {
        n.removeEventListener('scroll', keep);
        n.removeEventListener('wheel', letGo);
      }
    };
  }, []);

  /* the words changed elsewhere while typing (another person's save merged in): drawn again, the caret kept */
  useLayoutEffect(() => {
    const root = ref.current;
    const st = stateRef.current as EditState;
    if (!root || text === st.model) return;
    const at = caretOffsetIn(root);
    stateRef.current = editStateOf(text);
    fill(root, text);
    if (document.activeElement === root) {
      if (at === null) caretAtEnd(root);
      else caretAtOffset(root, Math.min(at, (stateRef.current as EditState).canon.length));
    }
  }, [text]);

  const readBack = () => {
    const root = ref.current;
    if (!root) return;
    markLeadInline(root);
    const before = stateRef.current as EditState;
    const next = applyEditorText(before, textFromEditor(root as unknown as EditorNode));
    if (next === before) return;
    stateRef.current = next;
    if (next.model !== before.model) {
      dirtyRef.current = true;
      cb.current.onChange(next.model);
    }
  };

  /** plain words put in where the caret is: paragraphs and line breaks as the words encode them */
  const insertPlain = (words: string) => {
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed) document.execCommand('delete');
    for (const step of pasteStepsOf(words)) {
      if (step.kind === 'text') document.execCommand('insertText', false, step.text);
      else if (step.kind === 'lineBreak') document.execCommand('insertLineBreak');
      else document.execCommand('insertParagraph');
    }
  };

  /** the selected words as the frame's words encode them (a paragraph break an empty line), or null */
  const selectedWords = (): string | null => {
    const root = ref.current;
    const sel = window.getSelection();
    if (!root || !sel || sel.rangeCount === 0 || sel.isCollapsed) return null;
    const r = sel.getRangeAt(0);
    if (!root.contains(r.commonAncestorContainer)) return null;
    return textFromEditor(r.cloneContents() as unknown as EditorNode);
  };

  return (
    <div
      ref={ref}
      contentEditable
      suppressContentEditableWarning
      role="textbox"
      aria-multiline="true"
      aria-label={`Words of ${el.name || 'the text frame'}`}
      spellCheck
      data-frame-editor=""
      className={`${FRAME_TEXT_CLASS} cursor-text select-text outline-none`}
      style={frameTextStyle(el, pxPerMm)}
      onInput={readBack}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          ref.current?.blur();
          return;
        }
        // Save and Export work while typing, as they do in any text box
        const k = e.key.toLowerCase();
        if ((e.metaKey || e.ctrlKey) && !e.altKey && (k === 's' || (k === 'e' && !e.shiftKey))) return;
        // the zoom keys reach the canvas's zoom (zooming while typing, as in InDesign); never the browser's page zoom
        if (zoomCommandOf(e)) {
          e.preventDefault();
          return;
        }
        // Cmd/Ctrl + [ and ]: no Arrange while typing, and never the browser's Back and Forward
        if (arrangeShortcutOf(e)) {
          e.preventDefault();
          e.stopPropagation();
          return;
        }
        // nothing else reaches the editor's shortcuts
        e.stopPropagation();
      }}
      onPaste={(e) => {
        e.preventDefault();
        const words = e.clipboardData.getData('text/plain');
        if (words) insertPlain(words);
      }}
      onCopy={(e) => {
        const words = selectedWords();
        if (words === null) return;
        e.preventDefault();
        e.clipboardData.setData('text/plain', words);
      }}
      onCut={(e) => {
        const words = selectedWords();
        if (words === null) return;
        e.preventDefault();
        e.clipboardData.setData('text/plain', words);
        document.execCommand('delete');
      }}
      // words are not dragged about inside the frame; a photo or element dropped here is the page's (not stopped)
      onDragStart={(e) => e.preventDefault()}
      onDrop={(e) => e.preventDefault()}
      onMouseDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      // the browser's own menu (spelling, cut, copy, paste) while typing
      onContextMenu={(e) => e.stopPropagation()}
      onBlur={() => {
        // another window took the focus: still typing here when the person comes back
        if (!document.hasFocus()) return;
        commit();
        cb.current.onExit();
      }}
    />
  );
};
