/* node functions/lib/editor-keys.test.js — the site editor's keyboard shortcuts and "Move up / Move down" (Edit myself).

   For what is selected on the page, when the person is not typing: Delete / Backspace deletes, Ctrl/Cmd+D duplicates,
   Ctrl/Cmd+C then V copies and pastes after what is selected, the arrow keys move an element one place among what
   stands beside it, Escape stops typing, then steps out to the section, then lets go of the selection, and Ctrl/Cmd+S saves also with the caret in
   the page. The selection's tools have "Move up" and "Move down"; Help lists the keys.

   1. editor-keys.js keyAction: each key, and each case in which it is left alone (typing, a field, a dialog, ETB2B
      AI's panel, Edit with AI, a side panel, ETB2B AI applying a change).
   2. one place earlier or later (moveUnit, moveOther, moveBy) on a small stand-in DOM: the order, first and last.
   3. the editor's own functions (onGlobalKey, runPageKey, moveElement, copySelection, pasteClip …), read from
      editor-template-ui.js and run on that stand-in DOM with the rest of the editor stubbed: every key ends in the same
      code as its button, is ONE undo step, and the step before is the page as it was (what Undo puts back).
   4. source patterns: the buttons, the tooltips, the wiring, Help.

   No network, no browser. Exits 1 on any failure. */
'use strict';
var fs = require('fs'), path = require('path'), vm = require('vm');
var ROOT = path.join(__dirname, '..', '..');
function read(f) { return fs.readFileSync(path.join(ROOT, f), 'utf8'); }
var passed = 0, failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; return; }
  failed++;
  process.stderr.write('FAIL ' + name + (detail !== undefined ? ' — ' + JSON.stringify(detail).slice(0, 400) : '') + '\n');
}
var K = require(path.join(ROOT, 'editor-keys.js'));
var SRC = read('editor-template-ui.js'), PAGE = read('custom_editor.html'), START = read('editor-start.js'), CANVAS = read('editor-canvas.js');
function body(name) {
  var i = SRC.indexOf('  function ' + name + '(');
  if (i === -1) return '';
  var open = SRC.indexOf('{', i), depth = 0;
  for (var j = open; j < SRC.length; j++) {
    if (SRC[j] === '{') depth++;
    else if (SRC[j] === '}' && --depth === 0) return SRC.slice(i, j + 1);
  }
  return '';
}

/* ------------------------------------------------------------------ 1. which key means what */
/* moving is Alt/Option + an arrow (5 Dec 2026: plain arrows stay the page's scrolling, so nothing moves by accident):
   an arrow here is pressed with Alt unless the check says otherwise */
function ev(key, o) { return Object.assign({ key: key, ctrlKey: false, metaKey: false, shiftKey: false, altKey: /^Arrow/.test(key), defaultPrevented: false }, o || {}); }
var CTRL = { ctrlKey: true }, CMD = { metaKey: true };
function st(o) { return Object.assign({ onPage: true, element: true, canDelete: true, canCopy: true, movable: true, clip: true }, o || {}); }

check('1 Delete and Backspace delete what is selected', K.keyAction(ev('Delete'), st()) === 'delete' && K.keyAction(ev('Backspace'), st()) === 'delete');
check('1 Ctrl+D and Cmd+D duplicate', K.keyAction(ev('d', CTRL), st()) === 'duplicate' && K.keyAction(ev('D', CMD), st()) === 'duplicate');
check('1 Ctrl/Cmd+C copies, Ctrl/Cmd+V pastes', K.keyAction(ev('c', CTRL), st()) === 'copy' && K.keyAction(ev('c', CMD), st()) === 'copy' &&
  K.keyAction(ev('v', CTRL), st()) === 'paste' && K.keyAction(ev('v', CMD), st()) === 'paste');
check('1 Up and Left move earlier, Down and Right later', K.keyAction(ev('ArrowUp'), st()) === 'move-earlier' && K.keyAction(ev('ArrowLeft'), st()) === 'move-earlier' &&
  K.keyAction(ev('ArrowDown'), st()) === 'move-later' && K.keyAction(ev('ArrowRight'), st()) === 'move-later');
var ALL = [ev('Delete'), ev('Backspace'), ev('d', CTRL), ev('d', CMD), ev('c', CTRL), ev('v', CMD), ev('ArrowUp'), ev('ArrowDown'), ev('ArrowLeft'), ev('ArrowRight')];
function none(state) { return ALL.every(function (e) { return K.keyAction(e, st(state)) === ''; }); }
check('1 while a text is being typed in, every key is the text\'s', none({ typing: true }));
var TYPED = { typing: true, pageText: true, inField: true };
check('1 … but Alt+Up / Alt+Down move the text being typed in (a click on a text starts typing: the key did nothing until Esc)',
  K.keyAction(ev('ArrowUp'), st(TYPED)) === 'move-earlier' && K.keyAction(ev('ArrowDown'), st(TYPED)) === 'move-later');
check('1 … Alt+Left / Alt+Right stay the text\'s (a word\'s step), and so does every other key',
  [ev('ArrowLeft'), ev('ArrowRight'), ev('Delete'), ev('Backspace'), ev('d', CTRL), ev('c', CTRL), ev('v', CMD), ev('ArrowUp', { altKey: false }), ev('ArrowUp', { shiftKey: true }), ev('ArrowDown', CMD)]
    .every(function (e) { return K.keyAction(e, st(TYPED)) === ''; }));
check('1 … nothing moves while words are highlighted, in a text that cannot move, in a dialog or with Edit with AI on',
  K.keyAction(ev('ArrowUp'), st(Object.assign({ words: true }, TYPED))) === '' && K.keyAction(ev('ArrowUp'), st(Object.assign({ movable: false }, TYPED))) === '' &&
  K.keyAction(ev('ArrowUp'), st(Object.assign({ dialog: true }, TYPED))) === '' && K.keyAction(ev('ArrowUp'), st(Object.assign({ aiMode: true }, TYPED))) === '');
