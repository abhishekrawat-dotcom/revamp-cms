// node functions/lib/editor-user-tests.test.js — what the user tests of 5 Dec 2026 found in the site editor.
//   1 a theme pick is an unsaved change like any other: Undo and Redo carry the theme's name and its light-or-dark mark
//     (editor-canvas.js snapshot / restore), and the theme the site is kept in is written with Save, never at the pick
//   2 a size given to one text ("Aa") is that size at a desk and smaller on a phone, for sizes set from now on and for
//     those saved before (templates/_shared/rv-type.js phoneSafeSize, et-runtime.js, the editor as it opens a site)
//   3 a long unbroken word wraps inside its box (et-platform.css); a live heading is still set smaller first
//   4 the banner's date and place are the event's, from Basics: a click says where they are changed and does not
//     start typing; one rewritten by hand before (data-rv-unbound) stays free text
//   5 "Add element" never puts the new element into a grid's cells or a row of items alike
//   6 spellcheck="false" and the writing helpers' marks are not saved or published with the page
//   7 the first-change note is short and stays the usual time; messages move clear of an open dialog's buttons
//   8 one tool of the row is marked as open: the one whose panel is shown
//   9 words: "As designed", a fact to check as a whole sentence, "the page was not found", and never ETB2B's own
//     header and footer links as the person's to fix
// No network, no AI, no browser.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

var ROOT = path.join(__dirname, '..', '..');
function read(f) { return fs.readFileSync(path.join(ROOT, f), 'utf8'); }
var SRC = read('editor-template-ui.js');
var PAGE = read('custom_editor.html');
var CANVAS = read('editor-canvas.js');
var RUNTIME = read('templates/_shared/et-runtime.js');
var SWITCHER = read('templates/_shared/rv-theme-switcher.js');
var PLATFORM_CSS = read('templates/_shared/et-platform.css');
var API = read('functions/lib/api.js');
var passed = 0, failed = 0;
function show(v) { try { return JSON.stringify(v); } catch (e) { return String(v); } }
function check(name, ok, detail) {
  if (ok) { passed++; return; }
  failed++;
  console.error('FAIL ' + name + (detail !== undefined ? ' — ' + show(detail) : ''));
}
function body(name, src) {
  src = src || SRC;
  var i = src.indexOf('function ' + name + '(');
  if (i === -1) return '';
  var open = src.indexOf('{', i), depth = 0;
  for (var j = open; j < src.length; j++) {
    if (src[j] === '{') depth++;
    else if (src[j] === '}' && --depth === 0) return src.slice(i, j + 1);
  }
  return '';
}
function noComments(s) { return s.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, ''); }
var SCRIPTS = PAGE.match(/<script>([\s\S]*?)<\/script>/g) || [];
var INLINE = SCRIPTS.length ? SCRIPTS[SCRIPTS.length - 1].replace(/^<script>|<\/script>$/g, '') : '';
var STYLE = (PAGE.match(/<style>([\s\S]*?)<\/style>/) || [])[1] || '';

/* a stand-in element: attributes, classes, a parent, children and an inline style, as much as these checks use */
function el(tag, attrs, kids) {
  var a = Object.assign({}, attrs || {}), style = {};
  var e = {
    nodeType: 1, tagName: String(tag).toUpperCase(), parentElement: null, parentNode: null, children: kids || [],
    hasAttribute: function (n) { return Object.prototype.hasOwnProperty.call(a, n); },
    getAttribute: function (n) { return Object.prototype.hasOwnProperty.call(a, n) ? a[n] : null; },
    setAttribute: function (n, v) { a[n] = String(v); },
    removeAttribute: function (n) { delete a[n]; },
    attrs: a,
    closest: function (sel) {
      for (var n = e; n; n = n.parentElement) if (n.matches(sel)) return n;
      return null;
    },
    /* "[attr]" and "[attr], [attr]" only */
    matches: function (sel) {
      return sel.split(',').some(function (one) { var m = /^\s*\[([\w-]+)\]\s*$/.exec(one); return !!m && e.hasAttribute(m[1]); });
    },
    style: {
      getPropertyValue: function (p) { return style[p] ? style[p].value : ''; },
      getPropertyPriority: function (p) { return style[p] ? style[p].priority : ''; },
      setProperty: function (p, v, pr) { style[p] = { value: v, priority: pr || '' }; }
    }
  };
  e.lastElementChild = null;
  (kids || []).forEach(function (k) { k.parentElement = e; k.parentNode = e; e.lastElementChild = k; });
  return e;
}

