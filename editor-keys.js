/* editor-keys.js — the site editor's keyboard shortcuts and "Move up / Move down" (custom_editor.html, Edit myself).

   Before, the only keys were Undo, Redo, Save and Escape; removing a heading took a click on a small button, and
   putting a text above another took a delete and a rebuild. Now, for what is selected on the page, when the person is
   not typing:
     Delete / Backspace   deletes it (the Delete button's own path; a section still asks first)
     Ctrl/Cmd + D         duplicates it
     Ctrl/Cmd + C, V      copies it, and pastes the copy after what is selected then
     Alt/Option + arrows  move the selected element one place among what stands beside it (Up/Left earlier,
                          Down/Right later). Plain arrow keys stay the page's own (scrolling): a person who only
                          scrolls never moves anything by accident (5 Dec 2026). Alt+Up / Alt+Down also move a
                          text while it is being typed in (12 Dec 2026)
     Escape               while typing: stops typing, the text stays selected; then steps out to its section (the
                          section's own toolbar shows, 12 Dec 2026); then lets go of the selection
     Ctrl/Cmd + S         saves, also when the caret is in the page
   This file holds the parts that need no page: which key means what and when it is left alone (keyAction), where one
   step takes an element (moveUnit, moveOther, moveBy), and the list Help shows (SHORTCUTS, shortcutsHtml).
   editor-template-ui.js does the work (onGlobalKey, runPageKey); editor-start.js shows the list.

   window.RevampEditorKeys (and module.exports, for functions/lib/editor-keys.test.js)

   ES5 on purpose (var, function), as every browser file of the editor: it is served as it is, with no build step. */
