/* node functions/lib/editor-columns.test.js — exits 1 on the first failure it lists. No network.

   Two tools of the site editor (the owner, 19 Dec 2026), on stand-in elements:
   A "Columns 1 2 3 4": how many of a row's cards stand side by side on a computer — one class on the row, rv-cols-N,
     which the live page's stylesheet and the editor's both know; a phone keeps the design's own layout;
   B "To column ← →": a thing in one column of a row moves to the column beside it, placed at its end; the column it
     left closes up; nothing moves into a record, a picture or ETB2B's own parts. */
'use strict';
var fs = require('fs'), path = require('path');
var ROOT = path.join(__dirname, '..', '..');
var failures = [], checks = 0;
function ok(cond, label, detail) { checks++; if (!cond) failures.push(label + (detail !== undefined ? '\n      ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 600) : '')); }
function read(p) { return fs.readFileSync(path.join(ROOT, p), 'utf8'); }
var UI = read('editor-template-ui.js');
function piece(src, from, to) { var a = src.indexOf(from), b = src.indexOf(to, a + from.length); if (a === -1 || b === -1) throw new Error('not found: ' + from); return src.slice(a, b + to.length); }

/* ---- a small page of stand-in elements: a tree, a display and a box each ---- */
function E(tag, o, kids) {
  o = o || {};
  var e = { tagName: tag.toUpperCase(), attrs: o.attrs || {}, cls: (o.cls || '').split(' ').filter(Boolean), css: o.css || { display: 'block' },
    box: o.box || { top: 0, left: 0, width: 300, height: 100 }, children: [], parentElement: null, isConnected: true, mark: o.mark || '', text: o.text || '' };
  e.classList = { contains: function (c) { return e.cls.indexOf(c) !== -1; }, add: function (c) { if (e.cls.indexOf(c) === -1) e.cls.push(c); },
    remove: function (c) { e.cls = e.cls.filter(function (x) { return x !== c; }); } };
  e.getAttribute = function (k) { return k === 'class' ? e.cls.join(' ') : k in e.attrs ? e.attrs[k] : null; };
  e.hasAttribute = function (k) { return k in e.attrs; };
  e.getBoundingClientRect = function () { return e.box; };
  e.contains = function (x) { for (var n = x; n; n = n.parentElement) if (n === e) return true; return false; };
  /* closest: a section by its attribute, or the stand-in's own mark ("keep", "bound") found in the selector lists */
  e.closest = function (sel) {
    for (var n = e; n; n = n.parentElement) {
      if (sel === '[data-rv-section]') { if (n.hasAttribute('data-rv-section')) return n; continue; }
      if (n.mark === 'keep' && sel.indexOf('[data-rv-logo-unit]') !== -1) return n;
      if (n.mark === 'bound' && sel.indexOf('[data-rv-bind]') !== -1) return n;
    }
    return null;
  };
  e.querySelector = function () { return null; };
  e.appendChild = function (k) { if (k.parentElement) k.parentElement.children.splice(k.parentElement.children.indexOf(k), 1); k.parentElement = e; e.children.push(k); return k; };
  e.remove = function () { if (e.parentElement) e.parentElement.children.splice(e.parentElement.children.indexOf(e), 1); e.parentElement = null; e.isConnected = false; };
  e.scrollIntoView = function () {};
  Object.defineProperty(e, 'childNodes', { get: function () { return (e.text ? [{ nodeType: 3, nodeValue: e.text }] : []).concat(e.children.map(function (c) { c.nodeType = 1; return c; })); } });
  (kids || []).forEach(function (k) { e.appendChild(k); });
  return e;
}
function env(over) {
  var log = { commits: 0, built: 0, closed: [] };
  var base = {
    canvas: { win: { getComputedStyle: function (x) { return x.css; } } },
    PLAIN_KEEP: '[data-rv-etnav], [data-rv-logo-unit]', HIDE_KEEP: '[data-rv-repeat], [data-rv-bind]',
    groupSel: [], editingEl: null, selectedEl: null,
    visibleKids: function (box) { return box.children.filter(function (c) { return c.css.display !== 'none'; }); },
    moveKids: function (box) { return box.children.filter(function (c) { return c.css.display !== 'none'; }); },
    pinnedSection: function (sec) { return sec.getAttribute('data-rv-section') === 'nav'; },
    repeatItemOf: function (x) { for (var n = x; n; n = n.parentElement) if (n.item) return n; return null; },
    recordOf: function (x) { return x.record || null; },
    basicsFactOf: function () { return null; },
    isColumn: function (x) { return !!x.column; },
    showsSelf: function (x) { return !!x.card; },
    toolGroup: function (word, label, buttons) { return '<span role="group" aria-label="' + label + '">' + word + buttons + '</span>'; },
    exitEdit: function () {}, clearAiGenerated: function () {}, commitNow: function () { log.commits++; }, buildToolbar: function () { log.built++; },
    positionToolbars: function () {}, closeUpAfter: function (from, sec, wasColumn) { log.closed.push([from, wasColumn]); }
  };
  Object.keys(over || {}).forEach(function (k) { base[k] = over[k]; });
  var names = Object.keys(base);
  var src = piece(UI, '  var COLS_MAX = 4, COLS_CLASS', '\n  /* ---------- copy and paste');
  var api = new Function(names.join(','), src.replace(/\n  \/\* ---------- copy and paste$/, '') +
    '\nreturn { isCardRow: isCardRow, rowOf: columnsRowOf, now: columnsNow, buttons: columnsButtons, set: setColumns,' +
    ' columnOf: columnOf, beside: columnBeside, end: columnEnd, moveButtons: columnMoveButtons, move: moveToColumn };').apply(null, names.map(function (k) { return base[k]; }));
  api.log = log;
  return api;
}
function card(left, top, extra) { var c = E('div', { box: { top: top || 0, left: left, width: 280, height: 200 } }, extra); c.column = true; return c; }
function page() {
  var cards = [card(0), card(300), card(600), card(0, 220)];
  var grid = E('div', { css: { display: 'grid' }, cls: 'cards', box: { top: 0, left: 0, width: 900, height: 420 } }, cards);
  var sec = E('section', { attrs: { 'data-rv-section': 'why' }, box: { top: 0, left: 0, width: 1000, height: 500 } }, [grid]);
  return { sec: sec, grid: grid, cards: cards };
}

/* ======================= A. Columns 1 2 3 4 ======================= */
(function () {
  var P = page(), C = env();
  ok(C.rowOf(P.grid) === P.grid, 'A a grid of cards is a row of cards');
  ok(C.rowOf(P.cards[1]) === P.grid, 'A a card selected: its row');
  var heading = E('h3', { attrs: { 'data-editable': 'text' } }); P.cards[0].appendChild(heading);
  ok(C.rowOf(heading) === null, 'A a text inside a plain card is not offered Columns (select the card)');
  P.cards[0].item = true;
  ok(C.rowOf(heading) === P.grid, 'A a text inside a list item: the row of that list');
  ok(C.now(P.grid) === 3, 'A three stand in its first line now', C.now(P.grid));
  /* a card that lifts under the pointer (drawn 4px higher, its place in the layout unchanged) is still in its line */
  (function () {
    var H = page();
    H.cards.forEach(function (c) { c.offsetTop = c.box.top; });
    H.cards[1].box = { top: -4, left: 300, width: 280, height: 200 };
    ok(C.now(H.grid) === 3, 'A a card lifted under the pointer is still counted in its line', C.now(H.grid));
    H.cards[0].box = { top: -6, left: 0, width: 280, height: 200 }; H.cards[1].box = { top: 0, left: 300, width: 280, height: 200 };
    ok(C.now(H.grid) === 3, 'A the first card lifted: the line is still three', C.now(H.grid));
  })();
  var html = C.buttons(P.grid);
  ok((html.match(/data-action="columns-\d"/g) || []).join() === 'data-action="columns-1",data-action="columns-2",data-action="columns-3",data-action="columns-4"', 'A the choices are 1 2 3 4', html);
  ok(/data-action="columns-3" aria-pressed="true"/.test(html) && (html.match(/aria-pressed="true"/g) || []).length === 1, 'A the one that is so now is marked');
  ok(/aria-label="How many in a row">Columns/.test(html) && /a phone keeps its own layout/.test(html), 'A it says what it is, and that a phone keeps its layout');
  ok(C.set(P.cards[1], '2') === true && P.grid.cls.join(' ') === 'cards rv-cols-2', 'A choosing 2 puts one class on the row', P.grid.cls);
  ok(C.set(P.grid, 4) === true && P.grid.cls.join(' ') === 'cards rv-cols-4', 'A choosing again replaces it', P.grid.cls);
  ok(C.log.commits === 2, 'A each choice is one recorded step (Undo)', C.log.commits);
  ok(C.set(P.grid, 7) === false && C.set(P.grid, 0) === false && P.grid.cls.join(' ') === 'cards rv-cols-4', 'A nothing outside 1 to 4');
  P.grid.css = { display: 'block' };
  ok(C.rowOf(P.grid) === P.grid, 'A a row set once stays a row, whatever it was before');
})();
(function () {
  var C = env();
  var sec = E('section', { attrs: { 'data-rv-section': 'hero' }, box: { top: 0, left: 0, width: 1000, height: 500 } });
  var buttons = E('div', { css: { display: 'flex', flexDirection: 'row' }, box: { top: 0, left: 0, width: 600, height: 50 } },
    [E('a', { attrs: { 'data-editable': 'button' } }), E('a', { attrs: { 'data-editable': 'button' } })]);
  sec.appendChild(buttons);
  ok(C.rowOf(buttons) === null && C.buttons(buttons) === '', 'A a line of buttons is not a row of cards');
  var stack = E('div', { css: { display: 'flex', flexDirection: 'column' }, box: { top: 0, left: 0, width: 900, height: 400 } }, [card(0), card(0, 220)]);
  sec.appendChild(stack);
  ok(C.rowOf(stack) === null, 'A things under one another are not a row');
  var narrow = E('div', { css: { display: 'grid' }, box: { top: 0, left: 0, width: 300, height: 100 } }, [card(0), card(150)]);
  sec.appendChild(narrow);
  ok(C.rowOf(narrow) === null, 'A a small pair inside a column is left alone');
  var kept = E('div', { css: { display: 'grid' }, mark: 'keep', box: { top: 0, left: 0, width: 900, height: 100 } }, [card(0), card(300)]);
  sec.appendChild(kept);
  ok(C.rowOf(kept) === null, 'A the logo unit and ETB2B’s own parts are left alone');
  var nav = E('section', { attrs: { 'data-rv-section': 'nav' }, box: { top: 0, left: 0, width: 1000, height: 60 } });
  var links = E('div', { css: { display: 'grid' }, box: { top: 0, left: 0, width: 900, height: 60 } }, [card(0), card(300)]); nav.appendChild(links);
  ok(C.rowOf(links) === null, 'A nothing in the top bar');
  ok(env({ groupSel: [1, 2] }).rowOf(page().grid) === null, 'A not while several things are selected');
})();
/* the rules the class stands for, on the site and in the editor */
['templates/_shared/rv-live.css', 'editor-canvas.css'].forEach(function (f) {
  var css = read(f), at = css.indexOf('@media (min-width: 768px) {\n  .rv-cols-1'), rules = at === -1 ? '' : css.slice(at, css.indexOf('\n}', at));
  ok(at !== -1, 'A ' + f + ': the rules hold from 768px up only (a phone keeps the design’s layout)');
  [1, 2, 3, 4].forEach(function (n) {
    ok(rules.indexOf('.rv-cols-' + n + ' { grid-template-columns: ' + (n === 1 ? 'minmax(0, 1fr)' : 'repeat(' + n + ', minmax(0, 1fr))') + ' !important; }') !== -1, 'A ' + f + ': rv-cols-' + n);
  });
  ok(/\.rv-cols-1, \.rv-cols-2, \.rv-cols-3, \.rv-cols-4 \{ display: grid !important; \}/.test(rules), 'A ' + f + ': a line of boxes becomes a grid');
  ok(/grid-column: auto !important; width: auto !important; max-width: 100% !important; min-width: 0 !important;/.test(rules), 'A ' + f + ': each card takes its track');
});
ok(/var cols = columnsButtons\(el\);\s*if \(cols\) \(type \|\| main\.length > 2 \? more : main\)\.push\(cols\);/.test(UI), 'A Columns is in the tools of a row or card, under More where the row is full');
ok(/action\.indexOf\('columns-'\) === 0\) \{\s*setColumns\(selectedEl, action\.slice\(8\)\);/.test(UI), 'A the click sets it');
ok(/\.tpl-tb-pair button\[aria-pressed="true"\]/.test(read('custom_editor.html')), 'A the choice that is so now is drawn as chosen');
(function () {
  var S = require('./sanitize.js');
  var out = S.sanitizeHtml('<section data-rv-section="why"><div class="cards rv-cols-2"><div>One</div><div>Two</div></div></section>', { profile: 'generated' }).html;
  ok(/class="cards rv-cols-2"/.test(out), 'A the save keeps the class', out);
})();

/* ======================= B. To column ← → ======================= */
function columns() {
  var title = E('h2', { attrs: { 'data-editable': 'text' } }), words = E('p', { attrs: { 'data-editable': 'text' } });
  var left = card(0, 0, [title, words]);
  var inner = E('div', {}, [E('p', { attrs: { 'data-editable': 'text' } })]);
  var right = card(500, 0, [inner]);
  var row = E('div', { css: { display: 'grid' }, box: { top: 0, left: 0, width: 1000, height: 300 } }, [left, right]);
  var sec = E('section', { attrs: { 'data-rv-section': 'about' }, box: { top: 0, left: 0, width: 1000, height: 400 } }, [row]);
  return { sec: sec, row: row, left: left, right: right, inner: inner, title: title, words: words };
}
(function () {
  var P = columns(), C = env();
  ok(C.columnOf(P.title) === P.left, 'B a heading’s column is the box of the row it stands in');
  ok(C.beside(P.title, 1) === P.right && C.beside(P.title, -1) === null, 'B the left column has a neighbour on the right only');
  var html = C.moveButtons(P.title);
  ok(/data-action="column-left"[^>]* disabled>/.test(html) && /data-action="column-right"[^>]*aria-label="Move to the column on the right">/.test(html) && !/data-action="column-right"[^>]* disabled/.test(html),
    'B "To column": the arrow with no column beside it is off', html);
  ok(C.end(P.right) === P.inner, 'B it lands inside the column’s one plain wrapper');
  ok(C.move(P.title, 1) === true, 'B the move is made');
  ok(P.inner.children[P.inner.children.length - 1] === P.title && P.left.children.indexOf(P.title) === -1, 'B … to the END of the column beside', P.inner.children.length);
  ok(C.log.commits === 1 && C.log.closed.length === 1 && C.log.closed[0][0] === P.left && C.log.closed[0][1] === false, 'B one recorded step, and the column it left closes up if empty');
  ok(C.move(P.title, -1) === true && P.left.children[P.left.children.length - 1] === P.title, 'B and back, to the end of the left column');
  ok(C.move(P.title, -1) === false && C.log.commits === 2, 'B no column further left: nothing happens, nothing recorded');
})();
(function () {
  var P = columns(), C = env();
  P.right.card = true;
  var cardInner = P.inner; cardInner.card = true;
  ok(C.end(P.right) === P.right, 'B never inside a card that fills the column: after it');
  P.right.record = { kind: 'speakers' };
  ok(C.beside(P.title, 1) === null, 'B nothing moves into a record');
  P.right.record = null; P.right.tagName = 'IMG';
  ok(C.beside(P.title, 1) === null, 'B nothing moves into a picture');
  P.right.tagName = 'DIV'; P.right.mark = 'bound';
  ok(C.beside(P.title, 1) === null, 'B nothing moves into what the event’s details fill in');
  P.right.mark = '';
  P.title.mark = 'keep';
  ok(C.columnOf(P.title) === null && C.moveButtons(P.title) === '', 'B the logo unit does not move');
  P.title.mark = '';
  P.title.record = { kind: 'speakers' };
  ok(C.columnOf(P.title) === null, 'B a record does not move');
  P.title.record = null;
  P.left.text = 'words beside it';
  ok(C.columnOf(P.title) === null, 'B a link inside a sentence stays in its sentence');
  P.left.text = '';
  P.left.column = false; P.right.column = false;
  ok(C.columnOf(P.title) === null, 'B a thing that is in no column is not offered it');
  ok(env({ groupSel: [1, 2] }).columnOf(columns().title) === null, 'B not while several things are selected');
  var nav = columns(); nav.sec.attrs['data-rv-section'] = 'nav';
  ok(C.columnOf(nav.title) === null, 'B nothing in the top bar moves');
})();
ok(/var toColumn = columnMoveButtons\(el\);\s*if \(toColumn\) more\.push\(toColumn\);/.test(UI), 'B "To column" is under More');
ok(/action === 'column-left' \|\| action === 'column-right'\) \{\s*moveToColumn\(selectedEl, action === 'column-left' \? -1 : 1\);/.test(UI), 'B the click moves it');
var mv = piece(UI, '  function moveToColumn(el, dir) {', '\n  }\n');
ok(/columnEnd\(to\)\.appendChild\(el\);\s*closeUpAfter\(from, sec, false\);\s*clearAiGenerated\(el\);\s*commitNow\(\);/.test(mv), 'B moved, closed up, recorded — in that order');

if (failures.length) { console.log('FAILED ' + failures.length + ' of ' + checks + '\n  - ' + failures.join('\n  - ')); process.exit(1); }
console.log('editor-columns: ' + checks + ' checks passed');