/* ======================= 1 a theme pick, Undo and Save ======================= */
(function () {
  var apply = body('applyTheme');
  check('1 picking a theme writes nothing to the event: it is a step on the page, saved with Save', !!apply && apply.indexOf('/api/event/theme') === -1 && /commit\(\);/.test(apply));
  check('1 Save writes the theme of the page it saved', /persist\(undoStack\[undoPtr\]\);\s*\n\s*keepThemeChoice\(snap\);/.test(body('saveToStaging')));

  /* the canvas: a step carries the theme, and a step from before the pick is the page as it was mounted */
  var attrs = { 'data-rv-mode': 'light' };
  var doc = { body: { getAttribute: function (n) { return n in attrs ? attrs[n] : null; }, setAttribute: function (n, v) { attrs[n] = v; }, removeAttribute: function (n) { delete attrs[n]; } } };
  var C = vm.createContext({ doc: doc });
  vm.runInContext('var mounted = null;' + body('mountedLook', CANVAS) + body('setBodyAttr', CANVAS) + body('restoreLook', CANVAS), C);
  C.mountedLook();
  attrs['data-rv-theme'] = 'dark'; attrs['data-rv-mode'] = 'dark';           // Theme > Dark (rv-theme.js apply)
  C.restoreLook({});                                                          // Undo: the step before the pick
  check('1 Undo takes the theme\'s name and its dark mark off the page with its colours', !('data-rv-theme' in attrs) && attrs['data-rv-mode'] === 'light', attrs);
  C.restoreLook({ theme: 'dark', mode: 'dark' });                             // Redo
  check('1 Redo puts them back', attrs['data-rv-theme'] === 'dark' && attrs['data-rv-mode'] === 'dark', attrs);
  var snap = body('snapshot', CANVAS), same = body('sameSnapshot', CANVAS);
  check('1 a step records the theme only once the page was given one (a page nobody themed has the steps it had)',
    /if \(theme && theme !== \(was\.theme \|\| ''\)\) \{\s*snap\.theme = theme;\s*snap\.mode = mode;/.test(snap) && /mode = doc\.body\.getAttribute\('data-rv-mode'\) \|\| '';/.test(snap));
  /* a palette of the other mode (the Design panel's "Colours", 12 Dec 2026) changes the light-or-dark mark and not the
     theme's name: the mark is then part of the step by itself, and still nothing is recorded on a page nobody changed */
  check('1 … and the light-or-dark mark by itself only once it differs from the page as mounted', /\} else if \(mode && mode !== \(was\.mode \|\| ''\)\) \{[\s\S]*?snap\.mode = mode;\s*\}/.test(snap));
  attrs['data-rv-mode'] = 'dark';                                             // Design > Colours > a dark palette
  C.restoreLook({});                                                          // Undo
  check('1 Undo after a dark palette takes the dark mark off', !('data-rv-theme' in attrs) && attrs['data-rv-mode'] === 'light', attrs);
  C.restoreLook({ mode: 'dark' });                                            // Redo
  check('1 Redo puts the dark mark back, with no theme named', !('data-rv-theme' in attrs) && attrs['data-rv-mode'] === 'dark', attrs);
  C.restoreLook({});
  check('1 two steps in different themes are different steps', /\(a\.theme \|\| ''\) !== \(b\.theme \|\| ''\)/.test(same));
  check('1 restore() puts the step\'s theme on the page', /setStyleAttr\(doc\.body, snap\.body\);\s*\n\s*restoreLook\(snap\);/.test(body('restore', CANVAS)));

  /* the theme the site is kept in: written for the saved step, once, and again after a failure */
  var posts = [], answer = { ok: true };
  var K = vm.createContext({
    eventId: 'ev1', Promise: Promise, JSON: JSON,
    window: { RevampAuth: { authedFetch: function (url, o) { posts.push([url, JSON.parse(o.body).themeId]); return Promise.resolve(answer); } } },
    canvas: { template: { themeId: 'original' } }, themesInfo: function () { return { themes: [] }; }
  });
  vm.runInContext('var RevampAuth = window.RevampAuth; var keptTheme = null;' + body('themeOfStep') + body('keepThemeChoice'), K);
  K.keepThemeChoice({}).then(function (wrote) {
    check('1 a save in the theme the site is kept in writes nothing', wrote === false && posts.length === 0, posts);
    return K.keepThemeChoice({ theme: 'dark' });
  }).then(function (wrote) {
    check('1 a save in another theme writes that theme', wrote === true && show(posts) === show([['/api/event/theme', 'dark']]), posts);
    return K.keepThemeChoice({ theme: 'dark' });
  }).then(function () {
    check('1 … once', posts.length === 1, posts);
    answer = { ok: false };
    return K.keepThemeChoice({});                                             // Undo of the pick, then Save
  }).then(function (wrote) {
    check('1 the theme taken back and saved is written back ("original"); a write that failed is not counted', wrote === false && show(posts[1]) === show(['/api/event/theme', 'original']), posts);
    answer = { ok: true };
    return K.keepThemeChoice({});
  }).then(function (wrote) {
    check('1 … and is written with the next save', wrote === true && posts.length === 3 && posts[2][1] === 'original', posts);
    finish();
  }, function (err) { check('1 keepThemeChoice runs', false, String(err && err.stack || err)); finish(); });

  check('1 the preview\'s Theme box marks the theme the page shown is in, before the one the site is kept in',
    /var onBody = hasThemes && document\.body \? document\.body\.getAttribute\('data-rv-theme'\) : '';/.test(SWITCHER) &&
    /var shown = onBody && data\.themes\.some\(function \(t\) \{ return t\.id === onBody; \}\) \? onBody : \(data\.current \|\| 'original'\);/.test(SWITCHER) &&
    /var themeChanged = hasThemes && current !== shown,/.test(SWITCHER));
})();