(function (root) {
  'use strict';

  function str(v) { return v == null ? '' : String(v); }
  function esc(s) { return str(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

  /* Ctrl/Cmd+S, with nothing else held */
  function isSaveKey(e) {
    return !!e && !!(e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && str(e.key).toLowerCase() === 's';
  }

  /* What a key pressed means for the page, or '' when it is not the page's to take (the browser, the text being typed
     or the field keeps it).
       e:  the key event (key, ctrlKey, metaKey, shiftKey, altKey, defaultPrevented)
       st: typing    a text on the page is being typed in
           pageText  … and the key was pressed in that text (Alt+Up / Alt+Down still move it)
           inField   the key was pressed in an input, a select, a textarea or any editable text
           aiPanel   … in ETB2B AI's panel
           dialog    a dialog is open
           aiMode    Edit with AI is on (the page's tools are away)
           onPage    the key was pressed on the page or on its tools (not in a side panel, a menu or a pop-over)
           element / group / section   what is selected: one thing, several, or a section alone
           canDelete, canCopy          the selected thing has Delete / Duplicate in its tools (the event's records do not)
           movable   the selected thing can move among what stands beside it
           words     words are highlighted (Ctrl/Cmd+C is then the browser's: it copies the words)
           clip      something was copied here
           busy      ETB2B AI is applying a change
     -> '' | 'delete' | 'duplicate' | 'copy' | 'paste' | 'move-earlier' | 'move-later' | 'busy' (a key that would change
        the page while ETB2B AI is applying a change: nothing is done, the editor says why) */
  function keyAction(e, st) {
    st = st || {};
    if (!e || e.defaultPrevented || e.isComposing) return '';
    /* Alt is for the arrows alone (moving); with any other key it stays the browser's */
    if (e.altKey && !/^Arrow(Up|Down|Left|Right)$/.test(str(e.key))) return '';
    var key = str(e.key), low = key.toLowerCase(), mod = !!(e.ctrlKey || e.metaKey), shift = !!e.shiftKey;
    /* A click on a text starts typing in it at once, so Alt+Up / Alt+Down did nothing on a text until Esc was pressed
       (12 Dec 2026). They move it while it is being typed in too (st.pageText: the text is the page's own, not a
       field of the editor). Alt+Left / Alt+Right stay the text's (they step a word), as does every key while words
       are highlighted. */
    var movesTyped = !!st.typing && !!st.pageText && !!e.altKey && !mod && !shift && !st.words && (key === 'ArrowUp' || key === 'ArrowDown');
    if ((st.typing || st.inField) && !movesTyped) return '';
    if (st.aiPanel || st.dialog || st.aiMode || !st.onPage) return '';
    var any = !!(st.element || st.group || st.section);
    var what = '';
    if (!mod && !shift && (key === 'Delete' || key === 'Backspace')) what = any && st.canDelete ? 'delete' : '';
    else if (mod && !shift && low === 'd') what = any && st.canCopy ? 'duplicate' : '';
    else if (mod && !shift && low === 'c') what = any && st.canCopy && !st.words ? 'copy' : '';
    else if (mod && !shift && low === 'v') what = st.clip ? 'paste' : '';
    else if (e.altKey && !mod && !shift && (key === 'ArrowUp' || key === 'ArrowLeft')) what = st.element && !st.group && st.movable ? 'move-earlier' : '';
    else if (e.altKey && !mod && !shift && (key === 'ArrowDown' || key === 'ArrowRight')) what = st.element && !st.group && st.movable ? 'move-later' : '';
    if (what && what !== 'copy' && st.busy) return 'busy';
    return what;
  }

  /* ---------- one place earlier or later ----------
     What moves when an element moves: the element, or the box that holds nothing else to see (a heading inside its
     own wrapper moves with the wrapper, or nothing would change on the page). -> the node that moves, or null when
     there is nothing beside it to move past.
       o.section    the section the element is in: nothing moves out of it, and it never moves itself
       o.kids(box)  the things to see in a box, in order
       o.stop(box)  a box that never moves for what it holds (a column of the layout, a card of a list)
       o.mixed(box) the box holds words of its own beside its elements (a link inside a sentence): nothing moves there */
  function moveUnit(el, o) {
    var n = el;
    while (n && n !== o.section) {
      var p = n.parentElement;
      if (!p) return null;
      if (o.mixed && o.mixed(p)) return null;
      var kids = o.kids(p);
      if (kids.indexOf(n) === -1) return null;
      if (kids.length > 1) return n;
      if (p === o.section || (o.stop && o.stop(p))) return null;
      n = p;
    }
    return null;
  }
  /* the thing one place earlier (dir -1) or later (dir 1), or null: it is first or last */
  function moveOther(unit, dir, kids) {
    if (!unit || !unit.parentElement) return null;
    var around = kids(unit.parentElement), at = around.indexOf(unit);
    return at === -1 ? null : (around[at + (dir < 0 ? -1 : 1)] || null);
  }
  function moveBy(unit, dir, kids) {
    var other = moveOther(unit, dir, kids);
    if (!other) return false;
    if (dir < 0) other.parentElement.insertBefore(unit, other);
    else other.parentElement.insertBefore(unit, other.nextSibling);
    return true;
  }

  /* ---------- the list in Help ---------- */
  var SHORTCUTS = [
    { what: 'Save', mac: '⌘ S', win: 'Ctrl + S' },
    { what: 'Undo', mac: '⌘ Z', win: 'Ctrl + Z' },
    { what: 'Redo', mac: '⇧ ⌘ Z', win: 'Ctrl + Shift + Z' },
    { what: 'Delete what is selected', mac: 'Delete', win: 'Delete or Backspace' },
    { what: 'Duplicate it', mac: '⌘ D', win: 'Ctrl + D' },
    { what: 'Copy it, then paste it after what is selected', mac: '⌘ C, then ⌘ V', win: 'Ctrl + C, then Ctrl + V' },
    { what: 'Move it up or down', mac: '⌥ ↑ / ⌥ ↓', win: 'Alt + ↑ / Alt + ↓' },
    { what: 'Select several things', mac: 'Shift-click or ⌘-click', win: 'Shift-click or Ctrl-click' },
    { what: 'Stop typing, then step out to the section, then let go of the selection', mac: 'Esc', win: 'Esc' }
  ];
  var TEXT = {
    title: 'Keyboard shortcuts',
    note: 'These work on what is selected on the page. While you are typing in a text, the keys type: press Esc first. Alt + ↑ and Alt + ↓ (⌥ on a Mac) move a text even while you type in it.',
    copied: function (mac) { return 'Copied. Press ' + (mac ? '⌘V' : 'Ctrl+V') + ' to paste it after what is selected.'; }
  };
  /* the key named in a button's tooltip: "Delete (Del)", "Duplicate (⌘D)" */
  function keyName(id, mac) {
    if (id === 'delete') return 'Del';
    if (id === 'duplicate') return mac ? '⌘D' : 'Ctrl+D';
    if (id === 'save') return mac ? '⌘S' : 'Ctrl+S';
    return '';
  }
  /* mac: true | false -> that computer's keys first, in bold; both are always shown */
  function shortcutsHtml(mac) {
    return '<div class="ed-keys"><h3 class="ed-keys-title">' + esc(TEXT.title) + '</h3>' +
      '<table class="ed-keys-table"><thead><tr><th scope="col">What it does</th><th scope="col"' + (mac ? ' class="is-mine"' : '') + '>Mac</th><th scope="col"' + (mac ? '' : ' class="is-mine"') + '>Windows</th></tr></thead><tbody>' +
      SHORTCUTS.map(function (s) {
        return '<tr><th scope="row">' + esc(s.what) + '</th><td' + (mac ? ' class="is-mine"' : '') + '>' + esc(s.mac) + '</td><td' + (mac ? '' : ' class="is-mine"') + '>' + esc(s.win) + '</td></tr>';
      }).join('') + '</tbody></table><p class="ed-keys-note">' + esc(TEXT.note) + '</p></div>';
  }

  var api = { isSaveKey: isSaveKey, keyAction: keyAction, moveUnit: moveUnit, moveOther: moveOther, moveBy: moveBy,
    SHORTCUTS: SHORTCUTS, TEXT: TEXT, keyName: keyName, shortcutsHtml: shortcutsHtml };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.RevampEditorKeys = api;
})(typeof window !== 'undefined' ? window : null);