check('1 … and while ETB2B AI is applying a change it says so', K.keyAction(ev('ArrowUp'), st(Object.assign({ busy: true }, TYPED))) === 'busy');
check('1 … in an input, a select or a textarea', none({ inField: true }));
check('1 … in a dialog', none({ dialog: true }));
check('1 … in ETB2B AI\'s box', none({ aiPanel: true }));
check('1 … with Edit with AI on', none({ aiMode: true }));
check('1 … in a side panel, a menu or a pop-over (not on the page or its tools)', none({ onPage: false }));
check('1 … when something else already took the key (the page\'s keyboard stop, a resize)', ALL.every(function (e) { return K.keyAction(Object.assign({}, e, { defaultPrevented: true }), st()) === ''; }));
check('1 … with Alt held on any key but an arrow, or Shift (Shift+arrows, Ctrl+Shift+C stay the browser\'s)', ALL.every(function (e) {
  return (/^Arrow/.test(e.key) || K.keyAction(Object.assign({}, e, { altKey: true }), st()) === '') && K.keyAction(Object.assign({}, e, { shiftKey: true }), st()) === '';
}));
check('1 a plain arrow key (no Alt) moves nothing: it scrolls the page as before', ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].every(function (k) {
  return K.keyAction(ev(k, { altKey: false }), st()) === '';
}));
check('1 Help names Alt/Option + arrows for moving', K.SHORTCUTS.some(function (x) { return /⌥/.test(x.mac) && /Alt \+ ↑/.test(x.win); }));
check('1 with nothing selected nothing is taken, but a paste', ALL.every(function (e) {
  var a = K.keyAction(e, st({ element: false }));
  return a === '' || (a === 'paste' && e.key === 'v');
}));
check('1 while ETB2B AI is applying a change nothing changes the page: the editor says so', ['Delete', 'Backspace', 'ArrowUp', 'ArrowDown'].every(function (k) { return K.keyAction(ev(k), st({ busy: true })) === 'busy'; }) &&
  K.keyAction(ev('d', CTRL), st({ busy: true })) === 'busy' && K.keyAction(ev('v', CTRL), st({ busy: true })) === 'busy');
check('1 … copying changes nothing, so it still works', K.keyAction(ev('c', CTRL), st({ busy: true })) === 'copy');
check('1 one of the event\'s records has no Delete or Duplicate: its keys do nothing', K.keyAction(ev('Delete'), st({ canDelete: false, canCopy: false })) === '' &&
  K.keyAction(ev('d', CTRL), st({ canDelete: false, canCopy: false })) === '' && K.keyAction(ev('c', CTRL), st({ canDelete: false, canCopy: false })) === '');
check('1 highlighted words are copied by the browser, not the element', K.keyAction(ev('c', CTRL), st({ words: true })) === '');
check('1 nothing copied yet: Ctrl+V is the browser\'s', K.keyAction(ev('v', CTRL), st({ clip: false })) === '');
check('1 a section alone: Delete, Duplicate and Copy, but the arrows stay the page\'s', K.keyAction(ev('Delete'), st({ element: false, section: true, movable: false })) === 'delete' &&
  K.keyAction(ev('d', CMD), st({ element: false, section: true, movable: false })) === 'duplicate' && K.keyAction(ev('c', CMD), st({ element: false, section: true, movable: false })) === 'copy' &&
  K.keyAction(ev('ArrowDown'), st({ element: false, section: true, movable: false })) === '');
check('1 several selected: Delete and Duplicate work on all, the arrows on none', K.keyAction(ev('Delete'), st({ element: false, group: true })) === 'delete' &&
  K.keyAction(ev('d', CTRL), st({ element: false, group: true })) === 'duplicate' && K.keyAction(ev('ArrowUp'), st({ element: false, group: true })) === '');
check('1 a thing with nothing beside it: the arrows scroll the page as before', K.keyAction(ev('ArrowUp'), st({ movable: false })) === '');
check('1 Ctrl/Cmd+S is Save, and only that', K.isSaveKey(ev('s', CTRL)) && K.isSaveKey(ev('S', CMD)) && !K.isSaveKey(ev('s')) && !K.isSaveKey(ev('s', { ctrlKey: true, shiftKey: true })) && !K.isSaveKey(ev('s', { metaKey: true, altKey: true })));
check('1 Ctrl+Z, Ctrl+Y and Escape are not this function\'s (onGlobalKey keeps them as they were)', K.keyAction(ev('z', CTRL), st()) === '' && K.keyAction(ev('y', CTRL), st()) === '' && K.keyAction(ev('Escape'), st()) === '');

/* ------------------------------------------------------------------ a small stand-in DOM */
var nextUid = 1;
function El(tag, attrs, kids) {
  this.uid = nextUid++;
  this.nodeType = 1; this.tagName = String(tag).toUpperCase(); this.attrs = Object.assign({}, attrs || {});
  this.children = []; this.parentElement = null; this.text = '';
  var self = this;
  (kids || []).forEach(function (k) { if (typeof k === 'string') self.text += k; else self.append(k); });
  this.classList = {
    add: function (c) { var a = self.cls(); if (a.indexOf(c) === -1) { a.push(c); self.attrs['class'] = a.join(' '); } },
    remove: function (c) { if (self.attrs['class'] === undefined) return; self.attrs['class'] = self.cls().filter(function (x) { return x !== c; }).join(' '); },
    contains: function (c) { return self.cls().indexOf(c) !== -1; }
  };
}
El.prototype.cls = function () { return String(this.attrs['class'] || '').split(/\s+/).filter(Boolean); };
El.prototype.append = function (k) { if (k.parentElement) k.remove(); k.parentElement = this; this.children.push(k); };
El.prototype.remove = function () { var p = this.parentElement; if (!p) return; p.children.splice(p.children.indexOf(this), 1); this.parentElement = null; };
El.prototype.insertBefore = function (n, ref) { if (n.parentElement) n.remove(); n.parentElement = this; if (!ref) this.children.push(n); else this.children.splice(this.children.indexOf(ref), 0, n); return n; };
El.prototype.after = function (n) { this.parentElement.insertBefore(n, this.nextSibling); };
Object.defineProperty(El.prototype, 'nextSibling', { get: function () { var p = this.parentElement; return p ? p.children[p.children.indexOf(this) + 1] || null : null; } });
Object.defineProperty(El.prototype, 'childNodes', { get: function () { return (this.text ? [{ nodeType: 3, nodeValue: this.text }] : []).concat(this.children); } });
Object.defineProperty(El.prototype, 'isConnected', { get: function () { for (var n = this; n; n = n.parentElement) if (n.isRoot) return true; return false; } });
Object.defineProperty(El.prototype, 'ownerDocument', { get: function () { return DOC; } });
Object.defineProperty(El.prototype, 'id', { get: function () { return this.attrs.id || ''; } });
El.prototype.getAttribute = function (a) { return this.attrs[a] === undefined ? null : this.attrs[a]; };
El.prototype.setAttribute = function (a, v) { this.attrs[a] = String(v); };
El.prototype.removeAttribute = function (a) { delete this.attrs[a]; };
El.prototype.hasAttribute = function (a) { return this.attrs[a] !== undefined; };
El.prototype.matches = function (sel) {
  var self = this;
  return sel.split(',').some(function (s) {
    s = s.trim();
    if (s.charAt(0) === '.') return self.classList.contains(s.slice(1));
    if (s.charAt(0) === '#') return self.attrs.id === s.slice(1);
    var m = /^\[([\w-]+)\]$/.exec(s);
    return m ? self.hasAttribute(m[1]) : self.tagName === s.toUpperCase();
  });
};
El.prototype.closest = function (sel) { for (var n = this; n; n = n.parentElement) if (n.matches(sel)) return n; return null; };
El.prototype.querySelectorAll = function (sel) { var out = []; (function walk(x) { x.children.forEach(function (k) { if (k.matches(sel)) out.push(k); walk(k); }); })(this); return out; };
El.prototype.querySelector = function (sel) { return this.querySelectorAll(sel)[0] || null; };
El.prototype.contains = function (o) { for (var n = o; n; n = n.parentElement) if (n === this) return true; return false; };
El.prototype.cloneNode = function () {
  var c = new El(this.tagName, this.attrs, this.children.map(function (k) { return k.cloneNode(true); }));
  c.text = this.text;
  return c;
};
El.prototype.scrollIntoView = function () {};
El.prototype.getBoundingClientRect = function () { var at = this.parentElement ? this.parentElement.children.indexOf(this) : 0; return { top: at * 40, left: 0, width: 300, height: 30 }; };
function html(n) {
  var a = Object.keys(n.attrs).sort().map(function (k) { return ' ' + k + '="' + n.attrs[k] + '"'; }).join('');
  return '<' + n.tagName + a + '>' + n.text + n.children.map(html).join('') + '</' + n.tagName + '>';
}
function names(box) { return box.children.map(function (c) { return c.attrs.n || c.tagName; }).join(' '); }
var DOC = { nodeType: 9 };
var kidsOf = function (box) { return box.children.slice(); };