/* ======================= 2 one text's own size, on a phone ======================= */
(function () {
  var T = require('../../templates/_shared/rv-type.js');
  var v = T.phoneSafeSize(52);
  check('2 a size is written so that a phone shows it smaller', v === 'min(52px, max(22px, 9vw, (100vw - 640px) * 100))', v);
  /* the value, worked out as a browser does, at a width */
  function at(px, w) {
    var m = /^min\((\d+)px, max\(22px, 9vw, \(100vw - 640px\) \* 100\)\)$/.exec(T.phoneSafeSize(px));
    return m ? Math.min(+m[1], Math.max(22, 0.09 * w, (w - 640) * 100)) : parseFloat(T.phoneSafeSize(px));
  }
  check('2 52px is 52px at a desk and on a tablet', at(52, 1440) === 52 && at(52, 768) === 52 && at(160, 1440) === 160 && at(160, 1024) === 160, [at(52, 1440), at(52, 768), at(160, 1024)]);
  check('2 … and 35px on a 390px phone, never under 22px', Math.abs(at(52, 390) - 35.1) < 0.01 && at(160, 390) < 36 && at(52, 200) === 22, [at(52, 390), at(160, 390), at(52, 200)]);
  check('2 a small size is the same everywhere, in plain pixels', T.phoneSafeSize(18) === '18px' && T.phoneSafeSize(22) === '22px' && T.phoneSafeSize('') === '' && T.phoneSafeSize(0) === '');
  check('2 the size set is read back, also as a browser writes the value', T.ownSizePx(v) === 52 && T.ownSizePx('min(52px, max(22px, 9vw, -64000px + 10000vw))') === 52 && T.ownSizePx('18px') === 18 &&
    T.ownSizePx('clamp(1rem, 3vw, 2rem)') === 0 && T.ownSizePx('min(52px, 9vw)') === 0);
  check('2 the editor writes it that way, and shows the size set', /if \(props\.fontSize\) put\('font-size', sizeValue\(props\.fontSize\)\);/.test(body('styleSelected')) &&
    /T\.phoneSafeSize\(n\)/.test(body('sizeValue')) && /fontSize: ownSize\(el\) \|\| Math\.round\(parseFloat\(cs\.fontSize\)\) \|\| 16/.test(body('selectedStyle')));

  /* sizes saved before: the editor as it opens the site, the live page as it opens */
  var old = el('h2'), small = el('p'), plain = el('h3'), done = el('h2');
  old.style.setProperty('font-size', '52px', 'important');
  small.style.setProperty('font-size', '18px', 'important');
  plain.style.setProperty('font-size', '52px', '');                 // not the editor's: a section's own inline size
  done.style.setProperty('font-size', v, 'important');
  var all = [old, small, plain, done];
  var E = vm.createContext({ window: { RevampType: T }, canvas: { doc: { querySelectorAll: function () { return all; } } } });
  vm.runInContext(body('phoneSafeSizes'), E);
  var changed = E.phoneSafeSizes();
  check('2 opening a site puts its saved sizes right: only the editor\'s own, over 22px', changed === true && old.style.getPropertyValue('font-size') === v && old.style.getPropertyPriority('font-size') === 'important' &&
    small.style.getPropertyValue('font-size') === '18px' && plain.style.getPropertyValue('font-size') === '52px', all.map(function (x) { return x.style.getPropertyValue('font-size'); }));
  check('2 … once (a second opening changes nothing)', E.phoneSafeSizes() === false);
  check('2 … as a step the editor saves by itself', /if \(phoneSafeSizes\(\)\) putRight\.push\('text sizes on phones'\);/.test(SRC));

  var live = el('h2'), liveSmall = el('p');
  live.style.setProperty('font-size', '52px', 'important');
  liveSmall.style.setProperty('font-size', '20px', 'important');
  var editing = false;
  var R = vm.createContext({ document: { querySelectorAll: function () { return [live, liveSmall]; } }, editing: function () { return editing; },
    each: function (list, fn) { Array.prototype.forEach.call(list, fn); } });
  var tail = (/var PHONE_SIZE = '([^']+)';/.exec(RUNTIME) || [])[1];
  check('2 the live page\'s value is the editor\'s', tail === T.PHONE_SIZE_TAIL, tail);
  vm.runInContext('var PHONE_SIZE = ' + JSON.stringify(tail) + ';' + body('phoneSafeSizes', RUNTIME), R);
  editing = true; R.phoneSafeSizes();
  check('2 the live page leaves the editor\'s canvas alone', live.style.getPropertyValue('font-size') === '52px');
  editing = false; R.phoneSafeSizes();
  check('2 a page published before shows its sizes smaller on a phone too', live.style.getPropertyValue('font-size') === v && live.style.getPropertyPriority('font-size') === 'important' && liveSmall.style.getPropertyValue('font-size') === '20px',
    [live.style.getPropertyValue('font-size'), liveSmall.style.getPropertyValue('font-size')]);
  check('2 … before headings are fitted', /phoneSafeSizes\(\); watchHeadings\(\);/.test(body('start', RUNTIME)));
})();

/* ======================= 3 a long unbroken word ======================= */
(function () {
  var css = noComments(PLATFORM_CSS);
  /* break-word, not anywhere (review before release, 7 Dec 2026): "anywhere" also shrinks every box that sizes itself to
     its text, so ordinary words could split in cards and columns on live sites */
  check('3 a heading wraps a word too long for its line, and changes no box\'s size (break-word, never anywhere)', /:where\(\[data-rv-section\]\) :where\(h1,h2,h3,h4,h5,h6\)\{overflow-wrap:break-word\}/.test(css) && !/:where\(h1,h2,h3,h4,h5,h6\)\{overflow-wrap:anywhere/.test(css));
  check('3 running text breaks only a word too long for its line', /:where\(\[data-rv-section\]\) :where\(p,li,dd,dt,td,th,figcaption,blockquote,address\)\{overflow-wrap:break-word\}/.test(css));
  check('3 the rules weigh nothing (a section\'s own rule wins) and touch no other property', !/word-break|white-space|hyphens/.test(css.slice(css.indexOf(':where([data-rv-section]) :where(h1'))));
  check('3 an AI-designed site and the ported templates both load the sheet', /shared: \['gen-base\.css', 'et-platform\.css'\]/.test(read('functions/lib/api-generate.js')) &&
    /"et-platform\.css"/.test(read('templates/tech500/template.json')));
  var fit = body('fitHeading', RUNTIME);
  check('3 a live heading is measured with its words whole, set smaller first, and broken only as the last resort',
    /h\.style\.overflowWrap = 'normal';/.test(fit) && fit.indexOf("h.style.overflowWrap = 'normal';") < fit.indexOf('function over()') &&
    /if \(!over\(\)\) \{ h\.style\.overflowWrap = ''; return; \}\s*\n\s*var size/.test(fit) && /h\.style\.overflowWrap = heading \? 'anywhere' : '';/.test(fit));
})();

/* ======================= 4 the banner's date and place ======================= */
(function () {
  var B = vm.createContext({ eventId: 'ev 1', encodeURIComponent: encodeURIComponent, window: {}, escHtml: function (s) { return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'); } });
  vm.runInContext("var BASICS_FACTS = { 'event.date': 'date', 'event.venue': 'venue', 'event.city': 'city' };" + body('basicsFactOf') + body('basicsHref') + body('basicsPill'), B);
  check('4 the facts that are the event\'s own', /var BASICS_FACTS = \{ 'event\.date': 'date', 'event\.venue': 'venue', 'event\.city': 'city' \};/.test(SRC));
  function inBanner(attrs) { var span = el('span', { 'data-editable': 'text' }); var fact = el('div', attrs, [span]); el('section', { 'data-rv-section': 'hero' }, [fact]); return span; }
  var date = B.basicsFactOf(inBanner({ 'data-rv-bind': 'event.date' }));
  check('4 the banner\'s date is the event\'s, from Basics', !!date && date.what === 'date' && date.empty === false, date && date.what);
  check('4 … and its venue and city', B.basicsFactOf(inBanner({ 'data-rv-bind': 'event.venue' })).what === 'venue' && B.basicsFactOf(inBanner({ 'data-rv-bind': 'event.city' })).what === 'city');
  check('4 one rewritten by hand before (data-rv-unbound) stays free text', B.basicsFactOf(inBanner({ 'data-rv-unbound': 'event.date' })) === null);
  check('4 the event\'s name and any other text stay as they were', B.basicsFactOf(inBanner({ 'data-rv-bind': 'event.name' })) === null && B.basicsFactOf(inBanner({})) === null);
  var pill = B.basicsPill(date);
  check('4 the toolbar says where it is changed, with the link to Basics', /<span class="tpl-tb-text">From Basics<\/span>/.test(pill) &&
    /href="\/edit-event\.html\?event=ev%201#content\/basics" target="_blank" rel="noopener"/.test(pill) && />Change the date in Basics ↗<\/a>/.test(pill), pill);
  check('4 a date not added yet says "Add the date in Basics"', />Add the venue in Basics ↗<\/a>/.test(B.basicsPill({ what: 'venue', empty: true })));
  B.window.RevampAuth = { urlOk: function () { return false; } };
  vm.runInContext('var RevampAuth = window.RevampAuth;', B);
  check('4 no link to a tab the person was not given', B.basicsPill(date) === '<span class="tpl-tb-text">From Basics</span>');
  check('4 a click selects it and does not start typing', /if \(basicsFactOf\(target\) \|\| basicsFactOf\(editable\)\) \{ if \(editingEl\) exitEdit\(editingEl\); return; \}\s*\n\s*if \(\(type === 'text' \|\| type === 'button'\) && editingEl !== editable\) enterEdit\(editable\);/.test(SRC));
  var tb = body('buildToolbar');
  check('4 its toolbar keeps its look and place, and none of the tools that type into it', /var fact = basicsFactOf\(el\);/.test(tb) && /selToolbar\.innerHTML = \(fact \? basicsPill\(fact\) \+ '<span class="tpl-tb-sep"><\/span>' : ''\) \+ main\.join\(''\)/.test(tb) &&
    /if \(look\) main\.push\(look\);\s*\n\s*if \(!fact\) \{\s*\n\s*main\.push\('<button data-action="bold"[\s\S]{0,900}data-action="strikethrough"[^\n]*\n\s*\}/.test(tb) && /var link = !fact && canLink\(el\)/.test(tb));
})();

/* ======================= 5 where "Add element" puts the new element ======================= */
(function () {
  var at = SRC.indexOf('/* editorPolish:begin'), to = SRC.indexOf('/* editorPolish:end */');
  var ctx = vm.createContext({});
  vm.runInContext(SRC.slice(at, to), ctx);
  var P = ctx.editorPolish;
  check('5 a grid of two or more columns: every child is a cell', P.rowOfItems({ display: 'grid', columns: '640px 640px' }) && P.rowOfItems({ display: 'inline-grid', columns: '200px 200px 200px' }) &&
    P.rowOfItems({ display: 'grid', columns: 'repeat(2, minmax(0, 1fr))' }) && P.rowOfItems({ display: 'grid', columns: '[a] 100px [b] 200px [c]' }));
  check('5 a grid of one column stacks as before', !P.rowOfItems({ display: 'grid', columns: '1280px' }) && !P.rowOfItems({ display: 'grid', columns: 'none' }) && !P.rowOfItems({ display: 'grid', columns: 'minmax(0px, 1fr)' }));
  check('5 a row of items alike (pills, chips, cards)', P.rowOfItems({ display: 'flex', direction: 'row', alike: true }) && P.rowOfItems({ display: 'inline-flex', direction: 'row-reverse', alike: true }) &&
    P.rowOfItems({ display: 'flex', direction: '', alike: true }));
  check('5 two different buttons side by side are not: a third joins them', !P.rowOfItems({ display: 'flex', direction: 'row', alike: false }));
  check('5 a column, a plain box: the new element stacks there', !P.rowOfItems({ display: 'flex', direction: 'column', alike: true }) && !P.rowOfItems({ display: 'block', alike: true }) && !P.rowOfItems({}) && !P.rowOfItems(null));
  check('5 a list by its markup, when its items are alike', P.rowOfItems({ display: 'block', list: true, alike: true }) && !P.rowOfItems({ display: 'block', list: true, alike: false }));

  /* the climb, on a stand-in: section > grid [ column [ heading, pills [ pill, pill ] ], picture ] */
  var pill1 = el('a', { class: 'pill' }), pill2 = el('a', { class: 'pill' });
  var pills = el('div', { class: 'pills' }, [pill1, pill2]);
  var heading = el('h2', { class: 'title' });
  var column = el('div', { class: 'col' }, [heading, pills]);
  var picture = el('div', { class: 'pic' });
  var grid = el('div', { class: 'grid' }, [column, picture]);
  var inner = el('div', { class: 'inner' }, [grid]);
  var sec = el('section', { 'data-rv-section': 'about' }, [inner]);
  sec.contains = function (n) { for (; n; n = n.parentElement) if (n === sec) return true; return false; };
  var looks = new Map([[pills, { display: 'flex', flexDirection: 'row' }], [grid, { display: 'grid', gridTemplateColumns: '640px 640px' }]]);
  var block = { display: 'block', flexDirection: 'row', gridTemplateColumns: 'none' };
  var A = vm.createContext({ editorPolish: P, canvas: { win: { getComputedStyle: function (n) { return looks.get(n) || block; } } },
    brothers: function (n) { return n.parentElement.children.filter(function (c) { return c.tagName === n.tagName && c.getAttribute('class') === n.getAttribute('class'); }); } });
  vm.runInContext(body('isRowBox') + body('blockPlace'), A);
  check('5 with a pill selected the new element follows the row of pills, not the pill', A.blockPlace(pill1, sec) === pills);
  check('5 with the row of pills selected it stays in the column, under the row', A.blockPlace(pills, sec) === pills);
  check('5 with the column selected it follows the grid: never one more cell beside the picture', A.blockPlace(column, sec) === grid && A.blockPlace(picture, sec) === grid);
  check('5 a heading in the column is followed as before', A.blockPlace(heading, sec) === heading);
  check('5 nothing selected: no place (the end of the section\'s content)', A.blockPlace(null, sec) === null);
  var add = body('addBlock');
  check('5 Add element goes through the rule, for every kind of element', /var anchor = blockPlace\(opts\.after !== undefined \? opts\.after : blockAnchor\(sec\), sec\);/.test(add) &&
    /var at = blockPlace\(sec === activeSectionEl \? blockAnchor\(sec\) : null, sec\);/.test(add) && /var at0 = blockPlace\(sec === activeSectionEl \? blockAnchor\(sec\) : null, sec\);/.test(add) &&
    add.indexOf('contentBox(sec).appendChild') === -1 && /else appendBlock\(sec, node\);/.test(add));
  check('5 … and at the end of a section whose content is a grid, after the grid', /isRowBox\(box, !!last && brothers\(last\)\.length >= 2\)\) blockPlace\(box, sec\)\.after\(node\);\s*\n\s*else box\.appendChild\(node\);/.test(body('appendBlock')));
})();

/* ======================= 6 spellcheck is not the page's ======================= */
(function () {
  check('6 the saved page leaves it out', /dropTypingMarks\(root\);\s*\n\s*unopen\(root\);/.test(body('serialize', CANVAS)) &&
    /var TYPING_MARKS = \['spellcheck', 'data-gramm', 'data-gramm_editor', 'data-enable-grammarly', 'data-gr-ext-installed', 'data-new-gr-c-s-check-loaded'\];/.test(CANVAS));
  var p = el('p', { spellcheck: 'false', 'data-gramm': 'false', class: 'lead' }), input = el('input', { spellcheck: 'false' }), area = el('textarea', { spellcheck: 'false' });
  var root = el('html', { 'data-gr-ext-installed': '' }, [p, input, area]);
  root.querySelectorAll = function () { return [p, input, area]; };
  var C = vm.createContext({});
  vm.runInContext((/var TYPING_MARKS = [^\n]+/.exec(CANVAS) || [''])[0] + body('dropTypingMarks', CANVAS), C);
  C.dropTypingMarks(root);
  check('6 … on a paragraph and on the page itself, never on a form field', show(Object.keys(p.attrs)) === '["class"]' && Object.keys(root.attrs).length === 0 && input.attrs.spellcheck === 'false' && area.attrs.spellcheck === 'false',
    [p.attrs, root.attrs, input.attrs]);
  check('6 it goes as the typing ends, unless the text had it before', /editingHadSpell = el\.hasAttribute\('spellcheck'\);/.test(body('enterEdit')) &&
    /el\.removeAttribute\('contenteditable'\);\s*\n\s*dropTypingMarks\(el\);/.test(body('exitEdit')) && /if \(!editingHadSpell\) el\.removeAttribute\('spellcheck'\);/.test(body('dropTypingMarks')));
  /* a page saved before: the preview and the live page leave it out */
  var publishTransform = require('./api')._testHooks.publishTransform;
  var out = publishTransform('<!DOCTYPE html><html><head><title>x</title></head><body><section data-rv-section="about"><p spellcheck="false" data-gramm="false" class="lead">Words</p>' +
    '<input type="text" name="q" spellcheck="false"></section></body></html>', { eventId: 'qa-spell', event: { name: 'X' }, mode: 'live', templateId: 'gen-qa-spell', origins: [], publicBase: 'https://cms.example' });
  check('6 a page saved with it is published without it', /<p class="lead">Words<\/p>/.test(out) && !/<p[^>]*spellcheck/.test(out) && !/data-gramm/.test(out), (/<p[^>]*>Words/.exec(out) || [out.slice(0, 200)])[0]);
  check('6 … and a form field keeps its own', /<input[^>]*spellcheck="false"/.test(out), (/<input[^>]*>/.exec(out) || [''])[0]);
})();

/* ======================= 7 the first-change note, and messages over a dialog ======================= */
(function () {
  var note = body('firstUnsavedNote');
  check('7 the note is one short line', /showToast\('Press Save \(' \+ saveKeys\(\) \+ '\) to keep your changes\. Nothing goes live until it is published\.'\);/.test(note));
  check('7 … shown for the usual time of a message, not a longer one of its own', !/duration/.test(noComments(note)));
  var words = 'Press Save (Ctrl+S) to keep your changes. Nothing goes live until it is published.';
  check('7 … about five seconds (RevampCore.toast: 60 ms a letter, 3 to 10 s)', Math.min(10000, Math.max(3000, 60 * words.length)) <= 5200 &&
    /Math\.min\(10000, Math\.max\(3000, 60 \* text\.length\)\)/.test(read('edit-event-core.js')));
  check('7 while a dialog is open the messages sit at the top, clear of its buttons', /body\.has-open-dialog \.rv-toasts\{ top:16px; bottom:auto; \}/.test(STYLE));
  check('7 … whichever script opened the dialog (read from the page)', /document\.querySelectorAll\('\[role="dialog"\]\[aria-modal="true"\]'\)/.test(INLINE) &&
    /document\.body\.classList\.toggle\('has-open-dialog', open\);/.test(INLINE) && /new MutationObserver\(soon\)\.observe\(document\.body, \{ childList: true, subtree: true, attributes: true, attributeFilter: \['hidden', 'aria-modal'\] \}\);/.test(INLINE));
  check('7 the editor\'s own dialogs are such dialogs', /<div class="modal ed-dialog" role="dialog" aria-modal="true"/.test(INLINE) && /role="dialog" aria-modal="true"/.test(read('publish-flow.js')));
})();

/* ======================= 8 one tool marked as open ======================= */
(function () {
  function btn(panel) {
    var cls = {}, a = { 'data-panel': panel };
    return { classList: { toggle: function (c, on) { if (on) cls[c] = 1; else delete cls[c]; } }, cls: cls, attrs: a,
      getAttribute: function (n) { return a[n]; }, setAttribute: function (n, v) { a[n] = v; } };
  }
  var add = btn('add'), sections = btn('predefined'), theme = btn('design'), forms = btn('forms');
  var panels = { add: { hidden: true }, layers: { hidden: true }, design: { hidden: true }, forms: { hidden: true } };
  var R = vm.createContext({ railBtns: [add, sections, theme, forms], panels: panels });
  vm.runInContext(body('syncRail', INLINE), R);
  function marked() { return [add, sections, theme, forms].filter(function (b) { return b.cls.active; }).map(function (b) { return b.attrs['data-panel']; }); }
  panels.add.hidden = false; R.syncRail();
  check('8 Add element is marked while its panel is open', show(marked()) === '["add"]' && add.attrs['aria-pressed'] === 'true', marked());
  panels.add.hidden = true; panels.design.hidden = false; R.syncRail();
  check('8 with Theme open, only Theme is marked', show(marked()) === '["design"]' && add.attrs['aria-pressed'] === 'false' && theme.attrs['aria-pressed'] === 'true', marked());
  panels.add.hidden = false; R.syncRail();
  check('8 the mark is read from the panels themselves', show(marked()) === '["add","design"]');
  panels.add.hidden = true; panels.design.hidden = true; R.syncRail();
  check('8 none open, none marked; "Add section" (a dialog) is never marked', marked().length === 0 && !('aria-pressed' in sections.attrs));
  var open = body('openPanel', INLINE);
  check('8 every way a panel opens or closes goes through it', /panels\[k\]\.hidden = \(k !== name\); \}\);\s*\n\s*syncRail\(\);/.test(open) && /if \(isOpen\)\{ panels\[name\]\.hidden = true; syncRail\(\); \}/.test(INLINE) &&
    /panel\.hidden = true;\s*\n\s*syncRail\(\);/.test(INLINE) && /syncRail\(\);/.test(body('closeToolPanels', INLINE)));
  check('8 … and a panel shown or hidden from anywhere else is seen (the panels are watched)', /railWatch\.observe\(panels\[k\], \{ attributes: true, attributeFilter: \['hidden'\] \}\);/.test(INLINE));
  check('8 no path marks a tool by itself any more', !/classList\.(add|remove|toggle)\('active'/.test(INLINE.slice(INLINE.indexOf('function syncRail'), INLINE.indexOf('/* ---------- section picker'))
    .replace(body('syncRail', INLINE), '')));
})();

/* ======================= 9 words ======================= */
(function () {
  check('9 Theme says "As designed", the word its ready-made theme already has', PAGE.indexOf('Template default') === -1 && /<option value="">As designed<\/option>/.test(PAGE) &&
    /var TEMPLATE_DEFAULT = \['', 'As designed'\];/.test(INLINE) && /label: 'As designed'/.test(read('templates/_shared/rv-theme.js')));
  check('9 a fact to check is a whole sentence', /'Check one fact: it is not in this event’s details'/.test(API) && /'Check ' \+ unsupported\.length \+ ' facts: they are not in this event’s details'/.test(API) &&
    /return 'The site says ' \+ quoteText\(f\.text, 60\) \+ ' \(' \+ f\.label \+ '\) in ' \+ f\.sections\.join\(', '\) \+ \(f\.count > 1 \? ', ' \+ f\.count \+ ' times' : ''\) \+ '\.';/.test(API) &&
    !/title: [^\n]*nothing this event supplied/.test(API));
  var LC = require('./link-check');
  var gone = LC.verdict(404, 'text/html', 'link'), pic = LC.verdict(410, 'text/html', 'picture'), err = LC.verdict(503, '', 'link'), shy = LC.verdict(999, '', 'link');
  check('9 a link to a page that is gone says so in words', gone.state === 'broken' && gone.why === 'the page was not found' && gone.status === 404 && pic.why === 'the picture was not found', [gone, pic]);
  check('9 no status number in any line', [gone, pic, err, shy, LC.verdict(403, '', 'link')].every(function (v) { return !/\d/.test(v.why); }) && err.state === 'unknown' && shy.state === 'unknown', [err.why, shy.why]);

  /* ETB2B's own header and footer: their links are not the person's to fix */
  var SC = require('./site-checks'), kit = require('./api')._testHooks.TOKEN_KIT;
  var page = '<!DOCTYPE html><html><body>' +
    '<header class="rv-etnav" id="nav" data-rv-etnav><a href="https://cio.example/">ETCIO</a></header>' +
    '<section data-rv-section="about" id="about"><h2>About</h2><a href="https://partner.example/agenda.pdf">Download the agenda</a><a href="https://cio.example/terms_conditions">Our terms</a></section>' +
    '<footer id="footer" class="etf" data-rv-et-footer="etcio"><a href="https://cio.example/privacy_policy">Privacy Policy</a><a href="https://cio.example/terms_conditions">Terms &amp; Conditions</a></footer>' +
    '</body></html>';
  var links = SC.outsideLinks(page, kit), by = {};
  links.forEach(function (l) { by[l.url] = l; });
  check('9 a link of ETB2B\'s own footer or header is marked as its own', by['https://cio.example/privacy_policy'] && by['https://cio.example/privacy_policy'].own === true && by['https://cio.example/'].own === true, links);
  check('9 a link the person put on the page is theirs, also when the footer names the same address', by['https://partner.example/agenda.pdf'].own === false && by['https://cio.example/terms_conditions'].own === false, links);
  var asked = [];
  require('./site-advisory').check(page, { kit: kit, eventId: 'qa-own', event: {}, version: 1, waitMs: 2000,
    fetch: function (url) { asked.push(String(url)); return Promise.resolve({ status: 404, headers: { get: function () { return 'text/html'; } }, body: null, text: function () { return Promise.resolve(''); } }); } })
    .then(function (items) {
      var list = Array.isArray(items) ? items : (items && items.items) || [];
      var said = list.map(function (i) { return (i.lines || []).join('\n'); }).join('\n');
      check('9 a link of the person\'s own that leads nowhere is still listed, in words', /“Download the agenda” \(About\) goes to partner\.example\/agenda\.pdf: the page was not found/.test(said) && /“Our terms”/.test(said), { said: said, asked: asked });
      check('9 the footer\'s Privacy Policy is never listed as a problem, nor checked', said.indexOf('Privacy Policy') === -1 && said.indexOf('ETCIO') === -1 && asked.every(function (u) { return !/privacy_policy|cio\.example\/$/.test(u); }), { said: said, asked: asked });
      finish();
    }, function (err) { check('9 the link check runs', false, String(err && err.stack || err)); finish(); });
})();

var waiting = 2;
function finish() {
  if (--waiting) return;
  console.log('editor-user-tests: ' + passed + ' passed, ' + failed + ' failed');
  process.exit(failed ? 1 : 0);
}