/* ------------------------------------------------------------------ 2. one place earlier or later */
(function () {
  var h = new El('h2', { n: 'H' }), p = new El('p', { n: 'P' }), b = new El('a', { n: 'B' });
  var sec = new El('section', { 'data-rv-section': 'about' }, [h, p, b]);
  var o = { section: sec, kids: kidsOf, stop: function () { return false; }, mixed: function (x) { return !!x.text.trim(); } };
  check('2 a text beside others moves itself', K.moveUnit(p, o) === p);
  check('2 down: H P B -> H B P', K.moveBy(p, 1, kidsOf) === true && names(sec) === 'H B P');
  check('2 it is last now: down does nothing', K.moveOther(p, 1, kidsOf) === null && K.moveBy(p, 1, kidsOf) === false && names(sec) === 'H B P');
  check('2 up twice: P H B', K.moveBy(p, -1, kidsOf) && K.moveBy(p, -1, kidsOf) && names(sec) === 'P H B');
  check('2 it is first now: up does nothing', K.moveOther(p, -1, kidsOf) === null && K.moveBy(p, -1, kidsOf) === false && names(sec) === 'P H B');
  check('2 nothing left the section, nothing was copied', sec.children.length === 3 && p.parentElement === sec);

  // a heading alone in its wrapper moves with the wrapper
  var h2 = new El('h2', { n: 'H' }), wrap = new El('div', { n: 'WRAP' }, [h2]), para = new El('p', { n: 'P' });
  var sec2 = new El('section', { 'data-rv-section': 'x' }, [wrap, para]);
  var o2 = { section: sec2, kids: kidsOf, stop: function (x) { return x.attrs.col === '1'; }, mixed: function (x) { return !!x.text.trim(); } };
  check('2 a heading alone in its wrapper moves with the wrapper', K.moveUnit(h2, o2) === wrap);
  check('2 … never the section itself', K.moveUnit(new El('p'), { section: null, kids: kidsOf }) === null &&
    (function () { var only = new El('p'), s = new El('section', {}, [only]); return K.moveUnit(only, { section: s, kids: kidsOf }) === null; })());
  // … but a column of the layout does not move for the one heading it holds
  var h3 = new El('h2'), col = new El('div', { col: '1', n: 'COL1' }, [h3]), col2 = new El('div', { col: '1', n: 'COL2' }, [new El('p')]);
  var sec3 = new El('section', {}, [col, col2]);
  check('2 a column does not move for the one thing it holds', K.moveUnit(h3, { section: sec3, kids: kidsOf, stop: function (x) { return x.attrs.col === '1'; } }) === null);
  // a link inside a sentence
  var link = new El('a'), bold = new El('b'), sentence = new El('p', {}, ['Read ', link, bold]);
  var sec4 = new El('section', {}, [sentence, new El('p')]);
  check('2 a link inside a sentence does not move among its words', K.moveUnit(link, { section: sec4, kids: kidsOf, mixed: function (x) { return !!x.text.trim(); } }) === null);
  // a thing the layout does not show beside the others (absolute, hidden) is not one of the places
  var deco = new El('i', { n: 'DECO' }), t1 = new El('p', { n: 'A' }), t2 = new El('p', { n: 'B' }), sec5 = new El('section', {}, [t1, deco, t2]);
  var seen = function (box) { return box.children.filter(function (c) { return c !== deco; }); };
  check('2 what is not laid out beside the others is stepped over', K.moveBy(t1, 1, seen) && names(sec5) === 'DECO B A');
})();

/* ------------------------------------------------------------------ 3. the editor's own functions */
var FNS = ['onGlobalKey', 'inCanvas', 'saveFromKey', 'stepOut', 'leaveText', 'runPageKey', 'moveKids', 'moveUnitOf', 'movesSideways', 'toolGroup', 'moveButtons', 'moveElement',
  'cleanClone', 'sectionByKey', 'copySelection', 'pasteClip', 'keyTip'];
var missing = FNS.filter(function (f) { return !body(f); });
check('3 the functions can be read from editor-template-ui.js', missing.length === 0, missing);

function world() {
  var log = [];
  var page = new El('body'); page.isRoot = true;
  var navLink = new El('a', { 'data-editable': 'button', n: 'NAVLINK' }), navLink2 = new El('a', { 'data-editable': 'button' });
  var nav = new El('header', { 'data-rv-section': 'nav', 'data-rv-key': 'k-nav' }, [navLink, navLink2]);
  var h = new El('h2', { 'data-editable': 'text', n: 'H', id: 'title' }), p = new El('p', { 'data-editable': 'text', n: 'P' }), b = new El('a', { 'data-editable': 'button', n: 'B' });
  var about = new El('section', { 'data-rv-section': 'about', 'data-rv-key': 'k-about', 'data-sec-name': 'About', 'data-ai-generated': '1' }, [h, p, b]);
  var rec = new El('div', { 'data-rv-repeat-template': 'speakers', n: 'REC' }), recTitle = new El('h2', { 'data-editable': 'text', n: 'T' });
  var speakers = new El('section', { 'data-rv-section': 'speakers', 'data-rv-key': 'k-speakers', 'data-sec-name': 'Speakers' }, [recTitle, rec]);
  var footer = new El('footer', { 'data-rv-section': 'footer', 'data-rv-key': 'k-footer' }, [new El('p', { 'data-editable': 'text' })]);
  [nav, about, speakers, footer].forEach(function (s) { page.append(s); });
  var saveBtn = { hidden: false, disabled: false, click: function () { log.push('save-click'); } };
  var stop = new El('div');
  var steps = [html(page)];
  var ctx = {
    console: console, Array: Array, String: String, Math: Math,
    KEYS: K, ON_MAC: false, PLAIN_KEEP: '[data-rv-etnav], [data-rv-logo-unit], [data-rv-repeat-template]',
    remounting: false, aiWorking: false, aiState: 'ready', editingEl: null, selectedEl: null, activeSectionEl: null, groupSel: [], pageClip: null,
    document: { body: { classList: { contains: function (c) { return ctx.__aiMode && c === 'ed-mode-ai'; } } }, documentElement: {}, querySelector: function (s) { return s === '.scrim' && ctx.__dialog ? {} : null; },
      getElementById: function (id) { return id === 'btn-save' ? saveBtn : null; } },
    window: { getSelection: function () { return { isCollapsed: !ctx.__words, toString: function () { return ctx.__words ? 'words' : ''; } }; } },
    canvas: {
      win: { getSelection: function () { return { isCollapsed: true, toString: function () { return ''; } }; } }, doc: DOC,
      sections: function () { return page.children.filter(function (c) { return c.hasAttribute('data-rv-section'); }); },
      adoptElement: function (el) { log.push('adopt'); /* as editor-canvas.js renameDuplicateIds: an id the page already uses gets a fresh one */
        [el].concat(el.querySelectorAll('[id]')).forEach(function (n) { if (!n.attrs.id || page.querySelectorAll('#' + n.attrs.id).length < 2) return;
          var base = n.attrs.id, i = 2; while (page.querySelectorAll('#' + base + '-' + i).length) i++; n.attrs.id = base + '-' + i; }); return el; },
      retag: function () { log.push('retag'); },
      duplicateSection: function (sec, name) { var c = sec.cloneNode(true); c.attrs['data-sec-name'] = name; c.attrs['data-rv-key'] = 'k-new' + (nextUid++); sec.after(c); log.push('dup-section'); return c; },
      moveSection: function (sec, before) { if (before && (before.attrs['data-rv-section'] === 'nav')) return false; if (!before) return false; page.insertBefore(sec, before); log.push('move-section'); return true; },
      scrollToSection: function () {}
    },
    workSafety: { busyLine: function (s) { return s === 'ready' ? '' : 'ETB2B AI is working'; } },
    saveToStaging: function () { log.push('save-call'); return { then: function () {} }; },
    recordOf: function (el) { var r = el && el.closest ? el.closest('[data-rv-repeat-template]') : null; return r ? { el: r } : null; },
    pinnedSection: function (sec) { var k = sec.getAttribute('data-rv-section'); return k === 'nav' || k === 'footer'; },
    repeatItemOf: function () { return null; },
    isColumn: function (x) { return x.attrs.col === '1'; },
    visibleKids: function (box) { return box.children.filter(function (c) { return !c.hasAttribute('data-hidden'); }); },
    groupRoots: function () { return ctx.groupSel.slice(); },
    isLive: function (sec) { return !!(sec && sec.isConnected); },
    pageSections: function () { return ctx.canvas.sections(); },
    canvasStop: function () { return stop; },
    showToast: function (m) { log.push('toast:' + m); },
    busyToast: function () { log.push('busy'); },
    commitNow: function () { var now = html(page); if (now === steps[steps.length - 1]) return false; steps.push(now); log.push('commit'); return true; },
    clearAiGenerated: function (el) { var s = el.closest('[data-ai-generated]'); if (s) s.removeAttribute('data-ai-generated'); },
    buildToolbar: function () { log.push('toolbar'); }, positionToolbars: function () {}, drawFormPreviews: function () { log.push('forms'); },
    selectElement: function (el) { ctx.groupSel = []; ctx.selectedEl = el; ctx.activeSectionEl = el.closest('[data-rv-section]'); },
    setGroup: function (all) { ctx.groupSel = all; ctx.selectedEl = all[all.length - 1]; ctx.activeSectionEl = null; },
    selectSectionOnly: function (sec) { ctx.selectedEl = null; ctx.groupSel = []; ctx.activeSectionEl = sec; },
    deselect: function () { log.push('deselect'); ctx.editingEl = null; ctx.selectedEl = null; ctx.activeSectionEl = null; ctx.groupSel = []; },
    exitEdit: function (el) { log.push('exit-edit'); ctx.editingEl = null; },
    undo: function () { log.push('undo'); }, redo: function () { log.push('redo'); },
    /* an open "More" of a toolbar: Escape closes it first (ctx.__more) */
    closeMoreMenus: function () { if (!ctx.__more) return false; ctx.__more = false; log.push('close-more'); return true; },
    /* the selection's tools: the real one is checked by pattern below; here its three roads */
    runToolbarAction: function (action) {
      log.push('tool:' + action);
      var el = ctx.selectedEl;
      if (action === 'delete') { ctx.deselect(); el.remove(); ctx.commitNow(); log.push('undo-toast'); }
      else if (action === 'duplicate') { var c = el.cloneNode(true); el.after(c); ctx.canvas.adoptElement(c); ctx.commitNow(); ctx.selectElement(c); }
      else if (action === 'move-earlier' || action === 'move-later') ctx.moveElement(el, action === 'move-earlier' ? -1 : 1);
    },
    onGroupAction: function (action) { log.push('group:' + action); },
    confirmDeleteSection: function (sec) { log.push('ask-delete-section:' + sec.getAttribute('data-rv-section')); },
    duplicateSection: function (sec) { log.push('duplicate-section:' + sec.getAttribute('data-rv-section')); }
  };
  vm.createContext(ctx);
  vm.runInContext(FNS.map(body).join('\n'), ctx);
  function press(key, o, target) {
    var e = ev(key, o);
    e.target = target === undefined ? page : target;      // the page's own body: the key was pressed in the canvas
    e.preventDefault = function () { e.defaultPrevented = true; };
    ctx.onGlobalKey(e);
    return e;
  }
  return { ctx: ctx, log: log, page: page, nav: nav, navLink: navLink, about: about, h: h, p: p, b: b, speakers: speakers, rec: rec, recTitle: recTitle, footer: footer,
    steps: steps, press: press, saveBtn: saveBtn, stop: stop, select: function (el) { ctx.selectElement(el); } };
}
if (!missing.length) (function () {
  var w, e, before;

  /* Delete */
  w = world(); w.select(w.p); before = html(w.page);
  e = w.press('Delete');
  check('3 Delete: the Delete button\'s own road (its Undo toast with it)', w.log.indexOf('tool:delete') !== -1 && w.log.indexOf('undo-toast') !== -1 && e.defaultPrevented && names(w.about) === 'H B');
  check('3 … ONE undo step, and the step before is the page as it was', w.steps.length === 2 && w.steps[0] === before);
  w = world(); w.select(w.p); w.press('Backspace');
  check('3 Backspace does the same', names(w.about) === 'H B' && w.steps.length === 2);
  w = world(); w.ctx.selectSectionOnly(w.about); e = w.press('Delete');
  check('3 Delete on a section alone asks first, as its button does', w.log.join() === 'ask-delete-section:about' && w.steps.length === 1 && e.defaultPrevented);
  w = world(); w.ctx.setGroup([w.h, w.p]); w.press('Delete');
  check('3 Delete with several selected: the group\'s own Delete', w.log.join() === 'group:group-delete');
  w = world(); w.select(w.rec); e = w.press('Delete');
  check('3 one of the event\'s records is not deleted from the keyboard (it has no Delete button)', w.log.length === 0 && !e.defaultPrevented && w.steps.length === 1);

  /* the guards, through the real handler */
  function untouched(prep, key, o, target) {
    var x = world(); x.select(x.p); prep(x);
    var ee = x.press(key, o, target);
    return x.steps.length === 1 && names(x.about) === 'H P B' && !ee.defaultPrevented && x.log.filter(function (l) { return /^(tool|group|commit|ask)/.test(l); }).length === 0;
  }
  var KEYSETS = [['Delete'], ['Backspace'], ['d', CTRL], ['v', CMD], ['ArrowUp'], ['ArrowDown']];
  function allUntouched(prep, target) { return KEYSETS.every(function (k) { return untouched(function (x) { x.ctx.pageClip = { kind: 'element', nodes: [x.b.cloneNode(true)], from: x.b }; prep(x); }, k[0], k[1], target); }); }
  var TYPING_KEYS = [['Delete'], ['Backspace'], ['d', CTRL], ['v', CMD], ['ArrowUp', { altKey: false }], ['ArrowDown', { altKey: false }], ['ArrowLeft'], ['ArrowRight']];
  check('3 while a text is being typed in, no key is taken (Backspace deletes a letter, the arrows move the caret, Alt+Left/Right step a word)',
    TYPING_KEYS.every(function (k) { return untouched(function (x) { x.ctx.pageClip = { kind: 'element', nodes: [x.b.cloneNode(true)], from: x.b }; x.ctx.editingEl = x.p; }, k[0], k[1]); }));
  w = world(); w.select(w.p); w.ctx.editingEl = w.p; e = w.press('ArrowUp');
  check('3 … but Alt+Up moves the text being typed in one place earlier, as one step', names(w.about) === 'P H B' && e.defaultPrevented, names(w.about) + ' ' + w.log.join());
  check('3 in an input of the editor (the link pop-over, a side panel)', allUntouched(function () {}, new El('input')));
  check('3 in a textarea, a select, or any editable text', allUntouched(function () {}, new El('textarea')) && allUntouched(function () {}, new El('select')) &&
    allUntouched(function () {}, (function () { var d = new El('div'); d.isContentEditable = true; return d; })()));
  check('3 in a field of the page itself (an embedded form)', allUntouched(function () {}, (function () { var i = new El('input'); return i; })()));
  check('3 in ETB2B AI\'s box', allUntouched(function () {}, new El('div', { 'class': 'rvc' })));
  check('3 while a dialog is open', allUntouched(function (x) { x.ctx.__dialog = true; }));
  check('3 with Edit with AI on', allUntouched(function (x) { x.ctx.__aiMode = true; }));
  check('3 on a button of a side panel or a menu (not the page, not its tools)', allUntouched(function () {}, (function () { var bt = new El('button'); bt.isOutside = true; Object.defineProperty(bt, 'ownerDocument', { value: {} }); return bt; })()));
  (function () {
    var x = world(); x.select(x.p); x.ctx.aiWorking = true; x.ctx.pageClip = { kind: 'element', nodes: [x.b.cloneNode(true)], from: x.b };
    var took = KEYSETS.map(function (k) { return x.press(k[0], k[1]); });
    check('3 while ETB2B AI is applying a change: nothing changes, the editor says "one moment"', x.steps.length === 1 && names(x.about) === 'H P B' &&
      x.log.every(function (l) { return l === 'busy'; }) && x.log.length === KEYSETS.length && took.every(function (t) { return t.defaultPrevented; }));
  })();
  (function () {
    var x = world(); x.select(x.p);
    var tb = new El('button'), bar = new El('div', { id: 'tpl-sel-toolbar' }, [tb]);
    Object.defineProperty(tb, 'ownerDocument', { value: {} });
    x.press('Delete', null, tb);
    check('3 a key pressed with the focus on the selection\'s own tools works on the selection', names(x.about) === 'H B' && !!bar);
    x = world(); x.select(x.p); x.press('Delete', null, x.ctx.document.body);
    check('3 … and with the focus nowhere in particular (the editor\'s own body)', names(x.about) === 'H B');
  })();

  /* Duplicate */
  w = world(); w.select(w.h); before = html(w.page);
  e = w.press('d', CTRL);
  check('3 Ctrl+D: the Duplicate button\'s own road, the copy right after', w.log[0] === 'tool:duplicate' && e.defaultPrevented && names(w.about) === 'H H P B');
  check('3 … ONE undo step, the step before is the page as it was', w.steps.length === 2 && w.steps[0] === before);
  w = world(); w.select(w.h); e = w.press('d', CMD);
  check('3 Cmd+D too (never the browser\'s bookmark)', names(w.about) === 'H H P B' && e.defaultPrevented);
  w = world(); w.ctx.selectSectionOnly(w.about); w.press('d', CTRL);
  check('3 Ctrl+D on a section alone duplicates the section', w.log.join() === 'duplicate-section:about');
  w = world(); w.ctx.selectSectionOnly(w.nav); w.press('d', CTRL);
  check('3 … never the top bar or the footer (a second top bar): said, not done', w.log.length === 1 && /^toast:The top bar and the footer/.test(w.log[0]));
  w = world(); w.ctx.setGroup([w.h, w.p]); w.press('d', CMD);
  check('3 with several selected: the group\'s own Duplicate', w.log.join() === 'group:group-duplicate');

  /* Copy and paste */
  w = world(); w.select(w.h); w.h.classList.add('ed-selected');
  e = w.press('c', CTRL);
  check('3 Ctrl+C copies what is selected and says what to press next; the page is not changed', e.defaultPrevented && w.ctx.pageClip && w.ctx.pageClip.kind === 'element' && w.steps.length === 1 &&
    w.log.length === 1 && w.log[0] === 'toast:' + K.TEXT.copied(false));
  check('3 the copy carries no editor mark', w.ctx.pageClip.nodes[0].getAttribute('class') === null && w.h.classList.contains('ed-selected'));
  w.h.classList.remove('ed-selected'); delete w.h.attrs['class'];
  w.select(w.p); before = html(w.page); w.log.length = 0;
  e = w.press('v', CTRL);
  check('3 Ctrl+V pastes it after what is selected now: H P H B', e.defaultPrevented && names(w.about) === 'H P H B');
  check('3 … through the canvas, as Duplicate (adoptElement, retag)', w.log.indexOf('adopt') !== -1 && w.log.indexOf('retag') !== -1);
  var ids = w.page.querySelectorAll('[id]').map(function (n) { return n.attrs.id; });
  check('3 … with an id of its own: no id is on the page twice', ids.length === 2 && ids[0] !== ids[1], ids);
  check('3 … ONE undo step, the step before is the page as it was', w.steps.length === 2 && w.steps[0] === before);
  check('3 … the copy is selected, and its section is the person\'s own now (no "made by AI" mark)', w.ctx.selectedEl === w.about.children[2] && !w.about.hasAttribute('data-ai-generated'));
  w.press('v', CMD);
  check('3 pasting again adds another, after the last copy, each with its own id', names(w.about) === 'H P H H B' && w.steps.length === 3 &&
    (function () { var all = w.page.querySelectorAll('[id]').map(function (n) { return n.attrs.id; }); return all.length === 3 && all.filter(function (v, i) { return all.indexOf(v) === i; }).length === 3; })());
  w = world(); w.select(w.h); w.press('c', CMD); w.select(w.recTitle); w.press('v', CMD);
  check('3 pasted into another section, after the thing selected there', names(w.speakers) === 'T H REC' && names(w.about) === 'H P B' && w.steps.length === 2);
  w = world(); w.select(w.h); w.press('c', CTRL); w.ctx.deselect(); w.log.length = 0; w.press('v', CTRL);
  check('3 with nothing selected the copy goes after the original', names(w.about) === 'H H P B');
  w = world(); w.select(w.h); w.press('c', CTRL); w.ctx.deselect(); w.h.remove(); w.steps.push(html(w.page)); w.log.length = 0; w.press('v', CTRL);
  check('3 … and when the original is gone too, the editor asks where', names(w.about) === 'P B' && w.log.length === 1 && /^toast:Select the thing it should go after/.test(w.log[0]) && w.steps.length === 2);
  w = world(); w.select(w.h); w.press('c', CTRL); w.select(w.rec); w.log.length = 0; w.press('v', CTRL);
  check('3 nothing is pasted into the event\'s records', names(w.speakers) === 'T REC' && w.steps.length === 1 && /^toast:This comes from the event/.test(w.log[0]));
  w = world(); w.select(w.rec); e = w.press('c', CTRL);
  check('3 one of the event\'s records is not copied', w.ctx.pageClip === null && !e.defaultPrevented);
  w = world(); w.select(w.h); w.ctx.__words = true; e = w.press('c', CTRL);
  check('3 highlighted words: Ctrl+C is left to the browser', w.ctx.pageClip === null && !e.defaultPrevented);
  w = world(); w.select(w.h); e = w.press('v', CTRL);
  check('3 nothing copied yet: Ctrl+V is left to the browser', !e.defaultPrevented && w.steps.length === 1);
  w = world(); w.ctx.setGroup([w.h, w.b]); w.press('c', CTRL); w.select(w.p); w.press('v', CTRL);
  check('3 several copied are pasted together, in their order, as ONE step, and stay selected together', names(w.about) === 'H P H B B' && w.steps.length === 2 && w.ctx.groupSel.length === 2);
  /* a section */
  w = world(); w.ctx.selectSectionOnly(w.about); w.press('c', CTRL); before = html(w.page);
  check('3 Ctrl+C on a section alone copies the section', w.ctx.pageClip && w.ctx.pageClip.kind === 'section' && w.ctx.pageClip.key === 'k-about');
  w.press('v', CTRL);
  var order = function (x) { return x.page.children.map(function (s) { return s.attrs['data-rv-section']; }).join(' '); };
  check('3 Ctrl+V: a copy right after it, with its own key and name, ONE undo step', order(w) === 'nav about about speakers footer' && w.steps.length === 2 && w.steps[0] === before &&
    w.page.children[2].attrs['data-rv-key'] !== 'k-about' && w.page.children[2].attrs['data-sec-name'] === 'About copy' && w.ctx.activeSectionEl === w.page.children[2]);
  w = world(); w.ctx.selectSectionOnly(w.about); w.press('c', CTRL); w.ctx.selectSectionOnly(w.speakers); w.press('v', CTRL);
  check('3 … or after the section selected then', order(w) === 'nav about speakers about footer' && w.steps.length === 2);
  w = world(); w.ctx.selectSectionOnly(w.about); w.press('c', CTRL); w.ctx.selectSectionOnly(w.footer); w.press('v', CTRL);
  check('3 … never past the footer: it stays after the original', order(w) === 'nav about about speakers footer');
  w = world(); w.ctx.selectSectionOnly(w.nav); w.press('c', CTRL);
  check('3 the top bar and the footer are not copied', w.ctx.pageClip === null && /^toast:The top bar and the footer/.test(w.log[0]));
  w = world(); w.ctx.selectSectionOnly(w.about); w.press('c', CTRL); w.about.remove(); w.steps.push(html(w.page)); w.ctx.selectSectionOnly(w.speakers); w.log.length = 0; w.press('v', CTRL);
  check('3 a copied section that is gone is said, not guessed', w.steps.length === 2 && /^toast:The section you copied is not on this page/.test(w.log[0]));
  (function () {
    // after an Undo the page's nodes are new ones: the copied section is found again by its key
    var x = world(); x.ctx.selectSectionOnly(x.about); x.press('c', CTRL);
    var again = x.about.cloneNode(true); x.about.after(again); x.about.remove(); x.steps[0] = html(x.page);
    x.ctx.selectSectionOnly(again); x.press('v', CTRL);
    check('3 a copied section is found again after the page was drawn afresh (Undo)', order(x) === 'nav about about speakers footer');
  })();

  /* Move */
  w = world(); w.select(w.p); before = html(w.page);
  e = w.press('ArrowDown');
  check('3 Down: one place later, H B P', e.defaultPrevented && names(w.about) === 'H B P' && w.ctx.selectedEl === w.p);
  check('3 … ONE undo step, the step before is the page as it was', w.steps.length === 2 && w.steps[0] === before);
  check('3 … the tools are drawn again (their arrows switch off at the ends), the section is the person\'s own now', w.log.indexOf('toolbar') !== -1 && !w.about.hasAttribute('data-ai-generated'));
  e = w.press('ArrowDown');
  check('3 Down on the last: nothing moves, no step, and the page does not scroll away either', names(w.about) === 'H B P' && w.steps.length === 2 && e.defaultPrevented);
  w.press('ArrowUp'); w.press('ArrowLeft');
  check('3 Up, then Left: P H B, a step each', names(w.about) === 'P H B' && w.steps.length === 4);
  e = w.press('ArrowUp');
  check('3 Up on the first: nothing moves', names(w.about) === 'P H B' && w.steps.length === 4);
  w.press('ArrowRight');
  check('3 Right: one place later', names(w.about) === 'H P B' && w.steps.length === 5);
  w = world(); w.select(w.navLink); e = w.press('ArrowDown');
  check('3 nothing in the top bar or the footer moves; the arrow is left to the page', names(w.nav).indexOf('NAVLINK') === 0 && !e.defaultPrevented && w.steps.length === 1 && w.ctx.moveUnitOf(w.navLink) === null);
  w = world(); w.select(w.rec); e = w.press('ArrowUp');
  check('3 the event\'s records do not move (Content draws them)', names(w.speakers) === 'T REC' && !e.defaultPrevented && w.ctx.moveUnitOf(w.rec) === null);
  w = world(); w.select(w.recTitle); w.press('ArrowDown');
  check('3 … but a heading beside them is the page\'s own', names(w.speakers) === 'REC T');
  w = world(); w.ctx.selectSectionOnly(w.about); e = w.press('ArrowDown');
  check('3 a section alone does not move by the arrows', order(w) === 'nav about speakers footer' && !e.defaultPrevented);
  w = world();
  var tools = w.ctx.moveButtons(w.h, true), mid = w.ctx.moveButtons(w.p, false);
  check('3 the tools of a thing have Move up and Move down, with their keys', /data-action="move-earlier" title="Move up \(Alt\+↑\)" aria-label="Move up"/.test(tools) && /data-action="move-later" title="Move down \(Alt\+↓\)" aria-label="Move down"/.test(tools));
  check('3 … behind the one word "Move" (the arrows alone said nothing)', /^<span class="tpl-tb-pair" role="group" aria-label="Move"><span class="tpl-tb-word" aria-hidden="true">Move<\/span><button /.test(tools));
  check('3 … Move up is off on the first, Move down on the last, both on in between', /move-earlier"[^>]* disabled>/.test(tools) && !/move-later"[^>]* disabled>/.test(tools) &&
    !/disabled/.test(mid) && /move-later"[^>]* disabled>/.test(w.ctx.moveButtons(w.b, true)));
  check('3 … none on what cannot move (a record, the top bar)', w.ctx.moveButtons(w.rec, true) === '' && w.ctx.moveButtons(w.navLink, true) === '');
  check('3 … a form block keeps its own two arrows, not four', w.ctx.moveButtons(new El('div', { 'data-rv-form-embed': 'f1' }), true) === '');
  w.ctx.getRow = true;
  (function () {
    var x = world();
    [x.h, x.p, x.b].forEach(function (n, i) { n.getBoundingClientRect = function () { return { top: 10, left: i * 120, width: 100, height: 30 }; }; });
    var side = x.ctx.moveButtons(x.p, true);
    check('3 things standing in a row say Move left and Move right', /title="Move left \(Alt\+←\)"/.test(side) && /title="Move right \(Alt\+→\)"/.test(side));
  })();
  w = world(); w.select(w.p); w.ctx.moveElement(w.p, 1);
  check('3 the button and the key are one function (moveElement)', names(w.about) === 'H B P' && w.steps.length === 2);

  /* Escape */
  w = world(); w.select(w.p); w.ctx.editingEl = w.p; w.press('Escape');
  check('3 Escape while typing stops the typing; the text stays selected', w.log[0] === 'exit-edit' && w.log.indexOf('deselect') === -1 && w.ctx.selectedEl === w.p);
  /* one simple toolbar per click (12 Dec 2026): Escape steps out — the text, then its section, then nothing */
  w.press('Escape');
  check('3 Escape again steps out to the text\'s section: the section alone is selected', w.log.indexOf('deselect') === -1 && w.ctx.selectedEl === null && w.ctx.activeSectionEl === w.about);
  w.press('Escape');
  check('3 Escape a third time lets go of the selection', w.log.indexOf('deselect') !== -1 && w.ctx.selectedEl === null && w.ctx.activeSectionEl === null);
  w = world(); w.select(w.p); w.ctx.__more = true; w.press('Escape');
  check('3 Escape with a toolbar\'s More open closes that only', w.log.join() === 'close-more' && w.ctx.selectedEl === w.p);
  w = world(); w.ctx.setGroup([w.h, w.p]); w.press('Escape');
  check('3 Escape with several things selected lets go at once (they have no one section)', w.log.indexOf('deselect') !== -1);
  w = world(); w.select(w.p); w.ctx.remounting = true;
  check('3 no step out while the canvas is being put back', w.ctx.stepOut() === false && w.ctx.selectedEl === w.p);
  w = world(); w.select(w.p); w.ctx.editingEl = w.p; w.press('Escape', null, new El('div', { 'class': 'rvc' }));
  check('3 Escape in ETB2B AI\'s box is the box\'s, as before', w.log.length === 0 && w.ctx.selectedEl === w.p);
  w = world(); w.select(w.p); w.ctx.editingEl = w.p; w.press('Escape'); w.press('Delete');
  check('3 click a text, Escape, Delete: the text is deleted (two keys, no mouse)', names(w.about) === 'H B');

  /* Save */
  w = world(); w.select(w.p); w.ctx.editingEl = w.p;
  e = w.press('s', CTRL);
  check('3 Ctrl+S with the caret in a text of the page: Save, and never the browser\'s own dialog', w.log.join() === 'save-click' && e.defaultPrevented);
  w = world(); e = w.press('s', CMD);
  check('3 Cmd+S with a selection (or nothing) in the page', w.log.join() === 'save-click' && e.defaultPrevented);
  w = world(); e = w.press('s', CTRL, w.ctx.document.body);
  check('3 pressed outside the page it is left to the editor\'s own listener (not saved twice)', w.log.length === 0 && !e.defaultPrevented);
  w = world(); w.saveBtn.disabled = true; e = w.press('s', CTRL);
  check('3 nothing to save: nothing happens, and still no browser dialog', w.log.length === 0 && e.defaultPrevented);
  w = world(); w.saveBtn.disabled = true; w.ctx.aiState = 'working'; w.press('s', CTRL);
  check('3 while ETB2B AI is busy Save says why (as the editor\'s own shortcut does)', w.log.join() === 'save-call');
  w = world(); w.saveBtn.hidden = true; w.press('s', CTRL);
  check('3 no Save button (a viewer): no save', w.log.length === 0);

  /* Undo and Redo as before */
  w = world(); w.select(w.p); e = w.press('z', CTRL);
  check('3 Ctrl+Z still undoes', w.log.join() === 'undo' && e.defaultPrevented);
  w = world(); w.press('z', { metaKey: true, shiftKey: true }); w.press('y', CTRL);
  check('3 Shift+Cmd+Z and Ctrl+Y still redo', w.log.join() === 'redo,redo');
  w = world(); w.select(w.p); w.ctx.editingEl = w.p; e = w.press('z', CTRL);
  check('3 … and while typing Ctrl+Z is the text\'s own, as before', w.log.length === 0 && !e.defaultPrevented);
})();

/* ------------------------------------------------------------------ 4. source patterns */
var tool = body('runToolbarAction');
check('4 the selection\'s tools run from a button or a key (runToolbarAction)', /runToolbarAction\(btn\.getAttribute\('data-action'\), btn\);/.test(body('onToolbarClick')) && !!tool);
check('4 … Delete is deleteElement (its "… deleted. Undo" toast), for both', /action === 'delete'\) \{\s*deleteElement\(selectedEl\);/.test(tool) && /offerUndo\(what \+ ' deleted\.'\);/.test(body('deleteElement')));
check('4 … the two move buttons are moveElement', /action === 'move-earlier' \|\| action === 'move-later'\) \{\s*moveElement\(selectedEl, action === 'move-earlier' \? -1 : 1\);/.test(tool));
check('4 … and they wait while ETB2B AI is applying a change', /if \(aiWorking\) \{ busyToast\(\); return; \}/.test(tool));
check('4 the buttons sit in the element\'s tools, before Duplicate and Delete', /var move = moveButtons\(el\);\n    if \(move\) main\.push\(move\);\n[^\n]*\n    var copy = '<button data-action="duplicate"[^\n]*\n    if \(main\.length <= 3\) main\.push\(copy\); else more\.push\(copy\);\n    main\.push\('<button class="danger" data-action="delete"/.test(body('buildToolbar')));
check('4 the tooltips name the key: Delete (Del), Duplicate (Ctrl+D or ⌘D)', /title="Duplicate' \+ keyTip\('duplicate'\) \+ '"/.test(SRC) && /title="Delete' \+ keyTip\('delete'\) \+ '\. '/.test(SRC) &&
  /title="Delete section' \+ keyTip\('delete'\) \+ '"/.test(SRC) && /title="Duplicate all ' \+ n \+ keyTip\('duplicate'\)/.test(SRC) && /title="Delete all ' \+ n \+ keyTip\('delete'\)/.test(SRC) &&
  K.keyName('delete', true) === 'Del' && K.keyName('duplicate', true) === '⌘D' && K.keyName('duplicate', false) === 'Ctrl+D');
check('4 the keys are heard in the page (a frame) and in the editor around it', /canvas\.win\.addEventListener\('keydown', onGlobalKey\);/.test(SRC) && /document\.addEventListener\('keydown', onGlobalKey\);/.test(SRC));
check('4 a pasted element goes through the canvas, which gives every id the page already uses a fresh one', /canvas\.adoptElement\(c\);\n      canvas\.retag\(c\);/.test(body('pasteClip')) &&
  /function adoptElement\(el\) \{\n      renameDuplicateIds\(el, el\.closest\('\[data-rv-section\]'\) \|\| el\);/.test(CANVAS) && /if \(n\.id && doc\.querySelectorAll\('#' \+ CSS\.escape\(n\.id\)\)\.length > 1\)/.test(CANVAS));
check('4 a pasted section is the canvas\'s own duplicate (own key, ids renamed)', /canvas\.duplicateSection\(src,/.test(body('pasteClip')) && /copy\.removeAttribute\('data-rv-key'\);\n        placeAfter\(\[copy\], sec\);\n        return adopt\(copy\);/.test(CANVAS));
check('4 each of move, paste is recorded once (commitNow)', (body('moveElement').match(/commitNow\(\)/g) || []).length === 1 && (body('pasteClip').match(/commitNow\(\)/g) || []).length === 2 &&
  !/commitNow/.test(body('copySelection')));
check('4 the page loads editor-keys.js before the editor', PAGE.indexOf('<script src="editor-keys.js"></script>') !== -1 && PAGE.indexOf('<script src="editor-keys.js"></script>') < PAGE.indexOf('<script src="editor-template-ui.js"></script>'));
check('4 … and an old copy of the page without it still edits (no keys, no move buttons)', /var KEYS = window\.RevampEditorKeys \|\| null;/.test(SRC) && /if \(!canvas \|\| remounting \|\| !KEYS\) return false;/.test(body('runPageKey')) &&
  /if \(!KEYS \|\| !el/.test(body('moveUnitOf')) && /return KEYS \? /.test(body('keyTip')));
check('4 a server may send it', require('./access').isServableFile('editor-keys.js') === true);
check('4 the editor\'s own Ctrl/Cmd+S (outside the page) is as it was', /if \(\(e\.metaKey \|\| e\.ctrlKey\) && !e\.shiftKey && !e\.altKey && String\(e\.key\)\.toLowerCase\(\) === 's'\)\{/.test(PAGE));

/* Help */
var table = K.shortcutsHtml(true), tableWin = K.shortcutsHtml(false);
check('4 Help lists the shortcuts, Mac and Windows, in plain words', /<h3 class="ed-keys-title">Keyboard shortcuts<\/h3>/.test(table) && />Mac<\/th>/.test(table) && />Windows<\/th>/.test(table) &&
  K.SHORTCUTS.every(function (s) { return s.what && s.mac && s.win && table.indexOf('>' + s.what + '<') !== -1; }));
check('4 … every key this editor takes is in the list', ['Save', 'Undo', 'Redo', 'Delete what is selected', 'Duplicate it', 'Copy it, then paste it after what is selected', 'Move it up or down', 'Stop typing, then step out to the section, then let go of the selection']
  .every(function (wd) { return K.SHORTCUTS.some(function (s) { return s.what === wd; }); }) && /⌘ S/.test(table) && /Ctrl \+ S/.test(table) && /⌘ D/.test(table) && /Ctrl \+ D/.test(table));
check('4 … this computer\'s keys are the bold ones', /<th scope="col" class="is-mine">Mac<\/th>/.test(table) && /<th scope="col" class="is-mine">Windows<\/th>/.test(tableWin));
check('4 … it says why a key may type instead', /While you are typing in a text, the keys type: press Esc first\./.test(table));
check('4 … no jargon, no bare "ET", no "Revamp"', !/Revamp|\bET\b|contenteditable|element\b/i.test(table.replace(/<[^>]+>/g, ' ')));
check('4 Help shows it under the steps; the first-time welcome and a phone do not', /if \(!st\.first && !st\.phone && K && isFn\(K\.shortcutsHtml\)\) html \+= K\.shortcutsHtml\(!!st\.mac\);/.test(START));
check('4 … styled in the dialog', /\.ed-keys-table\{/.test(PAGE) && /\.ed-keys-table \.is-mine\{/.test(PAGE));
check('4 no new button: Help is the one there was', (PAGE.match(/id="btn-editor-help"/g) || []).length === 1 && !/id="btn-shortcuts"|data-action="shortcuts"/.test(PAGE + SRC));

if (failed) { process.stderr.write(failed + ' failed, ' + passed + ' passed\n'); process.exit(1); }
console.log('editor-keys: ' + passed + ' checks passed');
